import type { CategoryData } from './chartData';
import type { ChartAgg, WidgetType } from './types';

type L = 'en' | 'fa';

const SHARE_TYPES = new Set<WidgetType>(['column', 'bar', 'pie', 'funnel', 'treemap']);
const TREND_TYPES = new Set<WidgetType>(['line', 'area']);
export const TAKEAWAY_TYPES = new Set<WidgetType>(['column', 'bar', 'pie', 'funnel', 'treemap', 'line', 'area']);

const pctText = (p: number) => `${Math.abs(p) < 10 ? Math.abs(p).toFixed(1) : Math.round(Math.abs(p))}`;

/**
 * One plain sentence about a category chart, e.g. "Highest: Tehran (1,200 — 40% of the total). Lowest: Qom (30)."
 * Bars, pies, funnels and treemaps name the biggest and smallest category; lines and areas say how the series moved from first to last point.
 * Returns null when there is nothing honest to say (no data, one point, charts of other kinds).
 * Only the first series is described; its name is added when the chart has several.
 */
export function takeaway(data: CategoryData, type: WidgetType, agg: ChartAgg, lang: L, num: (n: number) => string): string | null {
  if (!TAKEAWAY_TYPES.has(type) || data.series.length === 0) return null;
  const s = data.series[0];
  const pts = data.categories.map((c, i) => ({ c, v: s.values[i] })).filter((p): p is { c: string; v: number } => typeof p.v === 'number' && Number.isFinite(p.v));
  if (pts.length === 0) return null;
  const fa = lang === 'fa';
  const prefix = data.series.length > 1 ? `${s.name}: ` : '';
  const sep = fa ? '؛ ' : '. ';

  if (TREND_TYPES.has(type)) {
    if (pts.length < 2) return null;
    const first = pts[0], last = pts[pts.length - 1];
    const peak = pts.reduce((a, b) => (b.v > a.v ? b : a));
    const d = last.v - first.v;
    const move = d === 0 ? (fa ? 'بدون تغییر ماند' : 'stayed flat')
      : first.v !== 0 ? `${d > 0 ? (fa ? 'افزایش' : 'rose') : (fa ? 'کاهش' : 'fell')} ${pctText((d / Math.abs(first.v)) * 100)}%`
      : `${d > 0 ? (fa ? 'افزایش' : 'rose') : (fa ? 'کاهش' : 'fell')} ${num(Math.abs(d))}`;
    const head = fa ? `از ${first.c} تا ${last.c}: ${move}` : `From ${first.c} to ${last.c} it ${move}`;
    const top = peak.c !== last.c && peak.c !== first.c ? `${sep}${fa ? 'اوج' : 'Peak'}: ${peak.c} (${num(peak.v)})` : '';
    return `${prefix}${head}${top}`;
  }

  if (pts.length < 2) return null;
  const hi = pts.reduce((a, b) => (b.v > a.v ? b : a));
  const lo = pts.reduce((a, b) => (b.v < a.v ? b : a));
  if (hi.v === lo.v) return `${prefix}${fa ? 'همهٔ مقدارها برابرند' : 'All values are equal'} (${num(hi.v)})`;
  const total = pts.reduce((a, b) => a + b.v, 0);
  const canShare = SHARE_TYPES.has(type) && (agg === 'sum' || agg === 'count') && pts.every((p) => p.v >= 0) && total > 0;
  const share = (v: number) => (canShare ? ` — ${fa ? '' : ''}${pctText((v / total) * 100)}% ${fa ? 'از کل' : 'of the total'}` : '');
  const parts = [`${fa ? 'بیشترین' : 'Highest'}: ${hi.c} (${num(hi.v)}${share(hi.v)})`];
  parts.push(`${fa ? 'کمترین' : 'Lowest'}: ${lo.c} (${num(lo.v)}${pts.length > 2 ? share(lo.v) : ''})`);
  return prefix + parts.join(sep);
}
