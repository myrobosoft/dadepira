// Money of a plan: every monthly row may also carry a budget (0 or more) and the money actually spent.
// Plan table with money = (item, month no, month, plan, actual, record weight, budget, cost).
import type { Cell, Table } from './types';

export const hasMoney = (plan: Table) => plan.columns.length === 8;

/** Spreads a yearly budget over months like `shares` (equal parts when all are zero); adds up exactly, never negative. */
export function monthlyBudgets(total: number, shares: number[]): number[] {
  const sum = shares.reduce((a, b) => a + b, 0);
  const w = sum > 0 ? shares : shares.map(() => 1);
  const all = sum > 0 ? sum : w.length;
  const k = Number.isInteger(total) ? 1 : 100;
  let run = 0, before = 0;
  return w.map((x) => {
    run += x;
    const upTo = Math.round((total * k * run) / all) / k;
    const part = Math.round((upTo - before) * 100) / 100;
    before = upTo;
    return part;
  });
}

/** Adds the budget and cost columns; the budget of each month starts from the item's yearly budget, spread like its plan. */
export function addPlanMoney(plan: Table, items: Table[], names: { weight: string; budget: string; cost: string }): Table {
  if (hasMoney(plan)) return plan;
  const yearly = new Map<string, number>();
  for (const t of items) if (t.columns.length === 4) for (const r of t.rows) if (typeof r[3] === 'number' && r[3] > 0) yearly.set(String(r[0]), r[3]);
  const byItem = new Map<string, number[]>();
  plan.rows.forEach((r, i) => byItem.set(String(r[0]), [...(byItem.get(String(r[0])) ?? []), i]));
  const budget: number[] = plan.rows.map(() => 0);
  for (const [name, at] of byItem) {
    const parts = monthlyBudgets(yearly.get(name) ?? 0, at.map((i) => (typeof plan.rows[i][3] === 'number' ? Math.max(0, plan.rows[i][3] as number) : 0)));
    at.forEach((i, n) => { budget[i] = parts[n]; });
  }
  const hasW = plan.columns.length === 6;
  return {
    ...plan,
    columns: [...plan.columns, ...(hasW ? [] : [{ name: names.weight, type: 'real' as const }]), { name: names.budget, type: 'real' }, { name: names.cost, type: 'real' }],
    rows: plan.rows.map((r, i): Cell[] => [...r.slice(0, 5), hasW ? r[5] : 1, budget[i], null]),
  };
}
