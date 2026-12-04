import test from 'node:test';
import assert from 'node:assert/strict';
import { addTransformed, boxcoxLambda, transformColumn } from '../src/core/transforms';
import type { Table } from '../src/core/types';

const T = (v: (number | null)[]): Table => ({ name: 't', columns: [{ name: 'x', type: 'real' }], rows: v.map((x) => [x]) });
const vals = (r: ReturnType<typeof transformColumn>) => ('values' in r ? r.values : r);

test('z-score has mean 0 and sd 1 (sample)', () => {
  const v = vals(transformColumn(T([2, 4, 4, 4, 5, 5, 7, 9, null]), 0, 'zscore')) as (number | null)[];
  const n = v.filter((x): x is number => x !== null);
  assert.ok(Math.abs(n.reduce((a, b) => a + b, 0)) < 1e-12);
  assert.ok(Math.abs(n.reduce((a, b) => a + b * b, 0) / (n.length - 1) - 1) < 1e-12);
  assert.equal(v[8], null);
});
test('min-max, log, sqrt, errors', () => {
  assert.deepEqual(vals(transformColumn(T([10, 15, 20]), 0, 'minmax')), [0, 0.5, 1]);
  assert.deepEqual(vals(transformColumn(T([1, 100]), 0, 'log10')), [0, 2]);
  assert.deepEqual(vals(transformColumn(T([4, 9]), 0, 'sqrt')), [2, 3]);
  assert.deepEqual(transformColumn(T([0, 5]), 0, 'log'), { error: 'not_positive' });
  assert.deepEqual(transformColumn(T([-1, 5]), 0, 'sqrt'), { error: 'negative' });
  assert.deepEqual(transformColumn(T([3, 3]), 0, 'zscore'), { error: 'constant' });
  assert.deepEqual(transformColumn({ ...T([1, 2]), columns: [{ name: 'x', type: 'text' }] }, 0, 'zscore'), { error: 'not_numeric' });
});
test('rank uses average ranks for ties', () => {
  assert.deepEqual(vals(transformColumn(T([10, 20, 20, 30, null]), 0, 'rank')), [1, 2.5, 2.5, 4, null]);
});
test('Box-Cox: log-normal data gives λ near 0; shifted squares match SciPy boxcox_normmax (−0.5812)', () => {
  const ln = Array.from({ length: 400 }, (_, i) => Math.exp(Math.sqrt(2) * 1.2 * erfinv(2 * ((i + 0.5) / 400) - 1)));
  assert.ok(Math.abs(boxcoxLambda(ln)) < 0.1);
  const sq = Array.from({ length: 400 }, (_, i) => ((i + 1) / 400) ** 2 + 0.5);
  const l = boxcoxLambda(sq);
  assert.ok(Math.abs(l - -0.5812) < 0.01, String(l)); // reference: scipy.stats.boxcox_normmax(method='mle')
});
test('bins and column placement', () => {
  const r = transformColumn(T([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), 0, 'binWidth', 2);
  assert.ok('values' in r);
  if ('values' in r) { assert.equal(r.column.type, 'text'); assert.equal(new Set(r.values).size, 2); }
  assert.deepEqual(transformColumn(T([1, 2, 3]), 0, 'binWidth', 1), { error: 'bad_bins' });
  const t: Table = { name: 't', columns: [{ name: 'x', type: 'real' }, { name: 'y', type: 'text' }], rows: [[1, 'a'], [4, 'b']] };
  const a = addTransformed(t, 0, 'sqrt');
  assert.ok('table' in a);
  if ('table' in a) { assert.deepEqual(a.table.columns.map((c) => c.name), ['x', 'x_sqrt', 'y']); assert.deepEqual(a.table.rows[1], [4, 2, 'b']); assert.deepEqual(addTransformed(a.table, 0, 'sqrt'), { error: 'name_used' }); }
});
function erfinv(x: number): number { const a = 0.147, ln = Math.log(1 - x * x), t = 2 / (Math.PI * a) + ln / 2; return Math.sign(x) * Math.sqrt(Math.sqrt(t * t - ln / a) - t); }
