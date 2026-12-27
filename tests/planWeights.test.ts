import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Engine } from '../src/core/engine';
import { buildPlanTables, planQueries } from '../scripts/samples/planSample';
import { addPlanItem } from '../src/core/planItem';
import { createNodeDriver } from './nodeDriver';
import type { Cell } from '../src/core/types';

const KEYS = ['qMatrixActual', 'qMatrixPlan', 'status', 'stGreen', 'stYellow', 'stRed', 'stNone', 'actual', 'plan', 'qMonth', 'qItem', 'qTotalMonth', 'qTotalYear', 'qUnit', 'qMoney', 'yearBudget', 'budgetToDate', 'costToDate', 'pctBudget', 'pctMonth', 'pctCum', 'yearPlan', 'doneToDate', 'planToDate', 'pctYear', 'pctTrack', 'simpleMonth', 'weightedMonth', 'simpleCum', 'weightedCum', 'simpleYear', 'weightedYear', 'simpleTrack', 'weightedTrack'];
const tr = Object.fromEntries(KEYS.map((k) => [k, `T_${k}`]));
const num = (v: Cell) => v as number;
const r1 = (x: number) => Math.round(x * 10) / 10;

test('record weight 0 leaves a record out; 1 equals no weight; 0.5 counts half', async () => {
  const { items, plan, settings, names } = buildPlanTables('en');
  const q = Object.fromEntries(planQueries(names, tr).map((d) => [d.key, d.sql]));
  const run = (p: typeof plan, k: string) => new Engine(() => createNodeDriver()).run(q[k], [items, p, settings], 1);
  const first = String(items.rows[0][0]);
  const setW = (f: (r: Cell[]) => number) => ({ ...plan, rows: plan.rows.map((r) => (r[0] === first ? [...r.slice(0, 5), f(r), ...r.slice(6)] : r)) });
  const itemRow = async (p: typeof plan) => (await run(p, 'qItem')).rows[0];
  const base = await itemRow(setW(() => 1));
  // all weights equal (any value) give the same percentages as weight 1
  const two = await itemRow(setW(() => 2));
  assert.equal(two[6], base[6]); assert.equal(two[7], base[7]);
  // weight 0 on month 2: that month's plan and result are out of the percentages
  const rs = plan.rows.filter((r) => r[0] === first);
  const out = await itemRow(setW((r) => (r[1] === 2 ? 0 : 1)));
  const kept = rs.filter((r) => r[1] !== 2), keptDone = kept.filter((r) => r[4] !== null);
  assert.equal(num(out[6]), r1((100 * keptDone.reduce((a, r) => a + num(r[4]), 0)) / kept.reduce((a, r) => a + num(r[3]), 0)));
  assert.equal(num(out[7]), r1((100 * keptDone.reduce((a, r) => a + num(r[4]), 0)) / keptDone.reduce((a, r) => a + num(r[3]), 0)));
  // raw sums are not weighted (plan of the year, done to date)
  assert.equal(out[3], base[3]); assert.equal(out[4], base[4]);
  // half weight on month 3 counts that month half in both result and plan
  const half = await itemRow(setW((r) => (r[1] === 3 ? 0.5 : 1)));
  const wt = (r: Cell[]) => (r[1] === 3 ? 0.5 : 1);
  const done = rs.filter((r) => r[4] !== null);
  assert.equal(num(half[7]), r1((100 * done.reduce((a, r) => a + num(r[4]) * wt(r), 0)) / done.reduce((a, r) => a + num(r[3]) * wt(r), 0)));
  // all months of an item weighted 0 → no percentage (empty, not an error), and it does not break the totals
  const zero = setW(() => 0);
  const z = await itemRow(zero);
  assert.equal(z[6], null); assert.equal(z[7], null);
  const year = (await run(zero, 'qTotalYear')).rows[0];
  assert.ok(year.every((v) => typeof v === 'number'));
  // an empty weight cell counts as 1
  const empty = await itemRow(setW(() => 1));
  const noW = await itemRow({ ...plan, rows: plan.rows.map((r) => (r[0] === first ? [...r.slice(0, 5), null, ...r.slice(6)] : r)) });
  assert.deepEqual(noW, empty);
});

test('a new plan item gets weight 1 on its twelve records', () => {
  const { items, plan } = buildPlanTables('en');
  const r = addPlanItem(items, plan, { name: 'New', unit: 'u', weight: 1, target: 120, season: null, whole: true });
  assert.ok('plan' in r);
  if ('plan' in r) { const mine = r.plan.rows.filter((x) => x[0] === 'New'); assert.equal(mine.length, 12); assert.ok(mine.every((x) => x.length === 8 && x[5] === 1 && x[6] === 0 && x[7] === null)); }
});
