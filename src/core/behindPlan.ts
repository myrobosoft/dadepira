// "Behind plan": one list of what is late or off track across the work-management templates (plan vs actual, project tasks,
// OKR key results, budget), including spending above the budget. Pure: it only reads the tables.
import type { Table } from './types';
import { findPlanTables } from './planItem';
import { hasMoney } from './planMoney';
import { findProjectTables, isIsoDate } from './projectTasks';
import { findOkrTables } from './okr';
import { findBudgetTables } from './budgetActual';

export type BehindSource = 'plan' | 'tasks' | 'okr' | 'budget';
export type BehindKind = 'behind' | 'missing' | 'overdue' | 'blocked' | 'late' | 'noCheckin' | 'wrongWay' | 'overBudget' | 'noBudget';
export interface BehindItem {
  source: BehindSource; kind: BehindKind; level: 'red' | 'yellow'; table: string; name: string;
  /** progress against plan to date (plan), expected share (tasks "late"), progress (OKR) – in percent */
  pct?: number; expected?: number; days?: number; owner?: string;
  /** month labels or counts that belong to the message */
  months?: string[]; count?: number;
}

/** Same thresholds as the status column of the templates: green from 95 %, yellow from 80 %, red below. */
export const GREEN_FROM = 95;
export const YELLOW_FROM = 80;
const LATE_GAP = 25;
/** Plan items with money: the same tolerance as the monthly report (more than 105 % of the budget), red above 120 %. */
export const OVER_FROM = 200 - GREEN_FROM;
const OVER_RED = 200 - YELLOW_FROM;
/** Budget lines: the same limits as the status column of the budget template (above 100 %, red above 110 %). */
const LINE_OVER = 100, LINE_RED = 110;
/** Income tables have the same shape, with a target instead of a budget; more income than the target is not overspending. */
const isSpending = (t: Table) => /budget|بودجه|هزینه/i.test(t.columns[4].name);

function spending(source: BehindSource, table: string, name: string, budget: number, cost: number, from: number, red: number): BehindItem[] {
  if (cost <= 0) return [];
  if (budget <= 0) return [{ source, kind: 'noBudget', level: 'yellow', table, name }];
  const pct = Math.round((1000 * cost) / budget) / 10;
  return pct > from ? [{ source, kind: 'overBudget', level: pct > red ? 'red' : 'yellow', table, name, pct }] : [];
}

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const dayNo = (s: unknown): number | null => (typeof s === 'string' && isIsoDate(s) ? Math.round(Date.parse(s.trim() + 'T00:00:00Z') / 86400000) : null);
const todayIso = () => new Date().toISOString().slice(0, 10);

function planItems(tables: Table[]): BehindItem[] {
  const f = findPlanTables(tables);
  const zeroCounts = !f.settings.length || f.settings[0].rows[0]?.[1] !== 0;
  const out: BehindItem[] = [];
  for (const t of f.plan) {
    const eff = (a: unknown) => (a === null || a === undefined || a === '' ? null : num(a) && (a !== 0 || zeroCounts) ? a : null);
    const rows = t.rows.filter((r) => typeof r[0] === 'string' && num(r[1]));
    const lastReported = rows.reduce((m, r) => (eff(r[4]) !== null && (r[1] as number) > m ? (r[1] as number) : m), 0);
    const byItem = new Map<string, typeof rows>();
    for (const r of rows) byItem.set(String(r[0]), [...(byItem.get(String(r[0])) ?? []), r]);
    for (const [name, rs] of byItem) {
      let plan = 0, done = 0;
      const lost: string[] = [];
      for (const r of rs.sort((a, b) => (a[1] as number) - (b[1] as number))) {
        const w = num(r[5]) ? r[5] : 1, a = eff(r[4]);
        if (a !== null && num(r[3])) { plan += r[3] * w; done += a * w; }
        else if (a === null && num(r[3]) && r[3] > 0 && (r[1] as number) < lastReported) lost.push(String(r[2] ?? r[1]));
      }
      if (plan > 0) {
        const pct = (100 * done) / plan;
        if (pct < GREEN_FROM) out.push({ source: 'plan', kind: 'behind', level: pct < YELLOW_FROM ? 'red' : 'yellow', table: t.name, name, pct: Math.round(pct * 10) / 10 });
      }
      // spending to date: only the months that have a cost, so a month not entered yet does not look like saving
      if (hasMoney(t)) {
        const spent = rs.filter((r) => num(r[7]));
        const total = (col: number) => spent.reduce((a, r) => a + (num(r[col]) ? (r[col] as number) : 0), 0);
        out.push(...spending('plan', t.name, name, total(6), total(7), OVER_FROM, OVER_RED));
      }
      if (lost.length) out.push({ source: 'plan', kind: 'missing', level: 'yellow', table: t.name, name, months: lost, count: lost.length });
    }
  }
  return out;
}

function taskItems(tables: Table[], today: string): BehindItem[] {
  const f = findProjectTables(tables);
  const asOf = dayNo(f.info[0]?.rows[0]?.[1]) ?? dayNo(today);
  if (asOf === null) return [];
  const out: BehindItem[] = [];
  for (const t of f.tasks) {
    for (const r of t.rows) {
      const progress = num(r[5]) ? r[5] : 0;
      if (progress >= 100) continue;
      const start = dayNo(r[3]), due = dayNo(r[4]);
      const base = { source: 'tasks' as const, table: t.name, name: String(r[0] ?? ''), owner: String(r[2] ?? ''), pct: progress };
      const blocked = r[7] === 1;
      if (due !== null && due < asOf) out.push({ ...base, kind: 'overdue', level: 'red', days: asOf - due, count: blocked ? 1 : 0 });
      else if (blocked) out.push({ ...base, kind: 'blocked', level: 'yellow' });
      else if (start !== null && due !== null && due > start && asOf > start) {
        const expected = Math.min(100, (100 * (asOf - start)) / (due - start));
        if (progress < expected - LATE_GAP) out.push({ ...base, kind: 'late', level: 'yellow', expected: Math.round(expected) });
      }
    }
  }
  return out;
}

function okrItems(tables: Table[]): BehindItem[] {
  const f = findOkrTables(tables);
  const out: BehindItem[] = [];
  for (const k of f.krs) {
    const seen = new Set<string>(), last = new Map<string, { no: number; v: number }>();
    for (const c of f.checkins) for (const r of c.rows) {
      if (!num(r[1]) || !num(r[3])) continue;
      seen.add(String(r[0]));
      const p = last.get(String(r[0]));
      if (!p || r[1] >= p.no) last.set(String(r[0]), { no: r[1], v: r[3] });
    }
    for (const r of k.rows) {
      const name = String(r[1]), start = Number(r[3]), target = Number(r[4]);
      const base = { source: 'okr' as const, table: k.name, name, owner: String(r[6] ?? '') };
      if (!seen.has(name)) { out.push({ ...base, kind: 'noCheckin', level: 'yellow' }); continue; }
      if (target === start) continue;
      const pct = (100 * ((last.get(name)?.v ?? start) - start)) / (target - start);
      if (pct < 0) out.push({ ...base, kind: 'wrongWay', level: 'red', pct: Math.round(pct * 10) / 10 });
    }
  }
  return out;
}

function budgetItems(tables: Table[]): BehindItem[] {
  const out: BehindItem[] = [];
  for (const t of findBudgetTables(tables)) {
    const rows = t.rows.filter((r) => num(r[2]));
    const lastReported = rows.reduce((m, r) => (num(r[5]) && (r[2] as number) > m ? (r[2] as number) : m), 0);
    const byMonth = new Map<number, { label: string; n: number }>();
    for (const r of rows) if ((r[2] as number) < lastReported && !num(r[5])) { const m = byMonth.get(r[2] as number) ?? { label: String(r[3] ?? r[2]), n: 0 }; m.n++; byMonth.set(r[2] as number, m); }
    for (const [, m] of [...byMonth].sort((a, b) => a[0] - b[0])) out.push({ source: 'budget', kind: 'missing', level: 'yellow', table: t.name, name: m.label, months: [m.label], count: m.n });
    if (!isSpending(t)) continue;
    const lines = new Map<string, { budget: number; cost: number }>();
    for (const r of rows) {
      if (!num(r[5])) continue;
      const key = String(r[1] ?? ''), x = lines.get(key) ?? { budget: 0, cost: 0 };
      x.budget += num(r[4]) ? r[4] : 0; x.cost += r[5];
      lines.set(key, x);
    }
    for (const [name, x] of lines) out.push(...spending('budget', t.name, name, x.budget, x.cost, LINE_OVER, LINE_RED));
  }
  return out;
}

const ORDER: BehindSource[] = ['plan', 'tasks', 'okr', 'budget'];
/** Everything that is behind, red first. `today` is only used by projects without an as-of date. */
export function behindPlan(tables: Table[], today: string = todayIso()): BehindItem[] {
  const all = [...planItems(tables), ...taskItems(tables, today), ...okrItems(tables), ...budgetItems(tables)];
  return all.sort((a, b) => (a.level === b.level ? 0 : a.level === 'red' ? -1 : 1) || ORDER.indexOf(a.source) - ORDER.indexOf(b.source));
}

/** Is there anything this check can look at? */
export function hasBehindTables(tables: Table[]): boolean {
  return findPlanTables(tables).plan.length > 0 || findProjectTables(tables).tasks.length > 0 || (findOkrTables(tables).krs.length > 0 && findOkrTables(tables).checkins.length > 0) || findBudgetTables(tables).length > 0;
}
