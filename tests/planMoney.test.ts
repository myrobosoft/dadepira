import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addPlanMoney, hasMoney, monthlyBudgets } from '../src/core/planMoney';
import { addPlanItem, findPlanTables } from '../src/core/planItem';
import { applyGrid, buildGrid } from '../src/core/planGrid';
import { recordMonth, parseResult } from '../src/core/planMonth';
import { monthlyFigures, monthlyReportHtml } from '../src/core/monthlyReport';
import { findBudgetTables } from '../src/core/budgetActual';
import { findProjectTables } from '../src/core/projectTasks';
import { findRiskTables } from '../src/core/riskRegister';
import { findOkrTables } from '../src/core/okr';
import type { Cell, Table } from '../src/core/types';

const items: Table = { name: 'items', columns: [{ name: 'item', type: 'text' }, { name: 'unit', type: 'text' }, { name: 'weight', type: 'real' }, { name: 'budget', type: 'real' }], rows: [['A', 'hours', 1, 100], ['B', 'count', 1, null]] };
const old: Table = {
  name: 'plan',
  columns: [{ name: 'item', type: 'text' }, { name: 'mno', type: 'integer' }, { name: 'month', type: 'text' }, { name: 'plan', type: 'real' }, { name: 'actual', type: 'real' }],
  rows: [['A', 1, 'm1', 1, 1], ['A', 2, 'm2', 1, null], ['A', 3, 'm3', 1, null], ['B', 1, 'm1', 5, 5]],
};
const names = { weight: 'w', budget: 'budget', cost: 'cost' };

test('yearly budget is spread like the plan and adds up exactly; no budget is zero', () => {
  assert.deepEqual(monthlyBudgets(100, [1, 1, 1]), [33, 34, 33]);
  assert.deepEqual(monthlyBudgets(10.5, [1, 0]), [10.5, 0]);
  assert.deepEqual(monthlyBudgets(10, [0, 0]), [5, 5]);
  assert.deepEqual(monthlyBudgets(0, [3, 1]), [0, 0]);
});

test('adding money columns keeps the rows and is detected only as a plan table', () => {
  const p = addPlanMoney(old, [items], names);
  assert.ok(hasMoney(p) && !hasMoney(old));
  assert.deepEqual(p.columns.map((c) => c.name), ['item', 'mno', 'month', 'plan', 'actual', 'w', 'budget', 'cost']);
  assert.deepEqual(p.rows[0], ['A', 1, 'm1', 1, 1, 1, 33, null]);
  assert.deepEqual(p.rows.map((r) => r[6]), [33, 34, 33, 0]);
  assert.deepEqual(findPlanTables([items, p]).plan.map((t) => t.name), ['plan']);
  assert.deepEqual([findPlanTables([p]).items.length, findBudgetTables([p]).length, findProjectTables([p]).tasks.length, findRiskTables([p]).length, findOkrTables([p]).krs.length], [0, 0, 0, 0, 0]);
  assert.equal(addPlanMoney(p, [items], names), p, 'already there');
});

test('grid, monthly entry and new items fill the money columns', () => {
  const p = addPlanMoney(old, [items], names);
  assert.deepEqual(buildGrid(p).cell('A', 1), { rows: [0], plan: 1, actual: 1, budget: 33, cost: null });
  const g = applyGrid(p, [{ item: 'A', month: 1, field: 'cost', value: 40 }, { item: 'B', month: 2, field: 'budget', value: 7 }]);
  assert.equal(g.rows[0][7], 40);
  assert.deepEqual(g.rows.at(-1), ['B', 2, 'm2', null, null, 1, 7, null]);
  assert.equal(applyGrid(old, [{ item: 'A', month: 1, field: 'cost', value: 1 }]).changed, 0);
  const r = recordMonth(p, {}, {}, { 0: 12 });
  assert.deepEqual([r.changed, r.rows[0][7]], [1, 12]);
  const added = addPlanItem(items, p, { name: 'C', unit: 'u', weight: 1, target: 24, season: null, whole: true, budget: 120 });
  assert.ok('plan' in added);
  const mine = added.plan.rows.slice(-12);
  assert.ok(mine.every((x) => x.length === 8 && x[6] === 10 && x[7] === null));
});

test('grouped thousands are not read as decimals', () => {
  assert.equal(parseResult('1,500'), 1500);
  assert.equal(parseResult('۲٬۰۰۰٬۰۰۰'), 2000000);
  assert.equal(parseResult('3,5'), 3.5);
});

const money = (rows: Cell[][]): Table => ({ ...addPlanMoney(old, [items], names), rows });
const spend = [money([
  ['A', 1, 'm1', 10, 5, 1, 100, 120], ['A', 2, 'm2', 10, 10, 1, 100, null],
  ['B', 1, 'm1', 10, 10, 1, 0, 8], ['B', 2, 'm2', 10, 10, 1, 0, 0],
]), items];

test('report figures: cost is compared with the budget of the months that have a cost', () => {
  const [a, b] = monthlyFigures(spend, 2).plans[0].items;
  assert.deepEqual(a.money, { budget: 100, cost: null, cumBudget: 100, cumCost: 120, pct: 120 });
  assert.deepEqual(b.money, { budget: 0, cost: 0, cumBudget: 0, cumCost: 8, pct: null });
  assert.equal(monthlyFigures([old, items], 1).plans[0].items[0].money, null);
});

test('report html: money table with work progress beside spending, over-budget items in words and in the causes table', () => {
  const html = monthlyReportHtml(spend, 2, 'fa', 'x');
  assert.match(html, /مبلغ/);
  assert.match(html, /هزینه بیشتر از بودجه: A/);
  assert.match(html, /هزینه بدون بودجه: B/);
  assert.match(html.slice(html.indexOf('data-part="causes"')), /<td>A<\/td>[\s\S]*<td>B<\/td>/);
  assert.doesNotMatch(html, /undefined|NaN|Infinity/);
  assert.doesNotMatch(monthlyReportHtml([old, items], 1, 'fa', 'x'), /مبلغ/);
});

test('report tables: forecast and actual side by side, each with quantity and amount', () => {
  const html = monthlyReportHtml(spend, 1, 'fa', 'x');
  assert.match(html, /<th colspan="2">پیش‌بینی<\/th><th colspan="2">عملکرد<\/th><th colspan="2">درصد تحقق<\/th>/);
  // item A, month 1: forecast 10 / 100, actual 5 / 120
  assert.match(html, /<td>A<\/td><td>hours<\/td><td>۱۰<\/td><td>۱۰۰<\/td><td>۵<\/td><td>۱۲۰<\/td><td>۵۰٪<\/td><td>۱۲۰٪<\/td>/);
  // only money can be added up over different units
  assert.match(html, /<b>جمع<\/b><\/td><td><\/td><td>—<\/td><td>۱۰۰<\/td><td>—<\/td><td>۱۲۸<\/td>/);
  const plain = monthlyReportHtml([old, items], 1, 'fa', 'x');
  assert.match(plain, /<th>پیش‌بینی<\/th><th>عملکرد<\/th><th>درصد تحقق<\/th>/);
  assert.doesNotMatch(plain, /مبلغ/);
});
