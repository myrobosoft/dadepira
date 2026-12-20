import assert from 'node:assert/strict';
import { test } from 'node:test';
import { forecastSeries } from '../src/core/forecast';

const close = (a: number, b: number, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

test('forecast: an exact straight line continues exactly, with no band', () => {
  const y = Array.from({ length: 10 }, (_, i) => 2 * i + 1);
  const f = forecastSeries(y, 3)!;
  assert.equal(f.model, 'holt');
  f.points.forEach((p, k) => { close(p.value, 2 * (10 + k) + 1); close(p.hi - p.lo, 0, 1e-6); });
});

test('forecast: a repeating season on a rising trend is continued exactly', () => {
  const pattern = [5, -3, 0, -2]; // season of 4
  const y = Array.from({ length: 16 }, (_, i) => 100 + 3 * i + pattern[i % 4]);
  const f = forecastSeries(y, 5, 4)!;
  assert.equal(f.model, 'holt-winters');
  assert.equal(f.season, 4);
  f.points.forEach((p, k) => close(p.value, 100 + 3 * (16 + k) + pattern[(16 + k) % 4], 1e-6));
});

test('forecast: a constant series stays constant; noisy data gives a band that widens with the horizon', () => {
  const c = forecastSeries([7, 7, 7, 7, 7, 7], 2)!;
  c.points.forEach((p) => close(p.value, 7));
  const noisy = [10, 12, 9, 13, 11, 14, 10, 15, 12, 16, 13, 15];
  const f = forecastSeries(noisy, 4)!;
  assert.ok(f.sigma > 0);
  const w = f.points.map((p) => p.hi - p.lo);
  for (let i = 1; i < w.length; i++) assert.ok(w[i] > w[i - 1]);
  f.points.forEach((p) => assert.ok(p.lo < p.value && p.value < p.hi));
});

test('forecast: season ignored when under two full seasons; too short or bad input gives null', () => {
  const y = [1, 2, 3, 4, 5, 6, 7];
  assert.equal(forecastSeries(y, 2, 4)!.model, 'holt');
  assert.equal(forecastSeries([1, 2, 3], 2), null);
  assert.equal(forecastSeries([1, 2, NaN, 4, 5], 2), null);
  assert.equal(forecastSeries(y, 0), null);
});

import { withForecast } from '../src/core/chartData';

test('forecast widget data: extra categories, a dashed forecast that starts at the last real point, a band', () => {
  const data = { categories: ['a', 'b', 'c', 'd', 'e'], series: [{ name: 'v', values: [1, 2, 3, 4, 5] as (number | null)[] }] };
  const names = { forecast: 'F', low: 'L', high: 'H', next: (k: number) => `+${k}` };
  const r = withForecast(data, { periods: 2 }, names)!;
  assert.deepEqual(r.categories, ['a', 'b', 'c', 'd', 'e', '+1', '+2']);
  assert.deepEqual(r.series.map((s) => s.name), ['v', 'F', 'L', 'H']);
  assert.deepEqual(r.series[0].values, [1, 2, 3, 4, 5, null, null]);
  assert.deepEqual(r.series[1].values.slice(0, 4), [null, null, null, null]);
  assert.equal(r.series[1].values[4], 5);
  close(r.series[1].values[5]!, 6); close(r.series[1].values[6]!, 7);
  assert.equal(r.series[1].dashed, true);
  assert.equal(withForecast({ ...data, series: [{ name: 'v', values: [1, null, 3, 4, 5] }] }, { periods: 2 }, names), null);
});
