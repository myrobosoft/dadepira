// The year grid of a plan-vs-actual table: items as rows, months as columns, for typing or pasting a whole year at once.
import { parseResult } from './planMonth';
import { hasMoney } from './planMoney';
import type { Cell, Table } from './types';

export interface GridMonth { no: number; label: string }
export interface GridCell { /** rows of the plan table behind this cell; more than one = read only */ rows: number[]; plan: number | null; actual: number | null; budget: number | null; cost: number | null }
export interface Grid { items: string[]; months: GridMonth[]; cell: (item: string, month: number) => GridCell }
export type GridField = 'plan' | 'actual' | 'budget' | 'cost';
const COLUMN: Record<GridField, number> = { plan: 3, actual: 4, budget: 6, cost: 7 };
export interface GridEdit { item: string; month: number; field: GridField; value: number | null }

const key = (item: string, month: number) => `${month}\u0000${item}`;

function index(plan: Table) {
  const cells = new Map<string, number[]>();
  const labels = new Map<number, string>();
  const items: string[] = [];
  const seen = new Set<string>();
  plan.rows.forEach((r, i) => {
    const [item, month] = r;
    if (typeof item !== 'string' || typeof month !== 'number') return;
    if (!seen.has(item)) { seen.add(item); items.push(item); }
    if (!labels.has(month)) labels.set(month, String(r[2] ?? month));
    cells.set(key(item, month), [...(cells.get(key(item, month)) ?? []), i]);
  });
  return { cells, labels, items };
}
const labelOfMonth = (labels: Map<number, string>, no: number) => labels.get(no) ?? String(no).padStart(2, '0');

/** `extraItems`: names from the items table that may not have any monthly row yet. */
export function buildGrid(plan: Table, extraItems: string[] = []): Grid {
  const { cells, labels, items } = index(plan);
  for (const x of extraItems) if (x && !items.includes(x)) items.push(x);
  const last = Math.max(12, ...labels.keys());
  const months = Array.from({ length: last }, (_, k) => ({ no: k + 1, label: labelOfMonth(labels, k + 1) }));
  const sum = (rows: number[], col: number) => {
    const v = rows.map((i) => plan.rows[i][col]).filter((x): x is number => typeof x === 'number');
    return v.length ? v.reduce((a, b) => a + b, 0) : null;
  };
  return { items, months, cell: (item, month) => { const rows = cells.get(key(item, month)) ?? []; return { rows, plan: sum(rows, 3), actual: sum(rows, 4), budget: sum(rows, 6), cost: sum(rows, 7) }; } };
}

export const parseAmount = parseResult;

/** Writes the typed values into the plan table; a month without a row gets one as soon as it has a value. */
export function applyGrid(plan: Table, edits: GridEdit[]): { rows: Cell[][]; changed: number } {
  const { cells, labels } = index(plan);
  const rows = plan.rows.slice();
  const added = new Map<string, Cell[]>();
  let changed = 0;
  for (const e of edits) {
    const col = COLUMN[e.field];
    if (col >= plan.columns.length) continue;
    const k = key(e.item, e.month);
    const at = cells.get(k) ?? [];
    if (at.length > 1) continue;
    if (at.length === 1) {
      if ((rows[at[0]][col] ?? null) === e.value) continue;
      const row = rows[at[0]].slice();
      row[col] = e.value;
      rows[at[0]] = row;
    } else {
      if (e.value === null) continue;
      let row = added.get(k);
      if (!row) {
        row = [e.item, e.month, labelOfMonth(labels, e.month), null, null, ...(plan.columns.length >= 6 ? [1] : []), ...(hasMoney(plan) ? [null, null] : [])];
        added.set(k, row);
      }
      row[col] = e.value;
    }
    changed++;
  }
  return { rows: [...rows, ...added.values()], changed };
}

/** A copied range of cells (tabs and new lines); null for a single value. */
export function parseBlock(text: string): string[][] | null {
  const t = text.replace(/\r/g, '').replace(/\n+$/, '');
  return /[\t\n]/.test(t) ? t.split('\n').map((l) => l.split('\t')) : null;
}
