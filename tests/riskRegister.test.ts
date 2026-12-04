import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addRisk, applyRiskUpdates, findRiskTables, nextRiskId, riskRows, statusOptions } from '../src/core/riskRegister';
import { buildRiskTables } from '../scripts/samples/riskSample';

for (const lang of ['en', 'fa'] as const) {
  const { tables, names } = buildRiskTables(lang);
  const t = tables[0];
  test(`risk register: finds the table and lists risks (${lang})`, () => {
    assert.equal(findRiskTables(tables).length, 1);
    assert.equal(findRiskTables([{ name: 'x', columns: [{ name: 'a', type: 'text' }], rows: [] }]).length, 0);
    assert.equal(riskRows(t).length, t.rows.length);
    assert.deepEqual(statusOptions(t).sort(), [names.stOpen, names.stMit, names.stClosed].sort());
  });
  test(`risk register: updates validate 1–5 whole numbers and do not touch the original (${lang})`, () => {
    const before = JSON.stringify(t.rows);
    const r = applyRiskUpdates(t, { 0: { prob: 2, status: names.stClosed }, 1: { prob: t.rows[1][4] as number } });
    assert.ok('rows' in r);
    if ('rows' in r) { assert.equal(r.changed, 1); assert.equal(r.rows[0][4], 2); assert.equal(r.rows[0][8], names.stClosed); }
    assert.equal(JSON.stringify(t.rows), before);
    for (const bad of [0, 6, 2.5, NaN]) assert.deepEqual(applyRiskUpdates(t, { 0: { impact: bad } }), { error: 'range', rowIndex: 0 });
  });
  test(`risk register: new risk gets the next ID (${lang})`, () => {
    assert.equal(nextRiskId(t), `R${t.rows.length + 1}`);
    const n = { risk: ' New one ', category: 'c', owner: 'o', prob: 3, impact: 4, tProb: 2, tImpact: 2, status: names.stOpen, mitigation: '' };
    const r = addRisk(t, n);
    assert.ok('table' in r);
    if ('table' in r) { assert.equal(r.id, `R${t.rows.length + 1}`); assert.equal(r.table.rows.length, t.rows.length + 1); assert.equal(r.table.rows.at(-1)![1], 'New one'); }
    assert.deepEqual(addRisk(t, { ...n, risk: '  ' }), { error: 'name' });
    assert.deepEqual(addRisk(t, { ...n, impact: 7 }), { error: 'range' });
    assert.equal(nextRiskId({ ...t, rows: [] }), 'R1');
  });
}
