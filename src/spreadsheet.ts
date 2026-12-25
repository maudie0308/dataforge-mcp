import ExcelJS from 'exceljs';
import yauzl from 'yauzl';
import { output } from './artifact.js';
import { one, InputError, type Args } from './schemas.js';
import { bounded, decode, fetchBytes } from './source.js';
import { cell, csv, matrix, render, str, columnsOf, type Row } from './tables.js';

// Reject oversized archives before ExcelJS expands the workbook in memory.
function checkArchive(data: Buffer) {
  return new Promise<void>((resolve, reject) => {
    yauzl.fromBuffer(data, { lazyEntries: true }, (error, zip) => {
      if (error) return reject(error);
      let size = 0;
      zip
        .on('error', reject)
        .on('end', resolve)
        .on('entry', (entry: yauzl.Entry) => {
          size += entry.uncompressedSize;
          if (zip.entryCount > 5000 || size > 40 * 1024 * 1024) {
            zip.close();
            reject(new InputError('Workbook archive too large'));
          } else zip.readEntry();
        });
      zip.readEntry();
    });
  });
}
function value(v: ExcelJS.CellValue): unknown {
  if (v instanceof Date) return v.toISOString();
  if (v && typeof v === 'object') {
    if ('richText' in v) return v.richText.map((t) => t.text).join('');
    if ('text' in v) return v.text;
    if ('result' in v) return value(v.result);
    return null;
  }
  return typeof v === 'string' ? v.trim() : v;
}
function kind(v: unknown) {
  const s = str(v).trim();
  if (/^(true|false)$/i.test(s)) return 'boolean';
  if (/^[+-]?(?:0|[1-9]\d*)(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(s) && Number.isFinite(+s)) return 'number';
  if (/^\d{4}-\d\d-\d\d(?:T.*)?$/.test(s) && Number.isFinite(Date.parse(s))) return 'date';
  return 'string';
}
export async function spreadsheet(a: Args<'extract_spreadsheet'>) {
  one(a.fileBase64, a.fileUrl, a.csvText);
  if (a.sheetName && a.allSheets) throw new InputError('Choose sheetName or allSheets');
  const data = a.csvText
    ? bounded(Buffer.from(a.csvText))
    : a.fileBase64
      ? decode(a.fileBase64)
      : await fetchBytes(a.fileUrl!);
  const sheets: { sheetName: string; columns: string[]; rows: Row[] }[] = [];
  if (data.length >= 4 && data.readUInt32BE(0) === 0x504b0304) {
    const book = new ExcelJS.Workbook();
    try {
      await checkArchive(data);
      await book.xlsx.load(new Uint8Array(data).buffer);
    } catch {
      throw new InputError('Invalid or oversized XLSX workbook');
    }
    const chosen = a.allSheets
      ? book.worksheets
      : [a.sheetName ? book.getWorksheet(a.sheetName) : book.worksheets[0]];
    if (chosen.length > 20) throw new InputError('Maximum 20 sheets');
    let cells = 0,
      records = 0;
    for (const sheet of chosen) {
      if (!sheet) throw new InputError('Sheet not found');
      const lines: unknown[][] = [];
      sheet.eachRow((row) => {
        cells += row.cellCount;
        if (cells > 2000000 || ++records > 50000 + chosen.length)
          throw new InputError('Workbook exceeds row or cell limits');
        const line: unknown[] = [];
        row.eachCell((c, i) => {
          line[i - 1] = value(c.value);
        });
        lines.push(line);
      });
      sheets.push({ sheetName: sheet.name, ...matrix(lines) });
    }
  } else sheets.push({ sheetName: 'Sheet1', ...csv(data.toString('utf8')) });
  const names = new Set(sheets.flatMap((s) => s.columns));
  let tag = '_sheet';
  while (names.has(tag)) tag = '_' + tag;
  const rows: Row[] = sheets.flatMap((s) =>
    sheets.length > 1 ? s.rows.map((r) => ({ [tag]: s.sheetName, ...r })) : s.rows,
  );
  if (rows.length > 50000) throw new InputError('Maximum 50000 rows');
  const columns = rows.length ? columnsOf(rows) : [...names];
  if (rows.length * columns.length > 2000000) throw new InputError('Too many cells');
  const columnTypes = Object.fromEntries(
    columns.map((k) => {
      const kinds = new Set(
        rows
          .map((r) => cell(r, k))
          .filter((v) => str(v).trim())
          .map(kind),
      );
      return [k, kinds.size === 1 ? [...kinds][0] : 'string'];
    }),
  );
  const result = {
    rows,
    rowCount: rows.length,
    columns,
    columnTypes,
    sheets: sheets.map((s) => ({ sheetName: s.sheetName, rowCount: s.rows.length, columns: s.columns })),
    ...(a.markdownRows
      ? { markdownTable: render(rows.slice(0, a.markdownRows), 'markdown', columns) }
      : {}),
  };
  return output(result, rows.length, a.outputFormat, render(rows, a.outputFormat, columns));
}
