import { Actor } from 'apify';
import type { Action } from './schemas.js';
export const events = {
  extract_pdf_text: 'pdf-extracted',
  extract_spreadsheet: 'spreadsheet-extracted',
  transform_dedupe_dataset: 'dataset-transformed',
  fetch_rss_atom: 'rss-fetched',
  extract_sitemap_urls: 'sitemap-extracted',
} as const;
export async function charge(action: Action, requestId?: string) {
  if (!Actor.isAtHome()) return;
  try {
    await Actor.charge({ eventName: events[action], count: 1, ...(requestId ? { requestId } : {}) });
  } catch {
    console.warn('Apify charge failed for', events[action]);
  }
}
