import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { execute } from '../src/execute.js';
import { schemas } from '../src/schemas.js';
import { sitemap } from '../src/xml.js';
import { makePdf } from './pdf.js';
const body = (r: any) => Buffer.from(r.artifact.base64, 'base64').toString();
test('two PDF pages, data URI, page selection and character budget', async () => {
  const pdfBase64 = makePdf(['First page', 'Second page']);
  const r = await execute('extract_pdf_text', { pdfBase64 });
  assert.equal(r.pageCount, 2);
  assert.equal(r.wordCount, 4);
  assert.deepEqual(r.pages, [
    { page: 1, text: 'First page' },
    { page: 2, text: 'Second page' },
  ]);
  assert.match(body(r), /## Page 2\n\nSecond page/);
  const part = await execute('extract_pdf_text', {
    pdfBase64: 'data:application/pdf;base64,' + pdfBase64,
    pageRange: '2-2',
    maxChars: 6,
    outputFormat: 'text',
  });
  assert.equal(body(part), 'Second');
  assert.equal(part.charCount, 6);
  await assert.rejects(execute('extract_pdf_text', { pdfBase64, pageRange: '3' }));
});
test('XLSX selected and all sheets, normalized headers and types', async () => {
  const book = new ExcelJS.Workbook();
  book.addWorksheet('Other').addRows([['id'], [1]]);
  book
    .addWorksheet('People')
    .addRows([[' name ', 'count', 'active', 'day'], [], ['Ada', 3, true, new Date('2025-01-01')]]);
  const fileBase64 = Buffer.from(await book.xlsx.writeBuffer()).toString('base64');
  const r = await execute('extract_spreadsheet', { fileBase64, sheetName: 'People', markdownRows: 1 });
  assert.deepEqual(r.columnTypes, { name: 'string', count: 'number', active: 'boolean', day: 'date' });
  assert.match(r.markdownTable!, /Ada/);
  assert.equal(JSON.parse(body(r))[0].count, 3);
  const all = await execute('extract_spreadsheet', { fileBase64, allSheets: true });
  assert.deepEqual(
    all.rows.map((x) => x._sheet),
    ['Other', 'People'],
  );
});
test('CSV quoting, blank records, TSV base64 and leading zeros', async () => {
  const r = await execute('extract_spreadsheet', {
    csvText: ' code ,name,ok\n007,"a,b",true\n,,',
    outputFormat: 'csv',
  });
  assert.equal(body(r), 'code,name,ok\n007,"a,b",true');
  assert.equal(r.columnTypes.code, 'string');
  const t = await execute('extract_spreadsheet', {
    fileBase64: Buffer.from('a\tb\n1\t2').toString('base64'),
  });
  assert.deepEqual(t.rows, [{ a: '1', b: '2' }]);
});
test('merge, composite dedupe, filter, numeric sort, select and NDJSON', async () => {
  const r = await execute('transform_dedupe_dataset', {
    datasets: [
      [
        { id: ' A', g: 1, n: 2 },
        { id: 'a ', g: 1, n: 7 },
      ],
      'id,g,n\nb,1,10\nc,2,1',
    ],
    dedupeBy: ['id', 'g'],
    filter: { column: 'n', operator: 'gt', value: 1 },
    sortBy: { column: 'n', direction: 'desc' },
    selectColumns: ['n'],
    outputFormat: 'ndjson',
  });
  assert.equal(r.inputRowCount, 4);
  assert.equal(r.duplicatesRemoved, 1);
  assert.equal(body(r), '{"n":"10"}\n{"n":2}');
});
test('inner and left join, CSV and Markdown', async () => {
  const datasets = [
    [{ id: 'A' }, { id: 'B' }],
    [
      { key: 'a', v: 'x|y' },
      { key: 'A', v: 'z' },
    ],
  ];
  const joinOn = { leftKey: 'id', rightKey: 'key' };
  const inner = await execute('transform_dedupe_dataset', { datasets, joinOn, outputFormat: 'csv' });
  assert.equal(body(inner), 'id,key,v\nA,a,x|y\nA,A,z');
  const left = await execute('transform_dedupe_dataset', {
    datasets,
    joinOn: { ...joinOn, joinType: 'left' },
    outputFormat: 'markdown',
  });
  assert.equal(left.outputRowCount, 3);
  assert.equal(left.previewRows[2].v, null);
  assert.ok(body(left).includes('x\\|y'));
});
test('RSS filters, newest first, link and GUID deduplication, HTML removal', async () => {
  const item = (title: string, id: string, link: string, day: string) =>
    '<item><title>' +
    title +
    '</title><link>' +
    link +
    '</link><guid>' +
    id +
    '</guid><pubDate>' +
    day +
    '</pubDate><description><![CDATA[<p>Clean <b>text</b></p>]]></description></item>';
  const xmlContent =
    '<rss version="2.0"><channel>' +
    item('News old', '1', 'a', '2020-01-01') +
    item('News second', '2', 'b', '2025-01-01') +
    item('News first', '3', 'c', '2025-02-01') +
    item('News duplicate', '3', 'd', '2025-01-01') +
    item('News duplicate', '4', 'b', '2025-01-01') +
    item('Other', '5', 'e', '2025-02-01') +
    '</channel></rss>';
  const r = await execute('fetch_rss_atom', {
    xmlContent,
    keywords: ['news'],
    sinceIsoDate: '2024-01-01',
    includeMarkdown: true,
  });
  assert.deepEqual(
    r.items.map((i) => i.title),
    ['News first', 'News second'],
  );
  assert.equal(r.items[0].summary, 'Clean text');
  assert.match(r.markdown!, /News first/);
});
test('Atom alternate link and JSON Feed 1.1', async () => {
  const a = await execute('fetch_rss_atom', {
    xmlContent:
      '<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>T</title><link rel="self" href="x"/><link href="y"/><updated>2025-01-01T00:00:00Z</updated></entry></feed>',
  });
  assert.equal(a.items[0].link, 'y');
  const j = await execute('fetch_rss_atom', {
    xmlContent: JSON.stringify({
      version: 'https://jsonfeed.org/version/1.1',
      items: [{ id: '7', content_html: '<b>Data</b>' }],
    }),
  });
  assert.equal(j.items[0].summary, 'Data');
});
const set =
  '<urlset>' +
  ['docs/a', 'docs/b', 'docs/c', 'other']
    .map(
      (p, i) =>
        '<url><loc>https://example.org/' + p + '</loc><lastmod>2025-01-0' + (i + 1) + '</lastmod></url>',
    )
    .join('') +
  '</urlset>';
test('sitemap include, exclude, date and unsafe XML or regex rejection', async () => {
  const r = await execute('extract_sitemap_urls', {
    xmlContent: set,
    includePattern: '/docs/',
    excludePattern: 'c$',
    lastmodAfter: '2025-01-01',
  });
  assert.equal(r.totalDiscovered, 4);
  assert.deepEqual(
    r.urls.map((u) => u.loc),
    ['https://example.org/docs/b'],
  );
  for (const input of [
    { includePattern: '(' },
    { excludePattern: 'x'.repeat(201) },
    { xmlContent: '<!DOCTYPE x>' + set },
  ])
    await assert.rejects(execute('extract_sitemap_urls', { xmlContent: set, ...input }));
});
test('robots discovery, recursive index cycles, limits and offline indexes', async () => {
  const index = '<sitemapindex><sitemap><loc>https://example.org/sub.xml</loc></sitemap></sitemapindex>';
  const read = async (url: string) =>
    url.endsWith('robots.txt')
      ? 'Sitemap: https://example.org/i.xml'
      : url.endsWith('i.xml')
        ? index
        : url.endsWith('sub.xml')
          ? index
          : set;
  const r = await sitemap(
    schemas.extract_sitemap_urls.parse({ sitemapUrl: 'https://example.org', maxUrls: 1 }),
    read,
  );
  assert.equal(r.result.sitemapsProcessed, 3);
  assert.equal(r.count, 1);
  const offline = await sitemap(schemas.extract_sitemap_urls.parse({ xmlContent: index }), async () =>
    assert.fail(),
  );
  assert.deepEqual(offline.result.sitemapLinks, ['https://example.org/sub.xml']);
});

test('empty results and all six dataset predicates', async () => {
  const datasets = [[{ v: 'Alpha' }, { v: 'beta' }, { v: '' }]];
  for (const [operator, value, count] of [
    ['eq', 'alpha', 1],
    ['neq', 'Alpha', 2],
    ['contains', 'et', 1],
    ['nonEmpty', undefined, 2],
    ['gt', 'a', 2],
    ['lt', 'b', 1],
    ['eq', 'no match', 0],
  ]) {
    const r = await execute('transform_dedupe_dataset', {
      datasets,
      filter: { column: 'v', operator, value },
    });
    assert.equal(r.outputRowCount, count);
  }
});
