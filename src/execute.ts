import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { Actor } from 'apify';
import { charge } from './billing.js';
import { schemas, actions, InputError, type Action } from './schemas.js';
import { pdf } from './pdf.js';
import { spreadsheet } from './spreadsheet.js';
import { transform } from './tables.js';
import { feeds, sitemap } from './xml.js';
const handlers = {
  extract_pdf_text: (input: unknown) => pdf(schemas.extract_pdf_text.parse(input)),
  extract_spreadsheet: (input: unknown) => spreadsheet(schemas.extract_spreadsheet.parse(input)),
  transform_dedupe_dataset: (input: unknown) => transform(schemas.transform_dedupe_dataset.parse(input)),
  fetch_rss_atom: (input: unknown) => feeds(schemas.fetch_rss_atom.parse(input)),
  extract_sitemap_urls: (input: unknown) => sitemap(schemas.extract_sitemap_urls.parse(input)),
};
type ToolResult<A extends Action> = Awaited<ReturnType<(typeof handlers)[A]>>['result'];
const platform = {
  async save(key: string, bytes: Buffer, contentType: string) {
    await Actor.setValue(key, bytes, { contentType });
    const store = await Actor.openKeyValueStore();
    const url = store.getPublicUrl(key);
    if (!url.startsWith('file:')) return url;
    const root = process.env.CRAWLEE_STORAGE_DIR || process.env.APIFY_LOCAL_STORAGE_DIR || 'storage';
    return pathToFileURL(
      join(
        root,
        'key_value_stores',
        store.name || Actor.getEnv().defaultKeyValueStoreId || 'default',
        key,
      ),
    ).href;
  },
  async publish(summary: Record<string, unknown>) {
    await Actor.setValue('OUTPUT', summary);
    await Actor.pushData(summary);
  },
  charge,
};
type Services = typeof platform;
export async function execute<A extends Action>(
  action: A,
  input: unknown,
  options: { batch?: boolean; requestId?: string; services?: Services } = {},
) {
  const { services = platform, batch, requestId } = options;
  const { result, count, extension, mimeType, bytes } = await handlers[action](input);
  const fileName = action + '-' + randomUUID() + '.' + extension;
  const stored = batch || Actor.isAtHome();
  const downloadUrl = stored ? await services.save(fileName, bytes, mimeType) : null;
  const artifact = {
    fileName,
    downloadUrl,
    mimeType,
    sizeBytes: bytes.length,
    ...(stored ? {} : { base64: bytes.toString('base64') }),
  };
  if (batch) {
    const metrics = Object.fromEntries(Object.entries(result).filter(([, v]) => typeof v === 'number'));
    await services.publish({ action, ...metrics, ...artifact });
  }
  if (count > 0 && bytes.length) await services.charge(action, requestId);
  return { ...(result as ToolResult<A>), artifact, ...(action === 'extract_pdf_text' ? artifact : {}) };
}
export async function runBatch(input: unknown, services = platform) {
  if (!input || typeof input !== 'object') throw new InputError('Missing input');
  const { action, ...args } = input as Record<string, unknown>;
  if (!actions.includes(action as Action)) throw new InputError('Unknown action');
  const name = action as Action;
  return execute(name, args[name] ?? args, { batch: true, services });
}
