// Add imported rows to a table that already exists (the next measurement of the same instrument).
import type { Cell, Table } from './types';
import { coerce } from './typeDetect';

const key = (s: string) => s.trim().toLowerCase();

export interface AppendPlan {
  /** index in the incoming table for every column of the existing table (-1 = not in the new data) */
  map: number[];
  matched: number;
  /** names in the new data that the existing table does not have (they are left out) */
  extra: string[];
  /** names of the existing table that the new data does not have (they stay empty) */
  missing: string[];
}

export function planAppend(existing: Table, incoming: Table): AppendPlan {
  const pos = new Map<string, number>();
  incoming.columns.forEach((c, i) => { if (!pos.has(key(c.name))) pos.set(key(c.name), i); });
  const map = existing.columns.map((c) => pos.get(key(c.name)) ?? -1);
  const used = new Set(map.filter((i) => i >= 0));
  return {
    map,
    matched: map.filter((i) => i >= 0).length,
    extra: incoming.columns.filter((_, i) => !used.has(i)).map((c) => c.name),
    missing: existing.columns.filter((_, i) => map[i] < 0).map((c) => c.name),
  };
}

/** New rows converted to the existing column types. A value that does not fit becomes empty and is counted in `bad`. */
export function mergeIncoming(existing: Table, incoming: Table): { rows: Cell[][]; added: number; bad: number; plan: AppendPlan } {
  const plan = planAppend(existing, incoming);
  let bad = 0;
  const add = incoming.rows.map((r) => existing.columns.map((c, i) => {
    const j = plan.map[i];
    if (j < 0) return null;
    const v = r[j];
    if (v === null || v === undefined || v === '') return null;
    if (incoming.columns[j].type === c.type) return v;
    const x = coerce(typeof v === 'number' ? String(v) : v, c.type);
    if (x === undefined) { bad++; return null; }
    return x;
  }));
  return { rows: [...existing.rows, ...add], added: add.length, bad, plan };
}
