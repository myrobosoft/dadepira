// Solver on sheet cells: reads the model typed in the dialog, runs it on a copy of the workbook and returns what to write.
import { parseRangeText } from './a1';
import type { Rect } from './a1';
import { Workbook, setCells } from './sheet';
import type { Sheet } from './sheet';
import { solve } from './solver';
import type { SolverGoal, SolverModel, SolverOp, SolverResult } from './solver';

export interface SolverConstraint { lhs: string; op: SolverOp; rhs: string }
export interface SolverSpec {
  objective: string;
  goal: SolverGoal;
  /** the value to reach (goal = 'value') */
  target: string;
  /** variable cells: ranges and cells separated by commas */
  vars: string;
  cons: SolverConstraint[];
  nonneg: boolean;
  whole: boolean;
}
export const emptySolverSpec = (objective = ''): SolverSpec => ({ objective, goal: 'max', target: '', vars: '', cons: [], nonneg: true, whole: false });

export interface Msg { en: string; fa: string }
export type SolverRun = { ok: false; error: Msg } | { ok: true; result: SolverResult; writes: { r: number; c: number; raw: string }[]; message: Msg };

const cellsOf = (rc: Rect) => { const o: { r: number; c: number }[] = []; for (let r = rc.r1; r <= rc.r2; r++) for (let c = rc.c1; c <= rc.c2; c++) o.push({ r, c }); return o; };
const err = (en: string, fa: string): SolverRun => ({ ok: false, error: { en, fa } });
const key = (r: number, c: number) => `${r}:${c}`;

export function runSolver(sheets: Sheet[], si: number, spec: SolverSpec): SolverRun {
  const obj = parseRangeText(spec.objective.trim());
  if (!obj || obj.r1 !== obj.r2 || obj.c1 !== obj.c2) return err('The objective must be one cell, like B8.', 'سلول هدف باید یک سلول باشد، مثل B8.');
  const varCells: { r: number; c: number }[] = [];
  for (const part of spec.vars.split(/[,;،]/).map((t) => t.trim()).filter(Boolean)) {
    const rc = parseRangeText(part);
    if (!rc) return err(`"${part}" is not a cell or range.`, `«${part}» سلول یا محدوده نیست.`);
    varCells.push(...cellsOf(rc));
  }
  const seen = new Set<string>();
  const vars = varCells.filter((v) => (seen.has(key(v.r, v.c)) ? false : (seen.add(key(v.r, v.c)), true)));
  if (!vars.length) return err('Choose the cells the Solver may change.', 'سلول‌هایی را که سالور می‌تواند تغییر دهد انتخاب کنید.');
  if (vars.length > 60) return err('At most 60 variable cells are supported.', 'حداکثر ۶۰ سلول متغیر پشتیبانی می‌شود.');
  if (seen.has(key(obj.r1, obj.c1))) return err('The objective cell cannot also be a variable.', 'سلول هدف نمی‌تواند متغیر هم باشد.');
  const sh = sheets[si];
  const x0: number[] = [];
  for (const v of vars) {
    const raw = sh.data[v.r]?.[v.c] ?? '';
    if (raw.startsWith('=')) return err(`Variable cell contains a formula (row ${v.r + 1}); variables must be plain numbers.`, `سلول متغیر فرمول دارد (ردیف ${v.r + 1})؛ متغیرها باید عدد ساده باشند.`);
    const n = raw.trim() === '' ? 0 : Number(raw.replace(/,/g, ''));
    if (!isFinite(n)) return err(`Variable cell in row ${v.r + 1} is not a number.`, `سلول متغیر در ردیف ${v.r + 1} عدد نیست.`);
    x0.push(n);
  }
  const index = new Map(vars.map((v, i) => [key(v.r, v.c), i]));
  const n = vars.length;
  const lb = new Array<number>(n).fill(spec.nonneg ? 0 : -Infinity);
  const ub = new Array<number>(n).fill(Infinity);
  const ops: SolverOp[] = [];
  const pairs: { l: { r: number; c: number }; rc: { r: number; c: number } | null; num: number }[] = [];
  for (const k of spec.cons) {
    if (!k.lhs.trim() && !k.rhs.trim()) continue;
    const L = parseRangeText(k.lhs.trim());
    if (!L) return err(`Constraint: "${k.lhs}" is not a cell or range.`, `قید: «${k.lhs}» سلول یا محدوده نیست.`);
    const rhsText = k.rhs.trim().replace(/,/g, '');
    const lc = cellsOf(L);
    const asNum = rhsText !== '' && isFinite(Number(rhsText)) ? Number(rhsText) : null;
    const R = asNum === null ? parseRangeText(k.rhs.trim()) : null;
    if (asNum === null && !R) return err(`Constraint: "${k.rhs}" is not a number or cell.`, `قید: «${k.rhs}» عدد یا سلول نیست.`);
    const rcs = R ? cellsOf(R) : [];
    if (R && rcs.length !== 1 && rcs.length !== lc.length) return err('Constraint: the two sides must have the same number of cells (or the right side a single cell).', 'قید: دو طرف باید تعداد سلول برابر داشته باشند (یا طرف راست یک سلول).');
    lc.forEach((l, i) => {
      const vi = index.get(key(l.r, l.c));
      if (asNum !== null && vi !== undefined) { // a plain limit on a variable
        if (k.op !== '>=') ub[vi] = Math.min(ub[vi], asNum);
        if (k.op !== '<=') lb[vi] = Math.max(lb[vi], asNum);
        return;
      }
      ops.push(k.op);
      pairs.push({ l, rc: R ? (rcs.length === 1 ? rcs[0] : rcs[i]) : null, num: asNum ?? 0 });
    });
  }
  let target: number | undefined;
  if (spec.goal === 'value') {
    const t = Number(spec.target.trim().replace(/,/g, ''));
    if (spec.target.trim() === '' || !isFinite(t)) return err('Enter the value the objective should reach.', 'مقداری را که هدف باید به آن برسد وارد کنید.');
    target = t;
  }
  const numeric = (wb: Workbook, r: number, c: number): number | null => {
    const v = wb.get(si, r, c);
    if (v === null || v === undefined) return 0;
    return typeof v === 'number' && isFinite(v) ? v : typeof v === 'boolean' ? (v ? 1 : 0) : null;
  };
  const evaluate: SolverModel['evaluate'] = (x) => {
    const edited = setCells(sh, vars.map((v, i) => ({ r: v.r, c: v.c, raw: String(x[i]) })));
    const wb = new Workbook(sheets.map((o, i) => (i === si ? edited : o)));
    const o = numeric(wb, obj.r1, obj.c1);
    if (o === null) return null;
    const con: number[] = [];
    for (const p of pairs) {
      const a = numeric(wb, p.l.r, p.l.c);
      const b = p.rc ? numeric(wb, p.rc.r, p.rc.c) : p.num;
      if (a === null || b === null) return null;
      con.push(a - b);
    }
    return { obj: o, con };
  };
  const model: SolverModel = { n, x0, evaluate, ops, goal: spec.goal, target, lb, ub, int: new Array(n).fill(spec.whole) };
  const result = solve(model);
  const writes = result.x.map((v, i) => ({ ...vars[i], raw: String(v) }));
  return { ok: true, result, writes: result.status === 'optimal' || result.status === 'feasible' ? writes : [], message: describeResult(result) };
}

export function describeResult(r: SolverResult): Msg {
  const o = r.obj === null ? '' : String(+r.obj.toPrecision(10));
  switch (r.status) {
    case 'optimal': return { en: `Solved: the best answer was found (objective ${o}) and written into the variable cells.${r.method === 'milp' ? ' Whole-number search finished.' : ''}`, fa: `حل شد: بهترین جواب پیدا شد (هدف ${o}) و در سلول‌های متغیر نوشته شد.` };
    case 'feasible': return { en: `A good answer was found (objective ${o}) and written, but it is not proven to be the best. ${r.note ?? ''}`.trim(), fa: `یک جواب خوب پیدا شد (هدف ${o}) و نوشته شد، ولی بهترین بودنش ثابت نیست. این جواب با جست‌وجوی عددی به‌دست آمد.` };
    case 'infeasible': return { en: `No answer keeps every constraint. ${r.note ?? ''}`.trim(), fa: 'هیچ جوابی نیست که همهٔ قیدها را رعایت کند. قیدها را بررسی کنید.' };
    case 'unbounded': return { en: 'The objective has no limit: add a constraint that stops it growing.', fa: 'هدف حدی ندارد: قیدی اضافه کنید که جلوی بی‌نهایت شدنش را بگیرد.' };
    case 'limit': return { en: `The search stopped before it finished. ${r.note ?? ''}`.trim(), fa: 'جست‌وجو پیش از پایان متوقف شد. مدل را ساده‌تر کنید.' };
    default: return { en: `The objective or a constraint shows an error at the starting values. ${r.note ?? ''}`.trim(), fa: 'در مقادیر فعلی، سلول هدف یا یک قید خطا نشان می‌دهد. اول آن را درست کنید.' };
  }
}
