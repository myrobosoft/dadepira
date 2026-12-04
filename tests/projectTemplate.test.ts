import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Engine } from '../src/core/engine';
import { buildProjectTables, projectQueries } from '../scripts/samples/projectSample';
import { createNodeDriver } from './nodeDriver';
import type { Cell, Table } from '../src/core/types';

const KEYS = ['qGantt', 'startDay', 'endDay', 'todayDay', 'qTask', 'qPhase', 'qOwner', 'qTotal', 'fDone', 'fBlocked', 'fOverdue', 'fWaiting', 'fBehind', 'fOn', 'planned', 'actualPct', 'variance', 'flag', 'tasks', 'open', 'remaining', 'overdue', 'done', 'blockedN'];
const tr = Object.fromEntries(KEYS.map((k) => [k, `T_${k}`]));
const num = (v: Cell) => v as number;
const r1 = (x: number) => Math.round(x * 10) / 10;
const day = (s: string) => Date.parse(s + 'T00:00:00Z') / 86400000;

function model(tables: Table[]) {
  const asof = day(String(tables[1].rows[0][1]));
  return tables[0].rows.map((r) => {
    const st = day(String(r[3])), du = day(String(r[4]));
    const pr = Math.min(100, Math.max(0, r[5] === null ? 0 : num(r[5])));
    const pl = asof <= st ? 0 : asof >= du ? 100 : (100 * (asof - st)) / (du - st);
    const flag = pr >= 100 ? 'fDone' : r[7] === 1 ? 'fBlocked' : asof > du ? 'fOverdue' : pr === 0 && asof < st ? 'fWaiting' : pr < pl - 15 ? 'fBehind' : 'fOn';
    return { tk: String(r[0]), ph: String(r[1]), ow: String(r[2]), pr, pl, ef: num(r[6]), bl: num(r[7]), du, flag };
  });
}
const wavg = (xs: { ef: number }[], f: (x: any) => number) => xs.reduce((a, x) => a + x.ef * f(x), 0) / xs.reduce((a, x) => a + x.ef, 0);

for (const lang of ['en', 'fa'] as const) {
  test(`project queries match an independent calculation (${lang})`, async () => {
    const { tables, names } = buildProjectTables(lang);
    tables[0].rows.push(['Extra', tables[0].rows[0][1], tables[0].rows[0][2], '2026-11-19', '2026-11-19', null, 5, 0]); // no progress typed, same-day window
    const q = Object.fromEntries(projectQueries(names, tr).map((d) => [d.key, d.sql]));
    const run = (k: string) => new Engine(() => createNodeDriver()).run(q[k], tables, 1);
    const m = model(tables);

    const t = await run('qTask');
    const ci = (c: string) => t.columns.indexOf(c);
    assert.equal(t.rows.length, m.length);
    t.rows.forEach((row, i) => {
      assert.equal(num(row[ci('Progress %')] ?? row[5]), r1(m[i].pr), `pr ${i}`);
      assert.equal(num(row[ci('T_planned')]), r1(m[i].pl), `pl ${i}`);
      assert.equal(row[ci('T_flag')], `T_${m[i].flag}`, `flag ${i} ${m[i].tk}`);
    });

    const tot = await run('qTotal');
    assert.equal(num(tot.rows[0][0]), r1(wavg(m, (x) => x.pr)));
    assert.equal(num(tot.rows[0][1]), r1(wavg(m, (x) => x.pl)));
    assert.equal(num(tot.rows[0][2]), m.filter((x) => x.pr >= 100).length);
    assert.equal(num(tot.rows[0][3]), m.filter((x) => x.pr < 100 && day('2026-11-20') > x.du).length);
    assert.equal(num(tot.rows[0][4]), m.filter((x) => x.pr < 100 && x.bl === 1).length);

    const ph = await run('qPhase');
    for (const row of ph.rows) {
      const g = m.filter((x) => x.ph === row[0]);
      assert.equal(num(row[1]), g.length);
      assert.equal(num(row[2]), r1(wavg(g, (x) => x.pr)));
      assert.equal(num(row[3]), r1(wavg(g, (x) => x.pl)));
    }
    const ow = await run('qOwner');
    for (const row of ow.rows) {
      const g = m.filter((x) => x.ow === row[0]);
      assert.equal(num(row[2]), g.filter((x) => x.pr < 100).length);
      assert.equal(num(row[3]), r1(g.reduce((a, x) => a + (x.ef * (100 - x.pr)) / 100, 0)));
    }
  });
}

test('moving the as-of date changes planned % and flags', async () => {
  const { tables, names } = buildProjectTables('en');
  tables[1].rows[0][1] = '2026-10-01';
  const q = Object.fromEntries(projectQueries(names, tr).map((d) => [d.key, d.sql]));
  const r = await new Engine(() => createNodeDriver()).run(q.qTask, tables, 1);
  const fi = r.columns.indexOf('T_flag');
  assert.ok(r.rows.every((x) => x[fi] === 'T_fDone' || x[fi] === 'T_fWaiting' || x[fi] === 'T_fOn' || x[fi] === 'T_fBehind' || x[fi] === 'T_fBlocked'));
  assert.ok(!r.rows.some((x) => x[fi] === 'T_fOverdue'));
});
