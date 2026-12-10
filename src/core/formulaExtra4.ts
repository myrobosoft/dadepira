// Third batch of Excel-compatible functions: Bessel functions, base conversions, complex trigonometry, legacy/aliases,
// French depreciation (AMORLINC/AMORDEGRC), VDB, LOGEST, text helpers. Registered after formulaExtra3.
import type { Res, Val } from './formula';
import type { H } from './formulaExtra';

type Reg = Record<string, [number, number, (a: Res[], env: never) => Res]>;

const simpson = (f: (x: number) => number, a: number, b: number, n: number): number => {
  const h = (b - a) / n; let s = f(a) + f(b);
  for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2);
  return s * h / 3;
};
/** Bessel functions of integer order by numerical integration of their integral representations (about 1e-12 accurate). */
export const besselJ = (x: number, n: number) => simpson((t) => Math.cos(n * t - x * Math.sin(t)), 0, Math.PI, 2000) / Math.PI;
export const besselI = (x: number, n: number) => simpson((t) => Math.exp(x * Math.cos(t)) * Math.cos(n * t), 0, Math.PI, 2000) / Math.PI;
export const besselK = (x: number, n: number) => {
  let T = 1; while (x * Math.cosh(T) - n * T < 60 && T < 50) T += 0.5;
  return simpson((t) => Math.exp(-x * Math.cosh(t)) * Math.cosh(n * t), 0, T, 4000);
};
export const besselY = (x: number, n: number) => {
  const a = simpson((t) => Math.sin(x * Math.sin(t) - n * t), 0, Math.PI, 2000) / Math.PI;
  let T = 1; while (x * Math.sinh(T) - n * T < 60 && T < 50) T += 0.5;
  const sgn = n % 2 ? -1 : 1;
  const b = simpson((t) => (Math.exp(n * t) + sgn * Math.exp(-n * t)) * Math.exp(-x * Math.sinh(t)), 0, T, 20000) / Math.PI;
  return a - b;
};

export function installExtra4(F: Reg, h: H): void {
  const { E, toNum, toStr, scalar } = h;
  const def = (name: string, min: number, max: number, fn: (a: Res[]) => Res) => { F[name] = [min, max, fn as never]; };
  const call = (name: string, args: Res[]): Res => F[name][2](args, undefined as never);
  const n = (a: Res[], i: number) => toNum(scalar(a[i]));
  const opt = (a: Res[], i: number, d: number) => (a.length > i && scalar(a[i]) !== null ? toNum(scalar(a[i])) : d);

  // ---- Bessel
  const bess = (name: string, f: (x: number, n: number) => number, needPositiveX: boolean) =>
    def(name, 2, 2, (a) => { const x = n(a, 0), k = Math.trunc(n(a, 1)); if (k < 0 || (needPositiveX && x <= 0)) throw E.num(); return f(x, k); });
  bess('BESSELJ', besselJ, false); bess('BESSELI', besselI, false); bess('BESSELK', besselK, true); bess('BESSELY', besselY, true);

  // ---- base conversions that were missing
  const viaDec = (from: string, to: string) => (a: Res[]) => call(to, [call(from, [a[0]]), ...a.slice(1)]);
  def('BIN2OCT', 1, 2, viaDec('BIN2DEC', 'DEC2OCT')); def('OCT2BIN', 1, 2, viaDec('OCT2DEC', 'DEC2BIN'));
  def('OCT2HEX', 1, 2, viaDec('OCT2DEC', 'DEC2HEX')); def('HEX2OCT', 1, 2, viaDec('HEX2DEC', 'DEC2OCT'));

  // ---- complex trigonometry (built on IMREAL / IMAGINARY / COMPLEX)
  type Cx = [number, number];
  const cxOf = (v: Res): { z: Cx; suf: string } => ({ z: [call('IMREAL', [v]) as number, call('IMAGINARY', [v]) as number], suf: /j$/.test(toStr(scalar(v))) ? 'j' : 'i' });
  const mul = (p: Cx, q: Cx): Cx => [p[0] * q[0] - p[1] * q[1], p[0] * q[1] + p[1] * q[0]];
  const inv = (p: Cx): Cx => { const d = p[0] ** 2 + p[1] ** 2; if (d === 0) throw E.num(); return [p[0] / d, -p[1] / d]; };
  const sin = ([a, b]: Cx): Cx => [Math.sin(a) * Math.cosh(b), Math.cos(a) * Math.sinh(b)];
  const cos = ([a, b]: Cx): Cx => [Math.cos(a) * Math.cosh(b), -Math.sin(a) * Math.sinh(b)];
  const sinh = ([a, b]: Cx): Cx => [Math.sinh(a) * Math.cos(b), Math.cosh(a) * Math.sin(b)];
  const cosh = ([a, b]: Cx): Cx => [Math.cosh(a) * Math.cos(b), Math.sinh(a) * Math.sin(b)];
  const im1 = (name: string, f: (z: Cx) => Cx) => def(name, 1, 1, (a) => { const { z, suf } = cxOf(a[0]); const r = f(z); return call('COMPLEX', [r[0], r[1], suf]); });
  im1('IMSIN', sin); im1('IMCOS', cos); im1('IMSINH', sinh); im1('IMCOSH', cosh);
  im1('IMTAN', (z) => mul(sin(z), inv(cos(z)))); im1('IMCOT', (z) => mul(cos(z), inv(sin(z))));
  im1('IMSEC', (z) => inv(cos(z))); im1('IMCSC', (z) => inv(sin(z)));
  im1('IMSECH', (z) => inv(cosh(z))); im1('IMCSCH', (z) => inv(sinh(z)));
  const lnOf = (z: Cx): Cx => { if (z[0] === 0 && z[1] === 0) throw E.num(); return [Math.log(Math.hypot(z[0], z[1])), Math.atan2(z[1], z[0])]; };
  im1('IMLOG10', (z) => { const l = lnOf(z); return [l[0] / Math.LN10, l[1] / Math.LN10]; });
  im1('IMLOG2', (z) => { const l = lnOf(z); return [l[0] / Math.LN2, l[1] / Math.LN2]; });

  // ---- legacy / aliases
  def('BETADIST', 3, 5, (a) => call('BETA.DIST', [a[0], a[1], a[2], true, ...(a.length > 3 ? [a[3]] : []), ...(a.length > 4 ? [a[4]] : [])]));
  // byte-count text functions behave like the normal ones in every language without a double-byte character set
  for (const [b, w] of [['LEFTB', 'LEFT'], ['RIGHTB', 'RIGHT'], ['MIDB', 'MID'], ['LENB', 'LEN'], ['FINDB', 'FIND'], ['SEARCHB', 'SEARCH'], ['REPLACEB', 'REPLACE']] as const)
    F[b] = F[w];
  def('PHONETIC', 1, 1, (a) => toStr(scalar(a[0])));
  def('PERCENTOF', 2, 2, (a) => { const t = h.numbers([a[1]]).reduce((s, v) => s + v, 0); if (t === 0) throw E.div0(); return h.numbers([a[0]]).reduce((s, v) => s + v, 0) / t; });
  // PCTCHANGE(new, old): relative change = (new - old) / |old|; a share of 0.25 means +25 %. Old = 0 → #DIV/0!.
  def('PCTCHANGE', 2, 2, (a) => { const o = n(a, 1); if (o === 0) throw E.div0(); return (n(a, 0) - o) / Math.abs(o); });
  def('ENCODEURL', 1, 1, (a) => encodeURIComponent(toStr(scalar(a[0]))).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase()));
  // full-width <-> half-width Latin letters, digits, punctuation (katakana is not converted)
  const toHalf = (s: string) => s.replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/　/g, ' ');
  const toFull = (s: string) => s.replace(/[!-~]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0xfee0)).replace(/ /g, '　');
  def('ASC', 1, 1, (a) => toHalf(toStr(scalar(a[0])))); def('DBCS', 1, 1, (a) => toFull(toStr(scalar(a[0])))); def('JIS', 1, 1, (a) => toFull(toStr(scalar(a[0]))));
  def('FORMATNUMBER', 1, 5, (a) => {
    const v = n(a, 0); let d = Math.trunc(opt(a, 1, -1)); if (d < 0) d = 2;
    const lead = a.length > 2 && scalar(a[2]) !== null ? scalar(a[2]) === -1 || h.toBool(scalar(a[2])) : true;
    const par = a.length > 3 && scalar(a[3]) !== null ? scalar(a[3]) === -1 || h.toBool(scalar(a[3])) : false;
    const grp = a.length > 4 && scalar(a[4]) !== null ? scalar(a[4]) === -1 || h.toBool(scalar(a[4])) : true;
    let s = Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: grp });
    if (!lead && s.startsWith('0.')) s = s.slice(1);
    return v < 0 ? (par ? `(${s})` : `-${s}`) : s;
  });
  def('TRIMRANGE', 1, 3, (a) => {
    const m = h.matrix(a[0]).map((r) => r.slice());
    const tr = Math.trunc(opt(a, 1, 3)), tc = Math.trunc(opt(a, 2, 3));
    const blank = (v: Val) => v === null || v === '';
    let r0 = 0, r1 = m.length, c0 = 0, c1 = m[0]?.length ?? 0;
    const rowEmpty = (r: number) => { for (let c = c0; c < c1; c++) if (!blank(m[r][c])) return false; return true; };
    const colEmpty = (c: number) => { for (let r = r0; r < r1; r++) if (!blank(m[r][c])) return false; return true; };
    if (tr & 1) while (r0 < r1 && rowEmpty(r0)) r0++;
    if (tr & 2) while (r1 > r0 && rowEmpty(r1 - 1)) r1--;
    if (tc & 1) while (c0 < c1 && colEmpty(c0)) c0++;
    if (tc & 2) while (c1 > c0 && colEmpty(c1 - 1)) c1--;
    if (r0 >= r1 || c0 >= c1) throw E.value();
    return m.slice(r0, r1).map((r) => r.slice(c0, c1));
  });
  def('LOGEST', 1, 4, (a) => {
    const ys = h.matrix(a[0]);
    const ln = ys.map((r) => r.map((v) => { const x = toNum(v); if (!(x > 0)) throw E.num(); return Math.log(x); }));
    const res = call('LINEST', [ln as never, ...a.slice(1)]) as Val[][];
    return res.map((row, i) => (i === 0 ? row.map((v) => (typeof v === 'number' ? Math.exp(v) : v)) : row));
  });

  // ---- depreciation
  const yf = (s: number, e: number, b: number) => call('YEARFRAC', [s, e, b]) as number;
  const rnd = (x: number) => Math.round(x);
  def('AMORLINC', 6, 7, (a) => {
    const cost = n(a, 0), buy = Math.floor(h.dateArg(scalar(a[1]))), first = Math.floor(h.dateArg(scalar(a[2]))), salv = n(a, 3), per = Math.trunc(n(a, 4)), rate = n(a, 5), basis = Math.trunc(opt(a, 6, 0));
    if (cost <= 0 || salv < 0 || salv > cost || per < 0 || rate <= 0 || buy > first || basis < 0 || basis > 4) throw E.num();
    const full = cost * rate; const d0 = yf(buy, first, basis) * full;
    if (per === 0) return d0;
    const rest = cost - salv - d0;
    return Math.max(0, Math.min(full, rest - (per - 1) * full));
  });
  def('AMORDEGRC', 6, 7, (a) => {
    const cost0 = n(a, 0), buy = Math.floor(h.dateArg(scalar(a[1]))), first = Math.floor(h.dateArg(scalar(a[2]))), salv = n(a, 3), per = Math.trunc(n(a, 4)), rate0 = n(a, 5), basis = Math.trunc(opt(a, 6, 0));
    if (cost0 <= 0 || salv < 0 || salv > cost0 || per < 0 || rate0 <= 0 || buy > first || basis < 0 || basis > 4 || basis === 2) throw E.num();
    const life = 1 / rate0;
    const coef = life < 3 ? 1 : life < 5 ? 1.5 : life <= 6 ? 2 : 2.5;
    const rate = rate0 * coef; let cost = cost0;
    let dep = rnd(yf(buy, first, basis) * rate * cost);
    if (per === 0) return dep;
    cost -= dep; let rest = cost - salv;
    for (let k = 0; k < per; k++) {
      dep = rnd(rate * cost); rest -= dep;
      if (rest < 0) return per - k <= 1 ? rnd(cost * 0.5) : 0;
      cost -= dep;
    }
    return dep;
  });
  def('VDB', 5, 7, (a) => {
    const cost = n(a, 0), salv = n(a, 1), life = n(a, 2), s = n(a, 3), e = n(a, 4), factor = opt(a, 5, 2);
    const noSwitch = a.length > 6 && scalar(a[6]) !== null ? h.toBool(scalar(a[6])) : false;
    if (cost < 0 || salv < 0 || life <= 0 || s < 0 || e < s || e > life || factor <= 0) throw E.num();
    // depreciation per whole period (declining balance, switching to straight line when that is larger)
    let book = cost, total = 0;
    for (let i = 0; i < Math.ceil(e); i++) {
      const ddb = Math.min(book * factor / life, Math.max(0, book - salv));
      const sl = (book - salv) / (life - i);
      const dep = noSwitch ? ddb : Math.max(ddb, Math.min(sl, Math.max(0, book - salv)));
      const w = Math.max(0, Math.min(e, i + 1) - Math.max(s, i));
      total += dep * w;
      book -= dep;
    }
    return total;
  });
}
