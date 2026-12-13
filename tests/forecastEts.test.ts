import test from 'node:test';
import assert from 'node:assert/strict';
import { detectSeasonality, etsConfint, etsForecast, etsStats, fitEts, periodOf, prepareSeries } from '../src/core/forecastEts';

const noMonths = (t: number) => t;
const close = (a: number, b: number, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} ≉ ${b}`);

test('a straight line is forecast along the line', () => {
  const y = Array.from({ length: 12 }, (_, i) => 10 + 3 * i);
  const m = fitEts(y, 1);
  close(etsForecast(m, 1), 10 + 3 * 12, 1e-3);
  close(etsForecast(m, 4), 10 + 3 * 15, 1e-3);
  assert.ok(m.sse < 1e-6);
});

test('seasonality is found and used: period 4 with a trend', () => {
  const pat = [5, -3, 1, -3];
  const y = Array.from({ length: 24 }, (_, i) => 100 + 2 * i + pat[i % 4]);
  assert.equal(detectSeasonality(y), 4);
  const m = fitEts(y, 4);
  for (let h = 1; h <= 4; h++) close(etsForecast(m, h), 100 + 2 * (23 + h) + pat[(23 + h) % 4], 0.05);
  assert.equal(detectSeasonality(Array.from({ length: 24 }, (_, i) => 3 * i)), 1);
  assert.equal(detectSeasonality([1, 2, 3]), 1);
});

test('confidence interval widens with the horizon; stats are sane', () => {
  const y = Array.from({ length: 20 }, (_, i) => 50 + 2 * i + (i % 2 ? 1.5 : -1.5));
  const m = fitEts(y, 1);
  const c1 = etsConfint(m, 1, 1.96), c5 = etsConfint(m, 5, 1.96);
  assert.ok(c1 > 0 && c5 > c1);
  const s = etsStats(m);
  assert.ok(s.alpha >= 0 && s.alpha <= 1 && s.rmse >= s.mae && s.mase > 0 && s.smape >= 0);
});

test('timeline: sorted, duplicates combined, gaps interpolated, uneven steps refused', () => {
  const p = prepareSeries([3, 1, 2, 2], [3, 1, 2, 2], 1, 1, noMonths)!; // t=1:1, t=2:(2+2)/2=2, t=3:3
  assert.deepEqual(p.y, [1, 2, 3]);
  const gap = prepareSeries([1, 3, 4], [1, 3, 4], 1, 1, noMonths)!; // missing t=2 → 2
  assert.deepEqual(gap.y, [1, 2, 3, 4]);
  const zero = prepareSeries([1, 3, 4], [1, 3, 4], 0, 1, noMonths)!;
  assert.deepEqual(zero.y, [1, 0, 3, 4]);
  assert.equal(prepareSeries([1, 2, 3], [0, 1, 2.5], 1, 1, noMonths), null);
  assert.equal(prepareSeries([1, 2], [1, 2], 1, 1, noMonths), null);
  close(periodOf(gap, 6, noMonths), 5);
});

test('monthly dates count in months, not days', () => {
  const mi = (t: number) => { const d = new Date(Date.UTC(1899, 11, 30) + t * 86400000); return d.getUTCFullYear() * 12 + d.getUTCMonth(); };
  const serial = (y: number, m: number) => Math.round((Date.UTC(y, m - 1, 1) - Date.UTC(1899, 11, 30)) / 86400000);
  const t = [serial(2024, 1), serial(2024, 2), serial(2024, 3), serial(2024, 4)];
  const p = prepareSeries([1, 2, 3, 4], t, 1, 1, mi)!;
  assert.equal(p.mode, 'months');
  close(periodOf(p, serial(2024, 8), mi), 7);
});
