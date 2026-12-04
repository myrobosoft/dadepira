// Wide ⇄ long and transpose. Each returns a NEW table; the source stays untouched.
import type { Cell, Column, Table } from './types';
import { coerce, detectType } from './typeDetect';

const empty = (v: Cell) => v === null || v === undefined || v === '';
const txt = (v: Cell) => (v === null || v === undefined ? '' : String(v));

function uniq(names: string[]): string[] {
  const seen = new Set<string>();
  return names.map((n, i) => {
    let b = n.trim() || `column_${i + 1}`, k = b, j = 2;
    while (seen.has(k)) k = `${b}_${j++}`;
    seen.add(k);
    return k;
  });
}
function typed(name: string, values: Cell[]): { col: Column; values: Cell[] } {
  const type = detectType(values.map((v) => (empty(v) ? null : String(v))));
  return { col: { name, type }, values: values.map((v) => (empty(v) ? null : coerce(v, type) ?? null)) };
}

export type ReshapeError = 'no_values' | 'bad_names' | 'few_rows' | 'bad_cols';

/** Wide → long: keeps the id columns, stacks the value columns into (variable, value). */
export function unpivot(table: Table, idCols: number[], valueCols: number[], varName: string, valName: string, dropEmpty = true): { table: Table } | { error: ReshapeError } {
  if (!valueCols.length) return { error: 'no_values' };
  const vn = varName.trim(), wn = valName.trim();
  const idNames = idCols.map((c) => table.columns[c].name);
  if (!vn || !wn || vn === wn || idNames.includes(vn) || idNames.includes(wn)) return { error: 'bad_names' };
  const out: Cell[][] = [];
  for (const r of table.rows) for (const vc of valueCols) {
    if (dropEmpty && empty(r[vc])) continue;
    out.push([...idCols.map((c) => r[c]), table.columns[vc].name, r[vc]]);
  }
  const cols: Column[] = idCols.map((c) => table.columns[c]);
  const vvals = out.map((r) => r[idCols.length]);
  const wvals = out.map((r) => r[idCols.length + 1]);
  // the value column keeps one type: all numeric → number type, otherwise text
  const w = typed(wn, wvals.map((v) => (typeof v === 'string' || typeof v === 'number' ? v : v)));
  const rows = out.map((r, i) => [...r.slice(0, idCols.length), vvals[i], w.values[i]]);
  return { table: { name: `${table.name}_long`, columns: [...cols, { name: vn, type: 'text' }, w.col], rows } };
}

/** Rows ⇄ columns. With `header`, the first column's values name the new columns. */
export function transpose(table: Table, header = true): { table: Table } | { error: ReshapeError } {
  if (table.rows.length < 1) return { error: 'few_rows' };
  const n = table.rows.length;
  const labels = header ? table.rows.map((r) => txt(r[0])) : Array.from({ length: n }, (_, i) => `row_${i + 1}`);
  const names = uniq(labels);
  const first = header ? 1 : 0;
  const cols: Column[] = [];
  const data: Cell[][] = [];
  const label = typed(header ? table.columns[0].name || 'field' : 'field', table.columns.slice(first).map((c) => c.name));
  cols.push({ ...label.col, type: 'text' });
  const fieldVals = table.columns.slice(first).map((c) => c.name);
  for (let i = 0; i < n; i++) {
    const t = typed(names[i], table.columns.slice(first).map((_, k) => table.rows[i][k + first]));
    cols.push(t.col);
    data.push(t.values);
  }
  const rows = fieldVals.map((f, k) => [f, ...data.map((d) => d[k])]);
  return { table: { name: `${table.name}_transposed`, columns: cols, rows } };
}

export type Agg = 'first' | 'sum' | 'mean' | 'count';
/** Long → wide: one row per index value, one column per distinct value of `colCol`. */
export function pivot(table: Table, indexCol: number, colCol: number, valCol: number, agg: Agg = 'first'): { table: Table } | { error: ReshapeError } {
  if (new Set([indexCol, colCol, valCol]).size < 3) return { error: 'bad_cols' };
  const idx = new Map<string, Cell>(), heads = new Map<string, true>();
  const cells = new Map<string, Cell[]>();
  for (const r of table.rows) {
    if (empty(r[colCol])) continue;
    const ik = txt(r[indexCol]), hk = txt(r[colCol]);
    if (!idx.has(ik)) idx.set(ik, r[indexCol]);
    heads.set(hk, true);
    const key = ik + '\u0000' + hk;
    const a = cells.get(key) ?? []; a.push(r[valCol]); cells.set(key, a);
  }
  if (!heads.size) return { error: 'no_values' };
  const hn = [...heads.keys()];
  const names = uniq(hn.map((h) => h));
  if (names.includes(table.columns[indexCol].name)) return { error: 'bad_names' };
  const calc = (a: Cell[] | undefined): Cell => {
    if (!a) return agg === 'count' ? 0 : null;
    const v = a.filter((x) => !empty(x));
    if (agg === 'count') return v.length;
    if (!v.length) return null;
    if (agg === 'first') return v[0];
    const nums = v.filter((x): x is number => typeof x === 'number');
    if (!nums.length) return null;
    const sum = nums.reduce((p, q) => p + q, 0);
    return agg === 'sum' ? sum : sum / nums.length;
  };
  const keys = [...idx.keys()];
  const colsData = hn.map((h) => typed(names[hn.indexOf(h)], keys.map((k) => calc(cells.get(k + '\u0000' + h)))));
  const rows = keys.map((k, i) => [idx.get(k) as Cell, ...colsData.map((c) => c.values[i])]);
  return { table: { name: `${table.name}_wide`, columns: [table.columns[indexCol], ...colsData.map((c) => c.col)], rows } };
}
