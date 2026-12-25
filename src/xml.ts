import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { compile } from 'html-to-text';
import { RE2JS } from 're2js';
import { bounded, fetchBytes } from './source.js';
import { InputError, one, type Args } from './schemas.js';
import { output } from './artifact.js';
import { gunzipSync } from 'node:zlib';

function xml(raw: string) {
  if (/<!DOCTYPE|<!ENTITY/i.test(raw) || XMLValidator.validate(raw) !== true)
    throw new InputError('Invalid or unsafe XML');
  try {
    return new XMLParser({
      ignoreAttributes: false,
      removeNSPrefix: true,
      parseTagValue: false,
      trimValues: true,
    }).parse(raw);
  } catch {
    throw new InputError('Invalid XML');
  }
}
const list = (v: any): any[] => (v == null ? [] : Array.isArray(v) ? v : [v]);
const text = (v: any): string => String(v?.['#text'] ?? (typeof v === 'string' ? v : '')).trim();
const toPlainText = compile({
  wordwrap: false,
  selectors: [
    { selector: 'a', options: { ignoreHref: true } },
    { selector: 'img', format: 'skip' },
  ],
});
const plain = (v: unknown) => toPlainText(text(v)).replace(/\s+/g, ' ').trim();
const time = (s: string) => Date.parse(s);
type Item = { title: string; link?: string; guid?: string; published?: string; summary: string };
function parseFeed(raw: string): Item[] {
  let entries: any[];
  if (raw.trimStart().startsWith('{')) {
    try {
      entries = JSON.parse(raw.trimStart()).items;
      if (!Array.isArray(entries)) throw Error();
    } catch {
      throw new InputError('Invalid JSON Feed');
    }
  } else {
    const doc = xml(raw);
    if (doc.rss?.channel == null && doc.feed == null) throw new InputError('Expected RSS or Atom');
    entries = list(doc.rss?.channel?.item ?? doc.feed?.entry);
  }
  return entries.map((e) => {
    if (!e || typeof e !== 'object') throw new InputError('Invalid feed item');
    const links = list(e.link);
    const link = links.find((l) => !l?.['@_rel'] || l['@_rel'] === 'alternate') ?? links[0];
    const date = time(
      text(e.date_published || e.date_modified || e.pubDate || e.published || e.updated || e.date),
    );
    return {
      title: plain(e.title),
      link: text(e.url || e.external_url || link?.['@_href'] || link) || undefined,
      guid: text(e.guid || e.id) || undefined,
      published: Number.isFinite(date) ? new Date(date).toISOString() : undefined,
      summary: plain(
        e.summary || e.description || e.content_text || e.content_html || e.content || e.encoded,
      ).slice(0, 1000),
    };
  });
}
async function read(url: string) {
  const bytes = await fetchBytes(url);
  if (bytes[0] === 31 && bytes[1] === 139) {
    try {
      return gunzipSync(bytes, { maxOutputLength: 10 * 1024 * 1024 }).toString();
    } catch {
      throw new InputError('Invalid or oversized gzip');
    }
  }
  return bytes.toString();
}
export async function feeds(a: Args<'fetch_rss_atom'>) {
  one(a.feedUrls, a.xmlContent);
  const all: Item[] = [];
  for (const url of a.feedUrls ?? ['']) {
    const entries = parseFeed(url ? await read(url) : bounded(Buffer.from(a.xmlContent!)).toString());
    for (const item of entries) all.push(item);
  }
  const seen = new Set<string>(),
    items: Item[] = [];
  all.sort(
    (x, y) =>
      (y.published ? time(y.published) : -Infinity) - (x.published ? time(x.published) : -Infinity),
  );
  for (const item of all) {
    if (a.sinceIsoDate && (!item.published || time(item.published) < time(a.sinceIsoDate))) continue;
    if (
      a.keywords?.length &&
      !a.keywords.some((k) => (item.title + ' ' + item.summary).toLowerCase().includes(k.toLowerCase()))
    )
      continue;
    const ids = [item.link, item.guid].filter((s): s is string => !!s);
    if (ids.some((k) => seen.has(k))) continue;
    ids.forEach((k) => seen.add(k));
    if (!ids.length && !item.title && !item.summary) continue;
    items.push(item);
    if (items.length === a.maxItems) break;
  }
  const markdown = a.includeMarkdown
    ? items
        .map(
          (i) =>
            '## ' + i.title + '\n\n' + [i.published, i.link, i.summary].filter(Boolean).join('\n\n'),
        )
        .join('\n\n')
    : undefined;
  return output(
    { items, itemCount: items.length, ...(a.includeMarkdown ? { markdown } : {}) },
    items.length,
    'json',
    JSON.stringify(items),
  );
}
function pattern(s?: string) {
  try {
    return s ? RE2JS.compile(s) : undefined;
  } catch {
    throw new InputError('Invalid RE2 pattern');
  }
}
type Entry = { loc: string; lastmod?: string; changefreq?: string; priority?: string };
function address(s: string, base?: string) {
  try {
    const url = new URL(s, base);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw Error();
    url.hash = '';
    return url.href;
  } catch {
    throw new InputError('Invalid sitemap URL');
  }
}
export async function sitemap(a: Args<'extract_sitemap_urls'>, load = read) {
  one(a.xmlContent, a.sitemapUrl);
  const include = pattern(a.includePattern),
    exclude = pattern(a.excludePattern);
  const queue: { url: string; depth: number; optional: boolean }[] = [],
    scheduled = new Set<string>();
  function enqueue(url: string, depth: number, optional = false) {
    if (depth > a.maxDepth || scheduled.has(url) || queue.length >= a.maxSitemaps) return;
    scheduled.add(url);
    queue.push({ url, depth, optional });
  }
  if (a.sitemapUrl) {
    const root = new URL(address(a.sitemapUrl));
    if (root.pathname === '/' && !root.search) {
      let robots = '';
      try {
        robots = await load(new URL('/robots.txt', root).href);
      } catch (e) {
        if (!(e instanceof InputError && e.message === 'Download failed')) throw e;
      }
      for (const m of robots.matchAll(/^\s*Sitemap:\s*([^\s#]+)/gim))
        enqueue(address(m[1], root.href), 0);
      enqueue(new URL('/sitemap.xml', root).href, 0, queue.length > 0);
    } else enqueue(root.href, 0);
  } else enqueue('', 0);
  const seen = new Set<string>(),
    urls: Entry[] = [],
    sitemapLinks: string[] = [];
  let sitemapsProcessed = 0;
  for (const { url, depth, optional } of queue) {
    let raw: string;
    try {
      raw = url ? await load(url) : bounded(Buffer.from(a.xmlContent!)).toString();
    } catch (e) {
      if (optional && e instanceof InputError && e.message === 'Download failed') continue;
      throw e;
    }
    if (optional && !/<(?:[\w.-]+:)?(?:urlset|sitemapindex)\b/i.test(raw)) continue;
    const doc = xml(raw);
    sitemapsProcessed++;
    if (doc.sitemapindex != null) {
      for (const child of list(doc.sitemapindex.sitemap)) {
        const loc = text(child.loc);
        if (!loc) continue;
        if (url) enqueue(address(loc, url), depth + 1);
        else if (sitemapLinks.length < a.maxSitemaps) sitemapLinks.push(address(loc));
      }
    } else if (doc.urlset != null) {
      for (const entry of list(doc.urlset.url)) {
        const loc = text(entry.loc),
          lastmod = text(entry.lastmod);
        if (!loc || seen.has(loc)) continue;
        seen.add(loc);
        if (
          urls.length >= a.maxUrls ||
          (include && !include.matcher(loc).find()) ||
          exclude?.matcher(loc).find()
        )
          continue;
        if (a.lastmodAfter && !(time(lastmod) > time(a.lastmodAfter))) continue;
        urls.push({
          loc,
          lastmod: lastmod || undefined,
          changefreq: text(entry.changefreq) || undefined,
          priority: text(entry.priority) || undefined,
        });
      }
    } else throw new InputError('Expected urlset or sitemapindex');
  }
  return output(
    {
      totalDiscovered: seen.size,
      returnedCount: urls.length,
      sitemapsProcessed,
      urls,
      ...(sitemapLinks.length ? { sitemapLinks } : {}),
    },
    urls.length,
    'json',
    JSON.stringify(urls),
  );
}
