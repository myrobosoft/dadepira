// Dates (Gregorian + Jalali), number formats and typed-input parsing for the sheet.
import { isErr } from './a1';

// ------------------------------------------------------------------ dates

const EPOCH = Date.UTC(1899, 11, 30);
const DAY = 86_400_000;

export const serialFromUtc = (y: number, m: number, d: number): number => Math.round((Date.UTC(y, m - 1, d) - EPOCH) / DAY);

export function serialToParts(n: number): { y: number; m: number; d: number; hh: number; mm: number; ss: number } {
  const whole = Math.floor(n);
  const dt = new Date(EPOCH + whole * DAY);
  const frac = Math.round((n - whole) * 86400);
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate(), hh: Math.floor(frac / 3600) % 24, mm: Math.floor(frac / 60) % 60, ss: frac % 60 };
}

export const todaySerial = (): number => {
  const n = new Date();
  return serialFromUtc(n.getFullYear(), n.getMonth() + 1, n.getDate());
};
export const nowSerial = (): number => {
  const n = new Date();
  return todaySerial() + (n.getHours() * 3600 + n.getMinutes() * 60 + n.getSeconds()) / 86400;
};

// Jalali calendar (algorithm of jalaali-js)
const BREAKS = [-61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192, 2262, 2324, 2394, 2456, 3178];
const div = (a: number, b: number) => Math.trunc(a / b);
const mod = (a: number, b: number) => a - Math.trunc(a / b) * b;

function jalCal(jy: number): { leap: number; gy: number; march: number } {
  const bl = BREAKS.length;
  let gy = jy + 621;
  let leapJ = -14;
  let jp = BREAKS[0];
  let jump = 0;
  for (let i = 1; i < bl; i++) {
    const jm = BREAKS[i];
    jump = jm - jp;
    if (jy < jm) break;
    leapJ += div(jump, 33) * 8 + div(mod(jump, 33), 4);
    jp = jm;
  }
  let n = jy - jp;
  leapJ += div(n, 33) * 8 + div(mod(n, 33) + 3, 4);
  if (mod(jump, 33) === 4 && jump - n === 4) leapJ += 1;
  const leapG = div(gy, 4) - div((div(gy, 100) + 1) * 3, 4) - 150;
  const march = 20 + leapJ - leapG;
  if (jump - n < 6) n = n - jump + div(jump + 4, 33) * 33;
  let leap = mod(mod(n + 1, 33) - 1, 4);
  if (leap === -1) leap = 4;
  gy = jy + 621;
  return { leap, gy, march };
}
function g2d(gy: number, gm: number, gd: number): number {
  let d = div((gy + div(gm - 8, 6) + 100100) * 1461, 4) + div(153 * mod(gm + 9, 12) + 2, 5) + gd - 34840408;
  d = d - div(div(gy + 100100 + div(gm - 8, 6), 100) * 3, 4) + 752;
  return d;
}
function d2g(jdn: number): { gy: number; gm: number; gd: number } {
  let j = 4 * jdn + 139361631;
  j = j + div(div(4 * jdn + 183187720, 146097) * 3, 4) * 4 - 3908;
  const i = div(mod(j, 1461), 4) * 5 + 308;
  const gd = div(mod(i, 153), 5) + 1;
  const gm = mod(div(i, 153), 12) + 1;
  const gy = div(j, 1461) - 100100 + div(8 - gm, 6);
  return { gy, gm, gd };
}
function j2d(jy: number, jm: number, jd: number): number {
  const r = jalCal(jy);
  return g2d(r.gy, 3, r.march) + (jm - 1) * 31 - div(jm, 7) * (jm - 7) + jd - 1;
}
function d2j(jdn: number): { jy: number; jm: number; jd: number } {
  const gy = d2g(jdn).gy;
  let jy = gy - 621;
  const r = jalCal(jy);
  const jdn1f = g2d(gy, 3, r.march);
  let k = jdn - jdn1f;
  if (k >= 0) {
    if (k <= 185) return { jy, jm: 1 + div(k, 31), jd: mod(k, 31) + 1 };
    k -= 186;
  } else {
    jy -= 1;
    k += 179;
    if (r.leap === 1) k += 1;
  }
  return { jy, jm: 7 + div(k, 30), jd: mod(k, 30) + 1 };
}

export function serialToJalali(n: number): { y: number; m: number; d: number } {
  const p = serialToParts(n);
  const j = d2j(g2d(p.y, p.m, p.d));
  return { y: j.jy, m: j.jm, d: j.jd };
}
export function jalaliToSerial(y: number, m: number, d: number): number {
  const g = d2g(j2d(y, m, d));
  return serialFromUtc(g.gy, g.gm, g.gd);
}
export const isJalaliLeap = (y: number): boolean => jalCal(y).leap === 0;
export function jalaliMonthLength(y: number, m: number): number {
  return m <= 6 ? 31 : m <= 11 ? 30 : isJalaliLeap(y) ? 30 : 29;
}

import { formatCustom, formatTextCode } from './numcode';

// ------------------------------------------------------------ number formats

export type NumFmt = 'custom' | 'general' | 'number' | 'currency' | 'percent' | 'date' | 'jdate' | 'time' | 'sci' | 'text';
export const NUM_FMTS: NumFmt[] = ['general', 'custom', 'number', 'currency', 'percent', 'date', 'jdate', 'time', 'sci', 'text'];

export interface FmtSpec {
  nf?: NumFmt;
  dec?: number;
  sep?: boolean;
  cur?: string;
  /** Excel-style format code when nf is 'custom' */
  code?: string;
}

const P2L: Record<string, string> = { '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4', '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9', '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9' };
export const toLatinDigits = (s: string): string => s.replace(/[۰-۹٠-٩]/g, (d) => P2L[d]);
export const toPersianDigits = (s: string): string => s.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d]).replace(/\./g, (m, off, str) => (/\d/.test(str[off - 1] ?? '') && /\d/.test(str[off + 1] ?? '') ? '٫' : m));

export function generalNumber(n: number): string {
  if (!isFinite(n)) return String(n);
  if (n === 0) return '0';
  const a = Math.abs(n);
  if (a >= 1e11 || a < 1e-9) return n.toExponential(5).replace(/\.?0+e/, 'e').replace('e+', 'E+').replace('e-', 'E-');
  if (Number.isInteger(n)) return String(n);
  return String(parseFloat(n.toPrecision(11)));
}

function group(intPart: string): string {
  return intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function fixedNumber(n: number, dec: number, sep: boolean): string {
  const neg = n < 0 && Math.round(Math.abs(n) * 10 ** dec) !== 0;
  const s = Math.abs(n).toFixed(Math.min(20, Math.max(0, dec)));
  const [i, f] = s.split('.');
  return (neg ? '-' : '') + (sep ? group(i) : i) + (f ? '.' + f : '');
}

const pad2 = (n: number) => String(n).padStart(2, '0');

export function formatDate(n: number, jalali: boolean, withTime = false): string {
  if (!isFinite(n)) return '#NUM!';
  const p = serialToParts(n);
  let ds: string;
  if (jalali) {
    const j = serialToJalali(n);
    ds = `${j.y}/${pad2(j.m)}/${pad2(j.d)}`;
  } else ds = `${p.y}-${pad2(p.m)}-${pad2(p.d)}`;
  return withTime ? `${ds} ${pad2(p.hh)}:${pad2(p.mm)}` : ds;
}

export function formatTime(n: number): string {
  const p = serialToParts(n);
  return `${pad2(p.hh)}:${pad2(p.mm)}:${pad2(p.ss)}`;
}

/** Display text for a calculated value under a format. */
export function formatValue(v: unknown, f: FmtSpec | undefined, faDigits = false): string {
  let out: string;
  if (v === null || v === undefined) return '';
  if (isErr(v)) return v.code;
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (typeof v === 'string') {
    const t = f?.nf === 'custom' && f.code ? formatTextCode(v, f.code) : v;
    return faDigits ? toPersianDigits(t) : t;
  }
  const nf = f?.nf ?? 'general';
  const x = v as number;
  switch (nf) {
    case 'custom': {
      out = (f?.code ? formatCustom(x, f.code) : null) ?? generalNumber(x);
      break;
    }
    case 'number':
      out = fixedNumber(x, f?.dec ?? 2, f?.sep ?? true);
      break;
    case 'currency': {
      const cur = f?.cur ?? '$';
      const body = fixedNumber(Math.abs(x), f?.dec ?? 2, f?.sep ?? true);
      const neg = x < 0 && body.replace(/[^1-9]/g, '') !== '';
      out = /^[A-Za-z$€£¥]$/.test(cur) ? `${neg ? '-' : ''}${cur}${body}` : `${neg ? '-' : ''}${body} ${cur}`;
      break;
    }
    case 'percent':
      out = fixedNumber(x * 100, f?.dec ?? 0, f?.sep ?? false) + '%';
      break;
    case 'sci':
      out = x.toExponential(f?.dec ?? 2).replace('e+', 'E+').replace('e-', 'E-');
      break;
    case 'date':
      out = formatDate(x, false, x % 1 !== 0);
      break;
    case 'jdate':
      out = formatDate(x, true, x % 1 !== 0);
      break;
    case 'time':
      out = formatTime(x);
      break;
    case 'text':
      out = generalNumber(x);
      break;
    default:
      out = f?.dec !== undefined ? fixedNumber(x, f.dec, f.sep ?? false) : generalNumber(x);
  }
  return faDigits ? toPersianDigits(out) : out;
}

// ------------------------------------------------------------- typed input

const NUM_RE = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i;
const NUM_GROUPED_RE = /^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$/;

/** Strict number parse used for stored (already normalised) text. */
export function parseStoredNumber(s: string): number | null {
  const t = s.trim();
  if (t === '' || !NUM_RE.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** What a user typed into a cell: the raw text to store plus the format it implies. */
export function parseTyped(text: string): { raw: string; fmt?: FmtSpec } {
  const original = text;
  let t = toLatinDigits(text).replace(/٫/g, '.').replace(/٬/g, ',').replace(/،/g, ',').trim();
  if (t === '') return { raw: '' };
  if (original.startsWith('=') || t.startsWith('=')) return { raw: t.startsWith('=') ? toLatinDigits(original.trim()) : original };
  if (original.startsWith("'")) return { raw: original };
  if (NUM_RE.test(t)) return { raw: String(Number(t)) === 'NaN' ? original : t.replace(/^\+/, '') };
  if (NUM_GROUPED_RE.test(t)) return { raw: t.replace(/,/g, ''), fmt: { nf: 'number', dec: /\./.test(t) ? t.split('.')[1].length : 0, sep: true } };
  const pm = /^([+-]?(\d+\.?\d*|\.\d+))\s*%$/.exec(t);
  if (pm) {
    const dec = pm[2].includes('.') ? pm[2].split('.')[1].length : 0;
    return { raw: String(Number((Number(pm[1]) / 100).toPrecision(12))), fmt: { nf: 'percent', dec } };
  }
  // a date, optionally with a time: 1405/08/09, 1405-8-9 14:30, 2026.01.05 09:15:30 (Jalali years 1300-1500, Gregorian 1800-2400)
  const dm = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(t);
  if (dm) {
    const y = +dm[1];
    const m = +dm[2];
    const d = +dm[3];
    const hasTime = dm[4] !== undefined;
    const frac = hasTime ? (+dm[4] * 3600 + +dm[5] * 60 + +(dm[6] ?? 0)) / 86400 : 0;
    const timeOk = !hasTime || (+dm[4] < 24 && +dm[5] < 60 && +(dm[6] ?? 0) < 60);
    const join = (whole: number) => String(hasTime ? Number((whole + frac).toPrecision(12)) : whole);
    if (timeOk && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      if (y >= 1300 && y <= 1500) {
        if (d <= jalaliMonthLength(y, m)) return { raw: join(jalaliToSerial(y, m, d)), fmt: { nf: 'jdate' } };
      } else if (y >= 1800 && y <= 2400) {
        const sv = serialFromUtc(y, m, d);
        const back = serialToParts(sv);
        if (back.m === m && back.d === d) return { raw: join(sv), fmt: { nf: 'date' } };
      }
    }
  }
  const tm = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(t);
  if (tm && +tm[1] < 24 && +tm[2] < 60) return { raw: String(Number(((+tm[1] * 3600 + +tm[2] * 60 + +(tm[3] ?? 0)) / 86400).toPrecision(12))), fmt: { nf: 'time' } };
  if (/^(true|false)$/i.test(t)) return { raw: t.toUpperCase() };
  return { raw: original };
}

/**
 * The text shown when a cell is edited (and in the formula bar). Dates and times are shown as a date/time that can be
 * typed back (Jalali dates stay Jalali), instead of the serial number that is stored.
 */
export function editText(raw: string, f: FmtSpec | undefined): string {
  if (!f || (f.nf !== 'date' && f.nf !== 'jdate' && f.nf !== 'time') || raw === '' || raw[0] === '=' || raw[0] === "'") return raw;
  const n = parseStoredNumber(raw);
  if (n === null) return raw;
  if (f.nf === 'time') return formatTime(n);
  return formatDate(n, f.nf === 'jdate', n % 1 !== 0);
}
