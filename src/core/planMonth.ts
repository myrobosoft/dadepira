// Entering the results of one month for every plan item at once.
import type { Cell, Table } from './types';

export interface MonthInfo { no: number; label: string }

export function monthsOf(plan: Table): MonthInfo[] {
  const m = new Map<number, string>();
  for (const r of plan.rows) if (typeof r[1] === 'number' && !m.has(r[1])) m.set(r[1], String(r[2] ?? r[1]));
  return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([no, label]) => ({ no, label }));
}

/** The first month that still has an item with a plan and no result; otherwise the last month. */
export function suggestMonth(plan: Table): number {
  const ms = monthsOf(plan);
  for (const m of ms) if (plan.rows.some((r) => r[1] === m.no && typeof r[3] === 'number' && r[3] > 0 && (r[4] === null || r[4] === undefined || r[4] === ''))) return m.no;
  return ms.length ? ms[ms.length - 1].no : 1;
}

export interface MonthRow { item: string; plan: number | null; actual: Cell; /** weight of this record (1 when the table has no weight column or the cell is empty) */ weight: number; rowIndex: number }

/** Does the plan table have the optional weight column (6th)? */
export const hasRecordWeight = (plan: Table) => plan.columns.length >= 6;
export function monthRows(plan: Table, monthNo: number): MonthRow[] {
  const out: MonthRow[] = [];
  plan.rows.forEach((r, i) => { if (r[1] === monthNo) out.push({ item: String(r[0]), plan: typeof r[3] === 'number' ? r[3] : null, actual: r[4] ?? null, weight: typeof r[5] === 'number' ? r[5] : 1, rowIndex: i }); });
  return out;
}

/** `values[rowIndex]`: a number sets the result, null clears it, a missing key leaves the row alone.
 *  `weights[rowIndex]` (only for tables with a weight column): a number ≥ 0 sets the record weight. */
export function recordMonth(plan: Table, values: Record<number, number | null>, weights: Record<number, number> = {}): { rows: Cell[][]; changed: number } {
  let changed = 0;
  const wc = hasRecordWeight(plan);
  const rows = plan.rows.map((r, i) => {
    const setV = i in values && (r[4] ?? null) !== values[i];
    const setW = wc && i in weights && (typeof r[5] === 'number' ? r[5] : 1) !== weights[i];
    if (!setV && !setW) return r;
    changed++;
    const c = r.slice();
    if (setV) c[4] = values[i];
    if (setW) c[5] = weights[i];
    return c;
  });
  return { rows, changed };
}

/** Typed record weight: "" = leave as is (null), a number ≥ 0 = weight (0 leaves the record out), anything else = invalid. */
export function parseWeight(text: string): number | null | 'bad' {
  const v = parseResult(text);
  return v;
}

/** Parses typed text: "" = not reported, a number (also with Persian digits / decimal comma) = result, anything else = invalid. */
export function parseResult(text: string): number | null | 'bad' {
  const t = text.trim().replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[٫,]/g, '.');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : 'bad';
}
