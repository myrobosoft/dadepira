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

// Verhoeff check (used by India's Aadhaar): detects every single-digit error and nearly all swaps of two neighbours.
const VD = ['0123456789', '1234067895', '2340178956', '3401289567', '4012395678', '5987604321', '6598710432', '7659821043', '8765932104', '9876543210'];
const VP = ['0123456789', '1576283094', '5803796142', '8916043527', '9453126870', '4286573901', '2793806415', '7046913258'];
export const verhoeffValid = (digits: string): boolean => {
  let c = 0;
  for (let i = 0; i < digits.length; i++) c = Number(VD[c][Number(VP[i % 8][Number(digits[digits.length - 1 - i])])]);
  return c === 0;
};

/** Indian Aadhaar number: 12 digits (may be written 1234 5678 9012), not starting with 0 or 1, last digit is a Verhoeff check digit. */
export function isIndiaAadhaar(input: string | number): boolean {
  const s = latinDigits(String(input)).replace(/[\s-]/g, '');
  return /^[2-9]\d{11}$/.test(s) && verhoeffValid(s);
}

/** Brazilian CPF: 11 digits (may be written 529.982.247-25), not all the same, two check digits (weights 10…2 and 11…2, mod 11). */
export function isBrazilCpf(input: string | number): boolean {
  const s = latinDigits(String(input)).replace(/[.\s-]/g, '');
  if (!/^\d{11}$/.test(s) || /^(\d)\1{10}$/.test(s)) return false;
  const d = s.split('').map(Number);
  const dv = (n: number) => (((d.slice(0, n).reduce((a, v, i) => a + v * (n + 1 - i), 0) * 10) % 11) % 10);
  return dv(9) === d[9] && dv(10) === d[10];
}

/** Built-in identity checks a table column can use (one named rule per country). */
export type IdCheck = 'ir-national-id' | 'tr-kimlik' | 'us-ssn' | 'in-aadhaar' | 'br-cpf';
const LEN: Record<IdCheck, number> = { 'ir-national-id': 10, 'tr-kimlik': 11, 'us-ssn': 9, 'in-aadhaar': 12, 'br-cpf': 11 };
export const isIdCheck = (c: unknown): c is IdCheck => typeof c === 'string' && c in LEN;
/** Runs one named check; a number that lost its leading zeros gets them back. */
export function checkId(code: IdCheck, value: string | number): boolean {
  const v = typeof value === 'number' ? String(Math.trunc(value)).padStart(LEN[code], '0') : value;
  switch (code) {
    case 'ir-national-id': return isIranNationalId(v);
    case 'tr-kimlik': return isTurkeyKimlik(v);
    case 'us-ssn': return isUsSsn(v);
    case 'in-aadhaar': return isIndiaAadhaar(v);
    case 'br-cpf': return isBrazilCpf(v);
  }
}
