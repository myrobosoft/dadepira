import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  ahpAggregate, ahpGeometric, ahpWeights, bwmWeights, checkPairwise, dematelWeights, merecWeights, rankWeights, swaraWeights, compareMethods, criticWeights, electre1, entropyWeights, equalWeights,
  fuzzyAhp, fuzzyTopsis, kendall, monteCarlo, normalizeWeights, paretoFront, pairwiseMatrix, promethee2, rankScores, runMethod, saatyTfn,
  saw, simplex, spearman, topsis, validateProblem, vikor, waspas, weightSweep, tfn, METHOD_IDS, type Direction, type Tfn,
} from '../src/core/mcdm';

const ref = JSON.parse(readFileSync(new URL('./fixtures/mcdm-ref.json', import.meta.url), 'utf8')) as {
  cases: { X: number[][]; ben: boolean[]; w: number[]; saw: number[]; waspas: number[]; topsis: number[]; vikor: { S: number[]; R: number[]; Q: number[] }; promethee: number[]; electre: { net: number[]; E: number[][] }; entropy: number[]; critic: number[] }[];
  ahp: { A: number[][]; w: number[]; lambda: number; ci: number; cr: number }[];
  bwm: { n: number; best: number; worst: number; bo: number[]; ow: number[]; w: number[]; xi: number }[];
};
const near = (a: number[], b: number[], tol = 1e-9, msg = '') => { assert.equal(a.length, b.length, msg); a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) <= tol, `${msg} [${i}] ${v} vs ${b[i]}`)); };
const dirsOf = (ben: boolean[]): Direction[] => ben.map((b) => (b ? 'benefit' : 'cost'));

test('ranking methods and data-driven weights match the independent numpy reference', () => {
  ref.cases.forEach((c, k) => {
    const d = dirsOf(c.ben);
    near(saw(c.X, c.w, d).score, c.saw, 1e-10, `saw ${k}`);
    near(waspas(c.X, c.w, d, 0.5).score, c.waspas, 1e-10, `waspas ${k}`);
    near(topsis(c.X, c.w, d).score, c.topsis, 1e-10, `topsis ${k}`);
    const v = vikor(c.X, c.w, d, 0.5);
    near(v.extra.S as number[], c.vikor.S, 1e-10, `vikor S ${k}`); near(v.extra.R as number[], c.vikor.R, 1e-10, `vikor R ${k}`); near(v.score, c.vikor.Q, 1e-10, `vikor Q ${k}`);
    near(promethee2(c.X, c.w, d).score, c.promethee, 1e-10, `promethee ${k}`);
    const e = electre1(c.X, c.w, d);
    near(e.score, c.electre.net, 0, `electre net ${k}`);
    assert.deepEqual(e.extra.outranking, c.electre.E, `electre relation ${k}`);
    near(entropyWeights(c.X), c.entropy, 1e-10, `entropy ${k}`);
    near(criticWeights(c.X, d), c.critic, 1e-10, `critic ${k}`);
  });
});

test('AHP: Saaty’s classic example and random matrices match numpy eigen-decomposition', () => {
  ref.ahp.forEach((r, k) => {
    const out = ahpWeights(r.A);
    near(out.w, r.w, 1e-8, `ahp w ${k}`);
    assert.ok(Math.abs(out.lambdaMax - r.lambda) < 1e-8 && Math.abs(out.cr - r.cr) < 1e-8, `ahp cr ${k}`);
  });
  const classic = ahpWeights(ref.ahp[0].A);
  assert.ok(Math.abs(classic.w[0] - 0.637) < 1e-3 && Math.abs(classic.cr - 0.033) < 1e-3);
  assert.equal(classic.consistent, true);
});

test('AHP helpers: judgements → reciprocal matrix, validation, geometric mean, group aggregation', () => {
  const A = pairwiseMatrix(3, [[0, 1, 3], [0, 2, 5], [1, 2, 3]]);
  assert.deepEqual(checkPairwise(A), []);
  assert.ok(checkPairwise([[1, 2], [2, 1]]).length > 0, 'not reciprocal');
  assert.ok(checkPairwise([[2, 1], [1, 1]]).length > 0, 'diagonal');
  near(ahpGeometric([[1, 2, 4], [1 / 2, 1, 2], [1 / 4, 1 / 2, 1]]), [4 / 7, 2 / 7, 1 / 7], 1e-12);
  const g = ahpAggregate([[[1, 2], [1 / 2, 1]], [[1, 8], [1 / 8, 1]]]);
  assert.ok(Math.abs(g[0][1] - 4) < 1e-12 && Math.abs(g[0][1] * g[1][0] - 1) < 1e-12);
  const bad = ahpWeights(pairwiseMatrix(3, [[0, 1, 9], [1, 2, 9], [2, 0, 9]])); // circular preferences
  assert.equal(bad.consistent, false);
});

test('BWM: consistent input reproduces the weights; inconsistent input reaches the scipy optimum ξ', () => {
  ref.bwm.forEach((r, k) => {
    const out = bwmWeights(r.n, r.best, r.worst, r.bo, r.ow);
    assert.ok(!('error' in out), JSON.stringify(out));
    if ('error' in out) return;
    assert.ok(Math.abs(out.xi - r.xi) < 1e-7, `xi ${k}: ${out.xi} vs ${r.xi}`);
    assert.ok(Math.abs(out.w.reduce((a, b) => a + b, 0) - 1) < 1e-9);
    if (k === 0) near(out.w, r.w, 1e-8, 'consistent');
    // the weights must be feasible for the optimal ξ (the optimum is not always unique)
    for (let j = 0; j < r.n; j++) {
      assert.ok(Math.abs(out.w[r.best] - r.bo[j] * out.w[j]) <= out.xi + 1e-7, `best-to-others ${k}/${j}`);
      assert.ok(Math.abs(out.w[j] - r.ow[j] * out.w[r.worst]) <= out.xi + 1e-7, `others-to-worst ${k}/${j}`);
    }
  });
  assert.ok('error' in bwmWeights(4, 1, 1, [1, 1, 1, 1], [1, 1, 1, 1]));
  assert.ok('error' in bwmWeights(2, 0, 1, [1, 2], [2, 1]));
  assert.ok('error' in bwmWeights(3, 0, 2, [1, 2, 12], [9, 3, 1]));
});

test('simplex solves small LPs (≤, =, ≥ rows)', () => {
  // min −x − y  s.t. x + 2y ≤ 4, 3x + y ≤ 6  → x = 1.6, y = 1.2
  const a = simplex([-1, -1], [{ a: [1, 2], op: '<=', b: 4 }, { a: [3, 1], op: '<=', b: 6 }]);
  assert.ok(a.ok && Math.abs(a.x[0] - 1.6) < 1e-9 && Math.abs(a.x[1] - 1.2) < 1e-9);
  // min x + y s.t. x + y = 3, x ≥ 1
  const b = simplex([1, 1], [{ a: [1, 1], op: '=', b: 3 }, { a: [1, 0], op: '>=', b: 1 }]);
  assert.ok(b.ok && Math.abs(b.value - 3) < 1e-9);
  assert.equal(simplex([1], [{ a: [1], op: '<=', b: 1 }, { a: [1], op: '>=', b: 2 }]).ok, false, 'infeasible');
});

test('methods agree on a clear winner and handle cost criteria', () => {
  // A dominates on both criteria; D is cheapest but weak
  const X = [[90, 10], [60, 30], [50, 40], [30, 5]];
  const dirs: Direction[] = ['benefit', 'cost'];
  for (const id of METHOD_IDS) {
    const r = runMethod(id, X, [0.5, 0.5], dirs);
    // COPRAS rewards a very small cost sum so strongly that the cheap, weak D wins (as in the numpy reference); every other method picks A
    assert.equal(r.rank[id === 'copras' ? 3 : 0], 1, `${id}: ${id === 'copras' ? 'D' : 'A'} should win`);
    assert.equal(r.score.length, 4);
  }
  assert.deepEqual(paretoFront(X, dirs), [0, 3]);
});

test('VIKOR: compromise conditions', () => {
  const X = [[10, 10], [9.9, 9.9], [1, 1], [2, 2], [3, 3]];
  const r = vikor(X, [0.5, 0.5], ['benefit', 'benefit']);
  assert.equal(r.rank[0], 1);
  assert.equal(r.extra.c1, false, 'advantage of 1st over 2nd is too small');
  assert.ok((r.extra.compromise as number[]).includes(0) && (r.extra.compromise as number[]).includes(1));
  const clear = vikor([[10, 10], [5, 5], [1, 1], [2, 2], [3, 3]], [0.5, 0.5], ['benefit', 'benefit']);
  assert.equal(clear.extra.c1, true); assert.deepEqual(clear.extra.compromise, [0]);
});

test('normalisation fallbacks, ties and degenerate columns do not produce NaN', () => {
  const X = [[1, 0, 5], [2, 0, 5], [3, 0, 5]];
  for (const id of METHOD_IDS) { const r = runMethod(id, X, [1, 1, 1], ['benefit', 'cost', 'benefit']); assert.ok(r.score.every(Number.isFinite), id); }
  assert.deepEqual(rankScores([3, 2, 2, 1]), [1, 2, 2, 4]);
  assert.deepEqual(rankScores([1, 2, 3], false), [1, 2, 3]);
  const w = normalizeWeights([0, 0, 0]); near(w, equalWeights(3), 1e-12);
  near(normalizeWeights([2, -1, 2]), [0.5, 0, 0.5], 1e-12);
  const neg = saw([[-5, 1], [5, 2]], [0.5, 0.5], ['benefit', 'benefit']);
  assert.ok(neg.warnings.length > 0 && neg.score.every(Number.isFinite));
});

test('validateProblem reports missing values, small tables and constant columns', () => {
  const ok = { alts: ['a', 'b'], crit: [{ name: 'x', dir: 'benefit' as const }, { name: 'y', dir: 'cost' as const }], X: [[1, 2], [2, 3]] };
  assert.deepEqual(validateProblem(ok), []);
  assert.ok(validateProblem({ ...ok, X: [[1, NaN], [2, 3]] }).some((i) => i.level === 'error'));
  assert.ok(validateProblem({ ...ok, X: [[1, 5], [2, 5]] }).some((i) => i.level === 'warn'));
  assert.ok(validateProblem({ ...ok, alts: ['a'], X: [[1, 2]] }).some((i) => i.level === 'error'));
});

test('fuzzy AHP equals the eigenvector for a consistent matrix; fuzzy TOPSIS orders clear cases', () => {
  const A = [[1, 2, 4], [1 / 2, 1, 2], [1 / 4, 1 / 2, 1]];
  const F: Tfn[][] = A.map((r) => r.map((v) => [v, v, v] as Tfn));
  near(fuzzyAhp(F).w, ahpWeights(A).w, 1e-9, 'consistent');
  const f = fuzzyAhp([[[1, 1, 1], saatyTfn(3), saatyTfn(5)], [[0, 0, 0], [1, 1, 1], saatyTfn(3)], [[0, 0, 0], [0, 0, 0], [1, 1, 1]]]);
  assert.ok(f.w[0] > f.w[1] && f.w[1] > f.w[2]);
  assert.ok(Math.abs(f.w.reduce((a, b) => a + b, 0) - 1) < 1e-12);
  assert.deepEqual(tfn(5, 1, 3), [1, 3, 5]);
  const H: Tfn = [7, 9, 10], L: Tfn = [0, 1, 3], M: Tfn = [3, 5, 7];
  const res = fuzzyTopsis([[H, L], [M, M], [L, H]], [[0.7, 0.9, 1], [0.7, 0.9, 1]], ['benefit', 'benefit']);
  assert.ok(res.score[1] > 0 && res.score.every((s) => s >= 0 && s <= 1));
  const dom = fuzzyTopsis([[H, H], [M, M], [L, L]], [[0.7, 0.9, 1], [0.5, 0.7, 0.9]], ['benefit', 'benefit']);
  assert.deepEqual(dom.rank, [1, 2, 3]);
  const cost = fuzzyTopsis([[L, M], [H, M]], [[0.7, 0.9, 1], [0.7, 0.9, 1]], ['cost', 'benefit']);
  assert.equal(cost.rank[0], 1, 'low cost wins');
});

test('Monte-Carlo sensitivity is reproducible and sensible', () => {
  const X = [[100, 50], [60, 60], [20, 10]];
  const d: Direction[] = ['benefit', 'benefit'];
  const a = monteCarlo(X, [0.5, 0.5], d, 'topsis', { runs: 400, seed: 7 });
  const b = monteCarlo(X, [0.5, 0.5], d, 'topsis', { runs: 400, seed: 7 });
  assert.deepEqual(a, b);
  assert.ok(a.pBest[0] > 0.95 && a.order[0] === 0 && a.order[2] === 2);
  a.rankProb.forEach((row) => assert.ok(Math.abs(row.reduce((s, v) => s + v, 0) - 1) < 1e-9));
  // a near-tie must show real uncertainty
  const tie = monteCarlo([[50, 50], [50.5, 49.5]], [0.5, 0.5], d, 'saw', { runs: 600, seed: 3, dataSd: 0.05 });
  assert.ok(tie.pBest[0] > 0.2 && tie.pBest[0] < 0.8, String(tie.pBest[0]));
});

test('weight sweep finds where the winner changes', () => {
  // A is better on criterion 1, B on criterion 2 → winner flips around t = 0.5
  const X = [[10, 0], [0, 10]];
  const s = weightSweep(X, [0.5, 0.5], ['benefit', 'benefit'], 'saw', 0, 21);
  assert.equal(s.winner[s.winner.length - 1], 0);
  assert.equal(s.winner[0], 1);
  assert.equal(s.switches.length, 1);
  assert.ok(Math.abs(s.switches[0].t - 0.5) <= 0.05 + 1e-9);
  assert.ok(Math.abs(s.t[0]) < 1e-12 && Math.abs(s.t[20] - 1) < 1e-12);
});

test('agreement between methods: rank correlations and Borda consensus', () => {
  assert.equal(spearman([1, 2, 3, 4], [1, 2, 3, 4]), 1);
  assert.equal(spearman([1, 2, 3, 4], [4, 3, 2, 1]), -1);
  assert.equal(kendall([1, 2, 3], [1, 2, 3]), 1);
  assert.equal(kendall([1, 2, 3], [3, 2, 1]), -1);
  const X = [[90, 10], [60, 30], [50, 40], [30, 5]];
  const ag = compareMethods(X, [0.5, 0.5], ['benefit', 'cost'], METHOD_IDS);
  assert.equal(ag.consensusRank[0], 1);
  assert.equal(ag.wins[0], METHOD_IDS.length - 1); // all but COPRAS
  ag.spearman.forEach((r, i) => assert.equal(r[i], 1));
});

const ref2 = JSON.parse(readFileSync(new URL('./fixtures/mcdm-ref2.json', import.meta.url), 'utf8')) as {
  X: number[][]; ben: boolean[]; w: number[]; moora: number[]; copras: number[]; edas: number[]; mabac: number[]; codas: number[]; aras: number[];
}[];

test('MOORA, COPRAS, EDAS, MABAC, CODAS and ARAS match the independent numpy reference', () => {
  ref2.forEach((c, k) => {
    const d = dirsOf(c.ben);
    const w = normalizeWeights(c.w);
    near(runMethod('moora', c.X, c.w, d).score, c.moora, 1e-10, `moora ${k}`);
    near(runMethod('copras', c.X, c.w, d).score, c.copras, 1e-10, `copras ${k}`);
    near(runMethod('edas', c.X, c.w, d).score, c.edas, 1e-10, `edas ${k}`);
    near(runMethod('mabac', c.X, c.w, d).score, c.mabac, 1e-10, `mabac ${k}`);
    near(runMethod('codas', c.X, c.w, d).score, c.codas, 1e-10, `codas ${k}`);
    near(runMethod('aras', c.X, c.w, d).score, c.aras, 1e-10, `aras ${k}`);
    assert.equal(w.length, c.w.length);
  });
});

test('new methods: a dominating alternative wins, zero/negative data does not give NaN, every id is catalogued', () => {
  const X = [[10, 5, 3], [8, 6, 4], [4, 9, 8]];
  const d: Direction[] = ['benefit', 'benefit', 'cost'];
  const dom = [[9, 9, 1], [5, 5, 5], [4, 6, 7]]; // first dominates
  for (const id of ['moora', 'copras', 'edas', 'mabac', 'codas', 'aras'] as const) {
    assert.equal(runMethod(id, dom, [1, 1, 1], d).rank[0], 1, id);
    const odd = runMethod(id, [[0, -2, 3], [1, 0, 4], [2, 5, 8]], [1, 1, 1], d);
    assert.ok(odd.score.every(Number.isFinite), `${id} finite`);
    assert.equal(runMethod(id, X, [3, 2, 1], d).rank.length, 3);
  }
  assert.ok(runMethod('copras', [[1, 2], [3, 4]], [1, 1], ['benefit', 'benefit']).score.every(Number.isFinite)); // no cost criterion
  assert.ok(METHOD_IDS.includes('aras') && METHOD_IDS.length === 14);
});

const ref3 = JSON.parse(readFileSync(new URL('./fixtures/mcdm-ref3.json', import.meta.url), 'utf8')) as {
  merec: { X: number[][]; ben: boolean[]; w: number[] }[];
  swara: { order: number[]; s: number[]; w: number[] }[];
  rank: { ranks: number[]; roc: number[]; rs: number[]; rr: number[] }[];
  dematel: { Z: number[][]; w: number[]; prominence: number[]; relation: number[] }[];
};

test('MEREC, SWARA, ROC/RS/RR and DEMATEL weights match the independent numpy reference', () => {
  ref3.merec.forEach((c, k) => near(merecWeights(c.X, dirsOf(c.ben)), c.w, 1e-10, `merec ${k}`));
  ref3.swara.forEach((c, k) => near(swaraWeights(c.order, c.s), c.w, 1e-10, `swara ${k}`));
  ref3.rank.forEach((c, k) => {
    near(rankWeights(c.ranks, 'roc'), c.roc, 1e-12, `roc ${k}`);
    near(rankWeights(c.ranks, 'rs'), c.rs, 1e-12, `rs ${k}`);
    near(rankWeights(c.ranks, 'rr'), c.rr, 1e-12, `rr ${k}`);
  });
  ref3.dematel.forEach((c, k) => {
    const r = dematelWeights(c.Z);
    assert.ok(!('error' in r));
    if ('error' in r) return;
    near(r.w, c.w, 1e-9, `dematel w ${k}`); near(r.prominence, c.prominence, 1e-9, `dematel r+c ${k}`); near(r.relation, c.relation, 1e-9, `dematel r-c ${k}`);
  });
});

test('weights from judgements: simple cases, errors and degenerate input', () => {
  near(rankWeights([1, 2, 3], 'roc'), [11 / 18, 5 / 18, 2 / 18], 1e-12); // textbook ROC for n = 3
  near(swaraWeights([0, 1, 2], [0, 0.25, 0.5]), (() => { const q = [1, 1 / 1.25, 1 / 1.25 / 1.5]; const t = q[0] + q[1] + q[2]; return q.map((v) => v / t); })(), 1e-12);
  assert.ok('error' in dematelWeights([[0, 1], [1]]));
  assert.ok('error' in dematelWeights([[0, 0], [0, 0]]));
  assert.ok('error' in dematelWeights([[0, 1, 0], [0, 0, 1], [1, 0, 0]])); // a pure cycle: I − N is singular
  assert.ok(merecWeights([[1, 2], [3, 0], [5, -1]], ['benefit', 'cost']).every(Number.isFinite)); // zero/negative data
  assert.equal(Math.round(merecWeights([[1, 2], [3, 4]], ['benefit', 'benefit']).reduce((a, b) => a + b, 0) * 1e9) / 1e9, 1);
});

test('Decisions: MEREC / SWARA / ROC / DEMATEL weighting inside a decision, and old files without the new fields', async () => {
  const { blankDecision, computeWeights, normalizeDecision } = await import('../src/core/mcdm');
  const d = blankDecision('w');
  d.X = [[10, 5, 3], [8, 6, 4], [4, 9, 8]];
  d.weighting = { ...d.weighting, method: 'merec' };
  const sum1 = (w: number[]) => Math.abs(w.reduce((a, b) => a + b, 0) - 1) < 1e-12;
  const mer = computeWeights(normalizeDecision(d));
  assert.equal(mer.method, 'merec'); assert.ok(sum1(mer.w));
  d.weighting = { ...d.weighting, method: 'swara', swara: { order: [2, 0, 1], s: [0.3, 0.2, 0] } };
  const sw = computeWeights(normalizeDecision(d));
  near(sw.w, swaraWeights([2, 0, 1], [0.3, 0.2, 0]), 1e-12);
  d.weighting = { ...d.weighting, method: 'roc', ranks: [2, 1, 3], rankKind: 'rs' };
  near(computeWeights(normalizeDecision(d)).w, rankWeights([2, 1, 3], 'rs'), 1e-12);
  d.weighting = { ...d.weighting, method: 'dematel', dematel: [[0, 3, 1], [2, 0, 4], [1, 1, 0]] };
  const dm = computeWeights(normalizeDecision(d));
  assert.equal(dm.method, 'dematel'); assert.ok(sum1(dm.w)); assert.equal(dm.dematel!.relation.length, 3);
  d.weighting = { ...d.weighting, method: 'dematel', dematel: [[0, 0, 0], [0, 0, 0], [0, 0, 0]] };
  const bad = computeWeights(normalizeDecision(d));
  assert.equal(bad.method, 'equal'); assert.ok(bad.warnings.length > 0); // all zero → falls back with a message
  d.weighting = { ...d.weighting, method: 'swara', swara: undefined };
  assert.equal(computeWeights(normalizeDecision(d)).method, 'equal');
  // the shape of a decision saved by an older version
  const old = JSON.parse(JSON.stringify(blankDecision('old'))); delete old.weighting.swara; delete old.weighting.ranks; delete old.weighting.dematel;
  assert.ok(normalizeDecision(old).weighting.swara === undefined);
});
