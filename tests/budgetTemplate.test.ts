import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Engine } from '../src/core/engine';
import { buildBudgetTables, budgetQueries } from '../scripts/samples/budgetSample';
import { createNodeDriver } from './nodeDriver';
import type { Cell } from '../src/core/types';

const KEYS = ['qLine', 'qCategory', 'qMonth', 'qTotal', 'no', 'stNone', 'stGreen', 'stYellow', 'stRed', 'yearBudget', 'budgetTd', 'actualTd', 'variance', 'used', 'forecast', 'forecastVar', 'status', 'cumBudget', 'cumActual'];
const tr = Object.fromEntries(KEYS.map((k) => [k, `T_${k}`]));
const num = (v: Cell) => v as number;
const r1 = (x: number) => Math.round(x * 10) / 10;
const r2 = (x: number) => Math.round(x * 100) / 100;

interface Row { cat: string; line: string; m: number; b: number; a: number | null }
function agg(rows: Row[]) {
  const yb = rows.reduce((x, r) => x + r.b, 0);
  const rep = rows.filter((r) => r.a !== null);
  const bt = rep.reduce((x, r) => x + r.b, 0), at = rep.reduce((x, r) => x + (r.a as number), 0);
  const rb = rows.filter((r) => r.a === null).reduce((x, r) => x + r.b, 0);
  const st = !rep.length || bt === 0 ? 'stNone' : at > bt * 1.1 ? 'stRed' : at > bt ? 'stYellow' : 'stGreen';
  return { n: rep.length, yb, bt, at, rb, st, used: bt ? (100 * at) / bt : null };
}

for (const lang of ['en', 'fa'] as const) {
  test(`budget queries match an independent calculation (${lang})`, async () => {
    const { tables, names } = buildBudgetTables(lang);
    // a line with no actual at all, and one with a zero actual (zero is a real result)
    tables[0].rows.push(['New', 'Empty line', 1, tables[0].rows[0][3], 10, null], ['New', 'Zero line', 1, tables[0].rows[0][3], 10, 0]);
    const rows: Row[] = tables[0].rows.map((r) => ({ cat: String(r[0]), line: String(r[1]), m: num(r[2]), b: num(r[4]), a: r[5] === null ? null : num(r[5]) }));
    const q = Object.fromEntries(budgetQueries(names, tr).map((d) => [d.key, d.sql]));
    const run = (k: string) => new Engine(() => createNodeDriver()).run(q[k], tables, 1);

    const check = (res: { columns: string[]; rows: Cell[][] }, g: Row[], row: Cell[]) => {
      const m = agg(g), c = (n: string) => res.columns.indexOf(`T_${n}`);
      assert.equal(num(row[c('yearBudget')]), r2(m.yb));
      // nothing reported yet: "to date" is empty (null), not zero
      if (m.n) { assert.equal(num(row[c('budgetTd')]), r2(m.bt)); assert.equal(num(row[c('actualTd')]), r2(m.at)); } else { assert.equal(row[c('budgetTd')], null); assert.equal(row[c('actualTd')], null); }
      assert.equal(num(row[c('forecast')]), r2(m.at + m.rb));
      assert.equal(num(row[c('forecastVar')]), r2(m.yb - m.at - m.rb));
      assert.equal(row[c('status')], `T_${m.st}`);
      if (m.used !== null) assert.equal(num(row[c('used')]), r1(m.used));
    };
    const line = await run('qLine');
    const keys = [...new Set(rows.map((r) => `${r.cat}|${r.line}`))];
    assert.equal(line.rows.length, keys.length);
    line.rows.forEach((row, i) => check(line, rows.filter((r) => `${r.cat}|${r.line}` === keys[i]), row));
    const empty = line.rows[line.rows.length - 2];
    assert.equal(empty[line.columns.indexOf('T_status')], 'T_stNone');
    assert.equal(line.rows[line.rows.length - 1][line.columns.indexOf('T_status')], 'T_stGreen'); // zero actual counts as reported

    const cat = await run('qCategory');
    const cats = [...new Set(rows.map((r) => r.cat))];
    cat.rows.forEach((row, i) => check(cat, rows.filter((r) => r.cat === cats[i]), row));

    const tot = await run('qTotal');
    check(tot, rows, tot.rows[0]);

    const mon = await run('qMonth');
    assert.equal(mon.rows.length, 12);
    let cb = 0, ca = 0;
    mon.rows.forEach((row, i) => {
      const g = rows.filter((r) => r.m === i + 1);
      cb += g.reduce((x, r) => x + r.b, 0);
      const has = g.some((r) => r.a !== null);
      ca += g.reduce((x, r) => x + (r.a ?? 0), 0);
      assert.equal(num(row[mon.columns.indexOf('T_cumBudget')]), r2(cb));
      const v = row[mon.columns.indexOf('T_cumActual')];
      if (has) assert.equal(num(v), r2(ca)); else assert.equal(v, null);
    });
  });
}
