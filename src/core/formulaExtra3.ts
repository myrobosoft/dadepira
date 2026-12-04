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
}
