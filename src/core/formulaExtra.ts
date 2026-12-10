// More Excel-compatible functions (finance, dates, statistics, arrays, text, engineering). Registered into FUNCS by formula.ts.
import type { Arr, Res, Val } from './formula';
import { XlError } from './a1';
import { makeSudoku, solve as solveSudoku, consistent as sudokuOk } from './sudoku';

/** helpers of the formula engine that these functions use */
export interface H {
  E: { div0(): XlError; value(): XlError; ref(): XlError; name(): XlError; na(): XlError; num(): XlError };
  isArr(x: Res): x is Arr;
  toNum(v: Val): number;
  toStr(v: Val): string;
  toBool(v: Val): boolean;
  scalar(x: Res): Val;
  flat(x: Res): Val[];
  numbers(a: Res[]): number[];
  matrix(x: Res): Arr;
  dateArg(v: Val): number;
  addMonths(serial: number, k: number): number;
  serialToParts(s: number): { y: number; m: number; d: number };
  serialFromUtc(y: number, m: number, d: number): number;
  quantile(a: number[], q: number): number;
  variance(a: number[], sample: boolean): number;
  mean(a: number[]): number;
  wildcardRe(p: string): RegExp;
  compareVals(a: Val, b: Val): number;
  FUNCS: Record<string, [number, number, (a: Res[], env: never) => Res]>;
}
type Reg = Record<string, [number, number, (a: Res[], env: never) => Res]>;

// ---------------------------------------------------------------- numeric helpers
export const erf = (x: number): number => {
  // Abramowitz-Stegun 7.1.26 is too coarse; use a series / continued fraction for ~1e-15
  const ax = Math.abs(x);
  let r: number;
  if (ax < 2.5) {
    let sum = ax, term = ax, n = 0;
    while (Math.abs(term) > 1e-17 * Math.abs(sum) && n < 200) { n++; term *= -ax * ax / n; sum += term / (2 * n + 1); }
    r = (2 / Math.sqrt(Math.PI)) * sum;
  } else {
    // continued fraction for erfc
    let f = 0;
    for (let k = 60; k >= 1; k--) f = k / 2 / (ax + f);
    r = 1 - Math.exp(-ax * ax) / Math.sqrt(Math.PI) / (ax + f);
  }
  return x < 0 ? -r : r;
};
export const normCdf = (z: number) => 0.5 * (1 + erf(z / Math.SQRT2));
export const normPdf = (z: number) => Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI);
/** inverse normal CDF (Acklam, refined by one Halley step) */
export function normInv(p: number): number {
  if (p <= 0 || p >= 1) throw new XlError('#NUM!');
  const a = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02, 1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00];
  const b = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01];
  const c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00, -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00];
  const d = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00, 3.754408661907416e+00];
  let x: number;
  if (p < 0.02425) { const q = Math.sqrt(-2 * Math.log(p)); x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  else if (p > 1 - 0.02425) { const q = Math.sqrt(-2 * Math.log(1 - p)); x = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  else { const q = p - 0.5, r = q * q; x = (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1); }
  for (let i = 0; i < 2; i++) { const e = normCdf(x) - p; const u = e * Math.sqrt(2 * Math.PI) * Math.exp(x * x / 2); x -= u / (1 + x * u / 2); }
  return x;
}
/** ln Γ(x) for x > 0 (Lanczos, g = 7, about 15 digits) */
export const lgamma = (x: number): number => {
  const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
  x -= 1;
  let sum = c[0];
  const t = x + 7.5;
  for (let i = 1; i < 9; i++) sum += c[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(sum);
};
/** regularised incomplete beta I_x(a,b) (continued fraction) */
export function betaInc(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  const cf = (xx: number, aa: number, bb: number) => {
    const tiny = 1e-300;
    let c = 1, d = 1 - (aa + bb) * xx / (aa + 1);
    if (Math.abs(d) < tiny) d = tiny;
    d = 1 / d;
    let h = d;
    for (let m = 1; m <= 300; m++) {
      const m2 = 2 * m;
      let aaa = m * (bb - m) * xx / ((aa + m2 - 1) * (aa + m2));
      d = 1 + aaa * d; if (Math.abs(d) < tiny) d = tiny;
      c = 1 + aaa / c; if (Math.abs(c) < tiny) c = tiny;
      d = 1 / d; h *= d * c;
      aaa = -(aa + m) * (aa + bb + m) * xx / ((aa + m2) * (aa + m2 + 1));
      d = 1 + aaa * d; if (Math.abs(d) < tiny) d = tiny;
      c = 1 + aaa / c; if (Math.abs(c) < tiny) c = tiny;
      d = 1 / d;
      const del = d * c; h *= del;
      if (Math.abs(del - 1) < 3e-16) break;
    }
    return h;
  };
  return x < (a + 1) / (a + b + 2) ? bt * cf(x, a, b) / a : 1 - bt * cf(1 - x, b, a) / b;
}
/** Student t CDF */
export const tCdf = (t: number, df: number): number => {
  const x = df / (df + t * t);
  const p = 0.5 * betaInc(x, df / 2, 0.5);
  return t > 0 ? 1 - p : p;
};
export const bisect = (f: (x: number) => number, lo: number, hi: number): number => {
  for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (f(m) > 0) hi = m; else lo = m; }
  return (lo + hi) / 2;
};

// matrix helpers
const mmul = (A: number[][], B: number[][]) => A.map((r) => B[0].map((_, j) => r.reduce((s, v, k) => s + v * B[k][j], 0)));
function invert(M: number[][]): number[][] {
  const n = M.length;
  const A = M.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
    if (Math.abs(A[p][i]) < 1e-14) throw new XlError('#NUM!');
    [A[i], A[p]] = [A[p], A[i]];
    const d = A[i][i];
    for (let j = 0; j < 2 * n; j++) A[i][j] /= d;
    for (let r = 0; r < n; r++) if (r !== i) { const f = A[r][i]; if (f) for (let j = 0; j < 2 * n; j++) A[r][j] -= f * A[i][j]; }
  }
  return A.map((r) => r.slice(n));
}
function det(M: number[][]): number {
  const n = M.length;
  const A = M.map((r) => r.slice());
  let d = 1;
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
    if (A[p][i] === 0) return 0;
    if (p !== i) { [A[i], A[p]] = [A[p], A[i]]; d = -d; }
    d *= A[i][i];
    for (let r = i + 1; r < n; r++) { const f = A[r][i] / A[i][i]; for (let j = i; j < n; j++) A[r][j] -= f * A[i][j]; }
  }
  return d;
}

/** Excel's WEEKDAY-based helpers */
const dow = (serial: number) => new Date(Date.UTC(1899, 11, 30) + Math.floor(serial) * 86400000).getUTCDay(); // 0 = Sunday

/** Functions of this file that can return a whole range (the workbook lets their result spill into neighbouring cells). */
export const SPILL_FNS = ['AI_LIST', 'STOCKHISTORY', 'FILTERXML', 'TRIMRANGE', 'LOGEST', 'SUDOKU', 'SUDOKU_SOLVE', 'LINEST', 'TREND', 'GROWTH', 'FREQUENCY', 'MMULT', 'MINVERSE', 'MUNIT', 'TAKE', 'DROP', 'VSTACK', 'HSTACK', 'CHOOSECOLS', 'CHOOSEROWS', 'TOCOL', 'TOROW', 'WRAPROWS', 'WRAPCOLS', 'EXPAND', 'RANDARRAY', 'TEXTSPLIT', 'REGEXEXTRACT', 'LET', 'MAP', 'SCAN', 'BYROW', 'BYCOL', 'MAKEARRAY', 'GROUPBY', 'PIVOTBY', 'MODE.MULT', 'OFFSET', 'MEREC_W', 'ROC_W', 'SWARA_W', 'DEMATEL_W'];

export function installExtra(F: Reg, h: H): void {
  const { E, isArr, toNum, toStr, scalar, flat, numbers, matrix } = h;
  const n1 = (a: Res[], i: number) => toNum(scalar(a[i]));
  const opt = (a: Res[], i: number, d: number) => (a.length > i && scalar(a[i]) !== null ? toNum(scalar(a[i])) : d);
  const numArr = (x: Res): number[] => numbers([x]);
  const col = (v: Val[]): Arr => v.map((x) => [x]);
  const def = (name: string, min: number, max: number, fn: (a: Res[]) => Res) => { F[name] = [min, max, fn as never]; };

  // ------------------------------------------------------------- finance
  const xnpv = (r: number, v: number[], d: number[]) => v.reduce((s, x, i) => s + x / Math.pow(1 + r, (d[i] - d[0]) / 365), 0);
  def('XNPV', 3, 3, (a) => { const v = numArr(a[1]); const d = numArr(a[2]); if (v.length !== d.length) throw E.num(); return xnpv(n1(a, 0), v, d.map(Math.floor)); });
  def('XIRR', 2, 3, (a) => {
    const v = numArr(a[0]); const d = numArr(a[1]).map(Math.floor);
    if (v.length !== d.length || !v.some((x) => x > 0) || !v.some((x) => x < 0)) throw E.num();
    const f = (r: number) => xnpv(r, v, d);
    let lo = -0.999999, hi = 100;
    if (f(lo) * f(hi) > 0) throw E.num();
    for (let i = 0; i < 300; i++) { const m = (lo + hi) / 2; if (f(lo) * f(m) <= 0) hi = m; else lo = m; }
    return (lo + hi) / 2;
  });
  def('MIRR', 3, 3, (a) => {
    const v = numArr(a[0]); const fr = n1(a, 1); const rr = n1(a, 2); const n = v.length;
    const pos = v.reduce((s, x, i) => s + (x > 0 ? x * Math.pow(1 + rr, n - 1 - i) : 0), 0);
    const neg = v.reduce((s, x, i) => s + (x < 0 ? x / Math.pow(1 + fr, i) : 0), 0);
    if (!pos || !neg) throw E.div0();
    return Math.pow(-pos / neg, 1 / (n - 1)) - 1;
  });
  const pmtF = (rate: number, nper: number, pv: number, fv: number, type: number) => {
    if (rate === 0) return -(pv + fv) / nper;
    const f = Math.pow(1 + rate, nper);
    return -(rate * (pv * f + fv)) / ((1 + rate * type) * (f - 1));
  };
  const fvF = (rate: number, nper: number, pmt: number, pv: number, type: number) => (rate === 0 ? -(pv + pmt * nper) : -(pv * Math.pow(1 + rate, nper) + pmt * (1 + rate * type) * (Math.pow(1 + rate, nper) - 1) / rate));
  const ipmtF = (rate: number, per: number, nper: number, pv: number, fv: number, type: number) => {
    const p = pmtF(rate, nper, pv, fv, type);
    let ip: number;
    if (per === 1) ip = type === 1 ? 0 : -pv * rate;
    else ip = type === 1 ? (fvF(rate, per - 2, p, pv, 1) - p) * rate : fvF(rate, per - 1, p, pv, 0) * rate;
    return ip;
  };
  def('IPMT', 4, 6, (a) => { const per = n1(a, 1), nper = n1(a, 2); if (per < 1 || per > nper) throw E.num(); return ipmtF(n1(a, 0), per, nper, n1(a, 3), opt(a, 4, 0), opt(a, 5, 0)); });
  def('PPMT', 4, 6, (a) => { const per = n1(a, 1), nper = n1(a, 2); if (per < 1 || per > nper) throw E.num(); const r = n1(a, 0), pv = n1(a, 3), fv = opt(a, 4, 0), t = opt(a, 5, 0); return pmtF(r, nper, pv, fv, t) - ipmtF(r, per, nper, pv, fv, t); });
  def('NPER', 3, 5, (a) => {
    const r = n1(a, 0), p = n1(a, 1), pv = n1(a, 2), fv = opt(a, 3, 0), t = opt(a, 4, 0);
    if (r === 0) { if (p === 0) throw E.num(); return -(pv + fv) / p; }
    const z = p * (1 + r * t) / r;
    const x = (-fv + z) / (pv + z);
    if (x <= 0) throw E.num();
    return Math.log(x) / Math.log(1 + r);
  });
  def('RATE', 3, 6, (a) => {
    const nper = n1(a, 0), p = n1(a, 1), pv = n1(a, 2), fv = opt(a, 3, 0), t = opt(a, 4, 0);
    let r = a.length > 5 && scalar(a[5]) !== null ? n1(a, 5) : 0.1;
    const f = (x: number) => (x === 0 ? pv + p * nper + fv : pv * Math.pow(1 + x, nper) + p * (1 + x * t) * (Math.pow(1 + x, nper) - 1) / x + fv);
    for (let i = 0; i < 100; i++) {
      const y = f(r), dy = (f(r + 1e-7) - y) / 1e-7;
      if (dy === 0) break;
      const nr = r - y / dy;
      if (Math.abs(nr - r) < 1e-12) return nr;
      r = nr;
    }
    if (Math.abs(f(r)) > 1e-6) throw E.num();
    return r;
  });
  def('SLN', 3, 3, (a) => { const l = n1(a, 2); if (!l) throw E.div0(); return (n1(a, 0) - n1(a, 1)) / l; });
  def('SYD', 4, 4, (a) => { const c = n1(a, 0), s = n1(a, 1), l = n1(a, 2), p = n1(a, 3); if (l <= 0 || p < 1 || p > l) throw E.num(); return (c - s) * (l - p + 1) * 2 / (l * (l + 1)); });
  def('DDB', 4, 5, (a) => {
    const c = n1(a, 0), s = n1(a, 1), l = n1(a, 2), p = n1(a, 3), f = opt(a, 4, 2);
    if (c < 0 || s < 0 || l <= 0 || p <= 0 || p > l || f <= 0) throw E.num();
    let book = c, dep = 0;
    for (let i = 1; i <= Math.ceil(p); i++) { dep = Math.min(book * f / l, Math.max(0, book - s)); if (i < p && i + 1 > p) dep *= p - i + 1 === 1 ? 1 : p - i; book -= dep; if (i >= p) break; }
    return Math.floor(p) === p ? dep : dep;
  });
  def('DB', 4, 5, (a) => {
    const c = n1(a, 0), s = n1(a, 1), l = n1(a, 2), p = Math.trunc(n1(a, 3)), m = opt(a, 4, 12);
    if (c < 0 || s < 0 || l <= 0 || p < 1 || m < 1 || m > 12 || p > l + 1) throw E.num();
    const rate = Math.round((1 - Math.pow(s / c, 1 / l)) * 1000) / 1000;
    let total = 0, d = c * rate * m / 12;
    if (p === 1) return d;
    total = d;
    for (let i = 2; i <= Math.min(p, l); i++) { d = (c - total) * rate; total += d; }
    if (p > l) d = (c - total) * rate * (12 - m) / 12;
    return d;
  });
  def('EFFECT', 2, 2, (a) => { const n = Math.trunc(n1(a, 1)); if (n1(a, 0) <= 0 || n < 1) throw E.num(); return Math.pow(1 + n1(a, 0) / n, n) - 1; });
  def('NOMINAL', 2, 2, (a) => { const n = Math.trunc(n1(a, 1)); if (n1(a, 0) <= 0 || n < 1) throw E.num(); return n * (Math.pow(1 + n1(a, 0), 1 / n) - 1); });

  // ------------------------------------------------------------- dates
  const isHoliday = (hol: Set<number>, d: number) => hol.has(d);
  const holSet = (x: Res | undefined) => new Set(x === undefined ? [] : flat(x).filter((v) => v !== null && v !== '').map((v) => Math.floor(h.dateArg(v))));
  const weekendMask = (x: Res | undefined): boolean[] => { // index = JS getUTCDay (0 Sun .. 6 Sat)
    const m = [true, false, false, false, false, false, true];
    if (x === undefined) return m;
    const v = scalar(x);
    if (typeof v === 'string' && /^[01]{7}$/.test(v)) return [6, 0, 1, 2, 3, 4, 5].map((i) => v[i] === '1').reduce((acc, w, i) => { acc[[1, 2, 3, 4, 5, 6, 0][i]] = w; return acc; }, new Array<boolean>(7).fill(false));
    const k = toNum(v);
    const out = new Array<boolean>(7).fill(false);
    const days: Record<number, number[]> = { 1: [6, 0], 2: [0, 1], 3: [1, 2], 4: [2, 3], 5: [3, 4], 6: [4, 5], 7: [5, 6], 11: [0], 12: [1], 13: [2], 14: [3], 15: [4], 16: [5], 17: [6] };
    if (!days[k]) throw E.num();
    for (const d of days[k]) out[d] = true;
    return out;
  };
  const netDays = (s: number, e: number, wk: boolean[], hol: Set<number>) => {
    const sign = s <= e ? 1 : -1;
    const lo = Math.min(s, e), hi = Math.max(s, e);
    let c = 0;
    for (let d = lo; d <= hi; d++) if (!wk[dow(d)] && !isHoliday(hol, d)) c++;
    return sign * c;
  };
  def('NETWORKDAYS', 2, 3, (a) => netDays(Math.floor(h.dateArg(scalar(a[0]))), Math.floor(h.dateArg(scalar(a[1]))), weekendMask(undefined), holSet(a[2])));
  def('NETWORKDAYS.INTL', 2, 4, (a) => netDays(Math.floor(h.dateArg(scalar(a[0]))), Math.floor(h.dateArg(scalar(a[1]))), weekendMask(a[2]), holSet(a[3])));
  const workday = (s: number, k: number, wk: boolean[], hol: Set<number>) => {
    if (wk.every(Boolean)) throw E.value();
    let d = s;
    const step = k < 0 ? -1 : 1;
    let left = Math.abs(Math.trunc(k));
    while (left > 0) { d += step; if (!wk[dow(d)] && !isHoliday(hol, d)) left--; }
    return d;
  };
  def('WORKDAY', 2, 3, (a) => workday(Math.floor(h.dateArg(scalar(a[0]))), n1(a, 1), weekendMask(undefined), holSet(a[2])));
  def('WORKDAY.INTL', 2, 4, (a) => workday(Math.floor(h.dateArg(scalar(a[0]))), n1(a, 1), weekendMask(a[2]), holSet(a[3])));
  const isoWeek = (serial: number) => {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(serial) * 86400000);
    const day = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - day);
    const y0 = Date.UTC(d.getUTCFullYear(), 0, 1);
    return Math.ceil(((d.getTime() - y0) / 86400000 + 1) / 7);
  };
  def('ISOWEEKNUM', 1, 1, (a) => isoWeek(h.dateArg(scalar(a[0]))));
  def('WEEKNUM', 1, 2, (a) => {
    const s = Math.floor(h.dateArg(scalar(a[0]))); const t = opt(a, 1, 1);
    if (t === 21) return isoWeek(s);
    const first = { 1: 0, 2: 1, 11: 1, 12: 2, 13: 3, 14: 4, 15: 5, 16: 6, 17: 0 }[t];
    if (first === undefined) throw E.num();
    const y = h.serialToParts(s).y;
    const jan1 = h.serialFromUtc(y, 1, 1);
    const off = (dow(jan1) - first + 7) % 7;
    return Math.floor((s - jan1 + off) / 7) + 1;
  });
  def('YEARFRAC', 2, 3, (a) => {
    let s = Math.floor(h.dateArg(scalar(a[0]))), e = Math.floor(h.dateArg(scalar(a[1]))); const b = opt(a, 2, 0);
    if (s > e) [s, e] = [e, s];
    const ps = h.serialToParts(s), pe = h.serialToParts(e);
    const lastFeb = (y: number, m: number, d: number) => m === 2 && d === new Date(Date.UTC(y, 2, 0)).getUTCDate();
    if (b === 0) {
      let d1 = ps.d, d2 = pe.d;
      if (lastFeb(ps.y, ps.m, ps.d) && lastFeb(pe.y, pe.m, pe.d)) d2 = 30;
      if (lastFeb(ps.y, ps.m, ps.d)) d1 = 30;
      if (d2 === 31 && d1 >= 30) d2 = 30;
      if (d1 === 31) d1 = 30;
      return ((pe.y - ps.y) * 360 + (pe.m - ps.m) * 30 + (d2 - d1)) / 360;
    }
    if (b === 4) { const d1 = Math.min(ps.d, 30), d2 = Math.min(pe.d, 30); return ((pe.y - ps.y) * 360 + (pe.m - ps.m) * 30 + (d2 - d1)) / 360; }
    if (b === 2) return (e - s) / 360;
    if (b === 3) return (e - s) / 365;
    if (b === 1) {
      const leap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
      let days = 0, n = 0;
      for (let y = ps.y; y <= pe.y; y++) { days += leap(y) ? 366 : 365; n++; }
      return (e - s) / (days / n);
    }
    throw E.num();
  });

  // ------------------------------------------------------------- statistics
  F['PERCENTILE.INC'] = F.PERCENTILE; F['QUARTILE.INC'] = F.QUARTILE; F['RANK.EQ'] = F.RANK;
  def('PERCENTILE.EXC', 2, 2, (a) => { const v = numArr(a[0]).sort((x, y) => x - y); const k = n1(a, 1); const n = v.length; const r = k * (n + 1); if (k <= 0 || k >= 1 || r < 1 || r > n) throw E.num(); const i = Math.floor(r); return i >= n ? v[n - 1] : v[i - 1] + (r - i) * (v[i] - v[i - 1]); });
  def('QUARTILE.EXC', 2, 2, (a) => F['PERCENTILE.EXC'][2]([a[0], Math.trunc(n1(a, 1)) / 4], undefined as never));
  def('COVARIANCE.S', 2, 2, (a) => { const x = numArr(a[0]), y = numArr(a[1]); if (x.length !== y.length || x.length < 2) throw E.div0(); const mx = h.mean(x), my = h.mean(y); return x.reduce((s, v, i) => s + (v - mx) * (y[i] - my), 0) / (x.length - 1); });
  def('COVARIANCE.P', 2, 2, (a) => { const x = numArr(a[0]), y = numArr(a[1]); if (x.length !== y.length || !x.length) throw E.div0(); const mx = h.mean(x), my = h.mean(y); return x.reduce((s, v, i) => s + (v - mx) * (y[i] - my), 0) / x.length; });
  def('STEYX', 2, 2, (a) => { const y = numArr(a[0]), x = numArr(a[1]); const n = y.length; if (n !== x.length || n < 3) throw E.div0(); const mx = h.mean(x), my = h.mean(y); const sxx = x.reduce((s, v) => s + (v - mx) ** 2, 0); const sxy = x.reduce((s, v, i) => s + (v - mx) * (y[i] - my), 0); const syy = y.reduce((s, v) => s + (v - my) ** 2, 0); return Math.sqrt((syy - sxy * sxy / sxx) / (n - 2)); });
  def('NORM.S.DIST', 1, 2, (a) => (a.length > 1 && !h.toBool(scalar(a[1])) ? normPdf(n1(a, 0)) : normCdf(n1(a, 0))));
  def('NORM.DIST', 4, 4, (a) => { const sd = n1(a, 2); if (sd <= 0) throw E.num(); const z = (n1(a, 0) - n1(a, 1)) / sd; return h.toBool(scalar(a[3])) ? normCdf(z) : normPdf(z) / sd; });
  def('NORM.S.INV', 1, 1, (a) => normInv(n1(a, 0)));
  def('NORM.INV', 3, 3, (a) => { const sd = n1(a, 2); if (sd <= 0) throw E.num(); return n1(a, 1) + sd * normInv(n1(a, 0)); });
  def('CONFIDENCE.NORM', 3, 3, (a) => { const al = n1(a, 0), sd = n1(a, 1), n = Math.trunc(n1(a, 2)); if (al <= 0 || al >= 1 || sd <= 0 || n < 1) throw E.num(); return -normInv(al / 2) * sd / Math.sqrt(n); });
  const tPdf = (t: number, df: number) => Math.exp(lgamma((df + 1) / 2) - lgamma(df / 2)) / Math.sqrt(df * Math.PI) * Math.pow(1 + t * t / df, -(df + 1) / 2);
  def('T.DIST', 3, 3, (a) => { const df = Math.trunc(n1(a, 1)); if (df < 1) throw E.num(); return h.toBool(scalar(a[2])) ? tCdf(n1(a, 0), df) : tPdf(n1(a, 0), df); });
  def('T.DIST.RT', 2, 2, (a) => { const df = Math.trunc(n1(a, 1)); if (df < 1) throw E.num(); return 1 - tCdf(n1(a, 0), df); });
  def('T.DIST.2T', 2, 2, (a) => { const df = Math.trunc(n1(a, 1)); const x = n1(a, 0); if (df < 1 || x < 0) throw E.num(); return 2 * (1 - tCdf(x, df)); });
  const tInv = (p: number, df: number) => { if (p <= 0 || p >= 1 || df < 1) throw E.num(); return bisect((x) => tCdf(x, df) - p, -1e3, 1e3); };
  def('T.INV', 2, 2, (a) => tInv(n1(a, 0), Math.trunc(n1(a, 1))));
  def('T.INV.2T', 2, 2, (a) => tInv(1 - n1(a, 0) / 2, Math.trunc(n1(a, 1))));
  def('T.TEST', 4, 4, (a) => {
    const x = numArr(a[0]), y = numArr(a[1]); const tails = Math.trunc(n1(a, 2)), type = Math.trunc(n1(a, 3));
    if (![1, 2].includes(tails) || ![1, 2, 3].includes(type)) throw E.num();
    let t: number, df: number;
    if (type === 1) {
      if (x.length !== y.length || x.length < 2) throw E.na();
      const d = x.map((v, i) => v - y[i]); const m = h.mean(d); const s = Math.sqrt(h.variance(d, true));
      t = m / (s / Math.sqrt(d.length)); df = d.length - 1;
    } else {
      const m1 = h.mean(x), m2 = h.mean(y), v1 = h.variance(x, true), v2 = h.variance(y, true), n1_ = x.length, n2 = y.length;
      if (type === 2) { const sp = ((n1_ - 1) * v1 + (n2 - 1) * v2) / (n1_ + n2 - 2); t = (m1 - m2) / Math.sqrt(sp * (1 / n1_ + 1 / n2)); df = n1_ + n2 - 2; }
      else { const se = v1 / n1_ + v2 / n2; t = (m1 - m2) / Math.sqrt(se); df = se * se / ((v1 / n1_) ** 2 / (n1_ - 1) + (v2 / n2) ** 2 / (n2 - 1)); }
    }
    const p = 1 - tCdf(Math.abs(t), df);
    return tails === 1 ? p : 2 * p;
  });
  def('FREQUENCY', 2, 2, (a) => {
    const d = numArr(a[0]); const bins = numArr(a[1]).slice().sort((x, y) => x - y);
    const out = new Array<number>(bins.length + 1).fill(0);
    for (const v of d) { let i = 0; while (i < bins.length && v > bins[i]) i++; out[i]++; }
    return col(out);
  });
  // regression with several x columns: LINEST / TREND / GROWTH
  function regress(ys: Res, xs: Res | undefined, intercept: boolean, logY: boolean) {
    const Y = flat(ys).map(toNum); const n = Y.length;
    let X: number[][];
    if (xs === undefined) X = Y.map((_, i) => [i + 1]);
    else {
      const m = matrix(xs).map((r) => r.map(toNum));
      const cols = m.length === n && m[0].length !== n ? m : (m.length === 1 && m[0].length === n ? m[0].map((v) => [v]) : m);
      if (cols.length !== n) throw E.ref();
      X = cols;
    }
    const k = X[0].length;
    const D = X.map((r) => (intercept ? [...r, 1] : r));
    const y = logY ? Y.map((v) => { if (v <= 0) throw E.num(); return Math.log(v); }) : Y;
    const Dt = D[0].map((_, j) => D.map((r) => r[j]));
    const XtX = mmul(Dt, D);
    const inv = invert(XtX);
    const beta = mmul(inv, Dt.map((r) => [r.reduce((s, v, i) => s + v * y[i], 0)])).map((r) => r[0]);
    return { Y: y, X, D, beta, inv, n, k };
  }
  def('LINEST', 1, 4, (a) => {
    const cst = a.length > 2 && scalar(a[2]) !== null ? h.toBool(scalar(a[2])) : true;
    const stats = a.length > 3 && scalar(a[3]) !== null ? h.toBool(scalar(a[3])) : false;
    const r = regress(a[0], a[1], cst, false);
    const coefs = cst ? [...r.beta.slice(0, r.k).reverse(), r.beta[r.k]] : r.beta.slice().reverse();
    if (!stats) return [coefs];
    const fit = r.D.map((row) => row.reduce((s, v, i) => s + v * r.beta[i], 0));
    const ssres = r.Y.reduce((s, v, i) => s + (v - fit[i]) ** 2, 0);
    const my = h.mean(r.Y);
    const sstot = cst ? r.Y.reduce((s, v) => s + (v - my) ** 2, 0) : r.Y.reduce((s, v) => s + v * v, 0);
    const df = r.n - r.D[0].length;
    const sey = df > 0 ? Math.sqrt(ssres / df) : 0;
    const se = r.beta.map((_, i) => Math.sqrt(Math.max(0, r.inv[i][i])) * sey);
    const seOrd = cst ? [...se.slice(0, r.k).reverse(), se[r.k]] : se.slice().reverse();
    const r2 = sstot ? 1 - ssres / sstot : 0;
    const ssreg = sstot - ssres;
    const F_ = df > 0 && ssres ? (ssreg / r.k) / (ssres / df) : 0;
    const width = coefs.length;
    const pad = (row: Val[]): Val[] => [...row, ...new Array<Val>(width - row.length).fill(E.na())];
    return [coefs, seOrd, pad([r2, sey]), pad([F_, df]), pad([ssreg, ssres])];
  });
  def('TREND', 1, 4, (a) => {
    const cst = a.length > 3 && scalar(a[3]) !== null ? h.toBool(scalar(a[3])) : true;
    const r = regress(a[0], a[1], cst, false);
    const nx = a.length > 2 && a[2] !== null ? matrix(a[2]).map((row) => row.map(toNum)) : r.X;
    const rows = nx.length === 1 && r.k > 1 ? nx : nx.length !== 1 || r.k === 1 ? (nx[0].length === r.k ? nx : nx[0].map((_, j) => nx.map((q) => q[j]))) : nx;
    return col(rows.map((x) => (cst ? [...x, 1] : x).reduce((s, v, i) => s + v * r.beta[i], 0)));
  });
  def('GROWTH', 1, 4, (a) => {
    const cst = a.length > 3 && scalar(a[3]) !== null ? h.toBool(scalar(a[3])) : true;
    const r = regress(a[0], a[1], cst, true);
    const nx = a.length > 2 && a[2] !== null ? matrix(a[2]).map((row) => row.map(toNum)) : r.X;
    const rows = nx[0].length === r.k ? nx : nx[0].map((_, j) => nx.map((q) => q[j]));
    return col(rows.map((x) => Math.exp((cst ? [...x, 1] : x).reduce((s, v, i) => s + v * r.beta[i], 0))));
  });

  // ------------------------------------------------------------- matrices
  const nm = (x: Res) => matrix(x).map((r) => r.map(toNum));
  def('MMULT', 2, 2, (a) => { const A = nm(a[0]), B = nm(a[1]); if (A[0].length !== B.length) throw E.value(); return mmul(A, B); });
  def('MDETERMINANT', 1, 1, (a) => { const M = nm(a[0]); if (M.length !== M[0].length) throw E.value(); return det(M); });
  def('MINVERSE', 1, 1, (a) => { const M = nm(a[0]); if (M.length !== M[0].length) throw E.value(); return invert(M); });
  def('MUNIT', 1, 1, (a) => { const n = Math.trunc(n1(a, 0)); if (n < 1) throw E.value(); return Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))); });

  // ------------------------------------------------------------- dynamic arrays
  const rowsOf = (x: Res) => matrix(x);
  const take = (m: Arr, r: number | null, c: number | null): Arr => {
    let out = m;
    if (r !== null) { if (r === 0) throw E.value(); out = r > 0 ? out.slice(0, r) : out.slice(Math.max(0, out.length + r)); }
    if (c !== null) { if (c === 0) throw E.value(); out = out.map((row) => (c > 0 ? row.slice(0, c) : row.slice(Math.max(0, row.length + c)))); }
    return out;
  };
  def('TAKE', 2, 3, (a) => { const r = scalar(a[1]) === null ? null : Math.trunc(n1(a, 1)); const c = a.length > 2 && scalar(a[2]) !== null ? Math.trunc(n1(a, 2)) : null; return take(rowsOf(a[0]), r, c); });
  def('DROP', 2, 3, (a) => {
    let m = rowsOf(a[0]);
    const r = scalar(a[1]) === null ? 0 : Math.trunc(n1(a, 1)); const c = a.length > 2 && scalar(a[2]) !== null ? Math.trunc(n1(a, 2)) : 0;
    m = r >= 0 ? m.slice(r) : m.slice(0, m.length + r);
    m = m.map((row) => (c >= 0 ? row.slice(c) : row.slice(0, row.length + c)));
    if (!m.length || !m[0].length) throw E.value();
    return m;
  });
  def('VSTACK', 1, -1, (a) => { const ms = a.map(rowsOf); const w = Math.max(...ms.map((m) => m[0].length)); return ms.flatMap((m) => m.map((r) => [...r, ...new Array<Val>(w - r.length).fill(E.na())])); });
  def('HSTACK', 1, -1, (a) => { const ms = a.map(rowsOf); const hgt = Math.max(...ms.map((m) => m.length)); return Array.from({ length: hgt }, (_, i) => ms.flatMap((m) => (m[i] ? m[i] : new Array<Val>(m[0].length).fill(E.na())))); });
  def('CHOOSECOLS', 2, -1, (a) => { const m = rowsOf(a[0]); const idx = a.slice(1).flatMap((x) => flat(x).map(toNum)).map((i) => { const k = Math.trunc(i); const j = k > 0 ? k - 1 : m[0].length + k; if (!k || j < 0 || j >= m[0].length) throw E.value(); return j; }); return m.map((r) => idx.map((j) => r[j])); });
  def('CHOOSEROWS', 2, -1, (a) => { const m = rowsOf(a[0]); const idx = a.slice(1).flatMap((x) => flat(x).map(toNum)).map((i) => { const k = Math.trunc(i); const j = k > 0 ? k - 1 : m.length + k; if (!k || j < 0 || j >= m.length) throw E.value(); return j; }); return idx.map((j) => m[j]); });
  const tolist = (a: Res[], byCol: boolean): Val[] => {
    const m = rowsOf(a[0]); const ign = opt(a, 1, 0); const out: Val[] = [];
    const push = (v: Val) => { if ((ign === 1 || ign === 3) && (v === null || v === '')) return; if ((ign === 2 || ign === 3) && v instanceof XlError) return; out.push(v); };
    if (byCol) for (let j = 0; j < m[0].length; j++) for (let i = 0; i < m.length; i++) push(m[i][j]);
    else for (const row of m) for (const v of row) push(v);
    return out;
  };
  def('TOCOL', 1, 3, (a) => col(tolist(a, a.length > 2 && h.toBool(scalar(a[2])))));
  def('TOROW', 1, 3, (a) => [tolist(a, a.length > 2 && h.toBool(scalar(a[2])))]);
  const wrap = (a: Res[], byRow: boolean): Arr => {
    const v = flat(a[0]); const n = Math.trunc(n1(a, 1)); if (n < 1) throw E.value();
    const pad: Val = a.length > 2 ? scalar(a[2]) : E.na();
    const groups: Val[][] = [];
    for (let i = 0; i < v.length; i += n) { const g = v.slice(i, i + n); while (g.length < n) g.push(pad); groups.push(g); }
    return byRow ? groups : groups[0].map((_, j) => groups.map((g) => g[j]));
  };
  def('WRAPROWS', 2, 3, (a) => wrap(a, true));
  def('WRAPCOLS', 2, 3, (a) => wrap(a, false));
  def('EXPAND', 2, 4, (a) => {
    const m = rowsOf(a[0]); const r = scalar(a[1]) === null ? m.length : Math.trunc(n1(a, 1)); const c = a.length > 2 && scalar(a[2]) !== null ? Math.trunc(n1(a, 2)) : m[0].length;
    if (r < m.length || c < m[0].length) throw E.value();
    const pad: Val = a.length > 3 ? scalar(a[3]) : E.na();
    return Array.from({ length: r }, (_, i) => Array.from({ length: c }, (_, j) => (i < m.length && j < m[0].length ? m[i][j] : pad)));
  });
  def('SUDOKU', 0, 2, (a) => {
    const lv = a.length > 0 ? scalar(a[0]) : 2;
    const names: Record<string, number> = { easy: 1, medium: 2, normal: 2, hard: 3, expert: 4 };
    const level = typeof lv === 'string' ? names[lv.trim().toLowerCase()] ?? Number(lv) : lv === null ? 2 : Number(lv);
    if (!(level >= 1 && level <= 4)) throw E.value();
    const sd = a.length > 1 && scalar(a[1]) !== null ? Math.trunc(h.toNum(scalar(a[1]))) : Math.floor(Math.random() * 4294967296);
    const { puzzle } = makeSudoku(sd, level);
    return Array.from({ length: 9 }, (_, r) => Array.from({ length: 9 }, (_, c) => (puzzle[r * 9 + c] ? puzzle[r * 9 + c] : null)));
  });
  def('SUDOKU_SOLVE', 1, 1, (a) => {
    const m = rowsOf(a[0]);
    if (m.length !== 9 || m.some((r) => r.length !== 9)) throw E.value();
    const g = m.flat().map((v) => { if (v === null || v === '') return 0; const x = Number(v); if (!Number.isInteger(x) || x < 0 || x > 9) throw E.value(); return x; });
    if (!sudokuOk(g)) throw E.num();
    const r = solveSudoku(g, 1);
    if (!r.solution) throw E.num();
    return Array.from({ length: 9 }, (_, i) => r.solution!.slice(i * 9, i * 9 + 9));
  });
  def('RANDARRAY', 0, 5, (a) => {
    const r = opt(a, 0, 1), c = opt(a, 1, 1), lo = opt(a, 2, 0), hi = opt(a, 3, 1); const int = a.length > 4 && h.toBool(scalar(a[4]));
    if (r < 1 || c < 1 || lo > hi) throw E.value();
    return Array.from({ length: Math.trunc(r) }, () => Array.from({ length: Math.trunc(c) }, () => (int ? Math.floor(lo + Math.random() * (hi - lo + 1)) : lo + Math.random() * (hi - lo))));
  });
  def('XMATCH', 2, 4, (a) => {
    const needle = scalar(a[0]); const hay = flat(a[1]); const mm = opt(a, 2, 0); const sm = opt(a, 3, 1);
    const order = sm === -1 || sm === -2 ? [...hay.keys()].reverse() : [...hay.keys()];
    const eq = (v: Val) => (mm === 2 && typeof needle === 'string' ? h.wildcardRe(needle).test(toStr(v)) : v !== null && needle !== null && typeof v === typeof needle && h.compareVals(v, needle) === 0);
    if (mm === 0 || mm === 2) { for (const i of order) if (eq(hay[i])) return i + 1; throw E.na(); }
    let best = -1;
    for (const i of order) {
      const v = hay[i];
      if (v === null || typeof v !== typeof needle) continue;
      const c = h.compareVals(v, needle!);
      if (c === 0) return i + 1;
      if (mm === -1 && c < 0 && (best < 0 || h.compareVals(v, hay[best]) > 0)) best = i;
      if (mm === 1 && c > 0 && (best < 0 || h.compareVals(v, hay[best]) < 0)) best = i;
    }
    if (best < 0) throw E.na();
    return best + 1;
  });

  // ------------------------------------------------------------- text
  const delims = (x: Res): string[] => flat(x).map(toStr).filter((s) => s !== '');
  const splitBy = (s: string, ds: string[], ci: boolean): string[] => {
    if (!ds.length) return [s];
    const re = new RegExp(ds.map((d) => d.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), ci ? 'gi' : 'g');
    return s.split(re);
  };
  def('TEXTSPLIT', 2, 6, (a) => {
    const t = toStr(scalar(a[0])); const cd = delims(a[1]); const rd = a.length > 2 && scalar(a[2]) !== null ? delims(a[2]) : [];
    const ign = a.length > 3 && h.toBool(scalar(a[3])); const ci = opt(a, 4, 0) === 1; const pad: Val = a.length > 5 ? scalar(a[5]) : E.na();
    let rows = (rd.length ? splitBy(t, rd, ci) : [t]).map((r) => splitBy(r, cd, ci));
    if (ign) rows = rows.map((r) => r.filter((x) => x !== '')).filter((r) => r.length);
    const w = Math.max(...rows.map((r) => r.length));
    return rows.map((r) => [...r, ...new Array<Val>(w - r.length).fill(pad)]);
  });
  const beforeAfter = (a: Res[], before: boolean): Res => {
    const t = toStr(scalar(a[0])); const ds = delims(a[1]); let inst = opt(a, 2, 1); const ci = opt(a, 3, 0) === 1; const matchEnd = opt(a, 4, 0) === 1;
    if (!ds.length) return before ? '' : t;
    if (inst === 0) throw E.value();
    const re = new RegExp(ds.map((d) => d.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), ci ? 'gi' : 'g');
    const hits: { i: number; len: number }[] = [];
    for (let m = re.exec(t); m; m = re.exec(t)) { hits.push({ i: m.index, len: m[0].length }); if (!m[0].length) re.lastIndex++; }
    if (inst < 0) { hits.reverse(); inst = -inst; }
    const hit = hits[inst - 1] ?? (matchEnd && hits.length + 1 === inst ? (inst > 0 && opt(a, 2, 1) > 0 ? { i: t.length, len: 0 } : { i: 0, len: 0 }) : undefined);
    if (!hit) { if (a.length > 5) return scalar(a[5]); throw E.na(); }
    return before ? t.slice(0, hit.i) : t.slice(hit.i + hit.len);
  };
  def('TEXTBEFORE', 2, 6, (a) => beforeAfter(a, true));
  def('TEXTAFTER', 2, 6, (a) => beforeAfter(a, false));
  def('ARRAYTOTEXT', 1, 2, (a) => { const strict = opt(a, 1, 0) === 1; const q = (v: Val) => (strict && typeof v === 'string' ? `"${v}"` : toStr(v)); return isArr(a[0]) && strict ? '{' + (a[0] as Arr).map((r) => r.map(q).join(',')).join(';') + '}' : flat(a[0]).map(q).join(', '); });
  def('VALUETOTEXT', 1, 2, (a) => { const v = scalar(a[0]); return opt(a, 1, 0) === 1 && typeof v === 'string' ? `"${v}"` : toStr(v); });
  const mkRe = (p: string, ci: boolean, flags = '') => { try { return new RegExp(p, flags + (ci ? 'i' : '')); } catch { throw E.value(); } };
  def('REGEXTEST', 2, 3, (a) => mkRe(toStr(scalar(a[1])), opt(a, 2, 0) === 1).test(toStr(scalar(a[0]))));
  def('REGEXEXTRACT', 2, 4, (a) => {
    const t = toStr(scalar(a[0])); const mode = opt(a, 2, 0); const ci = opt(a, 3, 0) === 1;
    if (mode === 1) { const all = [...t.matchAll(mkRe(toStr(scalar(a[1])), ci, 'g'))].map((m) => m[0]); if (!all.length) throw E.na(); return col(all); }
    const m = mkRe(toStr(scalar(a[1])), ci).exec(t);
    if (!m) throw E.na();
    return mode === 2 ? [m.slice(1).map((x) => x ?? '')] : m[0];
  });
  def('REGEXREPLACE', 3, 5, (a) => {
    const t = toStr(scalar(a[0])); const occ = opt(a, 3, 0); const ci = opt(a, 4, 0) === 1; const rep = toStr(scalar(a[2])).replace(/\$(\d)/g, '$$$1');
    if (occ === 0) return t.replace(mkRe(toStr(scalar(a[1])), ci, 'g'), rep);
    let k = 0; const re = mkRe(toStr(scalar(a[1])), ci, 'g');
    return t.replace(re, (m, ...g) => { k++; const hit = occ > 0 ? k === occ : false; return hit ? rep.replace(/\$(\d)/g, (_, d) => String(g[+d - 1] ?? '')) : m; });
  });
  def('NUMBERVALUE', 1, 3, (a) => {
    const dec = a.length > 1 && scalar(a[1]) !== null ? toStr(scalar(a[1])) : '.'; const grp = a.length > 2 && scalar(a[2]) !== null ? toStr(scalar(a[2])) : ',';
    let s = toStr(scalar(a[0])).replace(/\s/g, '');
    if (s === '') return 0;
    let pct = 0; while (s.endsWith('%')) { pct++; s = s.slice(0, -1); }
    if (grp) s = s.split(grp).join('');
    if (dec !== '.') s = s.split(dec).join('.');
    const n = Number(s); if (isNaN(n)) throw E.value();
    return n / Math.pow(100, pct);
  });
  def('DOLLAR', 1, 2, (a) => { const d = Math.trunc(opt(a, 1, 2)); const v = n1(a, 0); const s = Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: Math.max(0, d), maximumFractionDigits: Math.max(0, d) }); return (v < 0 ? '-' : '') + '$' + s; });
  def('UNICODE', 1, 1, (a) => { const s = toStr(scalar(a[0])); if (!s) throw E.value(); return s.codePointAt(0)!; });
  def('UNICHAR', 1, 1, (a) => { const n = Math.trunc(n1(a, 0)); if (n < 1 || n > 0x10ffff || (n >= 0xd800 && n <= 0xdfff)) throw E.value(); return String.fromCodePoint(n); });
  def('BASE', 2, 3, (a) => { const n = Math.trunc(n1(a, 0)), r = Math.trunc(n1(a, 1)); if (n < 0 || r < 2 || r > 36) throw E.num(); return n.toString(r).toUpperCase().padStart(Math.trunc(opt(a, 2, 0)), '0'); });
  def('DECIMAL', 2, 2, (a) => { const r = Math.trunc(n1(a, 1)); const s = toStr(scalar(a[0])).trim().toLowerCase(); if (r < 2 || r > 36 || !s) throw E.num(); let v = 0; for (const ch of s) { const d = parseInt(ch, 36); if (isNaN(d) || d >= r) throw E.num(); v = v * r + d; } return v; });
  const ROM: [number, string][] = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  def('ROMAN', 1, 2, (a) => { let n = Math.trunc(n1(a, 0)); if (n < 0 || n > 3999) throw E.value(); let s = ''; for (const [v, r] of ROM) while (n >= v) { s += r; n -= v; } return s; });
  def('ARABIC', 1, 1, (a) => { const s = toStr(scalar(a[0])).toUpperCase().trim(); const neg = s.startsWith('-'); const t = neg ? s.slice(1) : s; if (!/^[MDCLXVI]*$/.test(t)) throw E.value(); const val: Record<string, number> = { M: 1000, D: 500, C: 100, L: 50, X: 10, V: 5, I: 1 }; let n = 0; for (let i = 0; i < t.length; i++) { const v = val[t[i]], nx = val[t[i + 1]] ?? 0; n += v < nx ? -v : v; } return neg ? -n : n; });

  // ------------------------------------------------------------- engineering
  const bit = (a: Res[], f: (x: number, y: number) => number) => { const x = n1(a, 0), y = n1(a, 1); if (x < 0 || y < 0 || x !== Math.floor(x) || y !== Math.floor(y) || x >= 2 ** 48 || y >= 2 ** 48) throw E.num(); return f(x, y); };
  const big = (f: (x: bigint, y: bigint) => bigint) => (a: Res[]) => bit(a, (x, y) => Number(f(BigInt(x), BigInt(y))));
  def('BITAND', 2, 2, big((x, y) => x & y)); def('BITOR', 2, 2, big((x, y) => x | y)); def('BITXOR', 2, 2, big((x, y) => x ^ y));
  def('BITLSHIFT', 2, 2, (a) => { const x = n1(a, 0), s = Math.trunc(n1(a, 1)); if (x < 0 || Math.abs(s) > 53) throw E.num(); return s >= 0 ? x * 2 ** s : Math.floor(x / 2 ** -s); });
  def('BITRSHIFT', 2, 2, (a) => { const x = n1(a, 0), s = Math.trunc(n1(a, 1)); if (x < 0 || Math.abs(s) > 53) throw E.num(); return s >= 0 ? Math.floor(x / 2 ** s) : x * 2 ** -s; });
  const toBase = (r: number) => (a: Res[]) => { const n = Math.trunc(n1(a, 0)); const lim = r === 2 ? 512 : r === 8 ? 536870912 : 549755813888; if (n < -lim || n >= lim) throw E.num(); const bits = r === 2 ? 10 : r === 8 ? 30 : 40; const v = n < 0 ? n + 2 ** bits : n; let s = v.toString(r).toUpperCase(); if (a.length > 1 && n >= 0) { const p = Math.trunc(n1(a, 1)); if (p < s.length || p > 10) throw E.num(); s = s.padStart(p, '0'); } return s; };
  const fromBase = (r: number) => (a: Res[]) => { const s = toStr(scalar(a[0])).trim(); const bits = r === 2 ? 10 : r === 8 ? 30 : 40; if (!s || s.length > bits / (r === 2 ? 1 : r === 8 ? 3 : 4) || !new RegExp(`^[${'0123456789ABCDEF'.slice(0, r)}]+$`, 'i').test(s)) throw E.num(); const v = parseInt(s, r); return v >= 2 ** (bits - 1) ? v - 2 ** bits : v; };
  for (const [nm_, r] of [['BIN', 2], ['OCT', 8], ['HEX', 16]] as [string, number][]) {
    def(`DEC2${nm_}`, 1, 2, toBase(r)); def(`${nm_}2DEC`, 1, 1, fromBase(r));
  }
  def('BIN2HEX', 1, 2, (a) => toBase(16)([fromBase(2)(a), ...a.slice(1)])); def('HEX2BIN', 1, 2, (a) => toBase(2)([fromBase(16)(a), ...a.slice(1)]));
  // CONVERT: common units only
  const U: Record<string, [string, number]> = {
    m: ['len', 1], km: ['len', 1000], cm: ['len', 0.01], mm: ['len', 0.001], in: ['len', 0.0254], ft: ['len', 0.3048], yd: ['len', 0.9144], mi: ['len', 1609.344], nmi: ['len', 1852],
    g: ['mass', 1], kg: ['mass', 1000], mg: ['mass', 0.001], lbm: ['mass', 453.59237], ozm: ['mass', 28.349523125], ton: ['mass', 907184.74],
    s: ['time', 1], sec: ['time', 1], min: ['time', 60], hr: ['time', 3600], day: ['time', 86400], yr: ['time', 31557600],
    l: ['vol', 1], lt: ['vol', 1], ml: ['vol', 0.001], gal: ['vol', 3.785411784], qt: ['vol', 0.946352946], pt: ['vol', 0.473176473], cup: ['vol', 0.2365882365],
    j: ['en', 1], kj: ['en', 1000], cal: ['en', 4.184], kcal: ['en', 4184], wh: ['en', 3600], kwh: ['en', 3.6e6],
    pa: ['pres', 1], kpa: ['pres', 1000], bar: ['pres', 1e5], atm: ['pres', 101325], psi: ['pres', 6894.757293168], mmhg: ['pres', 133.322387415],
    w: ['pow', 1], kw: ['pow', 1000], hp: ['pow', 745.69987158227], 'm/s': ['spd', 1], 'km/h': ['spd', 1 / 3.6], mph: ['spd', 0.44704], kn: ['spd', 0.514444444],
  };
  def('CONVERT', 3, 3, (a) => {
    const v = n1(a, 0); const f = toStr(scalar(a[1])), t = toStr(scalar(a[2]));
    const temp = (u: string) => (u === 'C' || u === 'cel' ? 'C' : u === 'F' || u === 'fah' ? 'F' : u === 'K' || u === 'kel' ? 'K' : '');
    if (temp(f) && temp(t)) { const c = temp(f) === 'C' ? v : temp(f) === 'F' ? (v - 32) * 5 / 9 : v - 273.15; return temp(t) === 'C' ? c : temp(t) === 'F' ? c * 9 / 5 + 32 : c + 273.15; }
    const uf = U[f] ?? U[f.toLowerCase()], ut = U[t] ?? U[t.toLowerCase()];
    if (!uf || !ut || uf[0] !== ut[0]) throw E.na();
    return v * uf[1] / ut[1];
  });

  // ------------------------------------------------------------- AGGREGATE (functions 1–19; option 2/3/6/7 skip errors)
  def('AGGREGATE', 3, -1, (a) => {
    const fn = Math.trunc(n1(a, 0)); const op = Math.trunc(n1(a, 1));
    const skipErr = [2, 3, 6, 7].includes(op);
    const second = fn >= 14 ? a[3] : undefined;
    const data = (fn >= 14 ? [a[2]] : a.slice(2)).map((x) => (isArr(x) ? (skipErr ? x.map((r) => r.filter((v) => !(v instanceof XlError))) : x) : x));
    if (!skipErr) for (const x of data) for (const v of flat(x)) if (v instanceof XlError) throw v;
    const nums = (): number[] => numbers(data as Res[]);
    switch (fn) {
      case 1: { const n = nums(); if (!n.length) throw E.div0(); return h.mean(n); }
      case 2: return data.reduce<number>((acc, x) => acc + flat(x).filter((v) => typeof v === 'number').length, 0);
      case 3: return data.reduce<number>((acc, x) => acc + flat(x).filter((v) => v !== null && v !== '').length, 0);
      case 4: { const n = nums(); return n.length ? Math.max(...n) : 0; }
      case 5: { const n = nums(); return n.length ? Math.min(...n) : 0; }
      case 6: return nums().reduce((s, x) => s * x, 1);
      case 7: return Math.sqrt(h.variance(nums(), true));
      case 8: return Math.sqrt(h.variance(nums(), false));
      case 9: return nums().reduce((s, x) => s + x, 0);
      case 10: return h.variance(nums(), true);
      case 11: return h.variance(nums(), false);
      case 12: return h.quantile(nums(), 0.5);
      case 13: { const n = nums(); const c = new Map<number, number>(); for (const v of n) c.set(v, (c.get(v) ?? 0) + 1); let best: number | null = null, bc = 1; for (const [v, k] of c) if (k > bc) { best = v; bc = k; } if (best === null) throw E.na(); return best; }
      case 14: case 15: { const n = nums().sort((x, y) => (fn === 14 ? y - x : x - y)); const k = Math.trunc(toNum(scalar(second!))); if (k < 1 || k > n.length) throw E.num(); return n[k - 1]; }
      case 16: { const k = toNum(scalar(second!)); if (k < 0 || k > 1) throw E.num(); return h.quantile(nums(), k); }
      case 17: { const q = Math.trunc(toNum(scalar(second!))); if (q < 0 || q > 4) throw E.num(); return h.quantile(nums(), q / 4); }
      case 18: return F['PERCENTILE.EXC'][2]([data[0] as Res, second!], undefined as never);
      case 19: return F['QUARTILE.EXC'][2]([data[0] as Res, second!], undefined as never);
      default: throw E.value();
    }
  });
}
