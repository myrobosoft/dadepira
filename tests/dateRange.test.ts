import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveRange, inRange, todaySerial } from '../src/core/dateRange';
import { filterRows } from '../src/core/chartData';
import { dateToSerial } from '../src/core/sqlExtra';
import { filterText } from '../src/core/filterLabel';

const d = (s: string) => dateToSerial(s)!;
const TODAY = d('2026-12-14');

test('presets relative to a given day (Gregorian)', () => {
  assert.deepEqual(resolveRange({ preset: 'today' }, TODAY), { from: TODAY, to: TODAY });
  assert.deepEqual(resolveRange({ preset: 'last7' }, TODAY), { from: d('2026-12-08'), to: TODAY });
  assert.deepEqual(resolveRange({ preset: 'last30' }, TODAY), { from: d('2026-11-15'), to: TODAY });
  assert.deepEqual(resolveRange({ preset: 'thisMonth' }, TODAY), { from: d('2026-12-01'), to: d('2026-12-31') });
  assert.deepEqual(resolveRange({ preset: 'lastMonth' }, TODAY), { from: d('2026-11-01'), to: d('2026-11-30') });
  assert.deepEqual(resolveRange({ preset: 'thisYear' }, TODAY), { from: d('2026-01-01'), to: d('2026-12-31') });
  assert.deepEqual(resolveRange({ preset: 'lastYear' }, TODAY), { from: d('2025-01-01'), to: d('2025-12-31') });
});

test('January: last month is December of the year before', () => {
  assert.deepEqual(resolveRange({ preset: 'lastMonth' }, d('2026-01-10')), { from: d('2025-12-01'), to: d('2025-12-31') });
});

test('Jalali month and year (14 Dec 2026 = 23 Azar 1405)', () => {
  const m = resolveRange({ preset: 'thisMonth', cal: 'j' }, TODAY);
  assert.equal(m.from, d('1405/09/01'));
  assert.equal(m.to, d('1405/09/30'));
  const y = resolveRange({ preset: 'thisYear', cal: 'j' }, TODAY);
  assert.equal(y.from, d('1405/01/01'));
  assert.equal(y.to, d('1405/12/29'));
  const lm = resolveRange({ preset: 'lastMonth', cal: 'j' }, TODAY);
  assert.equal(lm.from, d('1405/08/01'));
  assert.equal(lm.to, d('1405/08/30'));
});

test('custom range with open ends; Jalali cells match a Gregorian range', () => {
  const r = resolveRange({ preset: 'custom', from: '2026-03-21' }, TODAY);
  assert.equal(r.to, null);
  assert.ok(inRange('1405/01/01', r)); // 21 March 2026
  assert.ok(!inRange('1404/12/29', r));
  assert.ok(!inRange('not a date', r));
  assert.ok(!inRange(null, r));
});

test('filterRows keeps rows in the range and combines with value filters', () => {
  const res = { columns: ['day', 'city'], rows: [['2026-12-10', 'A'], ['2026-12-13', 'B'], ['2026-10-01', 'A'], ['x', 'A']] as never };
  const f = { id: 'f', column: 'day', values: [], range: { preset: 'last7' as const } };
  assert.equal(filterRows(res, [f], undefined, TODAY).length, 2);
  const g = { id: 'g', column: 'city', values: ['A'] };
  assert.deepEqual(filterRows(res, [f, g], undefined, TODAY).map((r) => r[0]), ['2026-12-10']);
  assert.equal(filterRows(res, [{ ...f, sourceWidgetId: 'w' }], 'w', TODAY).length, 4);
});

test('chip text', () => {
  const t = (k: string) => k;
  assert.equal(filterText({ id: 'a', column: 'd', values: [], range: { preset: 'thisMonth' } }, t), 'range.thisMonth');
  assert.equal(filterText({ id: 'a', column: 'd', values: [], range: { preset: 'custom', from: '2026-01-01' } }, t), '2026-01-01 → …');
  assert.equal(filterText({ id: 'a', column: 'd', values: ['x', 'y', 'z'] }, t), 'x, y +1');
});

test('todaySerial uses the local date', () => {
  assert.equal(todaySerial(new Date(2026, 11, 14, 23, 59)), TODAY);
});
