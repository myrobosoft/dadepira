// Pivot tables for the Sheets module: builds a new (static) sheet from a data range.
import { isErr } from './a1';
import type { Rect } from './a1';
import { pivotData } from './pivot';
import { colName } from './a1';
import { sheetFromMatrix, fmtKey, DEFAULT_ROW_H } from './sheet';
import type { SheetChart } from './sheetCharts';
import type { Sheet, Workbook } from './sheet';
import type { Cell, ChartAgg } from './types';
import { dateGroupLabel } from './dateGroup';
import type { DateGroup } from './dateGroup';

export type PivotChartKind = 'column' | 'bar' | 'line' | 'area' | 'pie';
export const PIVOT_CHARTS: PivotChartKind[] = ['column', 'bar', 'line', 'area', 'pie'];

export interface PivotSpec {
  rowField: number;
  colField: number | null;
  valueField: number;
  agg: ChartAgg;
  /** group the dates of the row / column field by year, quarter or month (Gregorian or Jalali) */
  rowGroup?: DateGroup;
  colGroup?: DateGroup;
  /** add the month name to month groups */
  names?: 'fa' | 'en';
  /** also draw a line (trend) chart under the table; the Total row / column is left out */
  trend?: boolean;
  /** PivotChart: draw a chart of this kind under the table (the Total row / column is left out). Wins over `trend`. */
  chart?: PivotChartKind;
  trendTitle?: string;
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
  const regroup = (field: number | null, g: DateGroup | undefined) => {
    if (g === undefined || field === null) return;
    const ci = field;
    for (const row of rows) row[ci] = dateGroupLabel(row[ci], g, spec.names) ?? (spec.names === 'fa' ? '(تاریخ نیست)' : '(not a date)');
  };
  regroup(spec.rowField, spec.rowGroup);
  regroup(spec.colField, spec.colGroup);
  const uniq = fields.map((f, i) => (fields.indexOf(f) === i ? f : `${f} (${i + 1})`));
  const p = pivotData({ columns: uniq }, rows, { rowField: uniq[spec.rowField], colField: spec.colField === null ? undefined : uniq[spec.colField], valueField: uniq[spec.valueField], agg: spec.agg });
  const n = (x: number | null) => (x === null ? '' : String(parseFloat(x.toPrecision(12))));
  const hasCols = spec.colField !== null;
  const out: string[][] = [];
  const fa = spec.names === 'fa';
  const AGG_FA: Record<string, string> = { sum: 'جمع', avg: 'میانگین', count: 'تعداد', min: 'کمینه', max: 'بیشینه' };
  const totalLabel = fa ? 'جمع کل' : 'Total';
  out.push([uniq[spec.rowField], ...(hasCols ? [...p.cols, totalLabel] : [fa ? `${AGG_FA[spec.agg] ?? spec.agg} ${uniq[spec.valueField]}` : `${spec.agg.toUpperCase()} of ${uniq[spec.valueField]}`])]);
  p.rows.forEach((label, i) => out.push([label, ...(hasCols ? [...p.cells[i].map(n), n(p.rowTotals[i])] : [n(p.rowTotals[i])])]));
  out.push([totalLabel, ...(hasCols ? [...p.colTotals.map(n), n(p.grandTotal)] : [n(p.grandTotal)])]);
  const ns = sheetFromMatrix(id, name, out, rtl);
  const fmt = { ...ns.fmt };
  const w = out[0].length;
  for (let c = 0; c < w; c++) {
    fmt[fmtKey(0, c)] = { b: true, bg: '#e8eef7', bd: true };
    fmt[fmtKey(out.length - 1, c)] = { ...(fmt[fmtKey(out.length - 1, c)] ?? {}), b: true };
  }
  for (let r = 1; r < out.length; r++) fmt[fmtKey(r, 0)] = { ...(fmt[fmtKey(r, 0)] ?? {}), b: true };
  const kind: PivotChartKind | undefined = spec.chart ?? (spec.trend ? 'line' : undefined);
  // pie shows one series only: with a column field, the first column
  const charts: SheetChart[] | undefined = kind && out.length > 2
    ? [{ id: `${id}-${kind === 'line' && !spec.chart ? 'trend' : 'chart'}`, type: kind, rect: { r1: 0, c1: 0, r2: out.length - 2, c2: kind === 'pie' ? 1 : hasCols ? w - 2 : w - 1 }, title: kind === 'line' ? spec.trendTitle ?? '' : '', x: 12, y: (out.length + 1) * DEFAULT_ROW_H + 12, w: 560, h: 300, stacked: false, header: true, labels: true }]
    : undefined;
  // the pivot follows the source sheet's digit style (Persian digits on → Persian digits in the pivot too)
  return { ...ns, faDigits: sh.faDigits, fmt, freeze: { rows: 1, cols: 1 }, colW: { 0: 150 }, ...(charts ? { charts } : {}) };
}
