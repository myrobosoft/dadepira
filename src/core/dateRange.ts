import { jalaliToSerial, serialFromUtc, serialToJalali, serialToParts } from './numfmt';
import { dateToSerial } from './sqlExtra';
import type { DateRange } from './types';

export const RANGE_PRESETS: DateRange['preset'][] = ['today', 'last7', 'last30', 'thisMonth', 'lastMonth', 'thisYear', 'lastYear', 'custom'];

/** Today's Excel serial in the local time zone. */
export function todaySerial(now: Date = new Date()): number {
  return serialFromUtc(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

function monthSpan(cal: 'g' | 'j', y: number, m: number): [number, number] {
  const ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1;
  return cal === 'j' ? [jalaliToSerial(y, m, 1), jalaliToSerial(ny, nm, 1) - 1] : [serialFromUtc(y, m, 1), serialFromUtc(ny, nm, 1) - 1];
}
function yearSpan(cal: 'g' | 'j', y: number): [number, number] {
  return cal === 'j' ? [jalaliToSerial(y, 1, 1), jalaliToSerial(y + 1, 1, 1) - 1] : [serialFromUtc(y, 1, 1), serialFromUtc(y + 1, 1, 1) - 1];
}

/** Inclusive serial bounds of a range ("this month" follows the Jalali calendar when `cal` is 'j'). null = open end. */
export function resolveRange(r: DateRange, today: number = todaySerial()): { from: number | null; to: number | null } {
  const cal = r.cal ?? 'g';
  const cur = cal === 'j' ? serialToJalali(today) : (() => { const p = serialToParts(today); return { y: p.y, m: p.m, d: p.d }; })();
  switch (r.preset) {
    case 'today': return { from: today, to: today };
    case 'last7': return { from: today - 6, to: today };
    case 'last30': return { from: today - 29, to: today };
    case 'thisMonth': { const [a, b] = monthSpan(cal, cur.y, cur.m); return { from: a, to: b }; }
    case 'lastMonth': { const [a, b] = cur.m === 1 ? monthSpan(cal, cur.y - 1, 12) : monthSpan(cal, cur.y, cur.m - 1); return { from: a, to: b }; }
    case 'thisYear': { const [a, b] = yearSpan(cal, cur.y); return { from: a, to: b }; }
    case 'lastYear': { const [a, b] = yearSpan(cal, cur.y - 1); return { from: a, to: b }; }
    case 'custom': return { from: r.from ? dateToSerial(r.from) : null, to: r.to ? dateToSerial(r.to) : null };
  }
}

/** True when the cell holds a date inside the range (cells that are not dates never match). */
export function inRange(cell: unknown, bounds: { from: number | null; to: number | null }): boolean {
  const s = dateToSerial(cell);
  if (s === null) return false;
  return (bounds.from === null || s >= bounds.from) && (bounds.to === null || s <= bounds.to);
}
