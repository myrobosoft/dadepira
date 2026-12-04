// Pivot tables for the Sheets module: builds a new (static) sheet from a data range.
import { isErr } from './a1';
import type { Rect } from './a1';
import { pivotData } from './pivot';
import { colName } from './a1';
import { sheetFromMatrix, fmtKey } from './sheet';
import type { Sheet, Workbook } from './sheet';
import type { Cell, ChartAgg } from './types';

export interface PivotSpec {
  rowField: number;
  colField: number | null;
  valueField: number;
  agg: ChartAgg;
}

/** Header names of a data range (the first row when `header`, otherwise "Column A", …). */
export function pivotFields(sh: Sheet, wb: Workbook, si: number, rect: Rect, header: boolean): string[] {
  const out: string[] = [];
  for (let c = rect.c1; c <= rect.c2; c++) {
    const t = header ? wb.text(si, rect.r1, c).trim() : '';
    out.push(t || `Column ${colName(c)}`);
  }
  void sh;
  return out;
}

export function buildPivotSheet(id: string, name: string, sh: Sheet, wb: Workbook, si: number, rect: Rect, header: boolean, spec: PivotSpec, rtl: boolean): Sheet {
  const fields = pivotFields(sh, wb, si, rect, header);
  const rows: Cell[][] = [];
  for (let r = rect.r1 + (header ? 1 : 0); r <= rect.r2; r++) {
    const row: Cell[] = [];
    for (let c = rect.c1; c <= rect.c2; c++) {
      const v = wb.get(si, r, c);
      row.push(v === null || isErr(v) ? null : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : v);
    }
    rows.push(row);
  }
  const uniq = fields.map((f, i) => (fields.indexOf(f) === i ? f : `${f} (${i + 1})`));
  const p = pivotData({ columns: uniq }, rows, { rowField: uniq[spec.rowField], colField: spec.colField === null ? undefined : uniq[spec.colField], valueField: uniq[spec.valueField], agg: spec.agg });
  const n = (x: number | null) => (x === null ? '' : String(parseFloat(x.toPrecision(12))));
  const hasCols = spec.colField !== null;
  const out: string[][] = [];
  out.push([uniq[spec.rowField], ...(hasCols ? [...p.cols, 'Total'] : [`${spec.agg.toUpperCase()} of ${uniq[spec.valueField]}`])]);
  p.rows.forEach((label, i) => out.push([label, ...(hasCols ? [...p.cells[i].map(n), n(p.rowTotals[i])] : [n(p.rowTotals[i])])]));
  out.push(['Total', ...(hasCols ? [...p.colTotals.map(n), n(p.grandTotal)] : [n(p.grandTotal)])]);
  const ns = sheetFromMatrix(id, name, out, rtl);
  const fmt = { ...ns.fmt };
  const w = out[0].length;
  for (let c = 0; c < w; c++) {
    fmt[fmtKey(0, c)] = { b: true, bg: '#e8eef7', bd: true };
    fmt[fmtKey(out.length - 1, c)] = { ...(fmt[fmtKey(out.length - 1, c)] ?? {}), b: true };
  }
  for (let r = 1; r < out.length; r++) fmt[fmtKey(r, 0)] = { ...(fmt[fmtKey(r, 0)] ?? {}), b: true };
  return { ...ns, fmt, freeze: { rows: 1, cols: 1 }, colW: { 0: 150 } };
}
