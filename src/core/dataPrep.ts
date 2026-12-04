// Missing values and outliers: the two things that most often need a decision before a statistical analysis.
import type { Cell, Table } from './types';

export type ImputeMethod = 'mean' | 'median' | 'mode' | 'constant' | 'previous' | 'next' | 'linear';
export const IMPUTE_METHODS: ImputeMethod[] = ['mean', 'median', 'mode', 'constant', 'previous', 'next', 'linear'];
export const NUMERIC_ONLY: ImputeMethod[] = ['mean', 'median', 'linear'];

const empty = (v: Cell) => v === null || v === undefined || v === '' || (typeof v === 'number' && Number.isNaN(v));

export function missingCount(table: Table, col: number): number {
  return table.rows.filter((r) => empty(r[col])).length;
}

function numsOf(table: Table, col: number): number[] {
  return table.rows.map((r) => r[col]).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
}
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/** Fills the empty cells of one column. Returns the new rows and how many cells were filled. */
export function imputeColumn(table: Table, col: number, method: ImputeMethod, constant?: Cell): { rows: Cell[][]; changed: number } | { error: 'not_numeric' | 'no_values' | 'no_constant' } {
  const type = table.columns[col].type;
  const numeric = type === 'integer' || type === 'real';
  if (NUMERIC_ONLY.includes(method) && !numeric) return { error: 'not_numeric' };
  const vals = table.rows.map((r) => r[col]);
  let fill: Cell = null;
  if (method === 'mean' || method === 'median') {
    const n = numsOf(table, col);
    if (!n.length) return { error: 'no_values' };
    fill = method === 'mean' ? n.reduce((a, b) => a + b, 0) / n.length : median(n);
    if (type === 'integer') fill = Math.round(fill as number);
  } else if (method === 'mode') {
    const f = new Map<string, { v: Cell; n: number }>();
    for (const v of vals) if (!empty(v)) { const k = String(v); const e = f.get(k); if (e) e.n++; else f.set(k, { v, n: 1 }); }
    if (!f.size) return { error: 'no_values' };
    fill = [...f.values()].sort((a, b) => b.n - a.n)[0].v;
  } else if (method === 'constant') {
    if (empty(constant ?? null)) return { error: 'no_constant' };
    fill = constant ?? null;
  }
  const out: Cell[] = vals.slice();
  if (method === 'previous') { let last: Cell = null; for (let i = 0; i < out.length; i++) { if (empty(out[i])) { if (last !== null) out[i] = last; } else last = out[i]; } }
  else if (method === 'next') { let nxt: Cell = null; for (let i = out.length - 1; i >= 0; i--) { if (empty(out[i])) { if (nxt !== null) out[i] = nxt; } else nxt = out[i]; } }
  else if (method === 'linear') {
    const known = out.map((v, i) => (typeof v === 'number' && Number.isFinite(v) ? i : -1)).filter((i) => i >= 0);
    if (known.length < 2) return { error: 'no_values' };
    for (let i = 0; i < out.length; i++) {
      if (!empty(out[i])) continue;
      const a = [...known].reverse().find((k) => k < i), b = known.find((k) => k > i);
      if (a === undefined || b === undefined) continue; // no extrapolation at the ends
      const y = (out[a] as number) + ((out[b] as number) - (out[a] as number)) * (i - a) / (b - a);
      out[i] = type === 'integer' ? Math.round(y) : y;
    }
  } else for (let i = 0; i < out.length; i++) if (empty(out[i])) out[i] = fill;
  let changed = 0;
  const rows = table.rows.map((r, i) => {
    if (!empty(r[col]) || empty(out[i])) return r;
    changed++;
    const c = r.slice(); c[col] = out[i]; return c;
  });
  return { rows, changed };
}

// ------------------------------------------------------------------ outliers
export type OutlierMethod = 'iqr' | 'z';
export type OutlierAction = 'empty' | 'clip' | 'remove';
export interface OutlierInfo { low: number; high: number; indices: number[]; method: OutlierMethod; k: number }

function quantile(sorted: number[], p: number): number {
  const h = (sorted.length - 1) * p, lo = Math.floor(h), hi = Math.ceil(h);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (h - lo);
}

/** Limits beyond which a value counts as an outlier: IQR rule (k × IQR beyond the quartiles, default 1.5) or |z| > k (default 3). */
export function findOutliers(table: Table, col: number, method: OutlierMethod = 'iqr', k = method === 'iqr' ? 1.5 : 3): OutlierInfo | null {
  const n = numsOf(table, col);
  if (n.length < 4) return null;
  let low: number, high: number;
  if (method === 'iqr') {
    const s = [...n].sort((a, b) => a - b), q1 = quantile(s, 0.25), q3 = quantile(s, 0.75), iqr = q3 - q1;
    low = q1 - k * iqr; high = q3 + k * iqr;
  } else {
    const m = n.reduce((a, b) => a + b, 0) / n.length, sd = Math.sqrt(n.reduce((a, b) => a + (b - m) ** 2, 0) / (n.length - 1));
    low = m - k * sd; high = m + k * sd;
  }
  const indices: number[] = [];
  table.rows.forEach((r, i) => { const v = r[col]; if (typeof v === 'number' && Number.isFinite(v) && (v < low || v > high)) indices.push(i); });
  return { low, high, indices, method, k };
}

export function treatOutliers(table: Table, col: number, info: OutlierInfo, action: OutlierAction): { rows: Cell[][]; changed: number } {
  const hit = new Set(info.indices);
  const type = table.columns[col].type;
  let changed = 0;
  const rows: Cell[][] = [];
  table.rows.forEach((r, i) => {
    if (!hit.has(i)) { rows.push(r); return; }
    changed++;
    if (action === 'remove') return;
    const c = r.slice();
    if (action === 'empty') c[col] = null;
    else { const v = r[col] as number; const y = v < info.low ? info.low : info.high; c[col] = type === 'integer' ? Math.round(y) : y; }
    rows.push(c);
  });
  return { rows, changed };
}
