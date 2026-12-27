import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Engine } from '../src/core/engine';
import { buildPlanTables, planQueries } from '../scripts/samples/planSample';
import { createNodeDriver } from './nodeDriver';
import type { Cell } from '../src/core/types';

const TR_KEYS = ['qMatrixActual', 'qMatrixPlan', 'status', 'stGreen', 'stYellow', 'stRed', 'stNone', 'actual', 'plan', 'qMonth', 'qItem', 'qTotalMonth', 'qTotalYear', 'qUnit', 'qMoney', 'yearBudget', 'budgetToDate', 'costToDate', 'pctBudget', 'pctMonth', 'pctCum', 'yearPlan', 'doneToDate', 'planToDate', 'pctYear', 'pctTrack', 'simpleMonth', 'weightedMonth', 'simpleCum', 'weightedCum', 'simpleYear', 'weightedYear', 'simpleTrack', 'weightedTrack'];
const tr = Object.fromEntries(TR_KEYS.map((k) => [k, `T_${k}`]));
const num = (v: Cell) => (v as number);
const r1 = (x: number) => Math.round(x * 10) / 10;

for (const lang of ['en', 'fa'] as const) {
  test(`plan-vs-actual queries match an independent calculation (${lang})`, async () => {
    const { items, plan, settings, names } = buildPlanTables(lang);
    const eng = new Engine(() => createNodeDriver());
    const q = Object.fromEntries(planQueries(names, tr).map((d) => [d.key, d.sql]));
    const run = (k: string) => eng.run(q[k], [items, plan, settings], 1);
    // independent model
    const w = new Map(items.rows.map((r) => [String(r[0]), num(r[2])]));
    const names1 = items.rows.map((r) => String(r[0]));
    const rows = plan.rows.map((r) => ({ it: String(r[0]), mn: num(r[1]), pl: num(r[3]), ac: r[4] === null ? null : num(r[4]), rw: num(r[5]) }));
    const py = new Map<string, number>(), pt = new Map<string, number>();
    for (const it of names1) {
      const rs = rows.filter((x) => x.it === it);
      // every record counts with its own weight (rw): half-weight months count half in both the result and the plan
      const yp = rs.reduce((a, x) => a + x.pl * x.rw, 0), done = rs.filter((x) => x.ac !== null);
      py.set(it, (100 * done.reduce((a, x) => a + (x.ac as number) * x.rw, 0)) / yp);
      pt.set(it, (100 * done.reduce((a, x) => a + (x.ac as number) * x.rw, 0)) / done.reduce((a, x) => a + x.pl * x.rw, 0));
    }
    const sw = names1.reduce((a, it) => a + w.get(it)!, 0);

    const item = await run('qItem');
    assert.equal(item.rows.length, names1.length);
    item.rows.forEach((r) => { assert.equal(num(r[6]), r1(py.get(String(r[0]))!)); assert.equal(num(r[7]), r1(pt.get(String(r[0]))!)); });

    item.rows.forEach((r) => {
      const t = pt.get(String(r[0]))!;
      const st = String(r[8]);
      assert.equal(st, t >= 95 ? 'T_stGreen' : t >= 80 ? 'T_stYellow' : 'T_stRed', `${r[0]} ${t}`);
    });
    const year = (await run('qTotalYear')).rows[0];
    assert.equal(num(year[0]), r1(names1.reduce((a, it) => a + py.get(it)!, 0) / names1.length));
    assert.equal(num(year[1]), r1(names1.reduce((a, it) => a + w.get(it)! * py.get(it)!, 0) / sw));
    assert.equal(num(year[2]), r1(names1.reduce((a, it) => a + pt.get(it)!, 0) / names1.length));
    assert.equal(num(year[3]), r1(names1.reduce((a, it) => a + w.get(it)! * pt.get(it)!, 0) / sw));

    const tm = (await run('qTotalMonth')).rows;
    assert.equal(tm.length, 12);
    // month 3, cumulative: each item's actual to month 3 over plan to month 3
    const cum = names1.map((it) => { const rs = rows.filter((x) => x.it === it && x.mn <= 3 && x.ac !== null); return rs.reduce((a, x) => a + (x.ac as number) * x.rw, 0) / rows.filter((x) => x.it === it && x.mn <= 3).reduce((a, x) => a + x.pl * x.rw, 0) * 100; });
    assert.equal(num(tm[2][3]), r1(cum.reduce((a, b) => a + b, 0) / cum.length));
    assert.equal(num(tm[2][4]), r1(names1.reduce((a, it, i) => a + w.get(it)! * cum[i], 0) / sw));
    // months that have no actuals yet are empty, not zero
    assert.equal(tm[11][1], null); assert.equal(tm[11][4], null);

    const m = (await run('qMonth')).rows;
    assert.equal(m.length, 60);
    const unreported = m.filter((r) => r[3] === null);
    assert.ok(unreported.length > 0 && unreported.every((r) => r[5] === null && r[6] === null));
    assert.ok(m.every((r) => typeof r[4] === 'number'), 'record weight column is shown');

    const ma = await run('qMatrixActual');
    assert.equal(ma.columns.length, 13); assert.equal(ma.rows.length, 5);
    const first = rows.filter((x) => x.it === names1[0]);
    assert.deepEqual(ma.rows[0].slice(1), first.map((x) => x.ac));
    assert.deepEqual((await run('qMatrixPlan')).rows[0].slice(1), first.map((x) => x.pl));
    const money = (await run('qMoney')).rows;
    money.forEach((r) => {
      const own = plan.rows.filter((x) => x[0] === r[0]);
      const spent = own.filter((x) => x[7] !== null);
      const sum = (xs: Cell[][], c: number) => xs.reduce((a, x) => a + num(x[c]), 0);
      assert.equal(num(r[2]), num(items.rows.find((x) => x[0] === r[0])![3]), 'monthly budgets add up to the yearly budget');
      assert.equal(num(r[3]), sum(spent, 6)); assert.equal(num(r[4]), sum(spent, 7));
      assert.equal(num(r[5]), r1((100 * sum(spent, 7)) / sum(spent, 6)));
    });
    const unit = (await run('qUnit')).rows;
    assert.equal(unit.length, 4); // count, amount, hours, person-hours
    // yearly plans add up to the targets (120, 200, 400, 500, 24)
    const tot = new Map<string, number>();
    rows.forEach((x) => tot.set(x.it, (tot.get(x.it) ?? 0) + x.pl));
    assert.deepEqual(names1.map((n) => Math.round(tot.get(n)!)), [120, 200, 400, 500, 24]);
  });
}

test('a zero result counts as reported or not, by the setting', async () => {
  const { items, plan, settings, names } = buildPlanTables('en');
  // item 1, month 2 reported as exactly 0
  const rows = plan.rows.map((r) => (r[0] === items.rows[0][0] && r[1] === 2 ? [r[0], r[1], r[2], r[3], 0, r[5]] : r));
  const plan0 = { ...plan, rows };
  const q = Object.fromEntries(planQueries(names, tr).map((d) => [d.key, d.sql]));
  const mk = (v: number) => ({ ...settings, rows: [[settings.rows[0][0], v]] });
  const run = async (v: number, k: string) => new Engine(() => createNodeDriver()).run(q[k], [items, plan0, mk(v)], 1);
  const itemRows = rows.filter((r) => r[0] === items.rows[0][0]);
  const doneAll = itemRows.filter((r) => r[4] !== null);
  const sumPl = (xs: Cell[][]) => xs.reduce((a, r) => a + num(r[3]), 0);
  const sumAc = (xs: Cell[][]) => xs.reduce((a, r) => a + num(r[4]), 0);
  // counts: month 2 is reported with 0
  const on = (await run(1, 'qItem')).rows[0];
  assert.equal(num(on[5]), sumPl(doneAll));
  assert.equal(num(on[7]), r1((100 * sumAc(doneAll)) / sumPl(doneAll)));
  const m = (await run(1, 'qMonth')).rows.find((r) => String(r[1]).startsWith('02') && r[0] === items.rows[0][0])!;
  assert.equal(num(m[5]), 0);
  // does not count: month 2 is treated as not reported
  const kept = doneAll.filter((r) => r[1] !== 2);
  const off = (await run(0, 'qItem')).rows[0];
  assert.equal(num(off[5]), sumPl(kept));
  assert.equal(num(off[7]), r1((100 * sumAc(kept)) / sumPl(kept)));
  const m0 = (await run(0, 'qMonth')).rows.find((r) => String(r[1]).startsWith('02') && r[0] === items.rows[0][0])!;
  assert.equal(m0[5], null); assert.equal(m0[6], null);
  // year progress still divides by the whole plan and does not change
  assert.equal(on[6], off[6]);
});
