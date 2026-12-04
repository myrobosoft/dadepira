import test from 'node:test';
import assert from 'node:assert/strict';
import { newSheet, setCells, Workbook } from '../src/core/sheet';
import { applyScenario, captureScenario, dataTableEdits, scenarioSummary } from '../src/core/whatif';

const m = () => setCells(newSheet('s', 'S'), [{ r: 0, c: 0, raw: '3' }, { r: 1, c: 0, raw: '4' }, { r: 2, c: 0, raw: '=A1*A2' }]);

test('two-variable data table', () => {
  let sh = m();
  // corner D1 = A3, values across E1:F1 (A1), down D2:D3 (A2)
  sh = setCells(sh, [{ r: 0, c: 3, raw: '=A3' }, { r: 0, c: 4, raw: '1' }, { r: 0, c: 5, raw: '2' }, { r: 1, c: 3, raw: '10' }, { r: 2, c: 3, raw: '20' }]);
  const e = dataTableEdits([sh], 0, { r1: 0, c1: 3, r2: 2, c2: 5 }, { r: 0, c: 0 }, { r: 1, c: 0 }) as { r: number; c: number; raw: string }[];
  assert.deepEqual(e.map((x) => x.raw), ['10', '20', '20', '40']);
});
test('one-variable data tables (column and row input)', () => {
  let sh = setCells(m(), [{ r: 0, c: 3, raw: '' }, { r: 0, c: 4, raw: '=A3' }, { r: 0, c: 5, raw: '=A3+1' }, { r: 1, c: 3, raw: '5' }, { r: 2, c: 3, raw: '6' }]);
  let e = dataTableEdits([sh], 0, { r1: 0, c1: 3, r2: 2, c2: 5 }, null, { r: 1, c: 0 }) as { raw: string }[];
  assert.deepEqual(e.map((x) => x.raw), ['15', '16', '18', '19']);
  sh = setCells(m(), [{ r: 0, c: 4, raw: '5' }, { r: 0, c: 5, raw: '6' }, { r: 1, c: 3, raw: '=A3' }]);
  e = dataTableEdits([sh], 0, { r1: 0, c1: 3, r2: 1, c2: 5 }, { r: 0, c: 0 }, null) as { raw: string }[];
  assert.deepEqual(e.map((x) => x.raw), ['20', '24']);
  assert.equal(dataTableEdits([sh], 0, { r1: 0, c1: 3, r2: 1, c2: 5 }, null, null), 'inputs');
});
test('scenarios apply and summarize', () => {
  const sh = m();
  const hi = { name: 'High', cells: [{ r: 0, c: 0, v: '10' }, { r: 1, c: 0, v: '10' }] };
  assert.equal(new Workbook([applyScenario(sh, hi)]).text(0, 2, 0), '100');
  assert.deepEqual(captureScenario(sh, 'Now', [{ r: 0, c: 0 }]).cells, [{ r: 0, c: 0, v: '3' }]);
  const g = scenarioSummary([sh], 0, [hi], [{ r: 2, c: 0 }], { title: 'T', current: 'Current', changing: 'Changing', result: 'Result' });
  assert.deepEqual(g[g.length - 1], ['A3', '12', '100']);
});
