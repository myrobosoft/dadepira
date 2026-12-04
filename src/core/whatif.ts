// What-if analysis: Data Table (one / two variables) and Scenario Manager.
import type { Rect } from './a1';
import { cellName } from './a1';
import { Workbook, setCells } from './sheet';
import type { CellEdit, Sheet } from './sheet';

type Pt = { r: number; c: number };
export interface Scenario { name: string; cells: { r: number; c: number; v: string }[] }

const out = (v: unknown): string => (v === null || v === undefined ? '' : typeof v === 'number' ? String(v) : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : String(v));
const withInputs = (sheets: Sheet[], si: number, set: { p: Pt; v: string }[]): Workbook =>
  new Workbook(sheets.map((x, i) => (i === si ? setCells(x, set.map(({ p, v }) => ({ r: p.r, c: p.c, raw: v }))) : x)));

/**
 * Excel's Data Table. `rect` is the whole table incl. the header row / column.
 *  - both inputs: the formula sits in the top-left cell, row values run across the top, column values down the left.
 *  - column input only: column values down the left, formulas across the top row (to the right of the corner).
 *  - row input only: row values across the top, formulas down the left column (below the corner).
 * The results are written as values (re-run to refresh).
 */
export function dataTableEdits(sheets: Sheet[], si: number, rect: Rect, rowIn: Pt | null, colIn: Pt | null): CellEdit[] | string {
  if (!rowIn && !colIn) return 'inputs';
  if (rect.r2 <= rect.r1 || rect.c2 <= rect.c1) return 'range';
  const base = new Workbook(sheets);
  const val = (r: number, c: number) => out(base.get(si, r, c));
  const edits: CellEdit[] = [];
  if (rowIn && colIn) {
    for (let r = rect.r1 + 1; r <= rect.r2; r++) for (let c = rect.c1 + 1; c <= rect.c2; c++) {
      const wb = withInputs(sheets, si, [{ p: rowIn, v: val(rect.r1, c) }, { p: colIn, v: val(r, rect.c1) }]);
      edits.push({ r, c, raw: out(wb.get(si, rect.r1, rect.c1)) });
    }
  } else if (colIn) {
    for (let r = rect.r1 + 1; r <= rect.r2; r++) {
      const wb = withInputs(sheets, si, [{ p: colIn, v: val(r, rect.c1) }]);
      for (let c = rect.c1 + 1; c <= rect.c2; c++) edits.push({ r, c, raw: out(wb.get(si, rect.r1, c)) });
    }
  } else if (rowIn) {
    for (let c = rect.c1 + 1; c <= rect.c2; c++) {
      const wb = withInputs(sheets, si, [{ p: rowIn, v: val(rect.r1, c) }]);
      for (let r = rect.r1 + 1; r <= rect.r2; r++) edits.push({ r, c, raw: out(wb.get(si, r, rect.c1)) });
    }
  }
  return edits;
}

export const applyScenario = (sh: Sheet, sc: Scenario): Sheet => setCells(sh, sc.cells.map((x) => ({ r: x.r, c: x.c, raw: x.v })));

/** Captures the current raw contents of the changing cells as a scenario. */
export const captureScenario = (sh: Sheet, name: string, cells: Pt[]): Scenario => ({ name, cells: cells.map((p) => ({ ...p, v: sh.data[p.r]?.[p.c] ?? '' })) });

/** Grid for the "Scenario summary" sheet: changing cells, then result cells, one column per scenario (+ current values). */
export function scenarioSummary(sheets: Sheet[], si: number, list: Scenario[], results: Pt[], labels: { title: string; current: string; changing: string; result: string }): string[][] {
  const sh = sheets[si];
  const changing: Pt[] = [];
  for (const sc of list) for (const x of sc.cells) if (!changing.some((p) => p.r === x.r && p.c === x.c)) changing.push({ r: x.r, c: x.c });
  const cols: { name: string; wb: Workbook; sc?: Scenario }[] = [{ name: labels.current, wb: new Workbook(sheets) }];
  for (const sc of list) cols.push({ name: sc.name, sc, wb: new Workbook(sheets.map((x, i) => (i === si ? applyScenario(sh, sc) : x))) });
  const rows: string[][] = [[labels.title], ['', ...cols.map((c) => c.name)], [labels.changing]];
  for (const p of changing) rows.push([cellName(p.r, p.c), ...cols.map((c) => out(c.wb.get(si, p.r, p.c)))]);
  rows.push([labels.result]);
  for (const p of results) rows.push([cellName(p.r, p.c), ...cols.map((c) => out(c.wb.get(si, p.r, p.c)))]);
  return rows;
}
