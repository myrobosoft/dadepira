// National identity numbers. There is NO worldwide format: every country has its own length and check rule.
// Only Iran is implemented so far (see ROADMAP A4 for other countries; each one gets its own, clearly named rule).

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
