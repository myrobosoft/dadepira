import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kpiTrend, orderPeriods } from '../src/core/kpiTrend';

const cols = { columns: ['month', 'sales'] };

test('periods are ordered by date even when rows are shuffled', () => {
  assert.deepEqual(orderPeriods(['2024-03', '2024-01', '2024-02']), ['2024-01', '2024-02', '2024-03']);
  assert.deepEqual(orderPeriods(['10', '9', '100']), ['9', '10', '100']);
  assert.deepEqual(orderPeriods(['b', 'a', 'c']), ['b', 'a', 'c']);
});

test('change of the last period against the one before', () => {
  const rows = [['2024-02', 120], ['2024-01', 100], ['2024-02', 30], ['2024-03', 150]];
  const t = kpiTrend(cols, rows, 'sales', 'month', 'sum');
  assert.deepEqual(t.points.map((p) => p.value), [100, 150, 150]);
  assert.equal(t.last?.label, '2024-03');
  assert.equal(t.prev?.label, '2024-02');
  assert.equal(t.delta, 0);
  assert.equal(t.dir, 'flat');
});

test('percent change and direction', () => {
  const t = kpiTrend(cols, [['a', 100], ['b', 112]], 'sales', 'month', 'sum');
  assert.equal(t.dir, 'up');
  assert.ok(Math.abs(t.pct! - 12) < 1e-9);
  const d = kpiTrend(cols, [['a', 200], ['b', 150]], 'sales', 'month', 'sum');
  assert.equal(d.dir, 'down');
  assert.equal(d.pct, -25);
});

test('previous period of zero gives no percent; one period gives no change; missing column is empty', () => {
  const z = kpiTrend(cols, [['a', 0], ['b', 5]], 'sales', 'month', 'sum');
  assert.equal(z.pct, null);
  assert.equal(z.delta, 5);
  const one = kpiTrend(cols, [['a', 5]], 'sales', 'month', 'sum');
  assert.equal(one.dir, null);
  assert.equal(kpiTrend(cols, [['a', 5]], 'sales', 'nope', 'sum').points.length, 0);
});

test('count and average per period; empty period cells are skipped', () => {
  const rows = [['a', 1], ['a', 3], ['b', 10], ['', 99], [null, 5]];
  assert.deepEqual(kpiTrend(cols, rows as never, 'sales', 'month', 'count').points.map((p) => p.value), [2, 1]);
  assert.deepEqual(kpiTrend(cols, rows as never, 'sales', 'month', 'avg').points.map((p) => p.value), [2, 10]);
});
