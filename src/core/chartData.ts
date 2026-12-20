import { forecastSeries, type ForecastPoint } from './forecast';
import { inRange, resolveRange } from './dateRange';
import type { Cell, ChartAgg, DashFilter, QueryResult, Widget } from './types';

export const EMPTY_LABEL = '(empty)';

/** Text used for a cell when it is a category or filter value. */
export function labelOf(v: Cell | undefined): string {
  return v === null || v === undefined || v === '' ? '' : String(v);
}

export function toNumber(v: Cell | undefined): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

/** True when most non-empty values in a column are numeric. */
export function isNumericColumn(result: Pick<QueryResult, 'rows'>, col: number): boolean {
  let seen = 0;
  let nums = 0;
  for (const r of result.rows) {
    const v = r[col];
    if (v === null || v === undefined || v === '') continue;
    seen++;
    if (typeof v === 'number') nums++;
    if (seen >= 200) break;
  }
  return seen > 0 && nums / seen >= 0.9;
}

/**
 * Applies global filters to a result. Filters on columns the result does not have are ignored,
 * and so are filters created by `selfId` (that widget shows the selection instead).
 */
export function filterRows(result: Pick<QueryResult, 'columns' | 'rows'>, filters: DashFilter[], selfId?: string, today?: number): Cell[][] {
  const active = filters
    .filter((f) => (f.range || f.values.length > 0) && (selfId === undefined || f.sourceWidgetId !== selfId))
    .map((f) => ({ idx: result.columns.indexOf(f.column), set: f.range ? null : new Set(f.values), bounds: f.range ? resolveRange(f.range, today) : null }))
    .filter((f) => f.idx >= 0);
  if (active.length === 0) return result.rows;
  return result.rows.filter((r) => active.every((f) => (f.bounds ? inRange(r[f.idx], f.bounds) : f.set!.has(labelOf(r[f.idx])))));
}

export function combine(values: number[], agg: ChartAgg): number {
  if (values.length === 0) return 0;
  switch (agg) {
    case 'sum':
      return values.reduce((a, b) => a + b, 0);
    case 'avg':
      return values.reduce((a, b) => a + b, 0) / values.length;
    case 'min':
      return Math.min(...values);
    case 'max':
      return Math.max(...values);
    case 'count':
      return values.length;
  }
}

/** Like `combine`, but every value carries a weight (count = Σw, sum = Σw·x, avg = Σw·x / Σw). Without weights it is `combine`. */
export function combineW(values: number[], weights: number[] | undefined, agg: ChartAgg): number {
  if (!weights) return combine(values, agg);
  if (values.length === 0) return 0;
  if (agg === 'min' || agg === 'max') return combine(values, agg);
  let sw = 0;
  let sx = 0;
  for (let i = 0; i < values.length; i++) { sw += weights[i]; sx += weights[i] * values[i]; }
  return agg === 'avg' ? (sw > 0 ? sx / sw : 0) : sx; // count: the values are 1s, so Σw·1 = Σw
}

export interface Series {
  name: string;
  values: (number | null)[];
  /** drawn as a dashed line (forecast and its band) */
  dashed?: boolean;
}

export interface CategoryData {
  categories: string[];
  series: Series[];
}

/**
 * Groups rows by the category column and combines each value column per group.
 * Rows that share a category are merged with `agg`, so a plain join result can be charted without SQL grouping.
 * `limit` keeps the biggest N categories (by the first series) and folds the rest into `otherLabel` when given.
 */
export function categoryData(
  result: Pick<QueryResult, 'columns'>,
  rows: Cell[][],
  w: Pick<Widget, 'x' | 'y' | 'agg' | 'sort' | 'limit'> & { order?: string[]; weight?: string },
  otherLabel?: string,
): CategoryData {
  const xi = result.columns.indexOf(w.x);
  const yis = w.y.map((c) => result.columns.indexOf(c)).filter((i) => i >= 0);
  const names = yis.map((i) => result.columns[i]);
  const wi = w.weight ? result.columns.indexOf(w.weight) : -1;
  const order: string[] = [];
  const groups = new Map<string, number[][]>();
  const wgroups = new Map<string, number[][]>();

  for (const r of rows) {
    const key = xi >= 0 ? labelOf(r[xi]) : '';
    let g = groups.get(key);
    if (!g) {
      g = yis.map(() => []);
      groups.set(key, g);
      wgroups.set(key, yis.map(() => []));
      order.push(key);
    }
    yis.forEach((yi, k) => {
      const n = w.agg === 'count' ? 1 : toNumber(r[yi]); // count = number of rows, nulls included
      if (n !== null) { g![k].push(n); if (wi >= 0) wgroups.get(key)![k].push(toNumber(r[wi]) ?? 0); }
    });
  }

  let cats = order.map((key) => {
    const g = groups.get(key)!;
    return { key, vals: g.map((vs, k) => (vs.length === 0 ? null : combineW(vs, wi >= 0 ? wgroups.get(key)![k] : undefined, w.agg))) as (number | null)[] };
  });

  if (w.order?.length) {
    const have = new Map(cats.map((c) => [c.key, c]));
    const zero = w.agg === 'count' || w.agg === 'sum';
    const listed = w.order.filter((k) => have.has(k) || zero).map((k) => have.get(k) ?? { key: k, vals: names.map(() => 0) as (number | null)[] });
    const rest = cats.filter((c) => !w.order!.includes(c.key));
    cats = [...listed, ...rest];
  }

  if (w.sort !== 'none' && cats.length > 0) {
    const dir = w.sort === 'asc' ? 1 : -1;
    cats = cats.slice().sort((a, b) => ((a.vals[0] ?? 0) - (b.vals[0] ?? 0)) * dir);
  }

  if (w.limit > 0 && cats.length > w.limit) {
    // "top N" always means biggest, whatever the display order
    const ranked = cats.slice().sort((a, b) => (b.vals[0] ?? 0) - (a.vals[0] ?? 0));
    const keep = new Set(ranked.slice(0, w.limit).map((c) => c.key));
    const rest = cats.filter((c) => !keep.has(c.key));
    cats = cats.filter((c) => keep.has(c.key));
    if (otherLabel && rest.length > 0) {
      const restVals = names.map((_, k) => {
        const vs = rest.map((c) => c.vals[k]).filter((v): v is number => v !== null);
        return vs.length === 0 ? null : vs.reduce((a, b) => a + b, 0);
      });
      cats.push({ key: otherLabel, vals: restVals });
    }
  }

  return {
    categories: cats.map((c) => (c.key === '' ? EMPTY_LABEL : c.key)),
    series: names.map((name, k) => ({ name, values: cats.map((c) => c.vals[k]) })),
  };
}

export interface ScatterPoint {
  x: number;
  y: number;
  label: string;
}

export function scatterData(result: Pick<QueryResult, 'columns'>, rows: Cell[][], xCol: string, yCol: string, labelCol?: string): ScatterPoint[] {
  const xi = result.columns.indexOf(xCol);
  const yi = result.columns.indexOf(yCol);
  const li = labelCol ? result.columns.indexOf(labelCol) : -1;
  if (xi < 0 || yi < 0) return [];
  const out: ScatterPoint[] = [];
  for (const r of rows) {
    const x = toNumber(r[xi]);
    const y = toNumber(r[yi]);
    if (x !== null && y !== null) out.push({ x, y, label: li >= 0 ? labelOf(r[li]) : '' });
  }
  return out;
}

export function kpiValue(result: Pick<QueryResult, 'columns'>, rows: Cell[][], col: string, agg: ChartAgg, weight?: string): number | null {
  const i = result.columns.indexOf(col);
  if (i < 0) return null;
  const wi = weight ? result.columns.indexOf(weight) : -1;
  const nums: number[] = [];
  const ws: number[] = [];
  for (const r of rows) {
    if (agg === 'count') {
      nums.push(1); // number of rows
      if (wi >= 0) ws.push(toNumber(r[wi]) ?? 0);
    } else {
      const n = toNumber(r[i]);
      if (n !== null) { nums.push(n); if (wi >= 0) ws.push(toNumber(r[wi]) ?? 0); }
    }
  }
  return nums.length === 0 ? null : combineW(nums, wi >= 0 ? ws : undefined, agg);
}

// ------------------------------------------------------------------ scales

/** "Nice" axis: round bounds and a step from 1/2/5 x 10^n. Always includes 0 when `zero` is set. */
export function niceScale(min: number, max: number, count = 5, zero = true): { min: number; max: number; ticks: number[] } {
  if (zero) {
    min = Math.min(0, min);
    max = Math.max(0, max);
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) return { min: 0, max: 1, ticks: [0, 1] };
  if (min === max) {
    if (max === 0) return { min: 0, max: 1, ticks: [0, 0.5, 1] };
    max = max + Math.abs(max) * 0.1;
    min = min - Math.abs(min) * (zero ? 0 : 0.1);
  }
  const raw = (max - min) / Math.max(1, count);
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.abs(v) < step * 1e-9 ? 0 : Number(v.toPrecision(12)));
  return { min: lo, max: hi, ticks };
}

/** 0, 1.2K, 3.4M ... (axis ticks and labels). Locale only changes the digits. */
export function formatCompact(n: number, locale = 'en-US'): string {
  return new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(n);
}

export function formatFull(n: number, locale = 'en-US'): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(n);
}

// --------------------------------------------------------------- histogram

export interface HistogramBin {
  lo: number;
  hi: number;
  count: number;
}

/** Counts how many values of a numeric column fall into `bins` equal-width intervals (the last one includes its upper edge). */
export function histogramBins(result: Pick<QueryResult, 'columns'>, rows: Cell[][], col: string, bins = 10): HistogramBin[] {
  const i = result.columns.indexOf(col);
  if (i < 0) return [];
  const vals: number[] = [];
  for (const r of rows) {
    const n = toNumber(r[i]);
    if (n !== null) vals.push(n);
  }
  if (vals.length === 0) return [];
  const k = Math.max(1, Math.min(60, Math.floor(bins) || 10));
  let min = Math.min(...vals);
  let max = Math.max(...vals);
  if (min === max) {
    min -= 0.5;
    max += 0.5;
  }
  const step = (max - min) / k;
  const out: HistogramBin[] = Array.from({ length: k }, (_, b) => ({ lo: min + b * step, hi: min + (b + 1) * step, count: 0 }));
  for (const v of vals) out[Math.min(k - 1, Math.floor((v - min) / step))].count++;
  return out;
}

const short = (n: number) => String(Number(n.toPrecision(3)));

/** Histogram as chart data (one "count" series), so it can use the ordinary column chart and table view. */
export function histogramData(result: Pick<QueryResult, 'columns'>, rows: Cell[][], col: string, bins: number, countLabel: string): CategoryData {
  const b = histogramBins(result, rows, col, bins);
  return { categories: b.map((x) => `${short(x.lo)}–${short(x.hi)}`), series: [{ name: countLabel, values: b.map((x) => x.count) }] };
}

// ----------------------------------------------------------------- box plot

export interface BoxGroup {
  name: string;
  n: number;
  min: number;
  q1: number;
  median: number;
  q3: number;
  max: number;
  /** Whiskers reach the most extreme values within 1.5 × IQR of the box; `lo` / `hi` are those values. */
  lo: number;
  hi: number;
  outliers: number[];
}

/** Quantile of a sorted array by linear interpolation (the same rule as Excel's QUARTILE.INC and R's default). */
export function quantileSorted(sorted: number[], p: number): number {
  if (sorted.length === 0) return NaN;
  const pos = (sorted.length - 1) * p;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

/**
 * Five-number summary and outliers of `valCol` for each value of `catCol` (all rows as one group when `catCol` is empty).
 * Groups keep first-seen order; with `limit` > 0 only the `limit` biggest groups (most values) stay.
 * Empty and non-numeric values are left out.
 */
export function boxData(result: Pick<QueryResult, 'columns'>, rows: Cell[][], catCol: string, valCol: string, limit = 0): BoxGroup[] {
  const vi = result.columns.indexOf(valCol);
  const ci = catCol ? result.columns.indexOf(catCol) : -1;
  if (vi < 0 || (catCol && ci < 0)) return [];
  const groups = new Map<string, number[]>();
  for (const r of rows) {
    const n = toNumber(r[vi]);
    if (n === null) continue;
    const key = ci < 0 ? valCol : labelOf(r[ci]) || EMPTY_LABEL;
    const arr = groups.get(key);
    if (arr) arr.push(n);
    else groups.set(key, [n]);
  }
  let out: BoxGroup[] = [];
  for (const [name, vals] of groups) {
    vals.sort((a, b) => a - b);
    const q1 = quantileSorted(vals, 0.25);
    const q3 = quantileSorted(vals, 0.75);
    const fence = 1.5 * (q3 - q1);
    const inside = vals.filter((v) => v >= q1 - fence && v <= q3 + fence);
    out.push({
      name, n: vals.length, min: vals[0], q1, median: quantileSorted(vals, 0.5), q3, max: vals[vals.length - 1],
      lo: inside[0] ?? q1, hi: inside[inside.length - 1] ?? q3,
      outliers: vals.filter((v) => v < q1 - fence || v > q3 + fence),
    });
  }
  if (limit > 0 && out.length > limit) {
    const keep = new Set([...out].sort((a, b) => b.n - a.n).slice(0, limit).map((g) => g.name));
    out = out.filter((g) => keep.has(g.name));
  }
  return out;
}

// ------------------------------------------------------------------- gauge

/** value / target limited to 0..1 (target <= 0 gives 0). The unclamped percentage is `value / target`. */
export function gaugeRatio(value: number | null, target: number | undefined): number {
  if (value === null || !target || target <= 0) return 0;
  return Math.max(0, Math.min(1, value / target));
}

// ---------------------------------------------------------------- forecast

/**
 * Adds a forecast of the first series to a category chart: `periods` more categories ("+1", "+2"…) and three dashed series
 * (the forecast and its 95 % band). The categories must already be in time order. Returns null when the series has gaps or is too short.
 */
export function withForecast(data: CategoryData, f: { periods: number; season?: number }, names: { forecast: string; low: string; high: string; next: (k: number) => string }): CategoryData | null {
  const base = data.series[0];
  if (!base || base.values.some((v) => v === null)) return null;
  const periods = Math.max(1, Math.min(60, Math.floor(f.periods)));
  const r = forecastSeries(base.values as number[], periods, f.season ?? 0);
  if (!r) return null;
  const n = base.values.length;
  const pad = (pick: (p: ForecastPoint) => number): (number | null)[] => [
    ...Array<number | null>(n - 1).fill(null),
    base.values[n - 1] as number, // the dashed line starts at the last real point
    ...r.points.map(pick),
  ];
  return {
    categories: [...data.categories, ...Array.from({ length: periods }, (_, k) => names.next(k + 1))],
    series: [
      ...data.series.map((s) => ({ ...s, values: [...s.values, ...Array<number | null>(periods).fill(null)] })),
      { name: names.forecast, values: pad((p) => p.value), dashed: true },
      { name: names.low, values: pad((p) => p.lo), dashed: true },
      { name: names.high, values: pad((p) => p.hi), dashed: true },
    ],
  };
}
