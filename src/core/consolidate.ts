// Data ▸ Consolidate: combine ranges of several sheets by position or by row/column labels.
export type ConsFn = 'SUM' | 'AVERAGE' | 'COUNT' | 'MAX' | 'MIN' | 'PRODUCT';
export const CONS_FNS: ConsFn[] = ['SUM', 'AVERAGE', 'COUNT', 'MAX', 'MIN', 'PRODUCT'];

const agg = (fn: ConsFn, v: number[]): string => {
  if (!v.length) return '';
  const r = fn === 'SUM' ? v.reduce((a, b) => a + b, 0) : fn === 'AVERAGE' ? v.reduce((a, b) => a + b, 0) / v.length : fn === 'COUNT' ? v.length : fn === 'MAX' ? Math.max(...v) : fn === 'MIN' ? Math.min(...v) : v.reduce((a, b) => a * b, 1);
  return String(+r.toPrecision(14));
};
const num = (t: string): number | null => (t.trim() !== '' && isFinite(+t.replace(/,/g, '')) ? +t.replace(/,/g, '') : null);

/** `grids` are the displayed texts of every source range. byLabels: first row = column labels, first column = row labels. */
export function consolidate(grids: string[][][], fn: ConsFn, byLabels: boolean): string[][] {
  if (!grids.length) return [];
  if (!byLabels) {
    const rows = Math.max(...grids.map((g) => g.length));
    const cols = Math.max(...grids.map((g) => Math.max(0, ...g.map((r) => r.length))));
    const out: string[][] = [];
    for (let r = 0; r < rows; r++) {
      const row: string[] = [];
      for (let c = 0; c < cols; c++) {
        const nums = grids.map((g) => num(g[r]?.[c] ?? '')).filter((x): x is number => x !== null);
        row.push(nums.length ? agg(fn, nums) : (grids.map((g) => g[r]?.[c] ?? '').find((x) => x !== '') ?? ''));
      }
      out.push(row);
    }
    return out;
  }
  const cols: string[] = [];
  const labels: string[] = [];
  for (const g of grids) {
    (g[0] ?? []).slice(1).forEach((h) => { if (h !== '' && !cols.includes(h)) cols.push(h); });
    g.slice(1).forEach((row) => { if ((row[0] ?? '') !== '' && !labels.includes(row[0])) labels.push(row[0]); });
  }
  const out: string[][] = [['', ...cols]];
  for (const l of labels) {
    out.push([l, ...cols.map((h) => {
      const nums: number[] = [];
      for (const g of grids) {
        const ci = (g[0] ?? []).findIndex((x, i) => i > 0 && x === h);
        if (ci < 0) continue;
        for (const row of g.slice(1)) if (row[0] === l) { const n = num(row[ci] ?? ''); if (n !== null) nums.push(n); }
      }
      return agg(fn, nums);
    })]);
  }
  return out;
}
