import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Engine } from '../src/core/engine';
import { blankDecision, normalizeDecision, runMethod, setSqlDecisions, solveDecision } from '../src/core/mcdm';
import { createNodeDriver } from './nodeDriver';

const X = [[250, 16, 12], [200, 16, 8], [300, 32, 16], [275, 32, 8]];
const tables = [{ name: 'Pumps', columns: [{ name: 'name', type: 'text' as const }, { name: 'cost', type: 'real' as const }, { name: 'flow', type: 'real' as const }, { name: 'eff', type: 'real' as const }], rows: X.map((r, i) => ['P' + (i + 1), ...r]) }];
const eng = new Engine(() => createNodeDriver());

test('MCDM_SCORE / MCDM_RANK in SQL equal the library', async () => {
  const q = "SELECT name, MCDM_SCORE('topsis','Pumps','name','cost,flow,eff','cost,benefit,benefit','0.5,0.3,0.2',name) AS s, MCDM_RANK('topsis','pumps','NAME','cost,flow,eff','cost,benefit,benefit','0.5,0.3,0.2',name) AS r FROM Pumps ORDER BY r";
  const r = await eng.run(q, tables as never, 1);
  const ref = runMethod('topsis', X, [0.5, 0.3, 0.2], ['cost', 'benefit', 'benefit']);
  for (const row of r.rows) { const i = Number(String(row[0]).slice(1)) - 1; assert.ok(Math.abs((row[1] as number) - ref.score[i]) < 1e-9); assert.equal(row[2], ref.rank[i]); }
  assert.deepEqual(r.rows.map((x) => x[2]), [...r.rows.map((x) => x[2] as number)].sort((a, b) => a - b));
});

test('weights entropy / equal / one type for all; clear errors', async () => {
  const ok = await eng.run("SELECT MCDM_RANK('saw','Pumps','name','flow,eff','benefit','entropy',name) FROM Pumps", tables as never, 2);
  assert.equal(ok.rows.length, 4);
  await assert.rejects(eng.run("SELECT MCDM_RANK('nope','Pumps','name','flow,eff','benefit','',name) FROM Pumps", tables as never, 3), /unknown method/);
  await assert.rejects(eng.run("SELECT MCDM_RANK('saw','Nope','name','flow,eff','benefit','',name) FROM Pumps", tables as never, 4), /not found/);
  await assert.rejects(eng.run("SELECT MCDM_RANK('saw','Pumps','name','flow,eff','benefit','1,2,3',name) FROM Pumps", tables as never, 5), /weights/);
});

test('DECISION_RANK uses a saved decision', async () => {
  const d = blankDecision('Pump choice');
  const dd = normalizeDecision({ ...d, alts: ['P1', 'P2', 'P3', 'P4'], crit: [{ name: 'cost', dir: 'cost' }, { name: 'flow', dir: 'benefit' }, { name: 'eff', dir: 'benefit' }], X, weighting: { ...d.weighting, method: 'manual', manual: [0.5, 0.3, 0.2] } });
  setSqlDecisions([dd]);
  const r = await eng.run("SELECT name, DECISION_RANK('pump choice', name) FROM Pumps", tables as never, 6);
  const ref = solveDecision(dd).rows;
  for (const row of r.rows) assert.equal(row[1], ref.find((x) => x.name === row[0])!.rank);
  await assert.rejects(eng.run("SELECT DECISION_RANK('zzz', name) FROM Pumps", tables as never, 7), /no decision named/);
});
