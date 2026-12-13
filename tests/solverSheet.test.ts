import test from 'node:test';
import assert from 'node:assert/strict';
import { newSheet, setCells } from '../src/core/sheet';
import { emptySolverSpec, runSolver } from '../src/core/solverSheet';
import type { SolverSpec } from '../src/core/solverSheet';

const sheet = (cells: Record<string, string>) => {
  const list = Object.entries(cells).map(([a, raw]) => ({ r: Number(a.slice(1)) - 1, c: a.charCodeAt(0) - 65, raw }));
  return setCells(newSheet('s', 'S'), list);
};
const spec = (o: Partial<SolverSpec>): SolverSpec => ({ ...emptySolverSpec('B6'), vars: 'B1:B2', ...o });
const val = (w: { r: number; c: number; raw: string }[], r: number, c: number) => Number(w.find((x) => x.r === r && x.c === c)!.raw);

// product mix: x (B1), y (B2); profit B6; labour B4 ≤ 100, material B5 ≤ 80
const mix = () => sheet({ A1: 'x', A2: 'y', B1: '0', B2: '0', B4: '=2*B1+B2', C4: '100', B5: '=B1+3*B2', C5: '80', B6: '=30*B1+20*B2' });

test('sheet model: maximise profit under two limits', () => {
  const run = runSolver([mix()], 0, spec({ cons: [{ lhs: 'B4:B5', op: '<=', rhs: 'C4:C5' }] }));
  assert.ok(run.ok);
  if (!run.ok) return;
  assert.equal(run.result.status, 'optimal');
  // 2x+y=100, x+3y=80 → x=44, y=12 → profit 1560
  assert.equal(val(run.writes, 0, 1), 44);
  assert.equal(val(run.writes, 1, 1), 12);
  assert.equal(run.result.obj, 1560);
});

test('plain numeric limits on variables become bounds; whole numbers option', () => {
  const run = runSolver([mix()], 0, spec({ whole: true, cons: [{ lhs: 'B4', op: '<=', rhs: 'C4' }, { lhs: 'B5', op: '<=', rhs: '79' }, { lhs: 'B1', op: '<=', rhs: '40' }] }));
  assert.ok(run.ok);
  if (!run.ok) return;
  assert.ok(['optimal', 'feasible'].includes(run.result.status));
  for (const w of run.writes) assert.equal(Number(w.raw), Math.round(Number(w.raw)));
  assert.ok(val(run.writes, 0, 1) <= 40);
});

test('infeasible and unbounded write nothing', () => {
  const bad = runSolver([mix()], 0, spec({ cons: [{ lhs: 'B4', op: '>=', rhs: '1000' }, { lhs: 'B4', op: '<=', rhs: '10' }] }));
  assert.ok(bad.ok && bad.result.status === 'infeasible' && bad.writes.length === 0);
  const open = runSolver([mix()], 0, spec({}));
  assert.ok(open.ok && open.result.status === 'unbounded' && open.writes.length === 0);
});

test('input problems are explained, not thrown', () => {
  const m = mix();
  for (const s of [spec({ objective: 'B1:B2' }), spec({ vars: '' }), spec({ vars: 'B4' }), spec({ objective: 'B1' }), spec({ goal: 'value', target: '' }), spec({ cons: [{ lhs: 'B4', op: '<=', rhs: 'abc' }] }), spec({ cons: [{ lhs: 'B4:B5', op: '<=', rhs: 'C1:C3' }] })]) {
    const r = runSolver([m], 0, s);
    assert.equal(r.ok, false, JSON.stringify(s));
    if (!r.ok) assert.ok(r.error.en && r.error.fa);
  }
});
