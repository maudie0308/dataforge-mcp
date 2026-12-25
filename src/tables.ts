import { parse } from 'csv-parse/sync';
import { InputError, maxBytes, type Args } from './schemas.js';
import { output } from './artifact.js';
export type Row = Record<string, unknown>;
export function cell(r: Row, k: string) {
  return Object.hasOwn(r, k) ? r[k] : null;
}
export function str(v: unknown): string {
  return v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
}
const norm = (v: unknown) => str(v).trim().toLowerCase();
export const columnsOf = (rows: Row[]) => [...new Set(rows.flatMap(Object.keys))];
export function matrix(lines: unknown[][]) {
  const clean = lines.filter((line) => line.some((v) => norm(v)));
  const header = clean.shift() ?? [];
  const used = new Set<string>(),
    suffixes = new Map<string, number>();
  const columns = Array.from(
    { length: clean.reduce((n, line) => Math.max(n, line.length), header.length) },
    (_, i) => {
      const name = str(header[i]).trim() || 'column_' + (i + 1);
      let key = name,
        n = suffixes.get(name) ?? 2;
      while (used.has(key)) key = name + '_' + n++;
      suffixes.set(name, n);
      used.add(key);
      return key;
    },
  );
  if (clean.length * Buffer.byteLength(JSON.stringify(columns)) > 32 * 1024 * 1024)
    throw new InputError('Expanded headers too large');
  if (clean.length > 50000 || columns.length * Math.max(1, clean.length) > 2000000)
    throw new InputError('Table too large');
  return {
    columns,
    rows: clean.map((line) => Object.fromEntries(columns.map((k, i) => [k, line[i] ?? null]))),
  };
}
export function csv(s: string) {
  if (Buffer.byteLength(s) > maxBytes || s.includes('\0'))
    throw new InputError('Invalid table or exceeds 10 MB');
  const delimiter = s.split(/\r?\n/, 1)[0].includes('\t') ? '\t' : ',';
  let lines: unknown[][];
  try {
    lines = parse(s, {
      delimiter,
      bom: true,
      skip_empty_lines: true,
      relax_column_count: true,
      to: 50002,
    });
  } catch {
    throw new InputError('Invalid CSV/TSV');
  }
  if (lines.length > 50001) throw new InputError('Too many rows');
  return matrix(lines);
}
function quote(v: string) {
  return /[",\r\n]/.test(v) ? '"' + v.replaceAll('"', '""') + '"' : v;
}
export function render(rows: Row[], format: string, columns = columnsOf(rows)) {
  if (format === 'json') return JSON.stringify(rows);
  if (format === 'ndjson') return rows.map((r) => JSON.stringify(r)).join('\n');
  if (rows.length * columns.length > 2000000) throw new InputError('Too many output cells');
  const md = format === 'markdown';
  const line = (values: string[]) =>
    md
      ? '| ' +
        values
          .map((v) => v.replaceAll('\\', '\\\\').replaceAll('|', '\\|').replace(/\r?\n/g, '<br>'))
          .join(' | ') +
        ' |'
      : values.map(quote).join(',');
  return [
    line(columns),
    ...(md ? [line(columns.map(() => '---'))] : []),
    ...rows.map((r) => line(columns.map((k) => str(cell(r, k))))),
  ].join('\n');
}
type Options = Args<'transform_dedupe_dataset'>;
function join(left: Row[], right: Row[], spec: NonNullable<Options['joinOn']>) {
  const index = new Map<string, Row[]>();
  for (const r of right) {
    const key = norm(cell(r, spec.rightKey));
    if (!key) continue;
    if (!index.has(key)) index.set(key, []);
    index.get(key)!.push(r);
  }
  const used = new Set(columnsOf(left));
  const fields = columnsOf(right)
    .filter((k) => k !== spec.leftKey || k !== spec.rightKey)
    .map((k) => {
      let name = k;
      while (used.has(name)) name = 'right_' + name;
      used.add(name);
      return [k, name];
    });
  const out: Row[] = [];
  let size = 0;
  for (const l of left) {
    const matches = index.get(norm(cell(l, spec.leftKey))) ?? (spec.joinType === 'left' ? [{}] : []);
    for (const r of matches) {
      if (out.length >= 50000 || (out.length + 1) * used.size > 2000000)
        throw new InputError('Join too large');
      const row = { ...l, ...Object.fromEntries(fields.map(([k, n]) => [n, cell(r, k)])) };
      size += Buffer.byteLength(JSON.stringify(row));
      if (size > 32 * 1024 * 1024) throw new InputError('Join exceeds 32 MB');
      out.push(row);
    }
  }
  return out;
}
function compare(x: unknown, y: unknown) {
  const a = norm(x),
    b = norm(y);
  if (a && b && Number.isFinite(+a) && Number.isFinite(+b)) return +a - +b;
  return a < b ? -1 : a > b ? 1 : 0;
}
export function transform(a: Options) {
  const sets: Row[][] = a.datasets.map((d) => (typeof d === 'string' ? csv(d).rows : d));
  const inputRowCount = sets.reduce((n, d) => n + d.length, 0);
  if (a.joinOn && sets.length !== 2) throw new InputError('Join requires two datasets');
  let rows = a.joinOn ? join(sets[0], sets[1], a.joinOn) : sets.flat();
  const before = rows.length;
  if (a.dedupeBy) {
    const keys = [a.dedupeBy].flat(),
      seen = new Set<string>();
    rows = rows.filter((r) => {
      const parts = keys.map((k) => norm(cell(r, k)));
      if (parts.every((p) => !p)) return true;
      const key = JSON.stringify(parts);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
  const duplicatesRemoved = before - rows.length;
  const { filter: f, sortBy: s, selectColumns } = a;
  if (f) {
    if (f.operator !== 'nonEmpty' && f.value === undefined) throw new InputError('Filter needs a value');
    rows = rows.filter((r) => {
      const v = cell(r, f.column);
      switch (f.operator) {
        case 'eq':
          return norm(v) === norm(f.value);
        case 'neq':
          return norm(v) !== norm(f.value);
        case 'contains':
          return norm(v).includes(norm(f.value));
        case 'nonEmpty':
          return !!norm(v);
        case 'gt':
          return !!norm(v) && compare(v, f.value) > 0;
        case 'lt':
          return !!norm(v) && compare(v, f.value) < 0;
      }
    });
  }
  if (s)
    rows.sort(
      (x, y) => compare(cell(x, s.column), cell(y, s.column)) * (s.direction === 'asc' ? 1 : -1),
    );
  const columns = selectColumns ? [...new Set(selectColumns)] : columnsOf(rows);
  if (selectColumns) {
    if (
      columns.length * rows.length > 2000000 ||
      rows.length * Buffer.byteLength(JSON.stringify(columns)) > 32 * 1024 * 1024
    )
      throw new InputError('Selection too large');
    rows = rows.map((r) => Object.fromEntries(columns.map((k) => [k, cell(r, k)])));
  }
  return output(
    {
      inputRowCount,
      outputRowCount: rows.length,
      duplicatesRemoved,
      columns,
      previewRows: rows.slice(0, a.previewRows ?? 10),
    },
    rows.length,
    a.outputFormat,
    render(rows, a.outputFormat, columns),
  );
}
