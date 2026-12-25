import { getDocumentProxy } from 'unpdf';
import { InputError, one, type Args } from './schemas.js';
import { decode, fetchBytes } from './source.js';
import { output } from './artifact.js';

function selected(range: string | undefined, count: number) {
  const pages = new Set<number>();
  for (const part of (range ?? '1-' + count).split(',')) {
    const m = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(part.trim());
    if (!m) throw new InputError('Invalid page range');
    const start = Number(m[1]),
      end = Number(m[2] ?? m[1]);
    if (start < 1 || end < start || end > count) throw new InputError('Page range outside document');
    for (let n = start; n <= end; n++) pages.add(n);
  }
  return [...pages].sort((a, b) => a - b);
}
export async function pdf(a: Args<'extract_pdf_text'>) {
  one(a.pdfBase64, a.pdfUrl);
  const data = a.pdfBase64 ? decode(a.pdfBase64) : await fetchBytes(a.pdfUrl!);
  try {
    const doc = await getDocumentProxy(new Uint8Array(data));
    try {
      const pages: { page: number; text: string }[] = [];
      let charCount = 0,
        wordCount = 0;
      for (const page of selected(a.pageRange, doc.numPages)) {
        const p = await doc.getPage(page);
        const { items } = await p.getTextContent();
        const text = items
          .map((i: { str?: string; hasEOL?: boolean }) =>
            'str' in i ? i.str + (i.hasEOL ? '\n' : '') : '',
          )
          .join('')
          .replace(/[ \t]+/g, ' ')
          .replace(/ *\n */g, '\n')
          .trim()
          .slice(0, a.maxChars - charCount);
        pages.push({ page, text });
        charCount += text.length;
        wordCount += text.match(/\S+/g)?.length ?? 0;
        p.cleanup();
        if (charCount >= a.maxChars) break;
      }
      const markdown = pages.map((p) => '## Page ' + p.page + '\n\n' + p.text).join('\n\n');
      const result = {
        pageCount: doc.numPages,
        extractedPages: pages.length,
        wordCount,
        charCount,
        metadata: (await doc.getMetadata()).info,
        pages,
        markdown,
      };
      return output(
        result,
        wordCount,
        a.outputFormat,
        a.outputFormat === 'json'
          ? JSON.stringify(result)
          : a.outputFormat === 'text'
            ? pages.map((p) => p.text).join('\n\n')
            : markdown,
      );
    } finally {
      await doc.destroy();
    }
  } catch (e) {
    if (e instanceof InputError) throw e;
    throw new InputError('Unable to read PDF');
  }
}
