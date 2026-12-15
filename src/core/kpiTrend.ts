import { combineW, toNumber } from './chartData';
import type { Cell, ChartAgg, QueryResult } from './types';

export interface KpiTrend {
  /** One point per period, oldest first. */
  points: { label: string; value: number }[];
  last: { label: string; value: number } | null;
  prev: { label: string; value: number } | null;
  /** last − previous. */
  delta: number | null;
  /** Change in percent of |previous| (null when the previous value is 0). */
  pct: number | null;
  /** 'up' | 'down' | 'flat' by sign of the change. */
  dir: 'up' | 'down' | 'flat' | null;
}

const EMPTY: KpiTrend = { points: [], last: null, prev: null, delta: null, pct: null, dir: null };

/** Order periods: all numbers → numeric, all date-like → by time, otherwise first-appearance order. */
export function orderPeriods(keys: string[]): string[] {
  const nums = keys.map((k) => (k.trim() !== '' && Number.isFinite(Number(k)) ? Number(k) : null));
  if (nums.every((n) => n !== null)) return keys.map((k, i) => [k, nums[i]!] as const).sort((a, b) => a[1] - b[1]).map((p) => p[0]);
  const times = keys.map((k) => (/\d/.test(k) ? Date.parse(k) : NaN));
  if (times.every((n) => Number.isFinite(n))) return keys.map((k, i) => [k, times[i]] as const).sort((a, b) => a[1] - b[1]).map((p) => p[0]);
  return keys;
}

/** The KPI value per period (rows grouped by `trendCol`), and how the last period changed against the one before. */
export function kpiTrend(result: Pick<QueryResult, 'columns'>, rows: Cell[][], col: string, trendCol: string, agg: ChartAgg, weight?: string): KpiTrend {
  const vi = result.columns.indexOf(col);
  const ti = result.columns.indexOf(trendCol);
  if (ti < 0 || (vi < 0 && agg !== 'count')) return EMPTY;
  const wi = weight ? result.columns.indexOf(weight) : -1;
  const groups = new Map<string, { v: number[]; w: number[] }>();
  for (const r of rows) {
    const raw = r[ti];
    if (raw === null || raw === undefined || raw === '') continue;
    const key = String(raw);
    const n = agg === 'count' ? 1 : toNumber(r[vi]);
    if (n === null) continue;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { v: [], w: [] }));
    g.v.push(n);
    if (wi >= 0) g.w.push(toNumber(r[wi]) ?? 0);
  }
  const points = orderPeriods([...groups.keys()]).map((label) => {
    const g = groups.get(label)!;
    return { label, value: combineW(g.v, wi >= 0 ? g.w : undefined, agg) };
  });
  if (points.length === 0) return EMPTY;
  const last = points[points.length - 1];
  const prev = points.length > 1 ? points[points.length - 2] : null;
  if (!prev) return { points, last, prev: null, delta: null, pct: null, dir: null };
  const delta = last.value - prev.value;
  const pct = prev.value === 0 ? null : (delta / Math.abs(prev.value)) * 100;
  return { points, last, prev, delta, pct, dir: delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat' };
}
