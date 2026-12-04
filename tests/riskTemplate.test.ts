import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Engine } from '../src/core/engine';
import { buildRiskTables, riskQueries } from '../scripts/samples/riskSample';
import { createNodeDriver } from './nodeDriver';
import type { Cell } from '../src/core/types';

const KEYS = ['qRisk', 'qTop', 'qMatrix', 'qLevel', 'qCategory', 'qOwner', 'qTotal', 'lvHigh', 'lvMed', 'lvLow', 'lvClosed', 'score', 'level', 'target', 'gap', 'openN', 'highN', 'medN', 'lowN', 'closedN', 'avgScore', 'maxScore', 'reduction', 'riskCount'];
const tr = Object.fromEntries(KEYS.map((k) => [k, `T_${k}`]));
const num = (v: Cell) => v as number;

for (const lang of ['en', 'fa'] as const) {
  test(`risk queries match an independent calculation (${lang})`, async () => {
    const { tables, names } = buildRiskTables(lang);
    const rows = tables[0].rows.map((r) => ({ id: String(r[0]), cat: String(r[2]), own: String(r[3]), p: num(r[4]), i: num(r[5]), tp: num(r[6]), ti: num(r[7]), open: r[8] !== names.stClosed }));
    const q = Object.fromEntries(riskQueries(names, tr).map((d) => [d.key, d.sql]));
    const run = (k: string) => new Engine(() => createNodeDriver()).run(q[k], tables, 1);

    const risk = await run('qRisk');
    const c = (n: string) => risk.columns.indexOf(`T_${n}`);
    assert.equal(risk.rows.length, rows.length);
    for (const row of risk.rows) {
      const r = rows.find((x) => x.id === row[0])!;
      const s = r.p * r.i;
      assert.equal(num(row[c('score')]), s);
      assert.equal(num(row[c('gap')]), s - r.tp * r.ti);
      const lv = !r.open ? 'lvClosed' : s >= 15 ? 'lvHigh' : s >= 8 ? 'lvMed' : 'lvLow';
      assert.equal(row[c('level')], `T_${lv}`, r.id);
    }
    // open risks first, highest score first
    const open = risk.rows.map((r) => rows.find((x) => x.id === r[0])!.open);
    assert.deepEqual(open, [...open].sort((a, b) => Number(b) - Number(a)));
    const seen = new Set(risk.rows.map((r) => r[c('level')]));
    assert.equal(seen.size, 4); // all four levels appear in the sample

    const o = rows.filter((r) => r.open);
    const tot = await run('qTotal');
    const t = (n: string) => num(tot.rows[0][tot.columns.indexOf(`T_${n}`)]);
    assert.equal(t('openN'), o.length);
    assert.equal(t('highN'), o.filter((r) => r.p * r.i >= 15).length);
    assert.equal(t('medN'), o.filter((r) => r.p * r.i >= 8 && r.p * r.i < 15).length);
    assert.equal(t('lowN'), o.filter((r) => r.p * r.i < 8).length);
    assert.equal(t('closedN'), rows.length - o.length);
    const sum = o.reduce((x, r) => x + r.p * r.i, 0), tg = o.reduce((x, r) => x + r.tp * r.ti, 0);
    assert.equal(t('score'), sum);
    assert.equal(t('avgScore'), Math.round((sum / o.length) * 10) / 10);
    assert.equal(t('reduction'), Math.round(((100 * (sum - tg)) / sum) * 10) / 10);

    const top = await run('qTop');
    assert.ok(top.rows.length <= 8);
    assert.deepEqual(top.rows.map((r) => num(r[1])), top.rows.map((r) => num(r[1])).sort((a, b) => b - a));

    const m = await run('qMatrix');
    assert.equal(m.rows.length, 25);
    assert.equal(m.rows.reduce((x, r) => x + (r[2] === null ? 0 : num(r[2])), 0), o.length);
    m.rows.forEach((r) => assert.equal(r[2] === null ? 0 : num(r[2]), o.filter((x) => x.p === r[0] && x.i === r[1]).length));
    const lv = await run('qLevel');
    assert.equal(lv.rows.length, o.length);
    assert.ok(!lv.rows.some((r) => r[0] === 'T_lvClosed'));
    const cat = await run('qCategory');
    assert.equal(cat.rows.reduce((x, r) => x + num(r[1]), 0), o.length);
    const own = await run('qOwner');
    assert.equal(own.rows.reduce((x, r) => x + num(r[3]), 0), sum);
  });
}
