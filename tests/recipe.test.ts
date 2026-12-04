import test from 'node:test';
import assert from 'node:assert/strict';
import { applyRecipe, applyStep, describeStep, recorder } from '../src/core/recipe';
import type { Step } from '../src/core/recipe';
import type { Table } from '../src/core/types';

const T = (rows: (string | number | null)[][], names = ['name', 'x']): Table => ({ name: 't', columns: [{ name: names[0], type: 'text' }, { name: names[1], type: 'real' }], rows });
const steps: Step[] = [
  { k: 'clean', col: 'name', op: 'trim' },
  { k: 'impute', col: 'x', method: 'median' },
  { k: 'dedupe' },
  { k: 'transform', col: 'x', kind: 'minmax', bins: 5 },
];

test('recipe replays on new data, column order does not matter', () => {
  const a = T([['  a ', 1], ['b', null], ['b', 3], ['b', 3]]);
  const r = applyRecipe(a, steps);
  assert.ok(r.results.every((x) => x.ok));
  assert.deepEqual(r.table.rows.map((x) => x[0]), ['a', 'b']); // the filled 'b',3 duplicates the next row
  assert.deepEqual(r.table.columns.map((c) => c.name), ['name', 'x', 'x_scaled']);
  const reordered: Table = { name: 'u', columns: [{ name: 'X', type: 'real' }, { name: 'Name', type: 'text' }], rows: [[5, ' q '], [null, 'q'], [7, 'z']] };
  const r2 = applyRecipe(reordered, steps);
  assert.ok(r2.results.every((x) => x.ok));
  const ni = r2.table.columns.findIndex((c) => c.name === 'Name');
  assert.deepEqual(r2.table.rows.map((x) => x[ni]), ['q', 'q', 'z']);
});
test('missing column is skipped, table unchanged, others continue', () => {
  const t = T([['a', 1]], ['name', 'y']);
  const r = applyRecipe(t, steps);
  assert.deepEqual(r.results.map((x) => x.ok), [true, false, true, false]);
  assert.equal(r.table.columns.length, 2);
});
test('split, merge, outliers steps', () => {
  const t: Table = { name: 't', columns: [{ name: 'p', type: 'text' }, { name: 'v', type: 'real' }], rows: [['a-b', 10], ['c-d', 11], ['e-f', 12], ['g-h', 11], ['i-j', 500]] };
  const r = applyRecipe(t, [{ k: 'split', col: 'p', o: { mode: 'text', sep: '-' } }, { k: 'outliers', col: 'v', method: 'iqr', kk: 1.5, action: 'remove' }, { k: 'merge', cols: ['p_1', 'p_2'], sep: '+', name: 'pp', keepOriginals: false }]);
  assert.ok(r.results.every((x) => x.ok), JSON.stringify(r.results));
  assert.equal(r.table.rows.length, 4);
  assert.ok(r.table.columns.some((c) => c.name === 'pp'));
  assert.ok(describeStep(steps[1])[0].includes('median'));
});
test('applyStep does not mutate its input', () => {
  const t = T([['  a ', 1]]);
  const snap = JSON.stringify(t);
  applyStep(t, steps[0]);
  assert.equal(JSON.stringify(t), snap);
});
test('recorder only records while on', () => {
  recorder.clear(); recorder.push(steps[0]); assert.equal(recorder.get().steps.length, 0);
  recorder.start(); recorder.push(steps[0]); recorder.push(steps[1]); assert.equal(recorder.get().steps.length, 2);
  recorder.remove(0); assert.equal(recorder.get().steps.length, 1);
  recorder.stop(); recorder.push(steps[2]); assert.equal(recorder.get().steps.length, 1);
  recorder.clear(); assert.equal(recorder.get().steps.length, 0);
});

test('unify step replays the recorded spellings only', () => {
  const t: Table = { name: 't', columns: [{ name: 'city', type: 'text' }], rows: [['tehran '], ['Tehran'], ['Shiraz']] };
  const r = applyRecipe(t, [{ k: 'unify', col: 'City', map: { 'tehran ': 'Tehran' } }]);
  assert.ok(r.results[0].ok);
  assert.deepEqual(r.table.rows.map((x) => x[0]), ['Tehran', 'Tehran', 'Shiraz']);
  assert.equal(r.results[0].changed, 1);
  assert.deepEqual(applyRecipe(t, [{ k: 'unify', col: 'zz', map: {} }]).results[0].ok, false);
});
