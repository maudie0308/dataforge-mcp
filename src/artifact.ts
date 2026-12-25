import { InputError } from './schemas.js';
const types = {
  json: ['json', 'application/json'],
  csv: ['csv', 'text/csv'],
  markdown: ['md', 'text/markdown'],
  text: ['txt', 'text/plain'],
  ndjson: ['ndjson', 'application/x-ndjson'],
};
export function output<T extends Record<string, unknown>>(
  result: T,
  count: number,
  format: keyof typeof types,
  body: string,
) {
  const [extension, mimeType] = types[format];
  const bytes = Buffer.from(body);
  if (bytes.length > 32 * 1024 * 1024) throw new InputError('Output exceeds 32 MB');
  return { result, count, extension, mimeType, bytes };
}
