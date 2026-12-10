// Bond / security functions: COUP*, PRICE, YIELD, DURATION, MDURATION, ACCRINT(M), PRICEDISC, YIELDDISC, PRICEMAT, YIELDMAT.
import type { Res } from './formula';
import type { H } from './formulaExtra';
import { bisect } from './formulaExtra';

type Reg = Record<string, [number, number, (a: Res[], env: never) => Res]>;

export function installExtra3(F: Reg, h: H): void {
  const { E, toNum, scalar } = h;
  const def = (name: string, min: number, max: number, fn: (a: Res[]) => Res) => { F[name] = [min, max, fn as never]; };
  const call = (name: string, args: Res[]): number => F[name][2](args, undefined as never) as number;
  const d = (a: Res[], i: number) => Math.floor(h.dateArg(scalar(a[i])));
  const n = (a: Res[], i: number) => toNum(scalar(a[i]));
  const opt = (a: Res[], i: number, def0: number) => (a.length > i && scalar(a[i]) !== null ? toNum(scalar(a[i])) : def0);
  const freqOf = (a: Res[], i: number) => { const f = Math.trunc(n(a, i)); if (f !== 1 && f !== 2 && f !== 4) throw E.num(); return f; };
  const basisOf = (a: Res[], i: number) => { const b = Math.trunc(opt(a, i, 0)); if (b < 0 || b > 4) throw E.num(); return b; };
  const eomOf = (s: number) => { const p = h.serialToParts(s); return p.d === new Date(Date.UTC(p.y, p.m, 0)).getUTCDate(); };
  const addM = (s: number, k: number) => { const r = h.addMonths(s, k); if (!eomOf(s)) return r; const q = h.serialToParts(r); return h.serialFromUtc(q.y, q.m + 1, 0); };
  const yf = (s: number, e: number, b: number) => call('YEARFRAC', [s, e, b]);

  interface C { pcd: number; ncd: number; N: number; A: number; E: number; DSC: number; f: number }
  const coup = (settle: number, mat: number, f: number, basis: number): C => {
    if (settle >= mat) throw E.num();
    const step = 12 / f;
    let k = 0;
    while (addM(mat, -k * step) > settle) k++;
    const pcd = addM(mat, -k * step), ncd = addM(mat, -(k - 1) * step);
    const d360 = (s: number, e: number, eu: boolean) => call('DAYS360', [s, e, eu]);
    const Ed = basis === 1 ? ncd - pcd : basis === 3 ? 365 / f : 360 / f;
    const A = basis === 0 || basis === 4 ? d360(pcd, settle, basis === 4) : settle - pcd;
    const DSC = basis === 0 ? Ed - A : basis === 4 ? d360(settle, ncd, true) : ncd - settle;
    return { pcd, ncd, N: k, A, E: Ed, DSC, f };
  };
  const cArgs = (a: Res[]) => coup(d(a, 0), d(a, 1), freqOf(a, 2), basisOf(a, 3));
  def('COUPPCD', 3, 4, (a) => cArgs(a).pcd);
  def('COUPNCD', 3, 4, (a) => cArgs(a).ncd);
  def('COUPNUM', 3, 4, (a) => cArgs(a).N);
  def('COUPDAYS', 3, 4, (a) => cArgs(a).E);
  def('COUPDAYBS', 3, 4, (a) => cArgs(a).A);
  def('COUPDAYSNC', 3, 4, (a) => cArgs(a).DSC);

  const price = (c: C, rate: number, yld: number, red: number) => {
    const f = c.f, cp = 100 * rate / f, ratio = c.DSC / c.E;
    if (c.N === 1) return (red + cp) / (1 + ratio * yld / f) - cp * c.A / c.E;
    let p = 0;
    for (let k = 1; k <= c.N; k++) p += cp / Math.pow(1 + yld / f, k - 1 + ratio);
    return p + red / Math.pow(1 + yld / f, c.N - 1 + ratio) - cp * c.A / c.E;
  };
  def('PRICE', 6, 7, (a) => { const rate = n(a, 2), yld = n(a, 3), red = n(a, 4); if (rate < 0 || yld < 0 || red <= 0) throw E.num(); return price(coup(d(a, 0), d(a, 1), freqOf(a, 5), basisOf(a, 6)), rate, yld, red); });
  def('YIELD', 6, 7, (a) => {
    const rate = n(a, 2), pr = n(a, 3), red = n(a, 4); if (rate < 0 || pr <= 0 || red <= 0) throw E.num();
    const c = coup(d(a, 0), d(a, 1), freqOf(a, 5), basisOf(a, 6));
    return bisect((y) => pr - price(c, rate, y, red), -0.9, 20);
  });
  const dur = (a: Res[], modified: boolean) => {
    const rate = n(a, 2), yld = n(a, 3); if (rate < 0 || yld < 0) throw E.num();
    const c = coup(d(a, 0), d(a, 1), freqOf(a, 4), basisOf(a, 5)); const f = c.f, ratio = c.DSC / c.E;
    let pv = 0, w = 0;
    for (let k = 1; k <= c.N; k++) {
      const t = k - 1 + ratio, cf = 100 * rate / f + (k === c.N ? 100 : 0), v = cf / Math.pow(1 + yld / f, t);
      pv += v; w += v * t / f;
    }
    const D = w / pv;
    return modified ? D / (1 + yld / f) : D;
  };
  def('DURATION', 6, 7, (a) => dur(a, false));
  def('MDURATION', 6, 7, (a) => dur(a, true));

  def('ACCRINT', 6, 8, (a) => { const rate = n(a, 3), par = n(a, 4); if (rate <= 0 || par <= 0) throw E.num(); freqOf(a, 5); const iss = d(a, 0), st = d(a, 2); if (iss >= st) throw E.num(); return par * rate * yf(iss, st, basisOf(a, 6)); });
  def('ACCRINTM', 4, 5, (a) => { const rate = n(a, 2), par = n(a, 3); if (rate <= 0 || par <= 0) throw E.num(); const iss = d(a, 0), st = d(a, 1); if (iss >= st) throw E.num(); return par * rate * yf(iss, st, basisOf(a, 4)); });
  def('PRICEDISC', 4, 5, (a) => { const disc = n(a, 2), red = n(a, 3); if (disc <= 0 || red <= 0) throw E.num(); const s = d(a, 0), m = d(a, 1); if (s >= m) throw E.num(); return red * (1 - disc * yf(s, m, basisOf(a, 4))); });
  def('YIELDDISC', 4, 5, (a) => { const pr = n(a, 2), red = n(a, 3); if (pr <= 0 || red <= 0) throw E.num(); const s = d(a, 0), m = d(a, 1); if (s >= m) throw E.num(); return (red - pr) / pr / yf(s, m, basisOf(a, 4)); });
  const mat = (a: Res[]) => { const i = d(a, 2), s = d(a, 0), m = d(a, 1), b = basisOf(a, 5); if (!(i <= s && s < m)) throw E.num(); return { DIM: yf(i, m, b), DSM: yf(s, m, b), A: yf(i, s, b) }; };
  def('PRICEMAT', 5, 6, (a) => { const rate = n(a, 3), yld = n(a, 4); if (rate < 0 || yld < 0) throw E.num(); const { DIM, DSM, A } = mat(a); return (100 + DIM * rate * 100) / (1 + DSM * yld) - A * rate * 100; });
  def('YIELDMAT', 5, 6, (a) => { const rate = n(a, 3), pr = n(a, 4); if (rate < 0 || pr <= 0) throw E.num(); const { DIM, DSM, A } = mat(a); const q = pr / 100 + A * rate; return ((1 + DIM * rate) - q) / q / DSM; });

  // ---- bonds with an odd (short or long) first or last coupon period: ODDFPRICE/ODDFYIELD/ODDLPRICE/ODDLYIELD
  const dd = (s: number, e: number, basis: number) => (basis === 0 ? call('DAYS360', [s, e, false]) : basis === 4 ? call('DAYS360', [s, e, true]) : e - s);
  /** normal length of a coupon period [s, e] */
  const NL = (s: number, e: number, f: number, basis: number) => (basis === 1 ? e - s : basis === 3 ? 365 / f : 360 / f);
  const oddFirst = (a: Res[], rate: number, yld: number, red: number): number => {
    const settle = d(a, 0), mat = d(a, 1), iss = d(a, 2), fc = d(a, 3), f = freqOf(a, 7), basis = basisOf(a, 8);
    if (!(mat > fc && fc > settle && settle > iss)) throw E.num();
    const step = 12 / f, cp = 100 * rate / f;
    const q: number[] = [fc]; // quasi-coupon dates going back from the first coupon until one is on/before the issue date
    for (let j = 1; q[q.length - 1] > iss && j < 1000; j++) q.push(addM(fc, -j * step));
    let sDC = 0, sA = 0;
    for (let i = 1; i < q.length; i++) {
      const lo = Math.max(q[i], iss), hi = q[i - 1], nl = NL(q[i], q[i - 1], f, basis);
      sDC += dd(lo, hi, basis) / nl;
      if (settle > lo) sA += dd(lo, Math.min(hi, settle), basis) / nl;
    }
    let N = 0;
    while (addM(fc, N * step) <= mat) N++;
    const E0 = NL(q[1], q[0], f, basis), dsc = dd(settle, fc, basis) / E0, g = 1 + yld / f;
    let p = red / Math.pow(g, N - 1 + dsc) + cp * sDC / Math.pow(g, dsc) - cp * sA;
    for (let k = 2; k <= N; k++) p += cp / Math.pow(g, k - 1 + dsc);
    return p;
  };
  def('ODDFPRICE', 8, 9, (a) => { const rate = n(a, 4), yld = n(a, 5), red = n(a, 6); if (rate < 0 || yld < 0 || red <= 0) throw E.num(); return oddFirst(a, rate, yld, red); });
  def('ODDFYIELD', 8, 9, (a) => {
    const rate = n(a, 4), pr = n(a, 5), red = n(a, 6); if (rate < 0 || pr <= 0 || red <= 0) throw E.num();
    let lo = 0, hi = 1;
    while (oddFirst(a, rate, hi, red) > pr && hi < 1e4) hi *= 2;
    if (oddFirst(a, rate, lo, red) < pr) throw E.num();
    for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2; if (oddFirst(a, rate, mid, red) > pr) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  });
  const oddLast = (a: Res[]) => {
    const settle = d(a, 0), mat = d(a, 1), last = d(a, 2), rate = n(a, 3), f = freqOf(a, 6), basis = basisOf(a, 7), red = n(a, 5);
    if (!(mat > settle && settle > last) || rate < 0 || red <= 0) throw E.num();
    const step = 12 / f, cp = 100 * rate / f;
    const q: number[] = [last];
    for (let j = 1; q[q.length - 1] < mat && j < 1000; j++) q.push(addM(last, j * step));
    let sDC = 0, sA = 0;
    for (let i = 1; i < q.length; i++) {
      const lo = q[i - 1], hi = Math.min(q[i], mat), nl = NL(q[i - 1], q[i], f, basis);
      sDC += dd(lo, hi, basis) / nl;
      if (settle > lo) sA += dd(lo, Math.min(hi, settle), basis) / nl;
    }
    const E0 = NL(q[0], q[1], f, basis), dsm = dd(settle, mat, basis) / E0;
    return { cp, sDC, sA, dsm, f, red };
  };
  def('ODDLPRICE', 8, 9, (a) => { const yld = n(a, 4); if (yld < 0) throw E.num(); const o = oddLast(a); return (o.red + o.cp * o.sDC) / (1 + o.dsm * yld / o.f) - o.cp * o.sA; });
  def('ODDLYIELD', 8, 9, (a) => { const pr = n(a, 4); if (pr <= 0) throw E.num(); const o = oddLast(a); return ((o.red + o.cp * o.sDC) / (pr + o.cp * o.sA) - 1) * o.f / o.dsm; });
}
