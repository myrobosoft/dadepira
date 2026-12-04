import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyActuals, findBudgetTables, linesOfMonth, budgetMonthsOf, nextMonth } from '../src/core/budgetActual';
import { buildBudgetTables } from '../scripts/samples/budgetSample';
import { buildProjectTables } from '../scripts/samples/projectSample';
import { buildOkrTables } from '../scripts/samples/okrSample';
import { findPlanTables } from '../src/core/planItem';

test('finds the budget table and nothing else', () => {
  assert.equal(findBudgetTables(buildBudgetTables('en').tables).length, 1);
  assert.equal(findBudgetTables([...buildProjectTables('en').tables, ...buildOkrTables('en').tables]).length, 0);
  assert.equal(findPlanTables(buildBudgetTables('en').tables).plan.length, 0);
});
test('next month is the first with a missing actual', () => {
  const t = buildBudgetTables('en').tables[0];
  assert.equal(budgetMonthsOf(t).length, 12);
  assert.equal(nextMonth(t), 10);
  const full = buildBudgetTables('en', 12).tables[0];
  assert.equal(nextMonth(full), 12);
  const partial = { ...t, rows: t.rows.map((r) => (r[2] === 3 && r[1] === 'Rent' ? [...r.slice(0, 5), null] : r)) };
  assert.equal(nextMonth(partial), 3);
});
test('lines of a month and applying actuals', () => {
  const t = buildBudgetTables('en').tables[0];
  const l = linesOfMonth(t, 10);
  assert.equal(l.length, 6);
  assert.ok(l.every((x) => x.actual === null));
  const r = applyActuals(t, { [l[0].rowIndex]: 105, [l[1].rowIndex]: 0, [l[2].rowIndex]: Number.NaN });
  assert.equal(r.changed, 2);
  assert.equal(r.rows[l[1].rowIndex][5], 0); // zero is kept as a real value
  assert.equal(r.rows[l[2].rowIndex][5], null);
  assert.equal(t.rows[l[0].rowIndex][5], null); // original untouched
  assert.equal(applyActuals({ ...t, rows: r.rows }, { [l[0].rowIndex]: 105 }).changed, 0);
});
