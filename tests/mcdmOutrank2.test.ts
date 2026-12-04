import { test } from 'node:test';
import assert from 'node:assert/strict';
import { electre3, promethee1, promethee2, runMethod } from '../src/core/mcdm/methods';
import { METHOD_INFO } from '../src/core/mcdm/catalog';

const X = [[10, 5, 3], [8, 7, 4], [6, 9, 5], [4, 4, 2], [9, 6, 6]];
const w = [0.4, 0.3, 0.3];
const D = ['benefit', 'benefit', 'benefit'] as const;

test('PROMETHEE I agrees with II where it can decide, and lists what it cannot', () => {
  const a = promethee1(X, w, [...D]), b = promethee2(X, w, [...D]);
  const O = a.extra.outranks as number[][];
  for (let i = 0; i < 5; i++) for (let k = 0; k < 5; k++) if (O[i][k]) assert.ok(b.score[i] > b.score[k]);
  assert.deepEqual(a.extra.incomparable, [[0, 1], [1, 2]]);
  assert.equal(a.rank[4], 1);
  assert.equal(a.rank[3], 5);
});

test('PROMETHEE I: identical alternatives are indifferent, a mixed pair is incomparable', () => {
  const r = promethee1([[1, 9], [1, 9], [9, 1]], [0.5, 0.5], ['benefit', 'benefit']);
  assert.deepEqual(r.extra.indifferent, [[0, 1]]);
  assert.deepEqual(r.extra.incomparable, [[0, 2], [1, 2]]);
});

test('ELECTRE III: dominant first, dominated last, ranks consistent with the two distillations', () => {
  const r = electre3(X, w, [...D]);
  assert.equal(r.rank[4], 1);
  assert.equal(r.rank[3], 5);
  const down = r.extra.descending as number[], up = r.extra.ascending as number[];
  assert.equal(down.length, 5);
  assert.equal(Math.min(...down), 1);
  assert.equal(Math.min(...up), 1);
  const O = r.extra.outranks as number[][];
  for (let i = 0; i < 5; i++) for (let k = 0; k < 5; k++) if (O[i][k]) assert.ok(down[i] <= down[k] && up[i] <= up[k]);
});

test('ELECTRE III: a veto blocks an outranking that plain concordance would allow', () => {
  const Y = [[10, 0], [0, 10]];
  const noVeto = electre3(Y, [0.7, 0.3], ['benefit', 'benefit'], { v: 0 });
  const veto = electre3(Y, [0.7, 0.3], ['benefit', 'benefit'], { v: 0.4 });
  const s0 = noVeto.extra.credibility as number[][], s1 = veto.extra.credibility as number[][];
  assert.ok(s0[0][1] > 0.5);
  assert.equal(s1[0][1], 0); // b beats a by the whole range on criterion 2 ≥ veto → blocked
});

test('ELECTRE III: cost criteria and equal rows', () => {
  const r = electre3([[5, 100], [5, 100], [9, 50]], [0.5, 0.5], ['benefit', 'cost']);
  assert.equal(r.rank[0], r.rank[1]);
  assert.ok(r.rank[2] <= r.rank[0]);
});

test('registered in runMethod and the catalog', () => {
  for (const id of ['promethee1', 'electre3'] as const) {
    assert.equal(runMethod(id, X, w, [...D]).score.length, 5);
    assert.ok(METHOD_INFO.some((m) => m.id === id));
  }
});

import { methodOptions, blankDecision } from '../src/core/mcdm/decision';
test('decision params reach ELECTRE III', () => {
  const d = blankDecision('t');
  d.params = { ...d.params, e3q: 0.1, e3p: 0.3, e3v: 0 };
  assert.deepEqual(methodOptions(d).e3, { q: 0.1, p: 0.3, v: 0 });
  const r = runMethod('electre3', X, w, [...D], methodOptions(d));
  assert.deepEqual((r.extra.thresholds as { v: number[] }).v, [0, 0, 0]);
});
