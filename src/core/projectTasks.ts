// Project tasks: quick progress update. Tasks table = task, phase, owner, start, due, progress %, effort, blocked; info table = name, text value (as-of date).
import type { Cell, Table } from './types';

const isNum = (t: string) => t === 'integer' || t === 'real';
const isDate = (t: string) => t === 'date' || t === 'text';

export function findProjectTables(tables: Table[]): { tasks: Table[]; info: Table[] } {
  const tasks = tables.filter((t) => t.columns.length === 8 && t.columns[0].type === 'text' && t.columns[1].type === 'text' && t.columns[2].type === 'text' && isDate(t.columns[3].type) && isDate(t.columns[4].type) && isNum(t.columns[5].type) && isNum(t.columns[6].type) && isNum(t.columns[7].type));
  const info = tables.filter((t) => t.columns.length === 2 && t.columns[0].type === 'text' && t.columns[1].type === 'text' && t.rows.length >= 1 && isIsoDate(String(t.rows[0][1] ?? '')));
  return { tasks, info };
}

export function isIsoDate(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.trim());
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

export interface TaskUpdate { progress?: number; blocked?: 0 | 1 }
export interface OpenTask { rowIndex: number; task: string; phase: string; owner: string; due: string; progress: number; blocked: number }

/** Tasks that are not finished (progress below 100), in table order. */
export function openTasks(t: Table): OpenTask[] {
  const out: OpenTask[] = [];
  t.rows.forEach((r, i) => {
    const p = typeof r[5] === 'number' ? r[5] : 0;
    if (p < 100) out.push({ rowIndex: i, task: String(r[0] ?? ''), phase: String(r[1] ?? ''), owner: String(r[2] ?? ''), due: String(r[4] ?? ''), progress: p, blocked: r[7] === 1 ? 1 : 0 });
  });
  return out;
}

/** Applies typed progress / blocked changes; progress must be 0–100. Returns the new rows and how many changed. */
export function applyTaskUpdates(t: Table, updates: Record<number, TaskUpdate>): { rows: Cell[][]; changed: number } | { error: 'range'; rowIndex: number } {
  let changed = 0;
  const rows = t.rows.map((r) => r.slice());
  for (const [k, u] of Object.entries(updates)) {
    const i = Number(k);
    const row = rows[i];
    if (!row) continue;
    let ch = false;
    if (u.progress !== undefined) {
      if (!Number.isFinite(u.progress) || u.progress < 0 || u.progress > 100) return { error: 'range', rowIndex: i };
      if (row[5] !== u.progress) { row[5] = u.progress; ch = true; }
    }
    if (u.blocked !== undefined && (row[7] === 1 ? 1 : 0) !== u.blocked) { row[7] = u.blocked; ch = true; }
    if (ch) changed++;
  }
  return { rows, changed };
}

/** Sets the as-of date (first row, second column) of the info table. */
export function setAsOf(info: Table, date: string): Table | null {
  const d = date.trim();
  if (!isIsoDate(d) || !info.rows.length) return null;
  return { ...info, rows: info.rows.map((r, i) => (i === 0 ? [r[0], d] : r)) };
}
