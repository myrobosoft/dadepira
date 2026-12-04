// Geometry of the sheet grid (pixel offsets, hidden rows/columns, hit testing).
import { DEFAULT_COL_W, DEFAULT_ROW_H, isFilteredOut } from '../../core/sheet';
import type { Sheet, Workbook } from '../../core/sheet';

export interface Layout {
  z: number;
  headH: number;
  headW: number;
  /** x offset of column c (content coordinates), length cols+1 */
  colX: number[];
  rowY: number[];
  totalW: number;
  totalH: number;
  fr: number;
  fc: number;
  frozenW: number;
  frozenH: number;
  rows: number;
  cols: number;
  hiddenRow: (r: number) => boolean;
  hiddenCol: (c: number) => boolean;
}

export function buildLayout(sh: Sheet, wb: Workbook, si: number, z: number): Layout {
  const rows = sh.rows;
  const cols = sh.cols;
  const hr = new Set(sh.hiddenRows);
  const hc = new Set(sh.hiddenCols);
  const filtered = new Set<number>();
  if (sh.filter) for (let r = sh.filter.row + 1; r < sh.data.length; r++) if (isFilteredOut(sh, wb, si, r)) filtered.add(r);
  const colX = new Array<number>(cols + 1);
  const rowY = new Array<number>(rows + 1);
  let x = 0;
  for (let c = 0; c < cols; c++) {
    colX[c] = x;
    x += hc.has(c) ? 0 : Math.round((sh.colW[c] ?? DEFAULT_COL_W) * z);
  }
  colX[cols] = x;
  let y = 0;
  for (let r = 0; r < rows; r++) {
    rowY[r] = y;
    y += hr.has(r) || filtered.has(r) ? 0 : Math.round((sh.rowH[r] ?? DEFAULT_ROW_H) * z);
  }
  rowY[rows] = y;
  const digits = String(rows).length;
  const fr = Math.min(sh.freeze.rows, rows);
  const fc = Math.min(sh.freeze.cols, cols);
  return {
    z,
    headH: Math.round(24 * z),
    headW: Math.round((22 + digits * 9) * z),
    colX,
    rowY,
    totalW: x,
    totalH: y,
    fr,
    fc,
    frozenW: colX[fc],
    frozenH: rowY[fr],
    rows,
    cols,
    hiddenRow: (r) => hr.has(r) || filtered.has(r),
    hiddenCol: (c) => hc.has(c),
  };
}

/** Index i with arr[i] <= v < arr[i+1] (clamped to [0, n-1]). */
export function indexAt(arr: number[], v: number): number {
  let lo = 0;
  let hi = arr.length - 2;
  if (hi < 0) return 0;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (arr[mid] <= v) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

export function nextVisible(isHidden: (i: number) => boolean, from: number, dir: 1 | -1, max: number): number {
  let i = from + dir;
  while (i >= 0 && i < max && isHidden(i)) i += dir;
  return i < 0 || i >= max ? from : i;
}
