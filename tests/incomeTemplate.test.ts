import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Engine } from '../src/core/engine';
import { buildBudgetTables, budgetQueries } from '../scripts/samples/budgetSample';
import { createNodeDriver } from './nodeDriver';
import { findBudgetTables } from '../src/core/budgetActual';
import type { Cell } from '../src/core/types';

const KEYS = ['qLine', 'qCategory', 'qMonth', 'qTotal', 'no', 'stNone', 'stGreen', 'stYellow', 'stRed', 'yearBudget', 'budgetTd', 'actualTd', 'variance', 'used', 'forecast', 'forecastVar', 'status', 'cumBudget', 'cumActual'];
const tr = Object.fromEntries(KEYS.map((k) => [k, `T_${k}`]));
const num = (v: Cell) => v as number;
const r1 = (x: number) => Math.round(x * 10) / 10;
const r2 = (x: number) => Math.round(x * 100) / 100;

for (const lang of ['en', 'fa'] as const) {
  test(`income queries: variance is actual − target, below target is bad (${lang})`, async () => {
    const { tables, names } = buildBudgetTables(lang, 9, 'income');
    assert.equal(findBudgetTables(tables).length, 1); // the monthly-actuals window works on it too
    const rows = tables[0].rows.map((r) => ({ line: String(r[1]), b: num(r[4]), a: r[5] === null ? null : num(r[5]) }));
    const q = Object.fromEntries(budgetQueries(names, tr, 'income').map((d) => [d.key, d.sql]));
    const res = await new Engine(() => createNodeDriver()).run(q.qLine, tables, 1);
    const c = (n: string) => res.columns.indexOf(`T_${n}`);
    const lines = [...new Set(rows.map((r) => r.line))];
    assert.equal(res.rows.length, lines.length);
    res.rows.forEach((row, i) => {
      const g = rows.filter((r) => r.line === lines[i]);
      const rep = g.filter((r) => r.a !== null);
      const bt = rep.reduce((x, r) => x + r.b, 0), at = rep.reduce((x, r) => x + (r.a as number), 0);
      const rb = g.filter((r) => r.a === null).reduce((x, r) => x + r.b, 0), yb = g.reduce((x, r) => x + r.b, 0);
      assert.equal(num(row[c('variance')]), r2(at - bt));
      assert.equal(num(row[c('used')]), r1((100 * at) / bt));
      assert.equal(num(row[c('forecastVar')]), r2(at + rb - yb));
      const st = at < bt * 0.9 ? 'stRed' : at < bt ? 'stYellow' : 'stGreen';
      assert.equal(row[c('status')], `T_${st}`, lines[i]);
    });
    // the sample shows all three statuses
    const seen = new Set(res.rows.map((r) => r[c('status')]));
    assert.ok(seen.has('T_stGreen') && seen.has('T_stYellow') && seen.has('T_stRed'));
    const tot = await new Engine(() => createNodeDriver()).run(q.qTotal, tables, 1);
    const bt = rows.filter((r) => r.a !== null).reduce((x, r) => x + r.b, 0), at = rows.reduce((x, r) => x + (r.a ?? 0), 0);
    assert.equal(num(tot.rows[0][tot.columns.indexOf('T_variance')]), r2(at - bt));
  });
}
test('expense variant is unchanged (budget − actual)', async () => {
  const { tables, names } = buildBudgetTables('en');
  const q = budgetQueries(names, tr).find((d) => d.key === 'qTotal')!;
  const r = await new Engine(() => createNodeDriver()).run(q.sql, tables, 1);
  const rep = tables[0].rows.filter((x) => x[5] !== null);
  const v = rep.reduce((a, x) => a + num(x[4]), 0) - rep.reduce((a, x) => a + num(x[5]), 0);
  assert.equal(num(r.rows[0][r.columns.indexOf('T_variance')]), r2(v));
});
