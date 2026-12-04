// Split one column into several, or merge several into one.
import type { Cell, Column, Table } from './types';
import { coerce, detectType } from './typeDetect';

export interface SplitOptions { mode: 'text' | 'regex'; sep: string; maxParts?: number; trim?: boolean; keepOriginal?: boolean }
export type SplitResult = { table: Table; parts: number } | { error: 'no_separator' | 'bad_regex' | 'nothing' };

const show = (v: Cell) => (v === null || v === undefined ? '' : String(v));

function uniqueName(base: string, used: Set<string>): string {
  let n = base, i = 2;
  while (used.has(n)) n = `${base}_${i++}`;
  used.add(n);
  return n;
}

/** Splits a column at a separator (plain text or regular expression). New columns follow it as `<name>_1…n`, types detected. */
export function splitColumn(table: Table, col: number, o: SplitOptions): SplitResult {
  if (!o.sep) return { error: 'no_separator' };
  let re: RegExp | null = null;
  if (o.mode === 'regex') { try { re = new RegExp(o.sep); } catch { return { error: 'bad_regex' }; } }
  const trim = o.trim !== false;
  const pieces = table.rows.map((r) => {
    const s = show(r[col]);
    if (s === '') return [] as string[];
    let p = re ? s.split(re) : s.split(o.sep);
    if (o.maxParts && o.maxParts > 1 && p.length > o.maxParts) {
      // keep the rest in the last part: re-split by position for plain text; for regex join with the original match is not recoverable, so cut greedily
      if (!re) p = [...p.slice(0, o.maxParts - 1), p.slice(o.maxParts - 1).join(o.sep)];
      else p = p.slice(0, o.maxParts);
    }
    return trim ? p.map((x) => (x ?? '').trim()) : p.map((x) => x ?? '');
  });
  const parts = pieces.reduce((m, p) => Math.max(m, p.length), 0);
  if (parts < 2) return { error: 'nothing' };
  const used = new Set(table.columns.map((c) => c.name));
  const base = table.columns[col].name;
  const types = Array.from({ length: parts }, (_, k) => detectType(pieces.map((p) => p[k] ?? null)));
  const newCols: Column[] = types.map((type, k) => ({ ...table.columns[col], name: uniqueName(`${base}_${k + 1}`, used), type }));
  const keep = o.keepOriginal !== false;
  const at = keep ? col + 1 : col;
  const columns = [...table.columns.slice(0, keep ? col + 1 : col), ...newCols, ...table.columns.slice(col + 1)];
  const rows = table.rows.map((r, i) => {
    const add: Cell[] = types.map((t, k) => { const x = pieces[i][k]; return x === undefined || x === '' ? null : coerce(x, t) ?? null; });
    return [...r.slice(0, at), ...add, ...r.slice(col + 1)];
  });
  return { table: { ...table, columns, rows }, parts };
}

export interface MergeOptions { cols: number[]; sep: string; name: string; skipEmpty?: boolean; keepOriginals?: boolean }
export type MergeResult = { table: Table } | { error: 'few_columns' | 'bad_name' };

/** Joins the chosen columns (in the order given) into a new text column placed after the last of them. */
export function mergeColumns(table: Table, o: MergeOptions): MergeResult {
  const cols = [...new Set(o.cols)].filter((c) => c >= 0 && c < table.columns.length);
  if (cols.length < 2) return { error: 'few_columns' };
  const name = o.name.trim();
  const others = o.keepOriginals === false ? new Set(table.columns.filter((_, i) => !cols.includes(i)).map((c) => c.name)) : new Set(table.columns.map((c) => c.name));
  if (!name || others.has(name)) return { error: 'bad_name' };
  const skip = o.skipEmpty !== false;
  const values = table.rows.map((r) => {
    const p = cols.map((c) => show(r[c]));
    return (skip ? p.filter((x) => x !== '') : p).join(o.sep);
  });
  const type = detectType(values);
  const merged = { ...table.columns[cols[0]], name, type } as Column;
  const last = Math.max(...cols);
  const keep = o.keepOriginals !== false;
  const columns: Column[] = [], rows: Cell[][] = table.rows.map(() => []);
  table.columns.forEach((c, i) => {
    if (keep || !cols.includes(i)) { columns.push(c); table.rows.forEach((r, k) => rows[k].push(r[i])); }
    if (i === last) { columns.push(merged); table.rows.forEach((_, k) => rows[k].push(values[k] === '' ? null : coerce(values[k], type) ?? null)); }
  });
  return { table: { ...table, columns, rows } };
}
