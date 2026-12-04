// "Samples side by side" (Origin / GraphPad style): each sample is its own column, often with empty spacer
// columns between them and different lengths. Statistics wants one value column and one group column.
import type { Cell, Table } from './types';
import { looseNumber } from './typeDetect';

function num(v: Cell): number | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'boolean') return null;
  return looseNumber(String(v));
}

/** Columns that hold numbers (text numbers like "1,250" or "۱۲" count); empty spacer columns are skipped. */
export function sampleColumns(t: Table): string[] {
  return t.columns.filter((_c, j) => {
    let n = 0, bad = 0;
    for (const r of t.rows) {
      const v = r[j];
      if (v === null || v === undefined || v === '') continue;
      if (num(v) === null) bad++; else n++;
    }
    return n >= 2 && bad <= n * 0.1;
  }).map((c) => c.name);
}

/** True when the table looks like side-by-side samples: 2+ numeric columns and no real grouping column. */
export function looksSideBySide(t: Table): boolean {
  const cols = sampleColumns(t);
  if (cols.length < 2 || cols.length !== t.columns.filter((_c, j) => t.rows.some((r) => r[j] !== null && r[j] !== undefined && r[j] !== '')).length) return false;
  // a column with distinct whole numbers 1..n is a row number, not a sample
  return cols.length >= 2;
}

/** Stacks the chosen columns: one row per measured value, with the column name as the group. Missing cells are dropped. */
export function stackColumns(t: Table, cols: string[], names: { value: string; group: string; table: string }): Table {
  const idx = cols.map((c) => t.columns.findIndex((x) => x.name === c)).filter((i) => i >= 0);
  const rows: Cell[][] = [];
  for (const j of idx) {
    for (const r of t.rows) {
      const v = num(r[j]);
      if (v !== null) rows.push([t.columns[j].name, v]);
    }
  }
  return { name: names.table, columns: [{ name: names.group, type: 'text' }, { name: names.value, type: 'real' }], rows };
}

// ---------------------------------------------------------------------------------------------
// Blocks: several tables side by side on one sheet, separated by empty columns. Each block may have
// 1-3 header rows (group label above the names, the names, the units) and its own set of columns
// (for example Temp, CO2, CH4 measured for method C and again for method D).

export interface BlockResult { table: Table; blocks: number; headerRows: number }

const blank = (v: Cell) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');

/** Two or more columns that are mostly numbers: the sheet may hold blocks (header rows are allowed). */
export function maybeBlocks(t: Table): boolean {
  let k = 0;
  t.columns.forEach((_, j) => { let n = 0, tot = 0; for (const r of t.rows) { if (blank(r[j])) continue; tot++; if (num(r[j]) !== null) n++; } if (n >= 2 && n >= tot * 0.5) k++; });
  return k >= 2;
}

/** Splits the sheet into blocks and stacks them into one long table: group + the union of the column names. */
export function stackBlocks(t: Table, tableName: string, groupName: string): BlockResult | null {
  const auto = /^(column|col|field|unnamed|ستون)[\s_:]*\d*$/i;
  const M: Cell[][] = [t.columns.map((c) => (auto.test(c.name.trim()) || c.name.trim() === '' ? null : (c.name as Cell))), ...t.rows];
  const W = t.columns.length;
  const emptyCol = (j: number) => M.every((r, i) => i === 0 || blank(r[j]));
  const runs: number[][] = [];
  let cur: number[] = [];
  for (let j = 0; j < W; j++) {
    if (emptyCol(j)) { if (cur.length) runs.push(cur); cur = []; } else cur.push(j);
  }
  if (cur.length) runs.push(cur);
  // a run without empty columns can still hold several blocks: a new one starts where the first column's name repeats
  const numRow = (r: Cell[], cols: number[]) => { const f = cols.filter((j) => !blank(r[j])); return f.length >= Math.ceil(cols.length / 2) && f.every((j) => num(r[j]) !== null); };
  const blocks: number[][] = [];
  for (const run of runs) {
    const r0 = M.findIndex((r) => numRow(r, run));
    if (r0 <= 0 || run.length < 2) { blocks.push(run); continue; }
    let nameRow = 0, best = -1;
    for (let i = 0; i < r0; i++) { const c = run.filter((j) => !blank(M[i][j])).length; if (c > best) { best = c; nameRow = i; } }
    const key = (j: number) => String(M[nameRow][j] ?? '').trim().toLowerCase();
    const first = key(run[0]);
    let part: number[] = [];
    for (const j of run) {
      if (first && key(j) === first && part.length) { blocks.push(part); part = []; }
      part.push(j);
    }
    if (part.length) blocks.push(part);
  }
  if (!blocks.length) return null;

  const outNames: string[] = [];
  const parts: { group: string; cols: Map<string, number>; rows: Cell[][] }[] = [];
  let maxHeader = 0;
  blocks.forEach((cols, bi) => {
    // first row where most cells of the block are numbers
    const isNumRow = (r: Cell[]) => { const f = cols.filter((j) => !blank(r[j])); return f.length >= Math.ceil(cols.length / 2) && f.every((j) => num(r[j]) !== null); };
    let r0 = M.findIndex(isNumRow);
    if (r0 < 0) return;
    maxHeader = Math.max(maxHeader, r0);
    const head = M.slice(0, r0).filter((r) => cols.some((j) => !blank(r[j])));
    let group = '';
    const nameRows: Cell[][] = [];
    const single = (r: Cell[]) => cols.filter((j) => !blank(r[j])).length === 1;
    const lastSingle = cols.length > 1 && head.length > 1 ? head.map(single).lastIndexOf(true) : -1;
    head.forEach((r, hi) => {
      if (single(r) && cols.length > 1 && head.length > 1) { if (hi === lastSingle) group = String(r[cols.find((j) => !blank(r[j]))!]).trim(); } else nameRows.push(r);
    });
    const map = new Map<string, number>();
    for (const j of cols) {
      const parts2 = nameRows.map((r) => (blank(r[j]) ? '' : String(r[j]).trim())).filter(Boolean);
      let nm = parts2[0] ?? `col${j + 1}`;
      if (parts2.length > 1) nm += ` (${parts2.slice(1).join(' ')})`;
      let base = nm, k = 2;
      while (map.has(nm)) nm = `${base}_${k++}`;
      map.set(nm, j);
      if (!outNames.includes(nm)) outNames.push(nm);
    }
    const rows = M.slice(r0).filter((r) => cols.some((j) => !blank(r[j])));
    parts.push({ group: group || `${bi + 1}`, cols: map, rows });
  });
  if (!parts.length) return null;
  const rows: Cell[][] = [];
  for (const p of parts) for (const r of p.rows) rows.push([p.group, ...outNames.map((n) => { const j = p.cols.get(n); if (j === undefined) return null; const v = num(r[j]); return v; })]);
  return { table: { name: tableName, columns: [{ name: groupName, type: 'text' }, ...outNames.map((n) => ({ name: n, type: 'real' as const }))], rows }, blocks: parts.length, headerRows: maxHeader };
}
