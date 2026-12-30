// Table tools of the Data page: column filters, profiling, cleaning, de-duplication, find & replace, pasting.
import { foldLetters } from './persianLetters';
import { coerce, displayCell } from './typeDetect';
import type { Cell, ColType, Column, Table } from './types';

// ------------------------------------------------------------------ filters
export type FilterOp = 'contains' | 'notContains' | 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'empty' | 'notEmpty' | 'startsWith' | 'endsWith';
export const FILTER_OPS: FilterOp[] = ['contains', 'notContains', 'eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'startsWith', 'endsWith', 'empty', 'notEmpty'];
export interface ColFilter { col: number; op: FilterOp; value: string }

export function cellMatches(v: Cell, type: ColType, f: ColFilter): boolean {
  if (f.op === 'empty') return v === null || v === '';
  if (f.op === 'notEmpty') return v !== null && v !== '';
  if (v === null) return f.op === 'neq' || f.op === 'notContains';
  const shown = foldLetters(displayCell(v, type));
  const q = foldLetters(f.value.trim());
  const numeric = typeof v === 'number' && q !== '' && !Number.isNaN(Number(q));
  switch (f.op) {
    case 'contains': return shown.includes(q);
    case 'notContains': return !shown.includes(q);
    case 'startsWith': return shown.startsWith(q);
    case 'endsWith': return shown.endsWith(q);
    case 'eq': return numeric ? v === Number(q) : shown === q || foldLetters(String(v)) === q;
    case 'neq': return numeric ? v !== Number(q) : !(shown === q || foldLetters(String(v)) === q);
    case 'gt': case 'gte': case 'lt': case 'lte': {
      const a = numeric ? (v as number) : String(v).toLowerCase();
      const b = numeric ? Number(q) : q;
      return f.op === 'gt' ? a > b : f.op === 'gte' ? a >= b : f.op === 'lt' ? a < b : a <= b;
    }
  }
}

export function rowMatches(row: Cell[], columns: Column[], filters: ColFilter[]): boolean {
  return filters.every((f) => cellMatches(row[f.col], columns[f.col]?.type ?? 'text', f));
}

// ------------------------------------------------------------------ profile
export interface ColumnProfile {
  count: number;
  nulls: number;
  distinct: number;
  unique: boolean;
  min?: number | string;
  max?: number | string;
  mean?: number;
  median?: number;
  sum?: number;
  top: { value: string; n: number }[];
  /** 10 buckets for numeric columns */
  bins?: { from: number; to: number; n: number }[];
  /** text columns: shortest/longest */
  minLen?: number;
  maxLen?: number;
  /** cells with spaces around them */
  untrimmed: number;
}

export function profileColumn(table: Table, col: number): ColumnProfile {
  const type = table.columns[col].type;
  const vals: Cell[] = table.rows.map((r) => r[col]);
  const nonNull = vals.filter((v) => v !== null && v !== '');
  const freq = new Map<string, number>();
  for (const v of nonNull) { const k = displayCell(v, type); freq.set(k, (freq.get(k) ?? 0) + 1); }
  const top = [...freq.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 8).map(([value, n]) => ({ value, n }));
  const p: ColumnProfile = { count: vals.length, nulls: vals.length - nonNull.length, distinct: freq.size, unique: nonNull.length > 0 && freq.size === nonNull.length, top, untrimmed: 0 };
  const nums = nonNull.filter((v): v is number => typeof v === 'number').sort((a, b) => a - b);
  if (nums.length > 0 && nums.length === nonNull.length) {
    p.min = nums[0]; p.max = nums[nums.length - 1];
    p.sum = nums.reduce((s, x) => s + x, 0); p.mean = p.sum / nums.length;
    const m = nums.length >> 1;
    p.median = nums.length % 2 ? nums[m] : (nums[m - 1] + nums[m]) / 2;
    const lo = nums[0], hi = nums[nums.length - 1], step = (hi - lo) / 10 || 1;
    p.bins = Array.from({ length: 10 }, (_, i) => ({ from: lo + i * step, to: lo + (i + 1) * step, n: 0 }));
    for (const x of nums) p.bins[Math.min(9, Math.floor((x - lo) / step))].n++;
  } else if (nonNull.length > 0) {
    const strs = nonNull.map((v) => displayCell(v, type)).sort((a, b) => a.localeCompare(b));
    p.min = strs[0]; p.max = strs[strs.length - 1];
    p.minLen = Math.min(...strs.map((s) => s.length)); p.maxLen = Math.max(...strs.map((s) => s.length));
  }
  p.untrimmed = nonNull.filter((v) => typeof v === 'string' && v !== v.trim()).length;
  return p;
}

// ------------------------------------------------------------------ cleaning
export type CleanOp = 'trim' | 'upper' | 'lower' | 'title' | 'collapse' | 'digitsFa' | 'digitsEn' | 'fillDown' | 'nullToEmpty';
export const CLEAN_OPS: CleanOp[] = ['trim', 'collapse', 'upper', 'lower', 'title', 'digitsEn', 'digitsFa', 'fillDown'];
const FA = '۰۱۲۳۴۵۶۷۸۹', AR = '٠١٢٣٤٥٦٧٨٩';
const toEn = (s: string) => s.replace(/[۰-۹]/g, (c) => String(FA.indexOf(c))).replace(/[٠-٩]/g, (c) => String(AR.indexOf(c)));
const toFa = (s: string) => s.replace(/[0-9]/g, (c) => FA[+c]);

/** Applies a cleaning operation to one column; returns the new rows and how many cells changed. */
export function cleanColumn(table: Table, col: number, op: CleanOp): { rows: Cell[][]; changed: number } {
  let changed = 0;
  let last: Cell = null;
  const type = table.columns[col].type;
  const rows = table.rows.map((r) => {
    const v = r[col];
    let out: Cell = v;
    if (op === 'fillDown') {
      if (v === null || v === '') out = last; else last = v;
    } else if (typeof v === 'string') {
      const f = (s: string) => s;
      let s = f(v);
      if (op === 'trim') s = s.trim();
      else if (op === 'collapse') s = s.replace(/\s+/g, ' ').trim();
      else if (op === 'upper') s = s.toUpperCase();
      else if (op === 'lower') s = s.toLowerCase();
      else if (op === 'title') s = s.toLowerCase().replace(/(^|[\s\-_/])(\p{L})/gu, (_m, a: string, b: string) => a + b.toUpperCase());
      else if (op === 'digitsEn') s = toEn(s);
      else if (op === 'digitsFa') s = toFa(s);
      if (s !== v) { const c = type === 'text' ? s : coerce(s, type); out = c === undefined ? v : c; }
    }
    if (out === v) return r;
    changed++;
    const copy = r.slice();
    copy[col] = out;
    return copy;
  });
  return { rows, changed };
}

// ------------------------------------------------------------------ structure
export function renameColumnIn(table: Table, col: number, name: string): Table | null {
  const n = name.trim();
  if (!n || table.columns.some((c, i) => i !== col && c.name.toLowerCase() === n.toLowerCase())) return null;
  const old = table.columns[col].name;
  const out: Table = { ...table, columns: table.columns.map((c, i) => (i === col ? { ...c, name: n } : c)) };
  // colour rules and scales keep pointing at the renamed column
  if (table.cf) out.cf = { rules: table.cf.rules.map((r) => (r.col === old ? { ...r, col: n } : r)), scales: table.cf.scales.map((x) => (x.col === old ? { ...x, col: n } : x)) };
  return out;
}

export function deleteColumnIn(table: Table, col: number): Table | null {
  if (table.columns.length <= 1) return null;
  const gone = table.columns[col].name;
  const out: Table = { ...table, columns: table.columns.filter((_, i) => i !== col), rows: table.rows.map((r) => r.filter((_, i) => i !== col)) };
  if (table.cf) {
    const cf = { rules: table.cf.rules.filter((r) => r.col !== gone), scales: table.cf.scales.filter((x) => x.col !== gone) };
    if (cf.rules.length || cf.scales.length) out.cf = cf; else delete out.cf;
  }
  return out;
}

export function moveColumnIn(table: Table, col: number, to: number): Table {
  if (to < 0 || to >= table.columns.length || to === col) return table;
  const mv = <T,>(a: T[]) => { const b = a.slice(); const [x] = b.splice(col, 1); b.splice(to, 0, x); return b; };
  return { ...table, columns: mv(table.columns), rows: table.rows.map(mv) };
}

export function duplicateColumnIn(table: Table, col: number): Table {
  let name = `${table.columns[col].name}_copy`;
  let i = 2;
  while (table.columns.some((c) => c.name.toLowerCase() === name.toLowerCase())) name = `${table.columns[col].name}_copy${i++}`;
  return { ...table, columns: [...table.columns, { ...table.columns[col], name }], rows: table.rows.map((r) => [...r, r[col]]) };
}

/** Removes repeated rows (all columns, or only `cols`); the first of each group stays. */
export function dedupeRows(table: Table, cols?: number[]): { rows: Cell[][]; removed: number } {
  const use = cols && cols.length ? cols : table.columns.map((_, i) => i);
  const seen = new Set<string>();
  const rows: Cell[][] = [];
  for (const r of table.rows) {
    const k = JSON.stringify(use.map((c) => r[c]));
    if (seen.has(k)) continue;
    seen.add(k);
    rows.push(r);
  }
  return { rows, removed: table.rows.length - rows.length };
}

// ------------------------------------------------------------------ find & replace
export interface FindOpts { find: string; replace: string; col?: number; matchCase?: boolean; whole?: boolean }
/** Replaces text in text-like cells (and numbers re-typed to the column type). Returns the new rows and the number of cells changed. */
export function replaceIn(table: Table, o: FindOpts): { rows: Cell[][]; changed: number } {
  let changed = 0;
  if (!o.find) return { rows: table.rows, changed };
  const esc = o.find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(o.whole ? `^${esc}$` : esc, o.matchCase ? 'g' : 'gi');
  const rows = table.rows.map((r) => {
    let copy: Cell[] | null = null;
    r.forEach((v, c) => {
      if (o.col !== undefined && o.col !== c) return;
      if (v === null) return;
      const type = table.columns[c].type;
      if (type === 'image' || type === 'file') return;
      const shown = displayCell(v, type);
      re.lastIndex = 0;
      if (!re.test(shown)) return;
      re.lastIndex = 0;
      const next = shown.replace(re, () => o.replace);
      const val = coerce(next, type);
      if (val === undefined || val === v) return;
      copy ??= r.slice();
      copy[c] = val;
      changed++;
    });
    return copy ?? r;
  });
  return { rows, changed };
}

export function countMatches(table: Table, o: FindOpts): number {
  return replaceIn(table, { ...o, replace: o.replace }).changed + (o.find && o.find === o.replace ? table.rows.reduce((n, r) => n + r.filter((v, c) => (o.col === undefined || o.col === c) && v !== null && displayCell(v, table.columns[c].type).toLowerCase().includes(o.find.toLowerCase())).length, 0) : 0);
}

// ------------------------------------------------------------------ clipboard
/** Splits pasted spreadsheet text (tab separated, quoted cells allowed) into rows of strings. */
export function parseTsv(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [], cell = '', q = false;
  const t = text.replace(/\r\n?/g, '\n');
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) {
      if (ch === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch;
    } else if (ch === '"' && cell === '') q = true;
    else if (ch === '\t') { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); out.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); out.push(row); }
  while (out.length && out[out.length - 1].every((c) => c === '')) out.pop();
  return out;
}

/** Appends pasted rows to a table, converting each cell to its column type; cells that do not fit stay empty. */
export function appendPasted(table: Table, grid: string[][]): { rows: Cell[][]; added: number; bad: number } {
  let bad = 0;
  const add = grid.map((g) => table.columns.map((c, i) => {
    const raw = g[i];
    if (raw === undefined || raw.trim() === '') return null;
    const v = coerce(raw, c.type);
    if (v === undefined) { bad++; return null; }
    return v;
  }));
  return { rows: [...table.rows, ...add], added: add.length, bad };
}
