// Date helpers for date (Gregorian text) and jdate (Jalali text) columns: parts, calendar conversion, differences.
import type { Cell, Column, Table } from './types';
import { jalaliToSerial, serialFromUtc, serialToJalali, serialToParts } from './numfmt';
import { normalizeJdate } from './typeDetect';

export type DatePart = 'year' | 'month' | 'day' | 'weekday' | 'jyear' | 'jmonth' | 'jday' | 'jweekday' | 'toJalali' | 'toGregorian';
export const DATE_PARTS: DatePart[] = ['year', 'month', 'day', 'weekday', 'jyear', 'jmonth', 'jday', 'jweekday', 'toJalali', 'toGregorian'];
export type DateError = 'not_date' | 'bad_pair' | 'name_used' | 'no_dates';

const G_RE = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/;
const pad = (n: number) => String(n).padStart(2, '0');

/** Day number (Excel-style serial, time ignored) of a stored date / jdate cell, or null. */
export function cellSerial(v: Cell, type: Column['type']): number | null {
  if (typeof v !== 'string') return null;
  if (type === 'jdate') {
    const n = normalizeJdate(v);
    if (!n) return null;
    const [y, m, d] = n.split('/').map(Number);
    return jalaliToSerial(y, m, d);
  }
  const m = G_RE.exec(v.trim());
  if (!m) return null;
  const s = serialFromUtc(Number(m[1]), Number(m[2]), Number(m[3]));
  const back = serialToParts(s);
  return back.y === Number(m[1]) && back.m === Number(m[2]) && back.d === Number(m[3]) ? s : null; // rejects 2024-02-31
}

const isDateCol = (c: Column) => c.type === 'date' || c.type === 'jdate';
const SUFFIX: Record<DatePart, string> = { year: 'year', month: 'month', day: 'day', weekday: 'weekday', jyear: 'jyear', jmonth: 'jmonth', jday: 'jday', jweekday: 'jweekday', toJalali: 'jalali', toGregorian: 'gregorian' };

/** Monday = 1 … Sunday = 7 */
const isoWeekday = (serial: number) => { const w = new Date(Date.UTC(1899, 11, 30) + serial * 86400000).getUTCDay(); return w === 0 ? 7 : w; };

export function dateColumn(table: Table, col: number, part: DatePart): { column: Column; values: Cell[] } | { error: DateError } {
  const c = table.columns[col];
  if (!isDateCol(c)) return { error: 'not_date' };
  if (part === 'toJalali' && c.type !== 'date') return { error: 'bad_pair' };
  if (part === 'toGregorian' && c.type !== 'jdate') return { error: 'bad_pair' };
  const ser = table.rows.map((r) => cellSerial(r[col], c.type));
  if (!ser.some((s) => s !== null)) return { error: 'no_dates' };
  const f = (s: number): Cell => {
    const g = serialToParts(s), j = serialToJalali(s);
    switch (part) {
      case 'year': return g.y; case 'month': return g.m; case 'day': return g.d;
      case 'weekday': return isoWeekday(s);
      case 'jyear': return j.y; case 'jmonth': return j.m; case 'jday': return j.d;
      case 'jweekday': return ((isoWeekday(s) + 1) % 7) + 1; // Saturday = 1 … Friday = 7
      case 'toJalali': return `${j.y}/${pad(j.m)}/${pad(j.d)}`;
      case 'toGregorian': return `${g.y}-${pad(g.m)}-${pad(g.d)}`;
    }
  };
  const type: Column['type'] = part === 'toJalali' ? 'jdate' : part === 'toGregorian' ? 'date' : 'integer';
  return { column: { name: `${c.name}_${SUFFIX[part]}`, type }, values: ser.map((s) => (s === null ? null : f(s))) };
}

/** Whole days from column `from` to column `to` (to − from); the two columns may use different calendars. */
export function dateDiffColumn(table: Table, from: number, to: number, name?: string): { column: Column; values: Cell[] } | { error: DateError } {
  const a = table.columns[from], b = table.columns[to];
  if (!isDateCol(a) || !isDateCol(b) || from === to) return { error: 'bad_pair' };
  const values = table.rows.map((r) => { const x = cellSerial(r[from], a.type), y = cellSerial(r[to], b.type); return x === null || y === null ? null : y - x; });
  if (!values.some((v) => v !== null)) return { error: 'no_dates' };
  return { column: { name: name?.trim() || `${b.name}_minus_${a.name}`, type: 'integer' }, values };
}

/** Inserts a computed column right after `after`. */
export function insertColumn(table: Table, after: number, r: { column: Column; values: Cell[] }): { table: Table } | { error: DateError } {
  if (table.columns.some((c) => c.name === r.column.name)) return { error: 'name_used' };
  return { table: { ...table, columns: [...table.columns.slice(0, after + 1), r.column, ...table.columns.slice(after + 1)], rows: table.rows.map((row, i) => [...row.slice(0, after + 1), r.values[i], ...row.slice(after + 1)]) } };
}
