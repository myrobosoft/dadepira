import assert from 'node:assert/strict';
import { test } from 'node:test';
import { boxData, quantileSorted } from '../src/core/chartData';

test('box plot: quantiles follow the Excel QUARTILE.INC rule', () => {
  const v = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  assert.ok(Math.abs(quantileSorted(v, 0.25) - 3.25) < 1e-9);
  assert.ok(Math.abs(quantileSorted(v, 0.5) - 5.5) < 1e-9);
  assert.ok(Math.abs(quantileSorted(v, 0.75) - 7.75) < 1e-9);
});

test('box plot: five numbers per group, outliers beyond 1.5 x IQR, whiskers stop at the last value inside', () => {
  const rows = [...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 40].map((v) => ['a', v]), ['b', 5], ['b', 7]];
  const g = boxData({ columns: ['g', 'v'] }, rows, 'g', 'v');
  assert.deepEqual(g.map((x) => x.name), ['a', 'b']);
  const a = g[0];
  assert.equal(a.n, 11);
  assert.ok(Math.abs(a.q1 - 3.5) < 1e-9);
  assert.equal(a.median, 6);
  assert.ok(Math.abs(a.q3 - 8.5) < 1e-9);
  // IQR 5 -> upper fence 16: 40 is an outlier, the whisker ends at 10
  assert.deepEqual(a.outliers, [40]);
  assert.equal(a.hi, 10);
  assert.equal(a.lo, 1);
  assert.equal(a.max, 40);
  assert.deepEqual([g[1].n, g[1].min, g[1].median, g[1].max, g[1].outliers.length], [2, 5, 6, 7, 0]);
});

test('box plot: skips empty and text values; no category column gives one group; limit keeps the biggest groups', () => {
  const cols = { columns: ['g', 'v'] };
  const rows = [['a', 1], ['a', ''], ['a', 'x'], ['a', null], ['a', 3], ['b', 9]];
  assert.equal(boxData(cols, rows, '', 'v').length, 1);
  assert.equal(boxData(cols, rows, '', 'v')[0].n, 3);
  assert.deepEqual(boxData(cols, rows, 'g', 'v', 1).map((x) => x.name), ['a']);
  assert.deepEqual(boxData(cols, rows, 'g', 'nope'), []);
});
