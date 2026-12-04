// Stack several tables (e.g. one Excel file per month) under each other into one table, matching columns by header.
import type { Cell, ColType, Table } from './types';

export interface CombineSource { label: string; table: Table }
export interface CombineOptions {
  name: string;
  /** union: every column that appears in any file; common: only columns present in every file */
  mode: 'union' | 'common';
  /** name of an extra first column that holds the file (and sheet) label; empty = none */
  sourceColumn?: string;
}
export interface CombineReport {
  perFile: { label: string; rows: number; matched: number; missing: string[]; extra: string[] }[];
  columns: { name: string; files: number }[];
}

/** Header key: ignores case, outer/inner spaces, Arabic vs Persian yeh/kaf and zero-width characters. */
export function headerKey(s: string): string {
  return s
    .replace(/[‌‍‎‏]/g, '')
    .replace(/ي/g, 'ی').replace(/ك/g, 'ک')
    .replace(/\s+/g, ' ').trim().toLowerCase();
}

function unifyType(types: Set<ColType>): ColType {
  if (types.size === 1) return [...types][0];
  const t = [...types];
  if (t.every((x) => x === 'integer' || x === 'real')) return 'real';
  return 'text';
}

const asText = (v: Cell): Cell => (v === null || v === undefined ? null : typeof v === 'string' ? v : String(v));

export function combineTables(sources: CombineSource[], opts: CombineOptions): { table: Table; report: CombineReport } {
  const order: string[] = [];
  const canon = new Map<string, { name: string; types: Set<ColType>; files: number }>();
  for (const src of sources) {
    const seen = new Set<string>();
    for (const c of src.table.columns) {
      const k = headerKey(c.name);
      if (!k || seen.has(k)) continue;
      seen.add(k);
      let e = canon.get(k);
      if (!e) { e = { name: c.name.trim(), types: new Set(), files: 0 }; canon.set(k, e); order.push(k); }
      e.types.add(c.type);
      e.files++;
    }
  }
  const keys = opts.mode === 'common' ? order.filter((k) => canon.get(k)!.files === sources.length) : order;
  const types = keys.map((k) => unifyType(canon.get(k)!.types));
  const src = opts.sourceColumn?.trim();
  const columns = [...(src ? [{ name: src, type: 'text' as ColType }] : []), ...keys.map((k, i) => ({ name: canon.get(k)!.name, type: types[i] }))];

  const rows: Cell[][] = [];
  const perFile: CombineReport['perFile'] = [];
  for (const s of sources) {
    const pos = new Map<string, number>();
    s.table.columns.forEach((c, i) => { const k = headerKey(c.name); if (!pos.has(k)) pos.set(k, i); });
    const idx = keys.map((k) => pos.get(k) ?? -1);
    const srcTypes = s.table.columns.map((c) => c.type);
    for (const r of s.table.rows) {
      const out: Cell[] = idx.map((j, i) => {
        if (j < 0) return null;
        const v = r[j] ?? null;
        if (types[i] === 'text' && srcTypes[j] !== 'text') return asText(v);
        return v;
      });
      rows.push(src ? [s.label, ...out] : out);
    }
    const mine = new Set(s.table.columns.map((c) => headerKey(c.name)));
    perFile.push({
      label: s.label,
      rows: s.table.rows.length,
      matched: keys.filter((k) => mine.has(k)).length,
      missing: keys.filter((k) => !mine.has(k)).map((k) => canon.get(k)!.name),
      extra: opts.mode === 'common' ? order.filter((k) => mine.has(k) && !keys.includes(k)).map((k) => canon.get(k)!.name) : [],
    });
  }
  return { table: { name: opts.name, columns, rows }, report: { perFile, columns: keys.map((k) => ({ name: canon.get(k)!.name, files: canon.get(k)!.files })) } };
}

/** Name filter: plain text = contains; `*` and `?` are wildcards (whole name must match). Case-insensitive; empty matches all. */
export function matchLabel(pattern: string, label: string): boolean {
  const p = headerKey(pattern);
  if (!p) return true;
  const l = headerKey(label);
  if (!/[*?]/.test(p)) return l.includes(p);
  const re = new RegExp('^' + p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$');
  return re.test(l);
}

/** Files of a picked folder that are data files, in natural name order (month 2 before month 10). */
export function folderDataFiles<T extends { name: string }>(files: T[]): T[] {
  return files
    .filter((f) => /\.(xlsx|csv|tsv|txt|dat|xy|xye|chi|jas|asc|prn|json)$/i.test(f.name) && !/\.(dadepira|datadeck)(\.enc)?\.json$/i.test(f.name) && !f.name.startsWith('~$'))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
}
