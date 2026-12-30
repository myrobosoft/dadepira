import type { Cell, ColType } from './types';
import { jalaliMonthLength } from './numfmt';
import { faLetters } from './persianLetters';

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

/** Converts Persian/Arabic-Indic digits (and the Arabic decimal separator) to ASCII. */
export function normalizeDigits(s: string): string {
  let out = '';
  for (const ch of s) {
    const p = PERSIAN_DIGITS.indexOf(ch);
    if (p >= 0) {
      out += String(p);
      continue;
    }
    const a = ARABIC_DIGITS.indexOf(ch);
    if (a >= 0) {
      out += String(a);
      continue;
    }
    if (ch === '٫') out += '.';
    else if (ch === '٬') continue;
    else out += ch;
  }
  return out;
}

/** "1,234,567" / "1,234.5" / Persian "۱٬۲۳۴" or "۱،۲۳۴" → plain digits; anything that is not a proper thousands grouping is left alone. */
const GROUPED_RE = /^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$/;
export function stripGrouping(s: string): string {
  const t = s.replace(/\u060C/g, ',');
  return GROUPED_RE.test(t) ? t.replace(/,/g, '') : s;
}

/** Loose reading of text as a number: "12", " ۱۲ ", "1,234.5", "۱٬۲۳۴", "٣٫٥", "50%" (→ 0.5). Anything else → null. */
export function looseNumber(raw: string): number | null {
  const t = raw.trim();
  if (t === '') return null;
  const pm = /^(.*\S)\s*%$/.exec(t);
  const body = stripGrouping(normalizeDigits(pm ? pm[1] : t));
  if (!isNumber(body) && !/^[+-]?\d*\.?\d+$/.test(body)) return null;
  const n = Number(body);
  return Number.isFinite(n) ? (pm ? n / 100 : n) : null;
}

const INT_RE = /^[+-]?(0|[1-9]\d*)$/;
// A decimal point or an exponent is required, so plain digit strings are never "real"
// (that keeps leading-zero codes like 0912345 and over-long ids as text).
const REAL_RE = /^[+-]?((0|[1-9]\d*)\.\d*|\.\d+|(0|[1-9]\d*)(\.\d*)?[eE][+-]?\d+)$/;
const BOOL_RE = /^(true|false)$/i;
const DATE_RE =
  /^(\d{4})[-/](\d{2})[-/](\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;

function isDate(s: string): boolean {
  const m = DATE_RE.exec(s);
  if (!m) return false;
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  if (m[4] !== undefined && (Number(m[4]) > 23 || Number(m[5]) > 59)) return false;
  return true;
}

const JDATE_RE = /^(1[2-5]\d{2})[-/.](\d{1,2})[-/.](\d{1,2})$/;

/** Canonical Jalali text "YYYY/MM/DD" (ASCII digits, zero padded: sorts and compares correctly as text), or null. */
export function normalizeJdate(raw: string): string | null {
  const m = JDATE_RE.exec(normalizeDigits(raw.trim()));
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > jalaliMonthLength(y, mo)) return null;
  return `${y}/${String(mo).padStart(2, '0')}/${String(d).padStart(2, '0')}`;
}

const IMG_RE = /^data:image\/(png|jpeg|webp|gif);base64,[a-z0-9+/=]+$/i;
export function isImageData(s: string): boolean {
  return IMG_RE.test(s);
}

function isSafeInt(s: string): boolean {
  return INT_RE.test(s) && Math.abs(Number(s)) <= Number.MAX_SAFE_INTEGER;
}

function isNumber(s: string): boolean {
  return isSafeInt(s) || REAL_RE.test(s);
}

/**
 * Picks the narrowest type that fits every non-empty value.
 * Falls back to text. Entirely empty columns are text.
 */
export function detectType(values: ReadonlyArray<string | null | undefined>): ColType {
  let seen = 0;
  let allInt = true;
  let allReal = true;
  let allBool = true;
  let allDate = true;
  let allJ = true;
  let allImg = true;
  for (const raw of values) {
    if (raw === null || raw === undefined) continue;
    const v = raw.trim();
    if (v === '') continue;
    seen++;
    const n = stripGrouping(normalizeDigits(v));
    // 16 digits and more are card or account numbers: Excel keeps only 15, and summing them means nothing
    if ((allInt || allReal) && /^[+-]?\d{16,}$/.test(n)) allInt = allReal = false;
    if (allInt && !isSafeInt(n)) allInt = false;
    if (allReal && !isNumber(n)) allReal = false;
    if (allBool && !BOOL_RE.test(v)) allBool = false;
    if (allDate && !isDate(v)) allDate = false;
    if (allJ && normalizeJdate(v) === null) allJ = false;
    if (allImg && !isImageData(v)) allImg = false;
    if (!allInt && !allReal && !allBool && !allDate && !allJ && !allImg) return 'text';
  }
  if (seen === 0) return 'text';
  if (allInt) return 'integer';
  if (allReal) return 'real';
  if (allBool) return 'boolean';
  if (allImg) return 'image';
  if (allJ) return 'jdate';
  if (allDate) return 'date';
  return 'text';
}

/**
 * Converts a raw value to its stored representation for `type`.
 * Empty values become null. Returns `undefined` when the value cannot be
 * represented in that type (callers decide whether to store null or reject).
 */
export function coerce(raw: unknown, type: ColType): Cell | undefined {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'boolean') {
    if (type === 'boolean') return raw ? 1 : 0;
    if (type === 'integer' || type === 'real') return raw ? 1 : 0;
    return raw ? 'true' : 'false';
  }
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return null;
    switch (type) {
      case 'integer':
        return Number.isInteger(raw) ? raw : Math.trunc(raw);
      case 'real':
        return raw;
      case 'boolean':
        return raw === 0 ? 0 : 1;
      default:
        return String(raw);
    }
  }
  const s = String(raw).trim();
  if (s === '') return null;
  switch (type) {
    case 'integer': {
      const n = stripGrouping(normalizeDigits(s));
      if (isSafeInt(n)) return Number(n);
      if (REAL_RE.test(n)) return Math.trunc(Number(n));
      return undefined;
    }
    case 'real': {
      const n = stripGrouping(normalizeDigits(s));
      return isNumber(n) ? Number(n) : undefined;
    }
    case 'boolean': {
      const l = s.toLowerCase();
      if (l === 'true' || l === '1' || l === 'yes') return 1;
      if (l === 'false' || l === '0' || l === 'no') return 0;
      return undefined;
    }
    case 'date':
      return isDate(s) ? s : undefined;
    case 'jdate':
      return normalizeJdate(s) ?? undefined;
    case 'image':
      return isImageData(s) ? s : undefined;
    default:
      return type === 'text' ? faLetters(String(raw)) : String(raw);
  }
}

/** Human-readable form of a stored cell for a given column type. */
export function displayCell(value: Cell, type: ColType): string {
  if (value === null) return '';
  if (type === 'boolean') return value === 1 || value === '1' ? 'true' : 'false';
  if (type === 'image') return '🖼';
  if (type === 'file') return String(value);
  return String(value);
}
