import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Engine } from '../src/core/engine';
import { buildOkrTables, okrQueries } from '../scripts/samples/okrSample';
import { createNodeDriver } from './nodeDriver';
import type { Cell, Table } from '../src/core/types';

const KEYS = ['qKr', 'qObjective', 'qTotal', 'qTrend', 'stNone', 'stGreen', 'stYellow', 'stRed', 'current', 'progress', 'status', 'krCount', 'simple', 'weighted', 'totalSimple', 'totalWeighted'];
const tr = Object.fromEntries(KEYS.map((k) => [k, `T_${k}`]));
const num = (v: Cell) => v as number;
const r1 = (x: number) => Math.round(x * 10) / 10;

function model(tables: Table[], cap: boolean, upTo = Infinity) {
  const [obj, krs, chk] = tables;
  const prog = krs.rows.map((k) => {
    const cs = chk.rows.filter((c) => c[0] === k[1] && num(c[1]) <= upTo).sort((a, b) => num(a[1]) - num(b[1]));
    const cu = cs.length ? num(cs[cs.length - 1][3]) : num(k[3]);
    let p = (100 * (cu - num(k[3]))) / (num(k[4]) - num(k[3]));
    if (cap) p = Math.min(100, Math.max(0, p));
    return { ob: String(k[0]), kr: String(k[1]), w: num(k[5]), p };
  });
  const per = obj.rows.map((o) => {
    const ks = prog.filter((x) => x.ob === o[0]);
    return { ob: String(o[0]), avg: ks.reduce((a, x) => a + x.p, 0) / ks.length };
  });
  return { prog, per, simple: per.reduce((a, x) => a + x.avg, 0) / per.length, weighted: prog.reduce((a, x) => a + x.w * x.p, 0) / prog.reduce((a, x) => a + x.w, 0) };
}

for (const lang of ['en', 'fa'] as const) {
  for (const cap of [true, false]) {
    test(`OKR queries match an independent calculation (${lang}, cap=${cap})`, async () => {
      const { tables, names } = buildOkrTables(lang);
      tables[3].rows[0][1] = cap ? 1 : 0;
      const eng = new Engine(() => createNodeDriver());
      const q = Object.fromEntries(okrQueries(names, tr).map((d) => [d.key, d.sql]));
      const run = (k: string) => eng.run(q[k], tables, 1);
      const m = model(tables, cap);

      const kr = await run('qKr');
      assert.equal(kr.rows.length, 9);
      const pi = kr.columns.indexOf('T_progress');
      kr.rows.forEach((row, i) => assert.equal(num(row[pi]), r1(m.prog[i].p), `kr ${i}`));

      const ob = await run('qObjective');
      const wi = ob.columns.indexOf('T_weighted'), si = ob.columns.indexOf('T_simple');
      ob.rows.forEach((row, i) => {
        const ks = m.prog.filter((x) => x.ob === m.per[i].ob);
        assert.equal(num(row[si]), r1(m.per[i].avg));
        assert.equal(num(row[wi]), r1(ks.reduce((a, x) => a + x.w * x.p, 0) / ks.reduce((a, x) => a + x.w, 0)));
      });

      const tot = await run('qTotal');
      assert.equal(num(tot.rows[0][0]), r1(m.simple));
      assert.equal(num(tot.rows[0][1]), r1(m.weighted));

      const tr2 = await run('qTrend');
      assert.equal(tr2.rows.length, 8);
      tr2.rows.forEach((row, i) => {
        const mm = model(tables, cap, i + 1);
        assert.equal(num(row[1]), r1(mm.simple), `trend simple ${i}`);
        assert.equal(num(row[2]), r1(mm.weighted), `trend weighted ${i}`);
      });
      // last trend point equals overall
      assert.equal(num(tr2.rows[7][1]), num(tot.rows[0][0]));
    });
  }
}

test('decreasing target (lower is better) gives positive progress; cap limits beyond-target', async () => {
  const { tables, names } = buildOkrTables('en');
  const kr = tables[1];
  const i = kr.rows.findIndex((r) => r[1] === 'Open critical bugs');
  assert.ok(num(kr.rows[i][4]) < num(kr.rows[i][3]));
  const eng = new Engine(() => createNodeDriver());
  const q = Object.fromEntries(okrQueries(names, tr).map((d) => [d.key, d.sql]));
  // push one result beyond target
  tables[2].rows.push(['Win rate', 99, 'x', 80, null]);
  const capped = await eng.run(q.qKr, tables, 1);
  const pi = capped.columns.indexOf('T_progress');
  const w = capped.rows.find((r) => r[1] === 'Win rate')!;
  assert.equal(w[pi], 100);
  assert.ok(num(capped.rows[i][pi]) > 0);
  tables[3].rows[0][1] = 0;
  const free = await new Engine(() => createNodeDriver()).run(q.qKr, tables, 1);
  assert.ok(num(free.rows.find((r) => r[1] === 'Win rate')![pi]) > 100);
});

test('key result without check-ins starts at 0% and equal start/target is "no target"', async () => {
  const { tables, names } = buildOkrTables('en');
  tables[2].rows = tables[2].rows.filter((r) => r[0] !== 'Uptime');
  tables[1].rows.push(['Grow revenue', 'Flat one', 'x', 5, 5, 1, 'Ali']);
  const eng = new Engine(() => createNodeDriver());
  const q = Object.fromEntries(okrQueries(names, tr).map((d) => [d.key, d.sql]));
  const r = await eng.run(q.qKr, tables, 1);
  const pi = r.columns.indexOf('T_progress'), si = r.columns.indexOf('T_status');
  assert.equal(r.rows.find((x) => x[1] === 'Uptime')![pi], 0);
  assert.equal(r.rows.find((x) => x[1] === 'Flat one')![pi], null);
  assert.equal(r.rows.find((x) => x[1] === 'Flat one')![si], 'T_stNone');
});
