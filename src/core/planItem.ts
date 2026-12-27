// Adding an item to a plan-vs-actual project: one row in the items table and twelve monthly rows in the plan table.
import { hasMoney, monthlyBudgets } from './planMoney';
import type { Cell, Table } from './types';

const isNum = (t: string) => t === 'integer' || t === 'real';

/** Tables shaped like the template: items = (item, unit, weight[, budget]), plan = (item, month no, month, plan, actual[, record weight[, budget, cost]]). */
export function findPlanTables(tables: Table[]): { items: Table[]; plan: Table[]; settings: Table[] } {
  const items = tables.filter((t) => (t.columns.length === 3 || (t.columns.length === 4 && isNum(t.columns[3].type))) && t.columns[0].type === 'text' && t.columns[1].type === 'text' && isNum(t.columns[2].type));
  const plan = tables.filter((t) => (t.columns.length === 5 || ((t.columns.length === 6 || t.columns.length === 8) && t.columns.slice(5).every((c) => isNum(c.type)))) && t.columns[0].type === 'text' && t.columns[1].type === 'integer' && isNum(t.columns[3].type) && isNum(t.columns[4].type));
  const settings = tables.filter((t) => t.columns.length === 2 && t.columns[0].type === 'text' && isNum(t.columns[1].type) && t.rows.length === 1 && (t.rows[0][1] === 0 || t.rows[0][1] === 1));
  return { items, plan, settings };
}

export interface PlanItemInput { name: string; unit: string; weight: number; target: number; /** twelve relative shares; null = equal months */ season: number[] | null; whole: boolean; /** yearly budget of the item (money needed); optional */ budget?: number | null }
export type PlanItemError = 'no_name' | 'exists' | 'bad_target' | 'bad_weight' | 'bad_budget' | 'bad_season' | 'bad_tables';

/** Plan per month: shares of the yearly target, rounded, the last month takes the rest so the year adds up exactly. */
export function splitTarget(target: number, season: number[] | null, whole: boolean): number[] {
  const w = season ?? Array(12).fill(1);
  const tot = w.reduce((a, b) => a + b, 0);
  const r = (x: number) => (whole ? Math.round(x) : Math.round(x * 100) / 100);
  const out: number[] = [];
  let left = target;
  w.forEach((s, i) => { const p = i === 11 ? r(left) : r((target * s) / tot); out.push(p); left -= p; });
  return out;
}

export function addPlanItem(items: Table, plan: Table, o: PlanItemInput): { items: Table; plan: Table } | { error: PlanItemError } {
  const name = o.name.trim();
  if (!name) return { error: 'no_name' };
  if (items.rows.some((r) => String(r[0]).trim().toLowerCase() === name.toLowerCase())) return { error: 'exists' };
  if (!Number.isFinite(o.target) || o.target <= 0) return { error: 'bad_target' };
  if (!Number.isFinite(o.weight) || o.weight <= 0) return { error: 'bad_weight' };
  if (o.budget != null && (!Number.isFinite(o.budget) || o.budget < 0)) return { error: 'bad_budget' };
  if (o.season && (o.season.length !== 12 || o.season.some((x) => !Number.isFinite(x) || x < 0) || o.season.every((x) => x === 0))) return { error: 'bad_season' };
  if (!findPlanTables([items, plan]).items.includes(items) || !findPlanTables([items, plan]).plan.includes(plan)) return { error: 'bad_tables' };
  const labels = new Map<number, Cell>();
  for (const r of plan.rows) if (typeof r[1] === 'number' && !labels.has(r[1])) labels.set(r[1], r[2]);
  const per = splitTarget(o.target, o.season, o.whole);
  const money = hasMoney(plan) ? monthlyBudgets(o.budget ?? 0, per) : null;
  const rows: Cell[][] = per.map((p, i) => [name, i + 1, labels.get(i + 1) ?? String(i + 1).padStart(2, '0'), p, null, ...(plan.columns.length >= 6 ? [1] : []), ...(money ? [money[i], null] : [])]);
  return { items: { ...items, rows: [...items.rows, [name, o.unit.trim(), o.weight, ...(items.columns.length === 4 ? [o.budget ?? null] : [])]] }, plan: { ...plan, rows: [...plan.rows, ...rows] } };
}
