import test from 'node:test';
import assert from 'node:assert/strict';
import { solve } from '../src/core/solver';
import type { SolverModel, SolverOp } from '../src/core/solver';

const inf = Infinity;
/** model from plain functions: obj(x) and left-minus-right values */
const mk = (n: number, obj: (x: number[]) => number, cons: [SolverOp, (x: number[]) => number][], o: Partial<SolverModel> = {}): SolverModel => ({
  n, x0: new Array(n).fill(0), evaluate: (x) => ({ obj: obj(x), con: cons.map(([, f]) => f(x)) }), ops: cons.map(([op]) => op), goal: 'max',
  lb: new Array(n).fill(0), ub: new Array(n).fill(inf), int: new Array(n).fill(false), ...o,
});
const close = (a: number, b: number, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} ≉ ${b}`);

test('linear: max 3x+2y with x+y≤4, x+3y≤6, x≤3 → (3,1), 11', () => {
  const r = solve(mk(2, ([x, y]) => 3 * x + 2 * y, [['<=', ([x, y]) => x + y - 4], ['<=', ([x, y]) => x + 3 * y - 6], ['<=', ([x]) => x - 3]]));
  assert.equal(r.status, 'optimal'); assert.equal(r.method, 'lp');
  close(r.x[0], 3); close(r.x[1], 1); close(r.obj!, 11); assert.equal(r.violation, 0);
});

test('whole numbers: branch and bound finds (4,0) = 20, not the fractional (3,1.5) = 21', () => {
  const m = mk(2, ([a, b]) => 5 * a + 4 * b, [['<=', ([a, b]) => 6 * a + 4 * b - 24], ['<=', ([a, b]) => a + 2 * b - 6]], { int: [true, true] });
  const r = solve(m);
  assert.equal(r.status, 'optimal'); assert.equal(r.method, 'milp');
  assert.deepEqual(r.x, [4, 0]); close(r.obj!, 20);
});

test('minimise with a lower bound, free and shifted variables', () => {
  const r = solve(mk(1, ([x]) => x, [], { goal: 'min', lb: [-3] }));
  close(r.x[0], -3);
  const free = solve(mk(2, ([x, y]) => x + y, [['=', ([x, y]) => x - y - 2], ['>=', ([x]) => x + 5], ['<=', ([, y]) => y - 7]], { goal: 'min', lb: [-inf, -inf] }));
  assert.equal(free.status, 'optimal'); close(free.obj!, -12); // y = −7, x = −5
});

test('infeasible and unbounded are told apart', () => {
  assert.equal(solve(mk(1, ([x]) => x, [['>=', ([x]) => x - 5], ['<=', ([x]) => x - 3]])).status, 'infeasible');
  assert.equal(solve(mk(1, ([x]) => x, [])).status, 'unbounded');
});

test('target value of a linear objective', () => {
  const r = solve(mk(2, ([x, y]) => 2 * x + 3 * y, [], { goal: 'value', target: 12 }));
  assert.equal(r.status, 'optimal'); close(r.obj!, 12);
});

test('nonlinear: min (x−3)²+(y+1)² → (3,−1); with x+y ≤ 1 → (2.5, −1.5)', () => {
  const f = ([x, y]: number[]) => (x - 3) ** 2 + (y + 1) ** 2;
  const a = solve(mk(2, f, [], { goal: 'min', lb: [-inf, -inf] }));
  assert.equal(a.method, 'nlp'); close(a.x[0], 3, 1e-3); close(a.x[1], -1, 1e-3);
  const b = solve(mk(2, f, [['<=', ([x, y]) => x + y - 1]], { goal: 'min', lb: [-inf, -inf] }));
  assert.equal(b.status, 'feasible'); close(b.x[0], 2.5, 1e-2); close(b.x[1], -1.5, 1e-2); close(b.obj!, 0.5, 1e-2);
});

test('nonlinear target value: x² = 49 from x = 1 gives 7', () => {
  const r = solve(mk(1, ([x]) => x * x, [], { goal: 'value', target: 49, x0: [1] }));
  close(r.x[0], 7, 1e-3);
});

test('nonlinear with whole numbers stays whole', () => {
  const r = solve(mk(1, ([x]) => -((x - 2.4) ** 2), [], { int: [true], lb: [-inf] }));
  assert.deepEqual(r.x, [2]);
});

test('an error value at the start is reported', () => {
  const m = mk(1, () => 0, []); m.evaluate = () => null;
  assert.equal(solve(m).status, 'error');
});
