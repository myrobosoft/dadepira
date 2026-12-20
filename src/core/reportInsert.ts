import { dayToIso, ganttData } from './gantt';
import { defaultShape, isLine, shapeSvgMarkup } from './shapes';
import { DIAGRAM_PRINT_COLORS, diagramSvgFile } from './diagram';
import { boxData, categoryData, formatFull, gaugeRatio, histogramData, kpiValue, scatterData, labelOf } from './chartData';
import { addCalcColumn } from './calcColumn';
import { pivotData, pivotShowAs } from './pivot';
import type { Cell, QueryResult, Widget } from './types';

/** The word editor's own chart description (see its "Insert chart" dialog). */
export interface EditorChartSpec {
  type: 'column' | 'stack' | 'bar' | 'line' | 'area' | 'pie' | 'donut' | 'scatter';
  title: string;
  cats: string[];
  series: { name: string; vals: number[] }[];
  w: number;
  h: number;
  legend: boolean;
}

export type ReportInsert = { kind: 'chart'; spec: EditorChartSpec } | { kind: 'html'; html: string };

export const MAX_TABLE_ROWS = 200;

export function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function cell(v: Cell | undefined, locale: string): string {
  if (v === null || v === undefined) return '';
  return typeof v === 'number' ? formatFull(v, locale) : esc(labelOf(v));
}

function table(head: string[], body: string[][], total?: string[]): string {
  const th = (s: string) => `<th>${s}</th>`;
  const tr = (cells: string[], f = th) => `<tr>${cells.map((c) => f(c)).join('')}</tr>`;
  const td = (s: string) => `<td>${s}</td>`;
  return `<table><tbody>${tr(head.map(esc))}${body.map((r) => tr(r, td)).join('')}${total ? tr(total, th) : ''}</tbody></table><p><br></p>`;
}

/**
 * Turns a dashboard widget plus its (already filtered) rows into something the report editor can take:
 * a native editor chart, or an HTML fragment (table, pivot, big number).
 */
export function widgetInsert(
  widget: Widget,
  result: Pick<QueryResult, 'columns'>,
  rows: Cell[][],
  o: { otherLabel: string; totalLabel: string; locale?: string; countLabel?: string; targetLabel?: string; tables?: import('./types').Table[] },
): ReportInsert | null {
  if (widget.calc && widget.type === 'pivot') {
    const c = addCalcColumn(result, rows, widget.calc);
    if (c) { result = { ...result, columns: c.columns }; rows = c.rows; }
  }
  const locale = o.locale ?? 'en-US';
  const title = widget.title;
  const nums = (vs: (number | null)[]) => vs.map((v) => v ?? 0);
  switch (widget.type) {
    case 'column':
    case 'bar':
    case 'line':
    case 'area': {
      if (!widget.x || widget.y.length === 0) return null;
      const d = categoryData(result, rows, widget);
      const type = widget.type === 'column' && widget.stacked && d.series.length > 1 ? 'stack' : widget.type;
      return { kind: 'chart', spec: { type, title, cats: d.categories, series: d.series.slice(0, 8).map((s) => ({ name: s.name, vals: nums(s.values) })), w: 640, h: 360, legend: d.series.length > 1 } };
    }
    case 'pie': {
      if (!widget.x || widget.y.length === 0) return null;
      const d = categoryData(result, rows, { ...widget, limit: widget.limit || 8 }, o.otherLabel);
      return { kind: 'chart', spec: { type: 'pie', title, cats: d.categories, series: d.series.slice(0, 1).map((s) => ({ name: s.name, vals: nums(s.values) })), w: 520, h: 360, legend: true } };
    }
    case 'combo':
    case 'radar':
    case 'waterfall': {
      // The report editor has no radar/waterfall chart: columns carry the same numbers.
      if (!widget.x || widget.y.length === 0) return null;
      const d = categoryData(result, rows, widget);
      return { kind: 'chart', spec: { type: 'column', title, cats: d.categories, series: d.series.slice(0, 8).map((s) => ({ name: s.name, vals: nums(s.values) })), w: 640, h: 360, legend: d.series.length > 1 } };
    }
    case 'funnel':
    case 'treemap': {
      if (!widget.x || widget.y.length === 0) return null;
      const d = categoryData(result, rows, widget.type === 'treemap' ? { ...widget, limit: widget.limit || 24 } : widget, widget.type === 'treemap' ? o.otherLabel : undefined);
      return { kind: 'chart', spec: { type: 'bar', title, cats: d.categories, series: d.series.slice(0, 1).map((s) => ({ name: s.name, vals: nums(s.values) })), w: 640, h: 360, legend: false } };
    }
    case 'histogram': {
      if (!widget.x) return null;
      const d = histogramData(result, rows, widget.x, widget.limit || 10, o.countLabel ?? 'Count');
      if (d.categories.length === 0) return null;
      return { kind: 'chart', spec: { type: 'column', title, cats: d.categories, series: d.series.map((s) => ({ name: s.name, vals: nums(s.values) })), w: 640, h: 360, legend: false } };
    }
    case 'box': {
      if (!widget.x || !widget.y[0]) return null;
      const g = boxData(result, rows, widget.x, widget.y[0], widget.limit);
      if (g.length === 0) return null;
      const f = (v: number) => formatFull(Math.abs(v) >= 1000 ? Math.round(v) : v, locale);
      return { kind: 'html', html: table([widget.x, 'n', 'min', 'Q1', 'median', 'Q3', 'max'], g.map((x) => [esc(x.name), String(x.n), f(x.min), f(x.q1), f(x.median), f(x.q3), f(x.max)])) };
    }
    case 'heatmap': {
      if (!widget.x || !widget.y[0] || !widget.z) return null;
      const p = pivotData(result, rows, { rowField: widget.x, colField: widget.z, valueField: widget.y[0], agg: widget.agg, sort: widget.sort, limit: widget.limit, weightField: widget.weight });
      const f = (v: number | null) => (v === null ? '' : formatFull(Math.abs(v) >= 1000 ? Math.round(v) : v, locale));
      return { kind: 'html', html: table([widget.x, ...p.cols], p.rows.map((r, i) => [esc(r), ...p.cells[i].map(f)])) };
    }
    case 'gauge': {
      const col = widget.y[0];
      if (!col) return null;
      const v = kpiValue(result, rows, col, widget.agg, widget.weight);
      const text = v === null ? '—' : formatFull(Math.abs(v) >= 1000 ? Math.round(v) : v, locale);
      const pct = widget.target && v !== null ? `${formatFull(Math.round(gaugeRatio(v, widget.target) * 100), locale)}%` : '';
      const goal = widget.target ? ` · ${esc(o.targetLabel ?? 'Target')}: ${esc(formatFull(widget.target, locale))}` : '';
      return { kind: 'html', html: `<p style="text-align:center"><b><span style="font-size:28pt">${esc(text)}</span></b> <span>${esc(pct)}</span></p><p style="text-align:center">${esc(title || col)}${goal}</p>` };
    }
    case 'diagram': {
      const f = diagramSvgFile(widget.text ?? '', DIAGRAM_PRINT_COLORS, o.tables);
      if (!f) return null;
      return { kind: 'html', html: `<p style="text-align:center"><img alt="${esc(title || 'flowchart')}" style="max-width:100%" src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(f)}"></p>` };
    }
    case 'shape': {
      const st = widget.shape ?? defaultShape('rect');
      const line = isLine(st.type);
      const W = 360, H = line ? 60 : 240;
      const svg = shapeSvgMarkup(st, W, H);
      return { kind: 'html', html: `<p style="text-align:center"><img alt="${esc(title || 'shape')}" style="max-width:100%" src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}"></p>` };
    }
    case 'note':
      return { kind: 'html', html: (widget.text ?? '').split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('') || '<p><br></p>' };
    case 'scatter': {
      if (!widget.x || !widget.y[0]) return null;
      const pts = scatterData(result, rows, widget.x, widget.y[0]).slice(0, 60);
      return { kind: 'chart', spec: { type: 'scatter', title, cats: pts.map((p) => String(p.x)), series: [{ name: widget.y[0], vals: pts.map((p) => p.y) }], w: 640, h: 360, legend: false } };
    }
    case 'kpi': {
      const col = widget.y[0];
      if (!col) return null;
      const v = kpiValue(result, rows, col, widget.agg, widget.weight);
      const text = v === null ? '—' : formatFull(Math.abs(v) >= 1000 ? Math.round(v) : v, locale);
      return { kind: 'html', html: `<p style="text-align:center"><b><span style="font-size:28pt">${esc(text)}</span></b></p><p style="text-align:center">${esc(title || col)}</p>` };
    }
    case 'table': {
      const shown = rows.slice(0, MAX_TABLE_ROWS);
      return { kind: 'html', html: table(result.columns, shown.map((r) => result.columns.map((_, i) => cell(r[i], locale)))) };
    }
    case 'pivot': {
      if (!widget.x || !widget.y[0]) return null;
      const raw = pivotData(result, rows, { rowField: widget.x, colField: widget.z || undefined, valueField: widget.y[0], agg: widget.agg, sort: widget.sort, limit: widget.limit, weightField: widget.weight });
      const p = widget.showAs ? pivotShowAs(raw, widget.showAs) : raw;
      const f = (v: number | null) => (v === null ? '' : widget.showAs ? `${formatFull(Math.round(v * 10) / 10, locale)}%` : formatFull(Math.abs(v) >= 1000 ? Math.round(v) : v, locale));
      const hasCols = !!widget.z;
      const head = [widget.x, ...(hasCols ? p.cols : []), o.totalLabel];
      const body = p.rows.map((r, i) => [esc(r), ...(hasCols ? p.cells[i].map(f) : []), f(p.rowTotals[i])]);
      const total = [o.totalLabel, ...(hasCols ? p.colTotals.map(f) : []), f(p.grandTotal)];
      // header cells are escaped by table(); body/total are already plain text or escaped here
      return { kind: 'html', html: table(head, body, total.map(esc)) };
    }
    case 'gantt': {
      const g = ganttData(result.columns, rows, widget.x, widget.y);
      if (!g) return null;
      return { kind: 'html', html: table([widget.x, widget.y[0], widget.y[1], ...(widget.y[2] ? [widget.y[2]] : [])], g.items.map((i) => [esc(i.label), dayToIso(i.start), dayToIso(i.end), ...(widget.y[2] ? [i.pct === null ? '' : formatFull(Math.round(i.pct), locale)] : [])])) };
    }
    default:
      return null;
  }
}
