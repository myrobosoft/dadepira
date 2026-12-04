import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Workbook, newSheet, setCells } from '../src/core/sheet';
import { docOf } from '../src/core/formulaDocs';
import { FUNCS, FUNCTION_GROUPS } from '../src/core/formula';
import { runMethod, ahpWeights, entropyWeights, criticWeights, merecWeights, rankWeights, swaraWeights, dematelWeights } from '../src/core/mcdm';

// A1:C4 = decision matrix (4 alternatives × 3 criteria); E1:E3 = weights; G1:I1 = types
const X = [[250, 16, 12], [200, 16, 8], [300, 32, 16], [275, 32, 8]];
const cells = (): [number, number, string][] => {
  const out: [number, number, string][] = [];
  X.forEach((r, i) => r.forEach((v, j) => out.push([i, j, String(v)])));
  [0.5, 0.3, 0.2].forEach((w, i) => out.push([i, 4, String(w)]));
  ['cost', 'benefit', 'benefit'].forEach((t, j) => out.push([0, 6 + j, t]));
  return out;
};
const wb = (extra: [number, number, string][]) => new Workbook([setCells(newSheet('s', 'S'), [...cells(), ...extra].map(([r, c, raw]) => ({ r, c, raw })))]);
const col = (w: Workbook, c: number, n: number) => Array.from({ length: n }, (_, i) => w.get(0, i, c) as number);
const near = (a: number[], b: number[], tol = 1e-9) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < tol, `${i}: ${v} vs ${b[i]}`));

test('MCDM() spills one score per alternative and equals the library result', () => {
  const w = wb([[7, 0, '=MCDM("topsis",A1:C4,E1:E3,G1:I1)'], [7, 2, '=MCDM_RANK("topsis",A1:C4,E1:E3,G1:I1)']]);
  const ref = runMethod('topsis', X, [0.5, 0.3, 0.2], ['cost', 'benefit', 'benefit']);
  near(col(w, 0, 4).map((_, i) => w.get(0, 7 + i, 0) as number), ref.score);
  assert.deepEqual([0, 1, 2, 3].map((i) => w.get(0, 7 + i, 2)), ref.rank);
});

test('every method name works; weights and types are optional; bad input gives #VALUE!', () => {
  for (const m of ['saw', 'wsm', 'waspas', 'topsis', 'vikor', 'promethee', 'electre', 'TOPSIS']) {
    const w = wb([[7, 0, `=MCDM("${m}",A1:C4)`]]);
    assert.equal(typeof w.get(0, 7, 0), 'number', m);
  }
  const one = wb([[7, 0, '=MCDM("saw",A1:C4,E1:E3,"benefit")']]);
  assert.equal(typeof one.get(0, 7, 0), 'number');
  for (const f of ['=MCDM("nope",A1:C4)', '=MCDM("saw",A1:C4,E1:E2)', '=MCDM("saw",A1:C4,E1:E3,G1:H1)', '=MCDM("saw",A1:A4)', '=MCDM("saw",G1:I1)', '=MCDM("saw",A1:C4,E1:E3,"sideways")']) {
    const r = wb([[7, 0, f]]).get(0, 7, 0) as { code?: string } | null;
    assert.equal(r?.code, '#VALUE!', f);
  }
});

test('weight functions match the library', () => {
  const w = wb([[7, 0, '=ENTROPY_W(A1:C4)'], [7, 2, '=CRITIC_W(A1:C4,G1:I1)']]);
  near([0, 1, 2].map((i) => w.get(0, 7 + i, 0) as number), entropyWeights(X));
  near([0, 1, 2].map((i) => w.get(0, 7 + i, 2) as number), criticWeights(X, ['cost', 'benefit', 'benefit']));
});

test('MEREC_W, ROC_W, SWARA_W and DEMATEL_W equal the library; bad input gives #VALUE!', () => {
  const Z = [[0, 3, 1], [2, 0, 4], [1, 1, 0]];
  const cs: [number, number, string][] = [];
  Z.forEach((r, i) => r.forEach((v, j) => cs.push([i, 10 + j, String(v)])));
  [2, 1, 3].forEach((v, i) => cs.push([i, 14, String(v)]));
  [0, 0.25, 0.5].forEach((v, i) => cs.push([i, 15, String(v)]));
  const w = wb([...cs, [7, 0, '=MEREC_W(A1:C4,G1:I1)'], [7, 2, '=ROC_W(O1:O3)'], [7, 3, '=ROC_W(O1:O3,"rs")'], [7, 4, '=SWARA_W(P1:P3)'], [7, 5, '=DEMATEL_W(K1:M3)'], [12, 0, '=DEMATEL_W(A1:C2)'], [12, 2, '=ROC_W(O1:O3,"zz")']]);
  const colAt = (c: number) => [0, 1, 2].map((i) => w.get(0, 7 + i, c) as number);
  near(colAt(0), merecWeights(X, ['cost', 'benefit', 'benefit']));
  near(colAt(2), rankWeights([2, 1, 3], 'roc')); near(colAt(3), rankWeights([2, 1, 3], 'rs'));
  near(colAt(4), swaraWeights([0, 1, 2], [0, 0.25, 0.5]));
  const dm = dematelWeights(Z); assert.ok(!('error' in dm)); if (!('error' in dm)) near(colAt(5), dm.w);
  assert.equal(String(w.get(0, 12, 0)), '#VALUE!'); assert.equal(String(w.get(0, 12, 2)), '#VALUE!');
});

test('AHP_W / AHP_CR (Saaty classic) and BWM_W', () => {
  const A = [[1, 3, 5], [1 / 3, 1, 3], [1 / 5, 1 / 3, 1]];
  const cs: [number, number, string][] = [];
  A.forEach((r, i) => r.forEach((v, j) => cs.push([i, 10 + j, String(v)])));
  const w = wb([...cs, [7, 0, '=AHP_W(K1:M3)'], [7, 2, '=AHP_CR(K1:M3)'],
    [12, 0, '4'], [12, 1, '3'], [12, 2, '2'], [12, 3, '1'],       // best-to-others for weights 0.1..0.4 → best is the 4th... (see below)
  ]);
  near([0, 1, 2].map((i) => w.get(0, 7 + i, 0) as number), ahpWeights(A).w);
  assert.ok(Math.abs((w.get(0, 7, 2) as number) - 0.0332) < 1e-3);
  // consistent BWM input from true weights 0.4,0.3,0.2,0.1
  const tw = [0.4, 0.3, 0.2, 0.1];
  const bo = tw.map((t) => tw[0] / t), ow = tw.map((t) => t / tw[3]);
  const b = wb([...bo.map((v, j) => [20, j, String(v)] as [number, number, string]), ...ow.map((v, j) => [21, j, String(v)] as [number, number, string]), [23, 0, '=BWM_W(A21:D21,A22:D22)']]);
  near([0, 1, 2, 3].map((i) => b.get(0, 23 + i, 0) as number), tw, 1e-7);
});

test('documented, grouped and registered', () => {
  const names = ['EMV', 'CERTAINTY_EQ', 'EVPI', 'TREE_EMV', 'TREE_BEST', 'TREE_EVPI', 'TREE_STAT', 'TREE_NODE', 'MCDM', 'MCDM_RANK', 'ENTROPY_W', 'CRITIC_W', 'MEREC_W', 'ROC_W', 'SWARA_W', 'DEMATEL_W', 'AHP_W', 'AHP_CR', 'BWM_W'];
  for (const n of names) { assert.ok(FUNCS[n], n); assert.ok(docOf(n), `doc ${n}`); assert.ok(docOf(n)!.fa.length > 5); }
  assert.deepEqual(FUNCTION_GROUPS.find((g) => g.id === 'mcdm')?.names, names);
});
