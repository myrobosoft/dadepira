import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../src/core/advisor';
import type { AdvisorEvent, Report, Spec } from '../src/core/advisor';
import { slimTable, startAnalysis } from '../src/core/analysisRunner';
import type { Table } from '../src/core/types';

function rng(seed: number) { let s = seed; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const r = rng(3);
const rows: (number | string)[][] = [];
for (let i = 0; i < 60; i++) rows.push([i + r(), (i % 3) * 2 + r(), i % 2 ? 'a' : 'b', 'junk']);
const table: Table = { name: 't', columns: [{ name: 'x', type: 'real' }, { name: 'y', type: 'real' }, { name: 'g', type: 'text' }, { name: 'z', type: 'text' }], rows };
const spec: Spec = { outcome: 'y', predictors: ['g'], repeated: [], lang: 'en' };

const run = (auto: boolean) => new Promise<{ evs: AdvisorEvent[]; rep: Report; session: ReturnType<typeof startAnalysis> }>((res, rej) => {
  const evs: AdvisorEvent[] = [];
  const session = startAnalysis(table, spec, auto, { onEvent: (e) => evs.push(e), onDone: (rep) => res({ evs, rep, session }), onError: rej }, { useWorker: false });
});

test('slimTable keeps only the columns of the question', () => {
  const s = slimTable(table, spec);
  assert.deepEqual(s.columns.map((c) => c.name), ['y', 'g']);
  assert.equal(s.rows[0].length, 2);
  assert.equal(slimTable(table, { predictors: [], repeated: [] }), table);
});

test('automatic run gives the same report as analyze()', async () => {
  const { evs, rep } = await run(true);
  const direct = analyze(table, spec);
  assert.equal(rep.headline, direct.headline);
  assert.equal(rep.verdict, direct.verdict);
  assert.equal(evs[0].kind, 'plan');
  assert.ok(evs.filter((e) => e.kind === 'step').length >= 4);
});

test('guided run waits for next()/rest()', async () => {
  const evs: AdvisorEvent[] = [];
  let finish: (r: Report) => void, fail: (m: string) => void;
  const done = new Promise<Report>((res, rej) => { finish = res; fail = rej; });
  const s = startAnalysis(table, spec, false, { onEvent: (e) => evs.push(e), onDone: (x) => finish(x), onError: (m) => fail(m) }, { useWorker: false });
  await new Promise((r2) => setTimeout(r2, 20));
  assert.equal(evs.length, 1); // plan only
  s.next();
  assert.equal(evs.length, 2);
  s.rest();
  assert.ok(await done); // wait for the end itself: a fixed delay is too short on a slow, loaded machine
  assert.ok(evs.length > 4);
});

test('cancel stops further events', async () => {
  const evs: AdvisorEvent[] = [];
  const s = startAnalysis(table, spec, true, { onEvent: (e) => evs.push(e), onDone: () => assert.fail('should not finish'), onError: (m) => assert.fail(m) }, { useWorker: false });
  s.cancel();
  await new Promise((r2) => setTimeout(r2, 100));
  assert.equal(evs.length, 0);
});

import { plainEvent, plainReport } from '../src/core/advisor';
test('what travels between threads is plain data (structured-cloneable)', async () => {
  const { evs, rep } = await run(true);
  for (const e of evs) structuredClone(plainEvent(e));
  structuredClone(plainReport(rep));
  assert.throws(() => structuredClone(evs.find((e) => e.kind === 'revise') ?? evs.find((e) => e.kind === 'step' && e.step.out?.revise)), /clone|DataClone/i);
});

test('group run attaches a box chart, regression run a scatter with the fitted line', () => {
  const g = analyze(table, spec);
  const profile = g.executed.find((s) => s.id === 'profile');
  const ch = profile?.out?.charts?.[0];
  assert.equal(ch?.kind, 'box');
  assert.equal(ch && ch.kind === 'box' ? ch.names.length : 0, 2);
  const reg = analyze(table, { outcome: 'y', predictors: ['x'], repeated: [], lang: 'en' });
  const rs = reg.executed.filter((s) => s.id === 'regression').flatMap((s) => s.out?.charts ?? []);
  assert.ok(rs.some((c) => c.kind === 'scatter' && c.line && c.x.length === c.y.length && c.x.length >= 50));
});
