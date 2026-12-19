// Known-answer tests for the curve/XRD/XRF helpers added in analyst v1.18 (T.curve = "K" inside analystCore).
// Every expected value is derived by hand (Bragg's law, hexagonal d-spacing, moments of a two-point set …), not copied from the code's own output.
import { test } from 'node:test';
import assert from 'node:assert/strict';
// @ts-ignore vendored JS
import { T } from '../src/vendor/analystCore.js';

const K = (T as any).curve;
const near = (a: number, b: number, eps: number, msg?: string) => assert.ok(Math.abs(a - b) <= eps, `${msg ?? ''} got ${a}, want ${b} ±${eps}`);
const tt = (d: number, lam: number) => (2 * Math.asin(lam / (2 * d)) * 180) / Math.PI; // Bragg: 2θ from d

test('quantile: linear interpolation (type 7)', () => {
  const x = [1, 2, 3, 4, 5];
  assert.equal(K.quantile(x, 0), 1);
  assert.equal(K.quantile(x, 0.25), 2);
  assert.equal(K.quantile(x, 0.5), 3);
  near(K.quantile(x, 0.1), 1.4, 1e-12);
  assert.equal(K.quantile(x, 1), 5);
});

test('histogram: fixed bins, edges, counts, density, max value in last bin', () => {
  const h = K.histogram([0, 1, 2, 3, 4, 5, 6, 7, 8, 9], { bins: 5 });
  assert.equal(h.bins, 5);
  assert.deepEqual(h.counts, [2, 2, 2, 2, 2]);
  near(h.width, 1.8, 1e-12);
  near(h.edges[0], 0, 1e-12); near(h.edges[5], 9, 1e-12);
  near(h.density.reduce((s: number, d: number) => s + d * h.width, 0), 1, 1e-12, 'density integrates to 1');
  assert.equal(K.histogram([1], {}), null);
  assert.deepEqual(K.histogram([1, 2, NaN, Infinity, 3], { bins: 1 }).counts, [3], 'non-finite values ignored');
});

test('histogram: automatic rules give sane bin counts', () => {
  const x = Array.from({ length: 1000 }, (_, i) => i / 999); // uniform on [0,1]
  const s = K.histogram(x, { bins: 'sturges' }), q = K.histogram(x, { bins: 'sqrt' }), f = K.histogram(x);
  assert.equal(s.bins, 11); // ceil(log2(1000)+1)=ceil(10.97)=11
  assert.equal(q.bins, 32); // ceil(sqrt(1000))=32
  near(f.bins, 10, 1); // FD: width 2*0.5/10 = 0.1 → 10 bins
});

test("dSpacing: Bragg's law", () => {
  near(K.dSpacing(60, 0.15406), 0.15406, 1e-12); // 2θ=60° → sin30°=0.5 → d=λ
  near(K.dSpacing(30, 0.15406), 0.15406 / (2 * Math.sin(Math.PI / 12)), 1e-12);
  near(K.dSpacing(38.18, 0.15406), 0.2355, 2e-4);
});

test('hexD: hexagonal d-spacing', () => {
  near(K.hexD(0, 0, 2, 0.3, 0.5), 0.25, 1e-12); // c/2
  near(K.hexD(1, 0, 0, 0.3, 0.5), (0.3 * Math.sqrt(3)) / 2, 1e-12);
  near(K.hexD(1, 1, 0, 0.3, 0.5), 0.15, 1e-12); // a/2
});

test('hexReflections: no 000, no odd 00l, respects dmin, hkl unique (h≥k)', () => {
  const r = K.hexReflections(0.3, 0.5, 0.1);
  assert.ok(!r.some((q: any) => !q.h && !q.k && !q.l));
  assert.ok(!r.some((q: any) => !q.h && !q.k && q.l % 2));
  assert.ok(r.some((q: any) => q.h === 0 && q.k === 0 && q.l === 2));
  assert.ok(r.every((q: any) => q.d >= 0.1 && q.k <= q.h));
});

// ZnO wurtzite (Å): a=3.2495, c=5.2069
const ZA = 3.2495, ZC = 5.2069, LAM = 1.5406;
const znoHkl: [number, number, number][] = [[1, 0, 0], [0, 0, 2], [1, 0, 1], [1, 0, 2], [1, 1, 0], [1, 0, 3], [2, 0, 0], [1, 1, 2], [2, 0, 1], [0, 0, 4], [2, 0, 2]];
const znoPeaks = znoHkl.map(([h, k, l]) => { const d = K.hexD(h, k, l, ZA, ZC); return { d, tt: tt(d, LAM) }; });

test('refineHex recovers the cell from a 1% wrong start', () => {
  const r = K.refineHex(znoPeaks, ZA * 1.01, ZC * 0.99, { tol: 0.05, dmin: 1.0 });
  assert.ok(r, 'result');
  near(r.a, ZA, 1e-4, 'a'); near(r.c, ZC, 1e-4, 'c');
  near(r.ca, ZC / ZA, 1e-4, 'c/a');
  near(r.V, (Math.sqrt(3) / 2) * ZA * ZA * ZC, 1e-3, 'volume');
  assert.ok(r.n >= 8, 'used peaks ' + r.n);
  assert.ok(r.rms < 1e-6, 'rms ' + r.rms);
});

test('refineHex: too few peaks → null', () => {
  assert.equal(K.refineHex(znoPeaks.slice(0, 2), ZA, ZC, { tol: 0.05 }), null);
});

test('sizeStats: monodisperse set', () => {
  const s = K.sizeStats([10, 10, 10, 10]);
  near(s.dn, 10, 1e-12); near(s.dvs, 10, 1e-12); near(s.dv, 10, 1e-12);
  near(s.pdi, 1, 1e-12); near(s.gsd, 1, 1e-12); near(s.sd, 0, 1e-12); assert.equal(s.n, 4);
});

test('sizeStats: two sizes 10 and 20 (hand-computed moments)', () => {
  const s = K.sizeStats([10, 20]);
  near(s.dn, 15, 1e-12);
  near(s.dvs, 9000 / 500, 1e-12); // Σd³/Σd² = 9000/500 = 18
  near(s.dv, 170000 / 9000, 1e-9); // Σd⁴/Σd³ = 170000/9000
  near(s.median, 15, 1e-12); near(s.q1, 12.5, 1e-12); near(s.q3, 17.5, 1e-12);
  near(s.gm, Math.sqrt(200), 1e-12);
  assert.equal(s.min, 10); assert.equal(s.max, 20);
  assert.equal(K.sizeStats([5]), null);
  assert.equal(K.sizeStats([5, -1, 0, NaN]), null, 'non-positive / non-finite sizes are dropped');
});

test('sizeStats: Pt dispersion from d_vs (nm)', () => {
  // v_m = M/(ρ·N_A) = 195.08/(21.45·6.022e23) cm³ = 0.01510 nm³; a_m(Pt)=0.0807 nm²; D = 6·v_m/(a_m·d_vs)
  const s = K.sizeStats([2, 2, 2], { M: 195.08, rho: 21.45, am: 0.0807 });
  near(s.vm, 0.0151, 2e-4, 'vm');
  near(s.dispRaw, (6 * 0.0151) / (0.0807 * 2) * 100, 1.5, 'dispersion %'); // ≈ 56 %
  const big = K.sizeStats([1, 1], { M: 195.08, rho: 21.45, am: 0.0807 });
  assert.equal(big.disp, 100, 'dispersion is capped at 100 %');
  assert.ok(big.dispRaw > 100);
});

const refs = [
  { phase: 'ZnO', d: 2.8143, hkl: '100' }, { phase: 'ZnO', d: 2.6033, hkl: '002' }, { phase: 'ZnO', d: 2.4759, hkl: '101' },
  { phase: 'Si', d: 3.1355, hkl: '111' }, { phase: 'Si', d: 1.9201, hkl: '220' }, { phase: 'Si', d: 1.6375, hkl: '311' },
  { phase: 'Ghost', d: 4.5, hkl: '001' }, { phase: 'Ghost', d: 3.9, hkl: '010' },
];
const mk = (ds: number[], lam = LAM) => ds.map((d) => ({ tt: tt(d, lam), h: 100, fwhm: 0.1, area: 50 }));

test('matchRefs: assigns each peak to its phase, leaves foreign peaks unassigned', () => {
  const m = K.matchRefs(mk([2.8143, 2.6033, 3.1355, 1.9201, 2.2]), refs, LAM);
  assert.deepEqual(m.rows.map((r: any) => r.phase), ['ZnO', 'ZnO', 'Si', 'Si', null]);
  assert.equal(m.rows[0].hkl, '100');
  near(m.rows[0].d, 2.8143, 1e-9);
  assert.equal(m.phases.ZnO.matched, 2); assert.equal(m.phases.ZnO.total, 3);
  near(m.phases.ZnO.cover, 2 / 3, 1e-9);
  assert.equal(m.phases.Ghost.matched, 0);
});

test('assignPhases drops phases whose lines are (almost) not seen', () => {
  const a = K.assignPhases(mk([2.8143, 2.6033, 2.4759, 3.1355, 1.9201, 1.6375]), refs, LAM, 0.012, 0.3);
  const used = JSON.stringify(a);
  assert.ok(used.includes('Ghost'), 'removed phase is reported');
  assert.ok(a.removed?.some((r: any) => r.phase === 'Ghost'), 'Ghost removed');
  assert.ok(!a.removed?.some((r: any) => r.phase === 'ZnO' || r.phase === 'Si'));
});

test('fitLambda finds the true wavelength from a slightly wrong one', () => {
  const lamTrue = 1.5418, ds = [2.8143, 2.6033, 2.4759, 3.1355, 1.9201, 1.6375];
  const r = K.fitLambda(mk(ds, lamTrue), refs.filter((x) => x.phase !== 'Ghost'), 1.5406);
  assert.ok(r, 'result');
  near(r.lam, lamTrue, 0.004, 'lambda');
  assert.equal(r.n, 6);
});

test('matchLines: XRF peaks → elements, with calibration offset', () => {
  const lines = [
    { el: 'Fe', line: 'Ka', E: 6.404, rel: 1 }, { el: 'Fe', line: 'Kb', E: 7.058, rel: 0.15 },
    { el: 'Cu', line: 'Ka', E: 8.048, rel: 1 }, { el: 'Cu', line: 'Kb', E: 8.905, rel: 0.15 },
    { el: 'Zn', line: 'Ka', E: 8.639, rel: 1 },
  ];
  const peaks = [{ x: 6.404, h: 1000, fwhm: 0.14, area: 100 }, { x: 8.048, h: 400, fwhm: 0.15, area: 40 }, { x: 7.058, h: 150, fwhm: 0.14, area: 15 }];
  const m = K.matchLines(peaks, lines);
  const el = (n: string) => m.elements.find((e: any) => e.el === n);
  assert.ok(el('Fe').present && el('Cu').present);
  assert.ok(!el('Zn').present);
  assert.equal(el('Fe').matched, 2);
  assert.equal(m.unmatched, 0);
  near(m.offset, 0, 1e-9);
  // the whole spectrum shifted by +0.03 keV is corrected by the offset taken from the strongest peak
  const m2 = K.matchLines(peaks.map((p) => ({ ...p, x: p.x + 0.03 })), lines);
  near(m2.offset, 0.03, 1e-9, 'offset'); assert.equal(m2.unmatched, 0);
});
