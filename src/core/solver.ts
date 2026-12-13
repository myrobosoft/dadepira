// A small Solver (like Excel's): finds values of some "variable" quantities that maximise, minimise or hit a value of
// an objective while keeping constraints. Linear models are solved exactly (simplex, plus branch-and-bound for whole
// numbers); anything else is searched numerically (Nelder–Mead with a penalty) and reported as approximate.
import { simplex } from './mcdm/lp';
import type { LpRow } from './mcdm/lp';

export type SolverOp = '<=' | '>=' | '=';
export type SolverGoal = 'max' | 'min' | 'value';

export interface SolverModel {
  n: number;
  /** starting values (the current cell values) */
  x0: number[];
  /** objective and the left-minus-right value of every constraint; null when a cell shows an error */
  evaluate: (x: number[]) => { obj: number; con: number[] } | null;
  /** constraint k is `con[k] op 0` */
  ops: SolverOp[];
  goal: SolverGoal;
  target?: number;
  lb: number[];
  ub: number[];
  int: boolean[];
  maxEval?: number;
}

export type SolverStatus = 'optimal' | 'feasible' | 'infeasible' | 'unbounded' | 'error' | 'limit';
export interface SolverResult {
  status: SolverStatus;
  method: 'lp' | 'milp' | 'nlp';
  x: number[];
  obj: number | null;
  /** largest constraint violation of the answer (0 = all kept) */
  violation: number;
  evals: number;
  note?: string;
}

const TOL = 1e-6;
const viol = (op: SolverOp, v: number) => (op === '<=' ? Math.max(0, v) : op === '>=' ? Math.max(0, -v) : Math.abs(v));

function check(m: SolverModel, x: number[]): { obj: number | null; violation: number } {
  const e = m.evaluate(x);
  if (!e) return { obj: null, violation: Infinity };
  let v = 0;
  e.con.forEach((c, k) => { v = Math.max(v, viol(m.ops[k], c)); });
  for (let i = 0; i < m.n; i++) v = Math.max(v, Math.max(0, m.lb[i] - x[i]), Math.max(0, x[i] - m.ub[i]));
  return { obj: e.obj, violation: v };
}

const snap = (m: SolverModel, x: number[]) => x.map((v, i) => (m.int[i] ? Math.round(v) : Math.abs(v - Math.round(v)) < 1e-9 ? Math.round(v) : +v.toPrecision(12)));

// ------------------------------------------------------------------ linear model

interface Linear { c0: number; a: number[]; k0: number[]; A: number[][] }

/** Reads the objective and constraints as linear functions; null when they are not linear (or a cell errors). */
function linearise(m: SolverModel, counter: { n: number }): Linear | null {
  const ev = (x: number[]) => { counter.n++; return m.evaluate(x); };
  const f0 = ev(m.x0);
  if (!f0) return null;
  const nc = f0.con.length;
  const a = new Array<number>(m.n).fill(0);
  const A = Array.from({ length: nc }, () => new Array<number>(m.n).fill(0));
  for (let i = 0; i < m.n; i++) {
    const step = Math.max(1, Math.abs(m.x0[i]));
    const x = [...m.x0]; x[i] += step;
    const f = ev(x);
    if (!f) return null;
    a[i] = (f.obj - f0.obj) / step;
    for (let k = 0; k < nc; k++) A[k][i] = (f.con[k] - f0.con[k]) / step;
  }
  const lin: Linear = { c0: f0.obj - a.reduce((s, v, i) => s + v * m.x0[i], 0), a, A, k0: f0.con.map((v, k) => v - A[k].reduce((s, q, i) => s + q * m.x0[i], 0)) };
  // two probe points far from the start: a nonlinear model will not match the straight-line prediction
  for (const probe of [(i: number) => m.x0[i] + (i + 1) * 0.7, (i: number) => m.x0[i] - ((i % 3) + 1) * 1.3 + 0.37]) {
    const x = Array.from({ length: m.n }, (_, i) => probe(i));
    const f = ev(x);
    if (!f) return null;
    const near = (p: number, q: number) => Math.abs(p - q) <= 1e-7 * (1 + Math.abs(p) + Math.abs(q));
    if (!near(f.obj, lin.c0 + lin.a.reduce((s, v, i) => s + v * x[i], 0))) return null;
    for (let k = 0; k < nc; k++) if (!near(f.con[k], lin.k0[k] + lin.A[k].reduce((s, v, i) => s + v * x[i], 0))) return null;
  }
  return lin;
}

/** One LP over the box [lb, ub]; returns the variables in their own units. */
function lpBox(m: SolverModel, lin: Linear, lb: number[], ub: number[]): { ok: boolean; x: number[]; value: number; why?: 'infeasible' | 'unbounded' | 'limit' } {
  // every variable becomes non-negative columns: x = lb + y (lb finite), x = ub − y (only ub finite), x = p − q (free)
  const cols: { i: number; sign: 1 | -1 }[] = [];
  const off = new Array<number>(m.n).fill(0);
  const rows: LpRow[] = [];
  const colsOf: number[][] = [];
  for (let i = 0; i < m.n; i++) {
    if (lb[i] > ub[i] + TOL) return { ok: false, x: [], value: NaN, why: 'infeasible' };
    if (isFinite(lb[i])) { off[i] = lb[i]; colsOf[i] = [cols.length]; cols.push({ i, sign: 1 }); }
    else if (isFinite(ub[i])) { off[i] = ub[i]; colsOf[i] = [cols.length]; cols.push({ i, sign: -1 }); }
    else { colsOf[i] = [cols.length, cols.length + 1]; cols.push({ i, sign: 1 }, { i, sign: -1 }); }
  }
  const N = cols.length;
  const row = (coef: number[]) => { const r = new Array<number>(N).fill(0); cols.forEach((c, j) => { r[j] = coef[c.i] * c.sign; }); return r; };
  for (let i = 0; i < m.n; i++) if (isFinite(lb[i]) && isFinite(ub[i])) { const r = new Array<number>(N).fill(0); r[colsOf[i][0]] = 1; rows.push({ a: r, op: '<=', b: ub[i] - lb[i] }); }
  for (let k = 0; k < m.ops.length; k++) {
    const shift = lin.A[k].reduce((s, v, i) => s + v * off[i], 0);
    rows.push({ a: row(lin.A[k]), op: m.ops[k], b: -lin.k0[k] - shift });
  }
  let c: number[];
  if (m.goal === 'value') {
    const shift = lin.a.reduce((s, v, i) => s + v * off[i], 0);
    rows.push({ a: row(lin.a), op: '=', b: (m.target ?? 0) - lin.c0 - shift });
    c = new Array<number>(N).fill(0);
  } else c = row(lin.a).map((v) => (m.goal === 'max' ? -v : v));
  const r = simplex(c, rows);
  if (!r.ok) return { ok: false, x: [], value: NaN, why: r.why };
  const x = off.slice();
  cols.forEach((col, j) => { x[col.i] += col.sign * r.x[j]; });
  const value = lin.c0 + lin.a.reduce((s, v, i) => s + v * x[i], 0);
  return { ok: true, x, value };
}

function solveLinear(m: SolverModel, lin: Linear, counter: { n: number }): SolverResult {
  const fail = (status: SolverStatus, note?: string): SolverResult => ({ status, method: m.int.some(Boolean) ? 'milp' : 'lp', x: m.x0, obj: null, violation: Infinity, evals: counter.n, note });
  const sign = m.goal === 'max' ? -1 : 1; // compare in "smaller is better"
  const root = lpBox(m, lin, m.lb, m.ub);
  if (!root.ok) return fail(root.why === 'unbounded' ? 'unbounded' : root.why === 'limit' ? 'limit' : 'infeasible');
  const finish = (x: number[], method: 'lp' | 'milp', status: SolverStatus, note?: string): SolverResult => {
    const xs = snap(m, x);
    const k = check(m, xs);
    counter.n++;
    return { status, method, x: xs, obj: k.obj, violation: k.violation, evals: counter.n, note };
  };
  if (!m.int.some(Boolean)) return finish(root.x, 'lp', 'optimal');
  // branch and bound on the whole-number variables
  let best: { x: number[]; v: number } | null = null;
  let nodes = 0;
  let hitLimit = false;
  const stack: { lb: number[]; ub: number[] }[] = [{ lb: m.lb.slice(), ub: m.ub.slice() }];
  while (stack.length) {
    if (++nodes > 20000) { hitLimit = true; break; }
    const node = stack.pop()!;
    const r = lpBox(m, lin, node.lb, node.ub);
    if (!r.ok) { if (r.why === 'unbounded' && !best) return fail('unbounded', 'whole-number model without a limit'); continue; }
    const v = m.goal === 'value' ? 0 : sign * r.value;
    if (best && v >= best.v - 1e-9) continue;
    let bi = -1, frac = 0;
    for (let i = 0; i < m.n; i++) if (m.int[i]) { const f = Math.abs(r.x[i] - Math.round(r.x[i])); if (f > 1e-6 && f > frac) { frac = f; bi = i; } }
    if (bi < 0) { best = { x: r.x, v }; if (m.goal === 'value') break; continue; }
    const lo = { lb: node.lb.slice(), ub: node.ub.slice() }, hi = { lb: node.lb.slice(), ub: node.ub.slice() };
    lo.ub[bi] = Math.floor(r.x[bi]); hi.lb[bi] = Math.ceil(r.x[bi]);
    // explore the nearer side first (pushed last)
    if (r.x[bi] - Math.floor(r.x[bi]) < 0.5) stack.push(hi, lo); else stack.push(lo, hi);
  }
  if (!best) return fail(hitLimit ? 'limit' : 'infeasible', hitLimit ? 'search stopped before a whole-number answer was found' : undefined);
  return finish(best.x, 'milp', hitLimit ? 'feasible' : 'optimal', hitLimit ? 'search stopped early; the answer may not be the best' : undefined);
}

// ------------------------------------------------------------------ general (numerical) model

function solveNumeric(m: SolverModel, counter: { n: number }): SolverResult {
  const maxEval = m.maxEval ?? 6000;
  const clamp = (x: number[]) => x.map((v, i) => Math.min(m.ub[i], Math.max(m.lb[i], v)));
  const sgn = m.goal === 'max' ? -1 : 1;
  const cost = (x: number[], mu: number): number => {
    const xs = clamp(x).map((v, i) => (m.int[i] ? Math.round(v) : v));
    counter.n++;
    const e = m.evaluate(xs);
    if (!e) return 1e15;
    let p = 0;
    e.con.forEach((c, k) => { p += viol(m.ops[k], c) ** 2; });
    const o = m.goal === 'value' ? (e.obj - (m.target ?? 0)) ** 2 : sgn * e.obj;
    return o + mu * p;
  };
  let best = clamp(m.x0);
  for (const mu of [1e2, 1e4, 1e6, 1e8]) {
    if (counter.n > maxEval) break;
    best = nelderMead((x) => cost(x, mu), best, maxEval - counter.n);
  }
  const xs = snap(m, clamp(best));
  const k = check(m, xs);
  const feasible = k.violation <= 1e-4 * (1 + Math.abs(k.obj ?? 0));
  return {
    status: feasible ? 'feasible' : 'infeasible', method: 'nlp', x: xs, obj: k.obj, violation: k.violation, evals: counter.n,
    note: feasible ? 'numerical search: the answer is a good solution, not a proven best' : 'no point that keeps every constraint was found',
  };
}

function nelderMead(f: (x: number[]) => number, start: number[], budget: number): number[] {
  const n = start.length;
  if (n === 0) return start;
  let pts = [start.slice()];
  for (let i = 0; i < n; i++) { const p = start.slice(); p[i] += Math.abs(p[i]) * 0.1 || 1; pts.push(p); }
  let fs = pts.map(f);
  let used = n + 1;
  while (used < budget) {
    const order = fs.map((_, i) => i).sort((a, b) => fs[a] - fs[b]);
    pts = order.map((i) => pts[i]); fs = order.map((i) => fs[i]);
    if (Math.abs(fs[n] - fs[0]) <= 1e-14 * (1 + Math.abs(fs[0]))) break;
    const cen = new Array<number>(n).fill(0);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) cen[j] += pts[i][j] / n;
    const at = (t: number) => cen.map((c, j) => c + t * (pts[n][j] - c));
    const xr = at(-1), fr = f(xr); used++;
    if (fr < fs[0]) {
      const xe = at(-2), fe = f(xe); used++;
      if (fe < fr) { pts[n] = xe; fs[n] = fe; } else { pts[n] = xr; fs[n] = fr; }
    } else if (fr < fs[n - 1]) { pts[n] = xr; fs[n] = fr; }
    else {
      const xc = fr < fs[n] ? at(-0.5) : at(0.5), fc = f(xc); used++;
      if (fc < Math.min(fr, fs[n])) { pts[n] = xc; fs[n] = fc; }
      else { for (let i = 1; i <= n; i++) { pts[i] = pts[0].map((v, j) => v + 0.5 * (pts[i][j] - v)); fs[i] = f(pts[i]); used++; } }
    }
  }
  let bi = 0;
  fs.forEach((v, i) => { if (v < fs[bi]) bi = i; });
  return pts[bi];
}

// ------------------------------------------------------------------ entry point

export function solve(m: SolverModel): SolverResult {
  const counter = { n: 0 };
  const e0 = m.evaluate(m.x0);
  counter.n++;
  if (!e0) return { status: 'error', method: 'lp', x: m.x0, obj: null, violation: Infinity, evals: counter.n, note: 'the objective or a constraint shows an error at the starting values' };
  const lin = linearise(m, counter);
  return lin ? solveLinear(m, lin, counter) : solveNumeric(m, counter);
}
