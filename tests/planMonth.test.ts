import assert from 'node:assert/strict';
import { test } from 'node:test';
import { monthRows, monthsOf, parseResult, parseWeight, recordMonth, suggestMonth } from '../src/core/planMonth';
import { buildPlanTables } from '../scripts/samples/planSample';
import { findPlanTables } from '../src/core/planItem';

test('months, next month to report, rows of a month', () => {
  const { plan, items, settings } = buildPlanTables('fa');
  const ms = monthsOf(plan);
  assert.equal(ms.length, 12);
  assert.equal(ms[0].label.startsWith('01'), true);
  assert.equal(suggestMonth(plan), 9); // months 1-8 are reported in the template
  const rows = monthRows(plan, 9);
  assert.equal(rows.length, 5);
  assert.ok(rows.every((r) => r.actual === null));
  const f = findPlanTables([items, plan, settings]);
  assert.equal(f.settings.length, 1);
});
test('record sets, clears and leaves rows alone', () => {
  const { plan } = buildPlanTables('en');
  const rows = monthRows(plan, 9);
  const r = recordMonth(plan, { [rows[0].rowIndex]: 7, [rows[1].rowIndex]: 0 });
  assert.equal(r.changed, 2);
  assert.equal(r.rows[rows[0].rowIndex][4], 7);
  assert.equal(r.rows[rows[1].rowIndex][4], 0); // a zero is a result, not "empty"
  assert.equal(r.rows[rows[2].rowIndex][4], null);
  assert.equal(plan.rows[rows[0].rowIndex][4], null); // input untouched
  const back = recordMonth({ ...plan, rows: r.rows }, { [rows[0].rowIndex]: null });
  assert.equal(back.rows[rows[0].rowIndex][4], null);
  assert.equal(recordMonth(plan, { [rows[0].rowIndex]: null }).changed, 0);
});
test('typed text', () => {
  assert.equal(parseResult(''), null);
  assert.equal(parseResult(' ۱۲٫۵ '), 12.5);
  assert.equal(parseResult('3,5'), 3.5);
  assert.equal(parseResult('0'), 0);
  assert.equal(parseResult('-2'), 'bad');
  assert.equal(parseResult('abc'), 'bad');
});

test('record weights: shown, set together with the result, 0 allowed, invalid rejected', () => {
  const { plan } = buildPlanTables('en');
  assert.equal(plan.columns.length, 6);
  const rows = monthRows(plan, 9);
  assert.ok(rows.every((r) => r.weight === 1));
  const r = recordMonth(plan, { [rows[0].rowIndex]: 5 }, { [rows[0].rowIndex]: 0.5, [rows[1].rowIndex]: 0 });
  assert.equal(r.changed, 2);
  assert.equal(r.rows[rows[0].rowIndex][4], 5); assert.equal(r.rows[rows[0].rowIndex][5], 0.5);
  assert.equal(r.rows[rows[1].rowIndex][4], null); assert.equal(r.rows[rows[1].rowIndex][5], 0);
  assert.equal(plan.rows[rows[0].rowIndex][5], 1); // input untouched
  assert.equal(recordMonth(plan, {}, { [rows[2].rowIndex]: 1 }).changed, 0); // same weight = no change
  // a table without the weight column ignores weights
  const old = { ...plan, columns: plan.columns.slice(0, 5), rows: plan.rows.map((x) => x.slice(0, 5)) };
  assert.equal(recordMonth(old, {}, { 0: 0.5 }).changed, 0);
  assert.equal(monthRows(old, 1)[0].weight, 1);
  assert.equal(findPlanTables([old, plan]).plan.length, 2);
  assert.equal(parseWeight('۰٫۵'), 0.5); assert.equal(parseWeight(''), null); assert.equal(parseWeight('-1'), 'bad'); assert.equal(parseWeight('x'), 'bad');
});
