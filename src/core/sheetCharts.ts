// Charts that live on a sheet and read their data from a cell range.
import { isErr } from './a1';
import type { Rect } from './a1';
import type { CategoryData, ScatterPoint } from './chartData';
import type { Sheet, Workbook } from './sheet';
import type { ShapeStyle } from './shapes';
import type { TrendSpec } from './trend';

export type SheetChartType = 'column' | 'bar' | 'line' | 'area' | 'pie' | 'scatter';
export const SHEET_CHART_TYPES: SheetChartType[] = ['column', 'bar', 'line', 'area', 'pie', 'scatter'];

export interface SheetChart {
  id: string;
  type: SheetChartType;
  /** the cells the chart reads (including the header row / label column when used) */
  rect: Rect;
  title: string;
  /** position and size on the sheet in pixels at 100% zoom (content coordinates) */
  x: number;
  y: number;
  w: number;
  h: number;
  stacked: boolean;
  /** the first row holds the series names */
  header: boolean;
  /** the first column holds the category labels (for scatter: the X values) */
  labels: boolean;
  /** a drawn shape instead of a chart (same floating box: move, resize, delete) */
  shape?: ShapeStyle;
  /** trendline over every series (scatter: over the points); not for pie, stacked or horizontal bars */
  trend?: TrendSpec;
}

export type ChartContent = { kind: 'cat'; data: CategoryData } | { kind: 'scatter'; points: ScatterPoint[]; xName: string; yName: string };

const numOf = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Guesses whether the first row / first column of a range are headings / labels. */
export function detectLayout(sh: Sheet, wb: Workbook, si: number, rc: Rect): { header: boolean; labels: boolean } {
  void sh;
  const cols = rc.c2 - rc.c1 + 1;
  const rows = rc.r2 - rc.r1 + 1;
  let header = false;
  if (rows > 1) {
    const first: unknown[] = [];
    for (let c = rc.c1 + (cols > 1 ? 1 : 0); c <= rc.c2; c++) first.push(wb.get(si, rc.r1, c));
    header = first.length > 0 && first.every((v) => typeof v === 'string' && v !== '');
  }
  let labels = false;
  if (cols > 1) {
    const corner = wb.get(si, rc.r1, rc.c1);
    let allNum = true;
    for (let r = rc.r1 + (header ? 1 : 0); r <= rc.r2; r++) {
      const v = wb.get(si, r, rc.c1);
      if (v !== null && numOf(v) === null) allNum = false;
    }
    labels = !allNum || corner === null;
  }
  return { header, labels };
}

/** Reads the series of a chart from its range. */
export function chartContent(wb: Workbook, si: number, ch: SheetChart): ChartContent {
  const { rect: rc } = ch;
  const r0 = rc.r1 + (ch.header ? 1 : 0);
  const c0 = rc.c1 + (ch.labels ? 1 : 0);
  const name = (c: number) => (ch.header ? wb.text(si, rc.r1, c) || `#${c - rc.c1 + 1}` : `#${c - rc.c1 + 1}`);
  if (ch.type === 'scatter') {
    const xc = ch.labels ? rc.c1 : c0;
    const yc = ch.labels ? c0 : c0 + 1;
    const points: ScatterPoint[] = [];
    for (let r = r0; r <= rc.r2; r++) {
      const x = numOf(wb.get(si, r, xc));
      const y = numOf(wb.get(si, r, yc));
      if (x !== null && y !== null) points.push({ x, y, label: '' });
    }
    return { kind: 'scatter', points, xName: ch.header ? name(xc) : 'X', yName: ch.header ? name(yc) : 'Y' };
  }
  const categories: string[] = [];
  for (let r = r0; r <= rc.r2; r++) categories.push(ch.labels ? wb.text(si, r, rc.c1) : String(r - r0 + 1));
  const series: CategoryData['series'] = [];
  for (let c = c0; c <= rc.c2; c++) {
    const values: (number | null)[] = [];
    for (let r = r0; r <= rc.r2; r++) {
      const v = wb.get(si, r, c);
      values.push(isErr(v) ? null : numOf(v));
    }
    series.push({ name: name(c), values });
  }
  return { kind: 'cat', data: { categories, series: ch.type === 'pie' ? series.slice(0, 1) : series } };
}

/** A new chart for a selection, placed next to it. */
export function newChart(id: string, type: SheetChartType, rc: Rect, sh: Sheet, wb: Workbook, si: number, at: { x: number; y: number }): SheetChart {
  const d = detectLayout(sh, wb, si, rc);
  return { id, type, rect: rc, title: '', x: at.x, y: at.y, w: 460, h: 300, stacked: false, header: d.header, labels: d.labels };
}
