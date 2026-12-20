import { EMPTY_LABEL, combineW, labelOf, toNumber } from './chartData';
import type { Cell, ChartAgg, QueryResult } from './types';

export const MAX_PIVOT_COLS = 24;

export interface PivotData {
  rows: string[];
  cols: string[];
  /** cells[r][c]; null when no values fall in that cell. */
  cells: (number | null)[][];
  rowTotals: (number | null)[];
  colTotals: (number | null)[];
  grandTotal: number | null;
  /** True when more column values existed than MAX_PIVOT_COLS (the smallest were dropped). */
  colsTruncated: boolean;
}

/**
 * Cross-tab: `rowField` down the side, `colField` across the top (optional), `valueField` combined with `agg`.
 * Totals are computed from the underlying values (so an average total is a true average, not an average of averages).
 */
export function pivotData(
  result: Pick<QueryResult, 'columns'>,
  rows: Cell[][],
  o: { rowField: string; colField?: string; valueField: string; agg: ChartAgg; sort?: 'none' | 'asc' | 'desc'; limit?: number; weightField?: string },
): PivotData {
  const ri = result.columns.indexOf(o.rowField);
  const ci = o.colField ? result.columns.indexOf(o.colField) : -1;
  const vi = result.columns.indexOf(o.valueField);
  const wi = o.weightField ? result.columns.indexOf(o.weightField) : -1;
  const key = (v: Cell | undefined) => labelOf(v);

  const cellVals = new Map<string, number[]>();
  const rowVals = new Map<string, number[]>();
  const colVals = new Map<string, number[]>();
  const all: number[] = [];
  const wCell = new Map<string, number[]>();
  const wRow = new Map<string, number[]>();
  const wCol = new Map<string, number[]>();
  const wAll: number[] = [];
  const rowOrder: string[] = [];
  const colOrder: string[] = [];
  const seenR = new Set<string>();
  const seenC = new Set<string>();

  for (const r of rows) {
    const rk = ri >= 0 ? key(r[ri]) : '';
    const ck = ci >= 0 ? key(r[ci]) : '';
    if (!seenR.has(rk)) (seenR.add(rk), rowOrder.push(rk));
    if (!seenC.has(ck)) (seenC.add(ck), colOrder.push(ck));
    const n = o.agg === 'count' ? 1 : vi >= 0 ? toNumber(r[vi]) : null;
    if (n === null) continue;
    const wv = wi >= 0 ? toNumber(r[wi]) ?? 0 : 1;
    for (const [m, wm, k] of [[cellVals, wCell, rk + '\u0000' + ck], [rowVals, wRow, rk], [colVals, wCol, ck]] as const) {
      const a = m.get(k);
      if (a) { a.push(n); wm.get(k)!.push(wv); }
      else { m.set(k, [n]); wm.set(k, [wv]); }
    }
    all.push(n);
    wAll.push(wv);
  }

  const agg = (vs: number[] | undefined, ws?: number[]) => (vs && vs.length > 0 ? combineW(vs, wi >= 0 ? ws : undefined, o.agg) : null);
  let rKeys = rowOrder;
  let cKeys = colOrder;
  const rTot = (k: string) => agg(rowVals.get(k), wRow.get(k));
  const cTot = (k: string) => agg(colVals.get(k), wCol.get(k));

  // Columns: natural order, but if there are too many keep the biggest.
  let colsTruncated = false;
  if (cKeys.length > MAX_PIVOT_COLS) {
    colsTruncated = true;
    const keep = new Set(cKeys.slice().sort((a, b) => (cTot(b) ?? 0) - (cTot(a) ?? 0)).slice(0, MAX_PIVOT_COLS));
    cKeys = cKeys.filter((k) => keep.has(k));
  }
  if (o.sort && o.sort !== 'none') {
    const d = o.sort === 'asc' ? 1 : -1;
    rKeys = rKeys.slice().sort((a, b) => ((rTot(a) ?? 0) - (rTot(b) ?? 0)) * d);
  }
  if (o.limit && o.limit > 0 && rKeys.length > o.limit) {
    const keep = new Set(rKeys.slice().sort((a, b) => (rTot(b) ?? 0) - (rTot(a) ?? 0)).slice(0, o.limit));
    rKeys = rKeys.filter((k) => keep.has(k));
  }

  const name = (k: string) => (k === '' ? EMPTY_LABEL : k);
  return {
    rows: rKeys.map(name),
    cols: cKeys.map(name),
    cells: rKeys.map((r) => cKeys.map((c) => agg(cellVals.get(r + '\u0000' + c), wCell.get(r + '\u0000' + c)))),
    rowTotals: rKeys.map(rTot),
    colTotals: cKeys.map(cTot),
    grandTotal: agg(all, wAll),
    colsTruncated,
  };
}

/**
 * "Show values as": every cell (and total) as a percentage of the grand total, of its row total or of its column total.
 * Meant for sums and counts; a share of an average is not meaningful. A zero or empty base gives null (blank cell).
 */
export function pivotShowAs(d: PivotData, mode: 'pctTotal' | 'pctRow' | 'pctCol'): PivotData {
  const pct = (v: number | null, base: number | null) => (v === null || base === null || base === 0 ? null : (v / base) * 100);
  const baseFor = (r: number | null, c: number | null): number | null => (mode === 'pctTotal' ? d.grandTotal : mode === 'pctRow' ? (r === null ? d.grandTotal : d.rowTotals[r]) : c === null ? d.grandTotal : d.colTotals[c]);
  return {
    ...d,
    cells: d.cells.map((row, r) => row.map((v, c) => pct(v, baseFor(r, c)))),
    rowTotals: d.rowTotals.map((v, r) => pct(v, baseFor(r, null))),
    colTotals: d.colTotals.map((v, c) => pct(v, baseFor(null, c))),
    grandTotal: pct(d.grandTotal, d.grandTotal),
  };
}
