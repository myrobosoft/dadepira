// Second batch of Excel-compatible functions: combinatorics, hyperbolic/special functions, more statistics and distributions,
// legacy names, bond-free finance helpers, database functions (D…), complex numbers. Registered after formulaExtra.
import type { Arr, Res, Val } from './formula';
import { XlError } from './a1';
import type { H } from './formulaExtra';
import { betaInc, bisect, erf, lgamma, normCdf, normInv, normPdf, tCdf } from './formulaExtra';

type Reg = Record<string, [number, number, (a: Res[], env: never) => Res]>;

/** regularised lower incomplete gamma P(a, x) */
export function gammaP(a: number, x: number): number {
  if (x <= 0) return 0;
  if (x < a + 1) {
    let ap = a, del = 1 / a, sum = del;
    for (let n = 0; n < 500; n++) { ap += 1; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-16) break; }
    return sum * Math.exp(-x + a * Math.log(x) - lgamma(a));
  }
  const tiny = 1e-300;
  let b = x + 1 - a, c = 1 / tiny, d = 1 / b, hh = d;
  for (let i = 1; i < 500; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b; if (Math.abs(d) < tiny) d = tiny;
    c = b + an / c; if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    const del = d * c; hh *= del;
    if (Math.abs(del - 1) < 1e-16) break;
  }
  return 1 - Math.exp(-x + a * Math.log(x) - lgamma(a)) * hh;
}

/** exact-ish C(n, k) by the multiplicative formula */
const choose = (n: number, k: number): number => {
  if (k < 0 || k > n) return 0;
  k = Math.min(k, n - k);
  let r = 1;
  for (let i = 1; i <= k; i++) r = r * (n - k + i) / i;
  return Math.round(r) === r || r > 2 ** 53 ? r : r;
};
const lchoose = (n: number, k: number) => lgamma(n + 1) - lgamma(k + 1) - lgamma(n - k + 1);

/** inverse of an increasing CDF on [0, ∞) or a bounded interval */
function invCdf(cdf: (x: number) => number, p: number, lo = 0, hi?: number): number {
  let top = hi ?? 1;
  if (hi === undefined) while (cdf(top) < p && top < 1e300) top *= 2;
  return bisect((x) => cdf(x) - p, lo, top);
}

// ---- complex numbers ("3+4i")
interface Cx { re: number; im: number; suf: 'i' | 'j' }
const num15 = (x: number) => (Object.is(x, -0) ? '0' : String(Number(x.toPrecision(15))));
function cxFmt(c: Cx): string {
  const { re, im, suf } = c;
  if (im === 0) return num15(re);
  const ims = im === 1 ? '' : im === -1 ? '-' : num15(im);
  return (re === 0 ? '' : num15(re)) + (re !== 0 && im > 0 ? '+' : '') + ims + suf;
}

export function installExtra2(F: Reg, h: H & { makeCriterion(v: Val): (x: Val) => boolean }): void {
  const { E, isArr, toNum, toStr, scalar, flat, numbers } = h;
  const n1 = (a: Res[], i: number) => toNum(scalar(a[i]));
  const opt = (a: Res[], i: number, d: number) => (a.length > i && scalar(a[i]) !== null ? toNum(scalar(a[i])) : d);
  const numArr = (x: Res): number[] => numbers([x]);
  const def = (name: string, min: number, max: number, fn: (a: Res[]) => Res) => { F[name] = [min, max, fn as never]; };
  const alias = (to: string, from: string) => { F[to] = F[from]; };
  const call = (name: string, args: Res[]): Res => F[name][2](args, undefined as never);
  const bool = (a: Res[], i: number, d = true) => (a.length > i && scalar(a[i]) !== null ? h.toBool(scalar(a[i])) : d);
  const int = (a: Res[], i: number) => Math.trunc(n1(a, i));

  // ------------------------------------------------------------------ combinatorics and number theory
  def('COMBIN', 2, 2, (a) => { const n = int(a, 0), k = int(a, 1); if (n < 0 || k < 0 || k > n) throw E.num(); return Math.round(choose(n, k)); });
  def('COMBINA', 2, 2, (a) => { const n = int(a, 0), k = int(a, 1); if (n < 0 || k < 0) throw E.num(); if (n === 0 && k === 0) return 1; if (n === 0) throw E.num(); return Math.round(choose(n + k - 1, k)); });
  def('PERMUT', 2, 2, (a) => { const n = int(a, 0), k = int(a, 1); if (n <= 0 || k < 0 || k > n) throw E.num(); let r = 1; for (let i = 0; i < k; i++) r *= n - i; return r; });
  def('PERMUTATIONA', 2, 2, (a) => { const n = int(a, 0), k = int(a, 1); if (n < 0 || k < 0) throw E.num(); return Math.pow(n, k); });
  def('MULTINOMIAL', 1, -1, (a) => { const v = numbers(a).map(Math.trunc); if (v.some((x) => x < 0)) throw E.num(); let tot = 0, r = 1; for (const x of v) { tot += x; r *= choose(tot, x); } return Math.round(r); });
  def('FACTDOUBLE', 1, 1, (a) => { const n = int(a, 0); if (n < -1) throw E.num(); let r = 1; for (let i = n; i > 1; i -= 2) r *= i; return r; });
  def('SQRTPI', 1, 1, (a) => { const x = n1(a, 0); if (x < 0) throw E.num(); return Math.sqrt(x * Math.PI); });
  def('CEILING.MATH', 1, 3, (a) => { const x = n1(a, 0); let s = Math.abs(opt(a, 1, 1)); const mode = opt(a, 2, 0); if (s === 0 || x === 0) return 0; const q = x / s; return (x < 0 && mode === 0 ? Math.ceil(q) : x < 0 ? Math.floor(q) : Math.ceil(q)) * s; });
  def('FLOOR.MATH', 1, 3, (a) => { const x = n1(a, 0); const s = Math.abs(opt(a, 1, 1)); const mode = opt(a, 2, 0); if (s === 0 || x === 0) return 0; const q = x / s; return (x < 0 && mode === 0 ? Math.floor(q) : x < 0 ? Math.ceil(q) : Math.floor(q)) * s; });
  def('CEILING.PRECISE', 1, 2, (a) => { const s = Math.abs(opt(a, 1, 1)); return s === 0 ? 0 : Math.ceil(n1(a, 0) / s) * s; });
  def('FLOOR.PRECISE', 1, 2, (a) => { const s = Math.abs(opt(a, 1, 1)); return s === 0 ? 0 : Math.floor(n1(a, 0) / s) * s; });
  alias('ISO.CEILING', 'CEILING.PRECISE');
  def('DELTA', 1, 2, (a) => (n1(a, 0) === opt(a, 1, 0) ? 1 : 0));
  def('GESTEP', 1, 2, (a) => (n1(a, 0) >= opt(a, 1, 0) ? 1 : 0));

  // ------------------------------------------------------------------ hyperbolic, special
  const fn1 = (name: string, f: (x: number) => number, ok: (x: number) => boolean = () => true) => def(name, 1, 1, (a) => { const x = n1(a, 0); if (!ok(x)) throw E.num(); const r = f(x); if (!Number.isFinite(r)) throw E.num(); return r; });
  fn1('SINH', Math.sinh); fn1('COSH', Math.cosh); fn1('TANH', Math.tanh);
  fn1('ASINH', Math.asinh); fn1('ACOSH', Math.acosh, (x) => x >= 1); fn1('ATANH', Math.atanh, (x) => Math.abs(x) < 1);
  fn1('SEC', (x) => 1 / Math.cos(x)); fn1('CSC', (x) => 1 / Math.sin(x), (x) => Math.sin(x) !== 0); fn1('COT', (x) => 1 / Math.tan(x), (x) => x !== 0);
  fn1('ACOT', (x) => Math.PI / 2 - Math.atan(x)); fn1('ACOTH', (x) => 0.5 * Math.log((x + 1) / (x - 1)), (x) => Math.abs(x) > 1);
  fn1('SECH', (x) => 1 / Math.cosh(x)); fn1('CSCH', (x) => 1 / Math.sinh(x), (x) => x !== 0); fn1('COTH', (x) => 1 / Math.tanh(x), (x) => x !== 0);
  def('ERF', 1, 2, (a) => (a.length > 1 ? erf(n1(a, 1)) - erf(n1(a, 0)) : erf(n1(a, 0))));
  def('ERF.PRECISE', 1, 1, (a) => erf(n1(a, 0)));
  def('ERFC', 1, 1, (a) => 1 - erf(n1(a, 0)));
  alias('ERFC.PRECISE', 'ERFC');
  def('GAMMALN', 1, 1, (a) => { const x = n1(a, 0); if (x <= 0) throw E.num(); return lgamma(x); });
  alias('GAMMALN.PRECISE', 'GAMMALN');
  def('GAMMA', 1, 1, (a) => { const x = n1(a, 0); if (x <= 0 && Number.isInteger(x)) throw E.num(); if (Number.isInteger(x) && x <= 171) { let r = 1; for (let i = 2; i < x; i++) r *= i; return r; } const sign = x < 0 && Math.floor(x) % 2 !== 0 ? -1 : 1; return sign * Math.exp(lgamma(x)); });
  def('GAUSS', 1, 1, (a) => normCdf(n1(a, 0)) - 0.5);
  def('PHI', 1, 1, (a) => normPdf(n1(a, 0)));
  def('FISHER', 1, 1, (a) => { const x = n1(a, 0); if (Math.abs(x) >= 1) throw E.num(); return Math.atanh(x); });
  def('FISHERINV', 1, 1, (a) => Math.tanh(n1(a, 0)));
  def('STANDARDIZE', 3, 3, (a) => { const sd = n1(a, 2); if (sd <= 0) throw E.num(); return (n1(a, 0) - n1(a, 1)) / sd; });

  // ------------------------------------------------------------------ descriptive statistics
  const sumsq = (v: number[], m: number, p: number) => v.reduce((s, x) => s + Math.pow(x - m, p), 0);
  def('GEOMEAN', 1, -1, (a) => { const v = numbers(a); if (!v.length || v.some((x) => x <= 0)) throw E.num(); return Math.exp(v.reduce((s, x) => s + Math.log(x), 0) / v.length); });
  def('HARMEAN', 1, -1, (a) => { const v = numbers(a); if (!v.length || v.some((x) => x <= 0)) throw E.num(); return v.length / v.reduce((s, x) => s + 1 / x, 0); });
  def('AVEDEV', 1, -1, (a) => { const v = numbers(a); if (!v.length) throw E.num(); const m = h.mean(v); return v.reduce((s, x) => s + Math.abs(x - m), 0) / v.length; });
  def('DEVSQ', 1, -1, (a) => { const v = numbers(a); if (!v.length) throw E.num(); return sumsq(v, h.mean(v), 2); });
  def('KURT', 1, -1, (a) => { const v = numbers(a), n = v.length; if (n < 4) throw E.div0(); const m = h.mean(v), s = Math.sqrt(h.variance(v, true)); if (s === 0) throw E.div0(); return (n * (n + 1) / ((n - 1) * (n - 2) * (n - 3))) * sumsq(v, m, 4) / Math.pow(s, 4) - 3 * (n - 1) ** 2 / ((n - 2) * (n - 3)); });
  def('SKEW', 1, -1, (a) => { const v = numbers(a), n = v.length; if (n < 3) throw E.div0(); const m = h.mean(v), s = Math.sqrt(h.variance(v, true)); if (s === 0) throw E.div0(); return n / ((n - 1) * (n - 2)) * sumsq(v, m, 3) / Math.pow(s, 3); });
  def('SKEW.P', 1, -1, (a) => { const v = numbers(a), n = v.length; if (n < 1) throw E.div0(); const m = h.mean(v), s = Math.sqrt(h.variance(v, false)); if (s === 0) throw E.div0(); return sumsq(v, m, 3) / n / Math.pow(s, 3); });
  def('TRIMMEAN', 2, 2, (a) => { const v = numArr(a[0]).sort((x, y) => x - y); const p = n1(a, 1); if (p < 0 || p >= 1 || !v.length) throw E.num(); const k = Math.floor(v.length * p / 2); const w = v.slice(k, v.length - k); return h.mean(w); });
  alias('PEARSON', 'CORREL');
  def('SUMX2MY2', 2, 2, (a) => { const x = numArr(a[0]), y = numArr(a[1]); if (x.length !== y.length) throw E.na(); return x.reduce((s, v, i) => s + v * v - y[i] * y[i], 0); });
  def('SUMX2PY2', 2, 2, (a) => { const x = numArr(a[0]), y = numArr(a[1]); if (x.length !== y.length) throw E.na(); return x.reduce((s, v, i) => s + v * v + y[i] * y[i], 0); });
  def('SUMXMY2', 2, 2, (a) => { const x = numArr(a[0]), y = numArr(a[1]); if (x.length !== y.length) throw E.na(); return x.reduce((s, v, i) => s + (v - y[i]) ** 2, 0); });
  def('SERIESSUM', 4, 4, (a) => { const x = n1(a, 0), n = n1(a, 1), m = n1(a, 2); return numArr(a[3]).reduce((s, c, i) => s + c * Math.pow(x, n + i * m), 0); });
  alias('FORECAST.LINEAR', 'FORECAST');
  alias('MODE.SNGL', 'MODE');
  def('MODE.MULT', 1, -1, (a) => { const v = numbers(a); const c = new Map<number, number>(); for (const x of v) c.set(x, (c.get(x) ?? 0) + 1); const best = Math.max(0, ...c.values()); if (best < 2) throw E.na(); return [...c.entries()].filter(([, k]) => k === best).map(([x]) => [x] as Val[]); });
  alias('COVAR', 'COVARIANCE.P');
  const rankPct = (a: Res[], exc: boolean) => {
    const v = numArr(a[0]).sort((x, y) => x - y); const x = n1(a, 1); const sig = Math.trunc(opt(a, 2, 3)); const n = v.length;
    if (!n || sig < 1) throw E.num();
    if (x < v[0] || x > v[n - 1]) throw E.na();
    let i = v.findIndex((y) => y >= x);
    let r: number;
    if (v[i] === x) { const lo = v.indexOf(x); r = lo; } else { const lo = i - 1; r = lo + (x - v[lo]) / (v[i] - v[lo]); }
    const val = exc ? (r + 1) / (n + 1) : r / (n - 1);
    const f = Math.pow(10, sig); return Math.floor(val * f) / f;
  };
  def('PERCENTRANK.INC', 2, 3, (a) => rankPct(a, false));
  def('PERCENTRANK.EXC', 2, 3, (a) => rankPct(a, true));
  alias('PERCENTRANK', 'PERCENTRANK.INC');
  def('RANK.AVG', 2, 3, (a) => { const x = n1(a, 0); const v = numArr(a[1]); const asc = opt(a, 2, 0) !== 0; if (!v.includes(x)) throw E.na(); const better = v.filter((y) => (asc ? y < x : y > x)).length; const same = v.filter((y) => y === x).length; return better + (same + 1) / 2; });
  def('PROB', 3, 4, (a) => { const x = numArr(a[0]), p = numArr(a[1]); if (x.length !== p.length) throw E.na(); if (p.some((q) => q < 0 || q > 1) || Math.abs(p.reduce((s, q) => s + q, 0) - 1) > 1e-9) throw E.num(); const lo = n1(a, 2), hi = a.length > 3 && scalar(a[3]) !== null ? n1(a, 3) : lo; return x.reduce((s, v, i) => s + (v >= lo && v <= hi ? p[i] : 0), 0); });
  // the "A" family counts text as 0 and TRUE as 1
  const aVals = (a: Res[]): number[] => a.flatMap((x) => flat(x)).filter((v) => v !== null).map((v) => (typeof v === 'number' ? v : typeof v === 'boolean' ? (v ? 1 : 0) : v instanceof XlError ? (() => { throw v; })() : 0));
  def('MAXA', 1, -1, (a) => { const v = aVals(a); return v.length ? Math.max(...v) : 0; });
  def('MINA', 1, -1, (a) => { const v = aVals(a); return v.length ? Math.min(...v) : 0; });
  def('AVERAGEA', 1, -1, (a) => { const v = aVals(a); if (!v.length) throw E.div0(); return h.mean(v); });
  def('STDEVA', 1, -1, (a) => { const v = aVals(a); if (v.length < 2) throw E.div0(); return Math.sqrt(h.variance(v, true)); });
  def('STDEVPA', 1, -1, (a) => { const v = aVals(a); if (!v.length) throw E.div0(); return Math.sqrt(h.variance(v, false)); });
  def('VARA', 1, -1, (a) => { const v = aVals(a); if (v.length < 2) throw E.div0(); return h.variance(v, true); });
  def('VARPA', 1, -1, (a) => { const v = aVals(a); if (!v.length) throw E.div0(); return h.variance(v, false); });

  // ------------------------------------------------------------------ type / info
  def('ISNONTEXT', 1, 1, (a) => typeof scalar(a[0]) !== 'string');
  def('TYPE', 1, 1, (a) => { if (isArr(a[0]) && (a[0] as Arr).length * ((a[0] as Arr)[0]?.length ?? 0) > 1) return 64; const v = scalar(a[0]); return typeof v === 'number' || v === null ? 1 : typeof v === 'string' ? 2 : typeof v === 'boolean' ? 4 : 16; });
  def('ERROR.TYPE', 1, 1, (a) => { const v = scalar(a[0]); if (!(v instanceof XlError)) throw E.na(); const i = ['#NULL!', '#DIV/0!', '#VALUE!', '#REF!', '#NAME?', '#NUM!', '#N/A'].indexOf(v.code); if (i < 0) throw E.na(); return i + 1; });
  def('TIMEVALUE', 1, 1, (a) => {
    const s = toStr(scalar(a[0])).trim();
    const m = /(\d{1,2}):(\d{2})(?::(\d{2}(?:\.\d+)?))?\s*([AaPp][Mm])?\s*$/.exec(s);
    if (!m) throw E.value();
    let hh = +m[1]; const mm = +m[2], ss = m[3] ? +m[3] : 0;
    if (m[4]) { if (hh < 1 || hh > 12) throw E.value(); hh = (hh % 12) + (/p/i.test(m[4]) ? 12 : 0); }
    if (hh > 23 || mm > 59 || ss >= 60) throw E.value();
    return (hh * 3600 + mm * 60 + ss) / 86400;
  });
  def('DAYS360', 2, 3, (a) => {
    const s = h.serialToParts(Math.floor(h.dateArg(scalar(a[0])))), e = h.serialToParts(Math.floor(h.dateArg(scalar(a[1])))); const eu = bool(a, 2, false);
    let d1 = s.d, d2 = e.d;
    const lastFeb = (p: { y: number; m: number; d: number }) => p.m === 2 && p.d === new Date(Date.UTC(p.y, 2, 0)).getUTCDate();
    if (eu) { if (d1 === 31) d1 = 30; if (d2 === 31) d2 = 30; }
    else {
      if (lastFeb(s) && lastFeb(e)) d2 = 30;
      if (lastFeb(s)) d1 = 30;
      if (d2 === 31 && d1 >= 30) d2 = 30;
      if (d1 === 31) d1 = 30;
    }
    return (e.y - s.y) * 360 + (e.m - s.m) * 30 + (d2 - d1);
  });
  alias('MDETERM', 'MDETERMINANT');

  // ------------------------------------------------------------------ discrete distributions
  const binPmf = (k: number, n: number, p: number) => (p === 0 ? (k === 0 ? 1 : 0) : p === 1 ? (k === n ? 1 : 0) : Math.exp(lchoose(n, k) + k * Math.log(p) + (n - k) * Math.log(1 - p)));
  const binCdf = (k: number, n: number, p: number) => (k >= n ? 1 : k < 0 ? 0 : 1 - betaInc(p, k + 1, n - k));
  def('BINOM.DIST', 4, 4, (a) => { const k = int(a, 0), n = int(a, 1), p = n1(a, 2); if (n < 0 || k < 0 || k > n || p < 0 || p > 1) throw E.num(); return h.toBool(scalar(a[3])) ? binCdf(k, n, p) : binPmf(k, n, p); });
  alias('BINOMDIST', 'BINOM.DIST');
  def('BINOM.DIST.RANGE', 3, 4, (a) => { const n = int(a, 0), p = n1(a, 1), s = int(a, 2), s2 = a.length > 3 && scalar(a[3]) !== null ? int(a, 3) : s; if (n < 0 || p < 0 || p > 1 || s < 0 || s > n || s2 < s || s2 > n) throw E.num(); let t = 0; for (let k = s; k <= s2; k++) t += binPmf(k, n, p); return t; });
  def('BINOM.INV', 3, 3, (a) => { const n = int(a, 0), p = n1(a, 1), al = n1(a, 2); if (n < 0 || p < 0 || p > 1 || al < 0 || al > 1) throw E.num(); let c = 0; for (let k = 0; k <= n; k++) { c += binPmf(k, n, p); if (c >= al - 1e-15) return k; } return n; });
  alias('CRITBINOM', 'BINOM.INV');
  const poisPmf = (k: number, m: number) => (m === 0 ? (k === 0 ? 1 : 0) : Math.exp(-m + k * Math.log(m) - lgamma(k + 1)));
  def('POISSON.DIST', 3, 3, (a) => { const k = int(a, 0), m = n1(a, 1); if (k < 0 || m < 0) throw E.num(); return h.toBool(scalar(a[2])) ? (m === 0 ? 1 : 1 - gammaP(k + 1, m)) : poisPmf(k, m); });
  alias('POISSON', 'POISSON.DIST');
  def('NEGBINOM.DIST', 4, 4, (a) => { const f = int(a, 0), s = int(a, 1), p = n1(a, 2); if (f < 0 || s < 1 || p <= 0 || p > 1) throw E.num(); return h.toBool(scalar(a[3])) ? betaInc(p, s, f + 1) : Math.exp(lchoose(f + s - 1, f) + s * Math.log(p) + f * Math.log(1 - p)); });
  def('NEGBINOMDIST', 3, 3, (a) => call('NEGBINOM.DIST', [a[0], a[1], a[2], true]));
  def('HYPGEOM.DIST', 5, 5, (a) => {
    const k = int(a, 0), n = int(a, 1), K = int(a, 2), N = int(a, 3);
    if (n < 0 || n > N || K < 0 || K > N || k < Math.max(0, n - N + K) || k > Math.min(n, K)) throw E.num();
    const pmf = (x: number) => Math.exp(lchoose(K, x) + lchoose(N - K, n - x) - lchoose(N, n));
    if (!h.toBool(scalar(a[4]))) return pmf(k);
    let t = 0; for (let x = Math.max(0, n - N + K); x <= k; x++) t += pmf(x); return t;
  });
  def('HYPGEOMDIST', 4, 4, (a) => call('HYPGEOM.DIST', [a[0], a[1], a[2], a[3], false]));

  // ------------------------------------------------------------------ continuous distributions
  def('EXPON.DIST', 3, 3, (a) => { const x = n1(a, 0), l = n1(a, 1); if (x < 0 || l <= 0) throw E.num(); return h.toBool(scalar(a[2])) ? 1 - Math.exp(-l * x) : l * Math.exp(-l * x); });
  alias('EXPONDIST', 'EXPON.DIST');
  def('WEIBULL.DIST', 4, 4, (a) => { const x = n1(a, 0), al = n1(a, 1), be = n1(a, 2); if (x < 0 || al <= 0 || be <= 0) throw E.num(); return h.toBool(scalar(a[3])) ? 1 - Math.exp(-Math.pow(x / be, al)) : (al / be) * Math.pow(x / be, al - 1) * Math.exp(-Math.pow(x / be, al)); });
  alias('WEIBULL', 'WEIBULL.DIST');
  const gamCdf = (x: number, al: number, be: number) => gammaP(al, x / be);
  def('GAMMA.DIST', 4, 4, (a) => { const x = n1(a, 0), al = n1(a, 1), be = n1(a, 2); if (x < 0 || al <= 0 || be <= 0) throw E.num(); return h.toBool(scalar(a[3])) ? gamCdf(x, al, be) : x === 0 ? (al < 1 ? Infinity : al === 1 ? 1 / be : 0) : Math.exp((al - 1) * Math.log(x) - x / be - lgamma(al) - al * Math.log(be)); });
  alias('GAMMADIST', 'GAMMA.DIST');
  def('GAMMA.INV', 3, 3, (a) => { const p = n1(a, 0), al = n1(a, 1), be = n1(a, 2); if (p < 0 || p >= 1 || al <= 0 || be <= 0) throw E.num(); return p === 0 ? 0 : invCdf((x) => gamCdf(x, al, be), p); });
  alias('GAMMAINV', 'GAMMA.INV');
  const betaScaled = (a: Res[], i: number) => ({ A: opt(a, i, 0), B: opt(a, i + 1, 1) });
  def('BETA.DIST', 4, 6, (a) => {
    const x = n1(a, 0), al = n1(a, 1), be = n1(a, 2); const { A, B } = betaScaled(a, 4);
    if (al <= 0 || be <= 0 || x < A || x > B || A === B) throw E.num();
    const z = (x - A) / (B - A);
    return h.toBool(scalar(a[3])) ? betaInc(z, al, be) : Math.exp(lgamma(al + be) - lgamma(al) - lgamma(be) + (al - 1) * Math.log(z) + (be - 1) * Math.log(1 - z)) / (B - A);
  });
  def('BETA.INV', 3, 5, (a) => { const p = n1(a, 0), al = n1(a, 1), be = n1(a, 2); const { A, B } = betaScaled(a, 3); if (p <= 0 || p >= 1 || al <= 0 || be <= 0 || A >= B) throw E.num(); return A + (B - A) * invCdf((z) => betaInc(z, al, be), p, 0, 1); });
  alias('BETAINV', 'BETA.INV');
  def('CHISQ.DIST', 3, 3, (a) => { const x = n1(a, 0), df = int(a, 1); if (x < 0 || df < 1) throw E.num(); return h.toBool(scalar(a[2])) ? gammaP(df / 2, x / 2) : x === 0 ? (df === 2 ? 0.5 : df < 2 ? Infinity : 0) : Math.exp((df / 2 - 1) * Math.log(x) - x / 2 - (df / 2) * Math.log(2) - lgamma(df / 2)); });
  def('CHISQ.DIST.RT', 2, 2, (a) => { const x = n1(a, 0), df = int(a, 1); if (x < 0 || df < 1) throw E.num(); return 1 - gammaP(df / 2, x / 2); });
  def('CHISQ.INV', 2, 2, (a) => { const p = n1(a, 0), df = int(a, 1); if (p < 0 || p >= 1 || df < 1) throw E.num(); return p === 0 ? 0 : invCdf((x) => gammaP(df / 2, x / 2), p); });
  def('CHISQ.INV.RT', 2, 2, (a) => { const p = n1(a, 0), df = int(a, 1); if (p <= 0 || p > 1 || df < 1) throw E.num(); return p === 1 ? 0 : invCdf((x) => gammaP(df / 2, x / 2), 1 - p); });
  alias('CHIDIST', 'CHISQ.DIST.RT'); alias('CHIINV', 'CHISQ.INV.RT');
  def('CHISQ.TEST', 2, 2, (a) => {
    const A = h.matrix(a[0]), Ex = h.matrix(a[1]);
    if (A.length !== Ex.length || A[0].length !== Ex[0].length) throw E.na();
    let stat = 0;
    for (let i = 0; i < A.length; i++) for (let j = 0; j < A[0].length; j++) { const o = toNum(A[i][j]), e = toNum(Ex[i][j]); if (e === 0) throw E.div0(); stat += (o - e) ** 2 / e; }
    const df = A.length === 1 || A[0].length === 1 ? A.length * A[0].length - 1 : (A.length - 1) * (A[0].length - 1);
    if (df < 1) throw E.div0();
    return 1 - gammaP(df / 2, stat / 2);
  });
  alias('CHITEST', 'CHISQ.TEST');
  const fCdf = (x: number, d1: number, d2: number) => (x <= 0 ? 0 : betaInc(d1 * x / (d1 * x + d2), d1 / 2, d2 / 2));
  def('F.DIST', 4, 4, (a) => { const x = n1(a, 0), d1 = int(a, 1), d2 = int(a, 2); if (x < 0 || d1 < 1 || d2 < 1) throw E.num(); return h.toBool(scalar(a[3])) ? fCdf(x, d1, d2) : x === 0 ? (d1 === 2 ? 1 : d1 < 2 ? Infinity : 0) : Math.exp(0.5 * (d1 * Math.log(d1 * x) + d2 * Math.log(d2) - (d1 + d2) * Math.log(d1 * x + d2)) - Math.log(x) - (lgamma(d1 / 2) + lgamma(d2 / 2) - lgamma((d1 + d2) / 2))); });
  def('F.DIST.RT', 3, 3, (a) => { const x = n1(a, 0), d1 = int(a, 1), d2 = int(a, 2); if (x < 0 || d1 < 1 || d2 < 1) throw E.num(); return 1 - fCdf(x, d1, d2); });
  def('F.INV', 3, 3, (a) => { const p = n1(a, 0), d1 = int(a, 1), d2 = int(a, 2); if (p < 0 || p >= 1 || d1 < 1 || d2 < 1) throw E.num(); return p === 0 ? 0 : invCdf((x) => fCdf(x, d1, d2), p); });
  def('F.INV.RT', 3, 3, (a) => { const p = n1(a, 0), d1 = int(a, 1), d2 = int(a, 2); if (p <= 0 || p > 1 || d1 < 1 || d2 < 1) throw E.num(); return p === 1 ? 0 : invCdf((x) => fCdf(x, d1, d2), 1 - p); });
  alias('FDIST', 'F.DIST.RT'); alias('FINV', 'F.INV.RT');
  def('F.TEST', 2, 2, (a) => {
    const x = numArr(a[0]), y = numArr(a[1]);
    if (x.length < 2 || y.length < 2) throw E.div0();
    const v1 = h.variance(x, true), v2 = h.variance(y, true);
    if (v1 === 0 || v2 === 0) throw E.div0();
    const f = v1 / v2, c = fCdf(f, x.length - 1, y.length - 1);
    return Math.min(1, 2 * Math.min(c, 1 - c));
  });
  alias('FTEST', 'F.TEST');
  def('LOGNORM.DIST', 4, 4, (a) => { const x = n1(a, 0), m = n1(a, 1), sd = n1(a, 2); if (x <= 0 || sd <= 0) throw E.num(); const z = (Math.log(x) - m) / sd; return h.toBool(scalar(a[3])) ? normCdf(z) : normPdf(z) / (x * sd); });
  def('LOGNORM.INV', 3, 3, (a) => { const p = n1(a, 0), m = n1(a, 1), sd = n1(a, 2); if (p <= 0 || p >= 1 || sd <= 0) throw E.num(); return Math.exp(m + sd * normInv(p)); });
  def('LOGNORMDIST', 3, 3, (a) => call('LOGNORM.DIST', [a[0], a[1], a[2], true]));
  alias('LOGINV', 'LOGNORM.INV');
  alias('NORMDIST', 'NORM.DIST'); alias('NORMINV', 'NORM.INV'); alias('NORMSINV', 'NORM.S.INV');
  def('NORMSDIST', 1, 1, (a) => normCdf(n1(a, 0)));
  def('Z.TEST', 2, 3, (a) => { const v = numArr(a[0]); const x = n1(a, 1); if (!v.length) throw E.na(); const sd = a.length > 2 && scalar(a[2]) !== null ? n1(a, 2) : Math.sqrt(h.variance(v, true)); if (!(sd > 0)) throw E.div0(); return 1 - normCdf((h.mean(v) - x) / (sd / Math.sqrt(v.length))); });
  alias('ZTEST', 'Z.TEST');
  def('CONFIDENCE.T', 3, 3, (a) => { const al = n1(a, 0), sd = n1(a, 1), n = int(a, 2); if (al <= 0 || al >= 1 || sd <= 0 || n < 2) throw E.num(); return call('T.INV.2T', [al, n - 1]) as number * sd / Math.sqrt(n); });
  alias('CONFIDENCE', 'CONFIDENCE.NORM');
  alias('TTEST', 'T.TEST');
  def('TDIST', 3, 3, (a) => { const x = n1(a, 0), df = int(a, 1), t = int(a, 2); if (x < 0 || df < 1 || (t !== 1 && t !== 2)) throw E.num(); return t * (1 - tCdf(x, df)); });
  alias('TINV', 'T.INV.2T');

  // ------------------------------------------------------------------ finance helpers
  def('PDURATION', 3, 3, (a) => { const r = n1(a, 0), pv = n1(a, 1), fv = n1(a, 2); if (r <= 0 || pv <= 0 || fv <= 0) throw E.num(); return (Math.log(fv) - Math.log(pv)) / Math.log(1 + r); });
  def('RRI', 3, 3, (a) => { const n = n1(a, 0), pv = n1(a, 1), fv = n1(a, 2); if (n <= 0 || pv === 0) throw E.num(); return Math.pow(fv / pv, 1 / n) - 1; });
  def('FVSCHEDULE', 2, 2, (a) => numArr(a[1]).reduce((p, r) => p * (1 + r), n1(a, 0)));
  def('ISPMT', 4, 4, (a) => { const r = n1(a, 0), per = n1(a, 1), n = n1(a, 2), pv = n1(a, 3); if (n === 0) throw E.div0(); return pv * r * (per / n - 1); });
  def('DOLLARDE', 2, 2, (a) => { const v = n1(a, 0); const f = int(a, 1); if (f < 0) throw E.num(); if (f === 0) throw E.div0(); const ip = Math.trunc(v); const frac = Math.abs(v - ip); const digits = Math.ceil(Math.log10(f)); return ip + Math.sign(v || 1) * Math.round(frac * Math.pow(10, digits) * 1e6) / 1e6 / f; });
  def('DOLLARFR', 2, 2, (a) => { const v = n1(a, 0); const f = int(a, 1); if (f < 0) throw E.num(); if (f === 0) throw E.div0(); const ip = Math.trunc(v); const frac = Math.abs(v - ip); const digits = Math.ceil(Math.log10(f)); return ip + Math.sign(v || 1) * (frac * f) / Math.pow(10, digits); });
  const cum = (name: 'IPMT' | 'PPMT') => (a: Res[]) => {
    const r = n1(a, 0), n = int(a, 1), pv = n1(a, 2), s = int(a, 3), e = int(a, 4), t = int(a, 5);
    if (r <= 0 || n <= 0 || pv <= 0 || s < 1 || e < s || e > n || (t !== 0 && t !== 1)) throw E.num();
    let tot = 0; for (let p = s; p <= e; p++) tot += call(name, [r, p, n, pv, 0, t]) as number; return tot;
  };
  def('CUMIPMT', 6, 6, cum('IPMT')); def('CUMPRINC', 6, 6, cum('PPMT'));
  const yf = (a: Res[], iS: number, iM: number, iB: number) => { const v = call('YEARFRAC', [a[iS], a[iM], opt(a, iB, 0)]) as number; if (!(v > 0)) throw E.num(); return v; };
  def('DISC', 4, 5, (a) => { const pr = n1(a, 2), rd = n1(a, 3); if (pr <= 0 || rd <= 0) throw E.num(); return (rd - pr) / rd / yf(a, 0, 1, 4); });
  def('INTRATE', 4, 5, (a) => { const inv = n1(a, 2), rd = n1(a, 3); if (inv <= 0 || rd <= 0) throw E.num(); return (rd - inv) / inv / yf(a, 0, 1, 4); });
  def('RECEIVED', 4, 5, (a) => { const inv = n1(a, 2), d = n1(a, 3); if (inv <= 0 || d <= 0) throw E.num(); const den = 1 - d * yf(a, 0, 1, 4); if (den <= 0) throw E.num(); return inv / den; });
  const tbDays = (a: Res[]) => { const d = Math.floor(h.dateArg(scalar(a[1]))) - Math.floor(h.dateArg(scalar(a[0]))); if (d <= 0 || d > 365) throw E.num(); return d; };
  def('TBILLPRICE', 3, 3, (a) => { const d = n1(a, 2); if (d <= 0) throw E.num(); return 100 * (1 - d * tbDays(a) / 360); });
  def('TBILLYIELD', 3, 3, (a) => { const pr = n1(a, 2); if (pr <= 0) throw E.num(); return (100 - pr) / pr * 360 / tbDays(a); });
  def('TBILLEQ', 3, 3, (a) => { const d = n1(a, 2); if (d <= 0) throw E.num(); const n = tbDays(a); if (n <= 182) return 365 * d / (360 - d * n); const p = 1 - d * n / 360; const x = n / 365; const b = (2 * x - 1) / x; const disc = b * b - 4 * (x - 0.5) / x * (1 - 1 / p); return (-b + Math.sqrt(disc)) / (2 * (x - 0.5) / x); });

  // ------------------------------------------------------------------ database functions (D…)
  const dbRows = (a: Res[]): number[][] | Val[] => {
    const db = h.matrix(a[0]); const cr = h.matrix(a[2]);
    if (db.length < 2 || !cr.length) throw E.value();
    const heads = db[0].map((v) => toStr(v).toLowerCase());
    const fld = scalar(a[1]);
    let fi = typeof fld === 'number' ? Math.trunc(fld) - 1 : heads.indexOf(toStr(fld).toLowerCase());
    if (fi < 0 || fi >= heads.length) throw E.value();
    const critCols = cr[0].map((v) => heads.indexOf(toStr(v).toLowerCase()));
    const tests = cr.slice(1).map((row) => row.map((c, k) => (c === null || c === '' ? null : { col: critCols[k], fn: h.makeCriterion(c) })).filter((t): t is { col: number; fn: (x: Val) => boolean } => !!t));
    const hit = (row: Val[]) => !tests.length || tests.some((conj) => conj.every((t) => t.col >= 0 && t.fn(row[t.col] ?? null)));
    return db.slice(1).filter(hit).map((r) => r[fi] ?? null) as never;
  };
  const dfn = (name: string, f: (vals: Val[]) => Val) => def(name, 3, 3, (a) => f(dbRows(a) as Val[]));
  const nums = (v: Val[]) => v.filter((x): x is number => typeof x === 'number');
  dfn('DSUM', (v) => nums(v).reduce((s, x) => s + x, 0));
  dfn('DPRODUCT', (v) => nums(v).reduce((s, x) => s * x, nums(v).length ? 1 : 0));
  dfn('DCOUNT', (v) => nums(v).length);
  dfn('DCOUNTA', (v) => v.filter((x) => x !== null && x !== '').length);
  dfn('DMAX', (v) => (nums(v).length ? Math.max(...nums(v)) : 0));
  dfn('DMIN', (v) => (nums(v).length ? Math.min(...nums(v)) : 0));
  dfn('DAVERAGE', (v) => { if (!nums(v).length) throw E.div0(); return h.mean(nums(v)); });
  dfn('DGET', (v) => { if (!v.length) throw E.value(); if (v.length > 1) throw E.num(); return v[0]; });
  dfn('DSTDEV', (v) => { if (nums(v).length < 2) throw E.div0(); return Math.sqrt(h.variance(nums(v), true)); });
  dfn('DSTDEVP', (v) => { if (!nums(v).length) throw E.div0(); return Math.sqrt(h.variance(nums(v), false)); });
  dfn('DVAR', (v) => { if (nums(v).length < 2) throw E.div0(); return h.variance(nums(v), true); });
  dfn('DVARP', (v) => { if (!nums(v).length) throw E.div0(); return h.variance(nums(v), false); });

  // ------------------------------------------------------------------ complex numbers
  const cx = (v: Val): Cx => {
    if (typeof v === 'number') return { re: v, im: 0, suf: 'i' };
    const s = toStr(v).replace(/\s+/g, '');
    if (!s) return { re: 0, im: 0, suf: 'i' };
    const m = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)?(?:([+-](?:(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)?)([ij]))?$/.exec(s);
    const only = /^([+-]?(?:(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)?)([ij])$/.exec(s);
    if (only) { const c = only[1]; return { re: 0, im: c === '' || c === '+' ? 1 : c === '-' ? -1 : +c, suf: only[2] as 'i' }; }
    if (!m) throw E.num();
    const im = m[2] === undefined ? 0 : m[2] === '+' ? 1 : m[2] === '-' ? -1 : +m[2];
    return { re: m[1] === undefined ? 0 : +m[1], im, suf: (m[3] ?? 'i') as 'i' };
  };
  const arg = (a: Res[], i: number) => cx(scalar(a[i]));
  const mk = (re: number, im: number, suf: 'i' | 'j'): string => cxFmt({ re, im, suf });
  def('COMPLEX', 2, 3, (a) => { const suf = a.length > 2 ? toStr(scalar(a[2])) || 'i' : 'i'; if (suf !== 'i' && suf !== 'j') throw E.value(); return mk(n1(a, 0), n1(a, 1), suf); });
  def('IMREAL', 1, 1, (a) => arg(a, 0).re);
  def('IMAGINARY', 1, 1, (a) => arg(a, 0).im);
  def('IMABS', 1, 1, (a) => { const c = arg(a, 0); return Math.hypot(c.re, c.im); });
  def('IMARGUMENT', 1, 1, (a) => { const c = arg(a, 0); if (c.re === 0 && c.im === 0) throw E.div0(); return Math.atan2(c.im, c.re); });
  def('IMCONJUGATE', 1, 1, (a) => { const c = arg(a, 0); return mk(c.re, -c.im, c.suf); });
  def('IMSUM', 1, -1, (a) => { const v = a.flatMap((x) => flat(x)).map(cx); return mk(v.reduce((s, c) => s + c.re, 0), v.reduce((s, c) => s + c.im, 0), v[0]?.suf ?? 'i'); });
  def('IMSUB', 2, 2, (a) => { const x = arg(a, 0), y = arg(a, 1); return mk(x.re - y.re, x.im - y.im, x.suf); });
  def('IMPRODUCT', 1, -1, (a) => { const v = a.flatMap((x) => flat(x)).map(cx); let re = 1, im = 0; for (const c of v) { [re, im] = [re * c.re - im * c.im, re * c.im + im * c.re]; } return mk(re, im, v[0]?.suf ?? 'i'); });
  def('IMDIV', 2, 2, (a) => { const x = arg(a, 0), y = arg(a, 1); const d = y.re ** 2 + y.im ** 2; if (d === 0) throw E.num(); return mk((x.re * y.re + x.im * y.im) / d, (x.im * y.re - x.re * y.im) / d, x.suf); });
  def('IMSQRT', 1, 1, (a) => { const c = arg(a, 0); const r = Math.hypot(c.re, c.im); return mk(Math.sqrt((r + c.re) / 2), Math.sign(c.im || 1) * Math.sqrt(Math.max(0, (r - c.re) / 2)), c.suf); });
  def('IMEXP', 1, 1, (a) => { const c = arg(a, 0); const e = Math.exp(c.re); return mk(e * Math.cos(c.im), e * Math.sin(c.im), c.suf); });
  def('IMLN', 1, 1, (a) => { const c = arg(a, 0); if (c.re === 0 && c.im === 0) throw E.num(); return mk(Math.log(Math.hypot(c.re, c.im)), Math.atan2(c.im, c.re), c.suf); });
  def('IMPOWER', 2, 2, (a) => { const c = arg(a, 0); const n = n1(a, 1); if (c.re === 0 && c.im === 0) { if (n > 0) return mk(0, 0, c.suf); throw E.num(); } const r = Math.pow(Math.hypot(c.re, c.im), n), t = Math.atan2(c.im, c.re) * n; return mk(r * Math.cos(t), r * Math.sin(t), c.suf); });
}
