import { z } from 'zod';
export const maxBytes = 10 * 1024 * 1024;
export class InputError extends Error {}
const text = z.string().min(1),
  url = text.max(8192),
  limit = (n: number) => z.number().int().positive().max(n);
const date = z.union([z.iso.date(), z.iso.datetime({ offset: true })]);
const column = text.trim().min(1);
const row = z.record(z.string(), z.json());
const preview = limit(500).optional();
export const schemas = {
  extract_pdf_text: z.strictObject({
    pdfBase64: text.optional(),
    pdfUrl: url.optional(),
    pageRange: text.max(200).optional(),
    outputFormat: z.enum(['markdown', 'text', 'json']).default('markdown'),
    maxChars: limit(2000000).default(200000),
  }),
  extract_spreadsheet: z.strictObject({
    fileBase64: text.optional(),
    fileUrl: url.optional(),
    csvText: text.optional(),
    sheetName: text.optional(),
    allSheets: z.boolean().default(false),
    markdownRows: z.number().int().min(0).max(500).default(0),
    outputFormat: z.enum(['json', 'csv']).default('json'),
  }),
  transform_dedupe_dataset: z.strictObject({
    datasets: z
      .array(z.union([z.array(row).max(50000), text]))
      .min(1)
      .max(2),
    dedupeBy: z.union([column, z.array(column).nonempty()]).optional(),
    joinOn: z
      .strictObject({
        leftKey: column,
        rightKey: column,
        joinType: z.enum(['inner', 'left']).default('inner'),
      })
      .optional(),
    filter: z
      .strictObject({
        column,
        operator: z.enum(['eq', 'neq', 'contains', 'gt', 'lt', 'nonEmpty']),
        value: z.union([z.string(), z.number(), z.boolean(), z.null()]).optional(),
      })
      .optional(),
    sortBy: z.strictObject({ column, direction: z.enum(['asc', 'desc']).default('asc') }).optional(),
    selectColumns: z.array(column).nonempty().optional(),
    previewRows: preview,
    outputFormat: z.enum(['json', 'csv', 'ndjson', 'markdown']).default('json'),
  }),
  fetch_rss_atom: z.strictObject({
    feedUrls: z.array(url).min(1).max(10).optional(),
    xmlContent: text.optional(),
    keywords: z.array(column).optional(),
    sinceIsoDate: date.optional(),
    maxItems: limit(500).default(50),
    includeMarkdown: z.boolean().default(false),
  }),
  extract_sitemap_urls: z.strictObject({
    sitemapUrl: url.optional(),
    xmlContent: text.optional(),
    includePattern: text.max(200).optional(),
    excludePattern: text.max(200).optional(),
    lastmodAfter: date.optional(),
    maxUrls: limit(20000).default(1000),
    maxDepth: z.number().int().min(0).max(2).default(2),
    maxSitemaps: limit(15).default(15),
  }),
};
export type Action = keyof typeof schemas;
export type Args<A extends Action> = z.infer<(typeof schemas)[A]>;
export const actions = Object.keys(schemas) as Action[];
export const descriptions: Record<Action, string> = {
  extract_pdf_text:
    'Extract PDF pages and metadata from pdfBase64 or pdfUrl, optionally selecting a page range.',
  extract_spreadsheet:
    'Read XLSX, CSV or TSV from fileBase64, fileUrl or csvText and infer column types.',
  transform_dedupe_dataset: 'Merge or join JSON rows or CSV, deduplicate, filter, sort and export.',
  fetch_rss_atom:
    'Read feedUrls or inline xmlContent (RSS, Atom or JSON Feed) and return recent unique items.',
  extract_sitemap_urls:
    'Discover and filter sitemap URLs from a site root, direct sitemapUrl or inline xmlContent.',
};
export function one(...values: unknown[]) {
  if (values.filter((v) => v !== undefined).length !== 1)
    throw new InputError('Provide exactly one input source');
}
