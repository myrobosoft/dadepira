import test from 'node:test';
import assert from 'node:assert/strict';
import { fitTrend, movingAverage, seriesPoints, numTxt } from '../src/core/trend';

const close = (a: number, b: number, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} ≉ ${b}`);

test('linear fit recovers slope, intercept and R²=1 on exact data', () => {
  const f = fitTrend([1, 2, 3, 4], [3, 5, 7, 9], { kind: 'linear' })!;
  close(f.coef[0], 1); close(f.coef[1], 2); close(f.r2!, 1);
  assert.equal(f.equation, 'y = 2x + 1');
  close(f.predict(10), 21);
});

test('linear fit with noise matches hand computation', () => {
  // x 1..5, y 2,4,5,4,5 → slope 0.6, intercept 2.2, R² = 0.6
  const f = fitTrend([1, 2, 3, 4, 5], [2, 4, 5, 4, 5], { kind: 'linear' })!;
  close(f.coef[1], 0.6); close(f.coef[0], 2.2); close(f.r2!, 0.6);
});

test('polynomial order 2 recovers a parabola', () => {
  const xs = [1, 2, 3, 4, 5, 6];
  const f = fitTrend(xs, xs.map((x) => 2 * x * x - 3 * x + 1), { kind: 'poly', order: 2 })!;
  close(f.coef[2], 2); close(f.coef[1], -3); close(f.coef[0], 1); close(f.r2!, 1);
  assert.equal(f.equation, 'y = 2x^2 − 3x + 1');
});

test('polynomial needs more points than its degree', () => {
  assert.equal(fitTrend([1, 2], [1, 2], { kind: 'poly', order: 3 }), null);
});

test('exponential and power fits', () => {
  const xs = [1, 2, 3, 4, 5];
  const e = fitTrend(xs, xs.map((x) => 3 * Math.exp(0.5 * x)), { kind: 'exp' })!;
  close(e.coef[0], 3, 1e-6); close(e.coef[1], 0.5, 1e-9); close(e.r2!, 1);
  const p = fitTrend(xs, xs.map((x) => 2 * x ** 1.5), { kind: 'power' })!;
  close(p.coef[0], 2, 1e-6); close(p.coef[1], 1.5, 1e-9);
});

test('exponential refuses non-positive data, log skips x ≤ 0', () => {
  assert.equal(fitTrend([1, 2, 3], [1, -2, 3], { kind: 'exp' }), null);
  assert.equal(fitTrend([0, 1, 2, 3], [9, 1, 2, 2.585], { kind: 'log' }), null);
  const l = fitTrend([1, 2, 4, 8], [1, 2, 3, 4], { kind: 'log' })!;
  close(l.coef[0], 1 / Math.LN2, 1e-9); close(l.r2!, 1);
  assert.ok(Number.isNaN(l.predict(0)));
});

test('degenerate inputs: one point, equal x, constant y', () => {
  assert.equal(fitTrend([1], [1], { kind: 'linear' }), null);
  assert.equal(fitTrend([2, 2, 2], [1, 2, 3], { kind: 'linear' }), null);
  const c = fitTrend([1, 2, 3], [5, 5, 5], { kind: 'linear' })!;
  assert.equal(c.r2, null);
  close(c.predict(9), 5);
});

test('moving average trails and leaves gaps', () => {
  assert.deepEqual(movingAverage([1, 2, 3, 4, 5], 3), [null, null, 2, 3, 4]);
  assert.deepEqual(movingAverage([1, null, 3, 4, 5], 2), [null, null, null, 3.5, 4.5]);
});

test('seriesPoints skips nulls and counts categories from 1', () => {
  assert.deepEqual(seriesPoints([5, null, 7]), { xs: [1, 3], ys: [5, 7] });
});

test('numTxt keeps 4 significant digits', () => {
  assert.equal(numTxt(1234.5678), '1235');
  assert.equal(numTxt(0.123456), '0.1235');
  assert.equal(numTxt(0), '0');
});
