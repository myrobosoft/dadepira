// Recorded cleaning steps ("recipes"): the same steps can be replayed on another table with the same column names.
// Steps refer to columns by NAME, never by position, so a new file with the columns in another order still works.
import type { Table } from './types';
import { cleanColumn, dedupeRows } from './dataTools';
import type { CleanOp } from './dataTools';
import { imputeColumn, findOutliers, treatOutliers } from './dataPrep';
import type { ImputeMethod, OutlierAction, OutlierMethod } from './dataPrep';
import { mergeColumns, splitColumn } from './colOps';
import type { SplitOptions } from './colOps';
import { addTransformed } from './transforms';
import type { TransformKind } from './transforms';

export type Step =
  | { k: 'clean'; col: string; op: CleanOp }
  | { k: 'impute'; col: string; method: ImputeMethod; constant?: string | number | null }
  | { k: 'outliers'; col: string; method: OutlierMethod; kk: number; action: OutlierAction }
  | { k: 'split'; col: string; o: SplitOptions }
  | { k: 'merge'; cols: string[]; sep: string; name: string; keepOriginals: boolean }
  | { k: 'transform'; col: string; kind: TransformKind; bins: number }
  | { k: 'dedupe'; cols?: string[] }
  | { k: 'unify'; col: string; map: Record<string, string> };

export interface Recipe { name: string; steps: Step[]; created: number }
export interface StepResult { step: Step; ok: boolean; changed: number; note?: string }

function find(table: Table, name: string): number {
  const exact = table.columns.findIndex((c) => c.name === name);
  if (exact >= 0) return exact;
  const n = name.trim().toLowerCase();
  return table.columns.findIndex((c) => c.name.trim().toLowerCase() === n);
}

/** Applies one step. A step whose column is missing is skipped (ok:false) and the table stays as it was. */
export function applyStep(table: Table, step: Step): { table: Table; res: StepResult } {
  const fail = (note: string): { table: Table; res: StepResult } => ({ table, res: { step, ok: false, changed: 0, note } });
  const done = (t: Table, changed: number, note?: string) => ({ table: t, res: { step, ok: true, changed, note } as StepResult });
  switch (step.k) {
    case 'clean': {
      const c = find(table, step.col); if (c < 0) return fail(`missing column: ${step.col}`);
      const r = cleanColumn(table, c, step.op); return done({ ...table, rows: r.rows }, r.changed);
    }
    case 'impute': {
      const c = find(table, step.col); if (c < 0) return fail(`missing column: ${step.col}`);
      const r = imputeColumn(table, c, step.method, step.constant ?? null);
      if ('error' in r) return fail(r.error);
      return done({ ...table, rows: r.rows }, r.changed);
    }
    case 'outliers': {
      const c = find(table, step.col); if (c < 0) return fail(`missing column: ${step.col}`);
      const info = findOutliers(table, c, step.method, step.kk);
      if (!info) return fail('too few numbers');
      const r = treatOutliers(table, c, info, step.action); return done({ ...table, rows: r.rows }, r.changed);
    }
    case 'split': {
      const c = find(table, step.col); if (c < 0) return fail(`missing column: ${step.col}`);
      const r = splitColumn(table, c, step.o); if ('error' in r) return fail(r.error);
      return done(r.table, r.parts);
    }
    case 'merge': {
      const cs = step.cols.map((n) => find(table, n));
      if (cs.some((c) => c < 0)) return fail(`missing column: ${step.cols[cs.findIndex((c) => c < 0)]}`);
      const r = mergeColumns(table, { cols: cs, sep: step.sep, name: step.name, keepOriginals: step.keepOriginals });
      if ('error' in r) return fail(r.error);
      return done(r.table, 1);
    }
    case 'transform': {
      const c = find(table, step.col); if (c < 0) return fail(`missing column: ${step.col}`);
      const r = addTransformed(table, c, step.kind, step.bins); if ('error' in r) return fail(r.error);
      return done(r.table, 1, r.note);
    }
    case 'unify': {
      const c = find(table, step.col); if (c < 0) return fail(`missing column: ${step.col}`);
      let n = 0;
      const rows = table.rows.map((r) => { const v = r[c]; const to = typeof v === 'string' && Object.prototype.hasOwnProperty.call(step.map, v) ? step.map[v] : undefined; if (to === undefined) return r; n++; const x = r.slice(); x[c] = to; return x; });
      return done({ ...table, rows }, n);
    }
    case 'dedupe': {
      const cs = step.cols?.map((n) => find(table, n));
      if (cs?.some((c) => c < 0)) return fail('missing column');
      const r = dedupeRows(table, cs); return done({ ...table, rows: r.rows }, r.removed);
    }
  }
}

export function applyRecipe(table: Table, steps: Step[]): { table: Table; results: StepResult[] } {
  let t = table;
  const results: StepResult[] = [];
  for (const s of steps) { const r = applyStep(t, s); t = r.table; results.push(r.res); }
  return { table: t, results };
}

/** A short human-readable line per step ([English, Persian]). */
export function describeStep(s: Step): [string, string] {
  switch (s.k) {
    case 'clean': return [`Clean “${s.col}”: ${s.op}`, `پاک‌سازی «${s.col}»: ${s.op}`];
    case 'impute': return [`Fill empty “${s.col}”: ${s.method}${s.method === 'constant' ? ` = ${s.constant}` : ''}`, `پر کردن خالی‌های «${s.col}»: ${s.method}${s.method === 'constant' ? ` = ${s.constant}` : ''}`];
    case 'outliers': return [`Outliers of “${s.col}” (${s.method}, k=${s.kk}): ${s.action}`, `پرت‌های «${s.col}» (${s.method}، k=${s.kk}): ${s.action}`];
    case 'split': return [`Split “${s.col}” at “${s.o.sep}”`, `شکستن «${s.col}» با «${s.o.sep}»`];
    case 'merge': return [`Merge ${s.cols.join(' + ')} → “${s.name}”`, `ادغام ${s.cols.join(' + ')} ← «${s.name}»`];
    case 'transform': return [`Transform “${s.col}”: ${s.kind}`, `تبدیل «${s.col}»: ${s.kind}`];
    case 'unify': return [`Unify spellings in “${s.col}” (${Object.keys(s.map).length} values)`, `یکسان‌سازی نوشته‌ها در «${s.col}» (${Object.keys(s.map).length} مقدار)`];
    case 'dedupe': return [`Remove duplicate rows${s.cols ? ` by ${s.cols.join(', ')}` : ''}`, `حذف ردیف‌های تکراری${s.cols ? ` بر اساس ${s.cols.join('، ')}` : ''}`];
  }
}

// ------------------------------------------------------------------ recording + storage
const KEY = 'dadepira.recipes';
export function loadRecipes(): Recipe[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((r) => r && typeof r.name === 'string' && Array.isArray(r.steps)) : [];
  } catch { return []; }
}
export function saveRecipe(r: Recipe): Recipe[] {
  const all = loadRecipes().filter((x) => x.name !== r.name); all.push(r);
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* storage may be blocked */ }
  return all;
}
export function deleteRecipe(name: string): Recipe[] {
  const all = loadRecipes().filter((x) => x.name !== name);
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* ignore */ }
  return all;
}

type Rec = { on: boolean; steps: Step[] };
let rec: Rec = { on: false, steps: [] };
const subs = new Set<() => void>();
const emit = () => { rec = { ...rec }; subs.forEach((f) => f()); };
export const recorder = {
  get: (): Rec => rec,
  subscribe: (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; },
  start: () => { rec = { on: true, steps: [] }; emit(); },
  stop: () => { rec = { ...rec, on: false }; emit(); },
  clear: () => { rec = { on: false, steps: [] }; emit(); },
  remove: (i: number) => { rec = { ...rec, steps: rec.steps.filter((_, k) => k !== i) }; emit(); },
  push: (s: Step) => { if (rec.on) { rec = { ...rec, steps: [...rec.steps, s] }; emit(); } },
};
