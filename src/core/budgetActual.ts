// Budget vs actual: quick entry of one month's actuals. Table = category, line, month no, month, budget, actual.
import type { Cell, Table } from './types';

const isNum = (t: string) => t === 'integer' || t === 'real';

export function findBudgetTables(tables: Table[]): Table[] {
  return tables.filter((t) => t.columns.length === 6 && t.columns[0].type === 'text' && t.columns[1].type === 'text' && isNum(t.columns[2].type) && t.columns[3].type === 'text' && isNum(t.columns[4].type) && isNum(t.columns[5].type));
}

export interface BudgetMonth { no: number; label: string }
export interface MonthLine { rowIndex: number; category: string; line: string; budget: number; actual: number | null }

/** The months that appear in the table, in month order. */
export function budgetMonthsOf(t: Table): BudgetMonth[] {
  const m = new Map<number, string>();
  for (const r of t.rows) if (typeof r[2] === 'number' && !m.has(r[2])) m.set(r[2], String(r[3] ?? r[2]));
  return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([no, label]) => ({ no, label }));
}

/** First month in which some line still has no actual (the month to enter next); the last month when all are filled. */
export function nextMonth(t: Table): number | null {
  const ms = budgetMonthsOf(t);
  if (!ms.length) return null;
  for (const m of ms) if (t.rows.some((r) => r[2] === m.no && r[5] === null)) return m.no;
  return ms[ms.length - 1].no;
}

export function linesOfMonth(t: Table, month: number): MonthLine[] {
  const out: MonthLine[] = [];
  t.rows.forEach((r, i) => { if (r[2] === month) out.push({ rowIndex: i, category: String(r[0] ?? ''), line: String(r[1] ?? ''), budget: typeof r[4] === 'number' ? r[4] : 0, actual: typeof r[5] === 'number' ? r[5] : null }); });
  return out;
}

/** Writes the given actuals (row index → value). Unchanged values are not counted. */
export function applyActuals(t: Table, values: Record<number, number>): { rows: Cell[][]; changed: number } {
  let changed = 0;
  const rows = t.rows.map((r) => r.slice());
  for (const [k, v] of Object.entries(values)) {
    const row = rows[Number(k)];
    if (!row || !Number.isFinite(v)) continue;
    if (row[5] !== v) { row[5] = v; changed++; }
  }
  return { rows, changed };
}
