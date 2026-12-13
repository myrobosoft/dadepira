// GETPIVOTDATA on the pivot tables this app builds (and any table laid out the same way):
// the top-left cell names the row field, the first row holds column items, the first column row items,
// and the last row / column are totals ("Total" / "جمع کل").
import type { Val } from './formula';

const TOTALS = new Set(['total', 'grand total', 'totals', 'جمع کل', 'جمع']);
const norm = (v: Val): string => (v === null || v === undefined ? '' : String(v).trim().toLowerCase());
const same = (a: Val, b: Val): boolean => {
  const x = norm(a), y = norm(b);
  if (x === y) return true;
  const nx = Number(x), ny = Number(y);
  return x !== '' && y !== '' && isFinite(nx) && isFinite(ny) && nx === ny;
};

/** The value asked for, or undefined when a field or item is not in the pivot (→ #REF!). */
export function pivotLookup(grid: Val[][], pairs: [Val, Val][]): Val | undefined {
  if (grid.length < 2 || (grid[0]?.length ?? 0) < 2) return undefined;
  const corner = grid[0][0];
  const H = grid.length, W = grid[0].length;
  let rowItem: Val | undefined, colItem: Val | undefined;
  let haveRow = false, haveCol = false;
  for (const [field, item] of pairs) {
    if (same(field, corner)) { if (haveRow) return undefined; haveRow = true; rowItem = item; }
    else { if (haveCol) return undefined; haveCol = true; colItem = item; }
  }
  let ri = -1, ci = -1;
  if (haveRow) { for (let r = 1; r < H; r++) if (same(grid[r][0], rowItem as Val) && !TOTALS.has(norm(grid[r][0]) )) { ri = r; break; } if (ri < 0 && TOTALS.has(norm(rowItem as Val))) ri = H - 1; }
  else ri = TOTALS.has(norm(grid[H - 1][0])) ? H - 1 : -1;
  if (haveCol) { for (let c = 1; c < W; c++) if (same(grid[0][c], colItem as Val)) { ci = c; break; } }
  else ci = W === 2 || TOTALS.has(norm(grid[0][W - 1])) ? W - 1 : -1;
  if (ri < 0 || ci < 0) return undefined;
  return grid[ri][ci] ?? null;
}

/** The block that starts at (r, c): as wide as the header row, as tall as the label column. */
export function pivotBlock(get: (r: number, c: number) => Val, r: number, c: number, maxRows = 10000, maxCols = 300): Val[][] {
  const blank = (v: Val) => v === null || v === undefined || v === '';
  let w = 0; while (w < maxCols && !blank(get(r, c + w))) w++;
  let h = 0; while (h < maxRows && !blank(get(r + h, c))) h++;
  const out: Val[][] = [];
  for (let i = 0; i < h; i++) { const row: Val[] = []; for (let j = 0; j < w; j++) row.push(get(r + i, c + j)); out.push(row); }
  return out;
}
