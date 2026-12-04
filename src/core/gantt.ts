// Gantt chart data. Columns come from a query: label, start day, end day, optional progress %, optional "today" day.
// Days are whole numbers since 1970-01-01 (SQLite: CAST(julianday(d) - 2440587.5 AS INTEGER)).
import type { Cell } from './types';

export interface GanttItem { label: string; start: number; end: number; pct: number | null }
export interface GanttData { items: GanttItem[]; today: number | null; min: number; max: number }

export const dayToIso = (d: number): string => new Date(d * 86400000).toISOString().slice(0, 10);

const num = (v: Cell): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Rows with a valid start and end (end before start is swapped). Progress is limited to 0–100. */
export function ganttData(columns: string[], rows: Cell[][], x: string, y: string[]): GanttData | null {
  const ix = columns.indexOf(x);
  const [is, ie, ip, it] = [0, 1, 2, 3].map((k) => (y[k] ? columns.indexOf(y[k]) : -1));
  if (ix < 0 || is < 0 || ie < 0) return null;
  const items: GanttItem[] = [];
  let today: number | null = null;
  for (const r of rows) {
    const a = num(r[is]), b = num(r[ie]);
    if (it >= 0 && today === null) today = num(r[it]);
    if (a === null || b === null) continue;
    const p = ip >= 0 ? num(r[ip]) : null;
    items.push({ label: String(r[ix] ?? ''), start: Math.min(a, b), end: Math.max(a, b), pct: p === null ? null : Math.min(100, Math.max(0, p)) });
  }
  if (!items.length) return null;
  let min = Math.min(...items.map((i) => i.start)), max = Math.max(...items.map((i) => i.end));
  if (today !== null) { min = Math.min(min, today); max = Math.max(max, today); }
  if (max === min) max = min + 1;
  return { items, today, min, max };
}

/** Evenly spaced tick days between min and max (about `n` of them, on whole-day steps of 1, 2, 5, 7, 14, 30…). */
export function dayTicks(min: number, max: number, n: number): number[] {
  const span = max - min;
  const raw = span / Math.max(1, n);
  const steps = [1, 2, 5, 7, 14, 30, 60, 90, 180, 365];
  const step = steps.find((s) => s >= raw) ?? 365;
  const out: number[] = [];
  for (let d = Math.ceil(min / step) * step; d <= max; d += step) out.push(d);
  return out;
}
