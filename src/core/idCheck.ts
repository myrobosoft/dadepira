// National identity numbers. There is NO worldwide format: every country has its own length and check rule.
// Implemented: Iran, Turkey (TC Kimlik), USA (SSN). Others later (ROADMAP A4); each one gets its own, clearly named rule.

const PERSIAN = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC = '٠١٢٣٤٥٦٧٨٩';

/** Latin digits for Persian / Arabic-Indic digits; surrounding spaces and zero-width characters removed. */
export function latinDigits(s: string): string {
  return s.replace(/[\u200c\u200b\u200e\u200f\s]/g, '').replace(/[۰-۹٠-٩]/g, (d) => String(Math.max(PERSIAN.indexOf(d), ARABIC.indexOf(d))));
}

/**
 * Iranian national ID (کد ملی): 10 digits (leading zeros count), not all the same digit, and the last digit is the check digit:
 * s = Σ d[i]·(10−i) for i = 0..8, r = s mod 11; valid when (r < 2 and d9 = r) or (r ≥ 2 and d9 = 11 − r).
 */
export function isIranNationalId(input: string | number): boolean {
  const s = latinDigits(String(input));
  if (!/^\d{10}$/.test(s) || /^(\d)\1{9}$/.test(s)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(s[i]) * (10 - i);
  const r = sum % 11;
  const d = Number(s[9]);
  return r < 2 ? d === r : d === 11 - r;
}

/**
 * Turkish identity number (TC Kimlik No): 11 digits, the first is not 0,
 * d10 = ((d1+d3+d5+d7+d9)·7 − (d2+d4+d6+d8)) mod 10 and d11 = (d1+…+d10) mod 10.
 */
export function isTurkeyKimlik(input: string | number): boolean {
  const s = latinDigits(String(input));
  if (!/^[1-9]\d{10}$/.test(s)) return false;
  const d = s.split('').map(Number);
  const odd = d[0] + d[2] + d[4] + d[6] + d[8];
  const even = d[1] + d[3] + d[5] + d[7];
  if ((((odd * 7 - even) % 10) + 10) % 10 !== d[9]) return false;
  return d.slice(0, 10).reduce((a, b) => a + b, 0) % 10 === d[10];
}

/**
 * US Social Security number, with or without dashes (123-45-6789 or 123456789). There is no check digit;
 * the rules are structural: area not 000, 666 or 900–999, group not 00, serial not 0000.
 */
export function isUsSsn(input: string | number): boolean {
  const t = latinDigits(String(input));
  const m = /^(\d{3})-?(\d{2})-?(\d{4})$/.exec(t);
  if (!m) return false;
  const area = Number(m[1]);
  return area !== 0 && area !== 666 && area < 900 && m[2] !== '00' && m[3] !== '0000';
}

/** Built-in identity checks a table column can use (one named rule per country). */
export type IdCheck = 'ir-national-id' | 'tr-kimlik' | 'us-ssn';
const LEN: Record<IdCheck, number> = { 'ir-national-id': 10, 'tr-kimlik': 11, 'us-ssn': 9 };
export const isIdCheck = (c: unknown): c is IdCheck => c === 'ir-national-id' || c === 'tr-kimlik' || c === 'us-ssn';
/** Runs one named check; a number that lost its leading zeros gets them back. */
export function checkId(code: IdCheck, value: string | number): boolean {
  const v = typeof value === 'number' ? String(Math.trunc(value)).padStart(LEN[code], '0') : value;
  return code === 'ir-national-id' ? isIranNationalId(v) : code === 'tr-kimlik' ? isTurkeyKimlik(v) : isUsSsn(v);
}
