// Group dates by year / quarter / month in the Gregorian OR the Jalali calendar (pivot tables, reports).
import type { Cell } from './types';
import { jalaliToSerial, serialFromUtc, serialToJalali, serialToParts, toLatinDigits, toPersianDigits } from './numfmt';

export type DateGroup = 'year' | 'quarter' | 'yearmonth' | 'monthno' | 'jyear' | 'jquarter' | 'jyearmonth' | 'jmonthno';

export const DATE_GROUPS: { id: DateGroup; en: string; fa: string }[] = [
  { id: 'year', en: 'Year (Gregorian)', fa: 'سال (میلادی)' },
  { id: 'quarter', en: 'Quarter (Gregorian)', fa: 'فصل (میلادی)' },
  { id: 'yearmonth', en: 'Year + month (Gregorian)', fa: 'سال و ماه (میلادی)' },
  { id: 'monthno', en: 'Month only (Gregorian)', fa: 'فقط ماه (میلادی)' },
  { id: 'jyear', en: 'Year (Jalali)', fa: 'سال (شمسی)' },
  { id: 'jquarter', en: 'Quarter (Jalali)', fa: 'فصل (شمسی)' },
  { id: 'jyearmonth', en: 'Year + month (Jalali)', fa: 'سال و ماه (شمسی)' },
  { id: 'jmonthno', en: 'Month only (Jalali)', fa: 'فقط ماه (شمسی)' },
];

export const JALALI_MONTHS_FA = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
export const JALALI_MONTHS_EN = ['Farvardin', 'Ordibehesht', 'Khordad', 'Tir', 'Mordad', 'Shahrivar', 'Mehr', 'Aban', 'Azar', 'Dey', 'Bahman', 'Esfand'];
export const GREG_MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const GREG_MONTHS_FA = ['ژانویه', 'فوریه', 'مارس', 'آوریل', 'مه', 'ژوئن', 'ژوئیه', 'اوت', 'سپتامبر', 'اکتبر', 'نوامبر', 'دسامبر'];

const DATE_TEXT = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T].*)?$/;

/** Day serial of a cell holding a date: an Excel serial number, or text like 2026-03-12 / 1405/01/15
 *  (a 4-digit year below 1700 is read as Jalali). Null when it is not a date. */
export function dateSerialOf(v: Cell | undefined): number | null {
  if (typeof v === 'number') return isFinite(v) && v >= 1 && v < 2958466 ? Math.floor(v) : null;
  if (typeof v !== 'string') return null;
  const m = DATE_TEXT.exec(toLatinDigits(v.trim()));
  if (!m) return null;
  const y = +m[1], mo = +m[2], d = +m[3];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  if (y < 1700) {
    if (d > (mo <= 6 ? 31 : mo <= 11 ? 30 : 30)) return null;
    const s = jalaliToSerial(y, mo, d);
    const back = serialToJalali(s);
    return back.y === y && back.m === mo && back.d === d ? s : null; // 1405/12/30 only in a leap year
  }
  const s = serialFromUtc(y, mo, d);
  const back = serialToParts(s);
  return back.y === y && back.m === mo && back.d === d ? s : null;
}

const p2 = (n: number) => String(n).padStart(2, '0');

/** The group a date falls in, as a sortable label ("2026-03", "۱۴۰۵/۰۳" …); null when not a date.
 *  Jalali labels are always Persian text (Persian digits, Persian month names); `names` appends the month name
 *  (Gregorian months in that language). */
export function dateGroupLabel(v: Cell | undefined, g: DateGroup, names?: 'fa' | 'en'): string | null {
  const s = dateSerialOf(v);
  if (s === null) return null;
  const j = g[0] === 'j';
  const x = j ? serialToJalali(s) : serialToParts(s);
  const nm = (m: number) => (names ? ` ${(j ? JALALI_MONTHS_FA : names === 'fa' ? GREG_MONTHS_FA : GREG_MONTHS_EN)[m - 1]}` : '');
  const sep = j ? '/' : '-';
  const out = (t: string) => (j ? toPersianDigits(t) : t);
  switch (g) {
    case 'year': case 'jyear': return out(String(x.y));
    case 'quarter': return `${x.y}-Q${Math.ceil(x.m / 3)}`;
    case 'jquarter': return out(`${x.y} - فصل ${Math.ceil(x.m / 3)}`);
    case 'yearmonth': case 'jyearmonth': return out(`${x.y}${sep}${p2(x.m)}`) + nm(x.m);
    case 'monthno': case 'jmonthno': return out(p2(x.m)) + nm(x.m);
  }
}
