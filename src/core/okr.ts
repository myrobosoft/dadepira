// OKR project: objectives (3 text columns), key results (objective, key result, unit, start, target, weight, owner) and
// check-ins (key result, check-in no, label, value, note). A check-in adds new rows; earlier rows are never changed.
import type { Cell, Table } from './types';

const isNum = (t: string) => t === 'integer' || t === 'real';

export function findOkrTables(tables: Table[]): { krs: Table[]; checkins: Table[] } {
  const krs = tables.filter((t) => t.columns.length === 7 && t.columns[0].type === 'text' && t.columns[1].type === 'text' && t.columns[2].type === 'text' && isNum(t.columns[3].type) && isNum(t.columns[4].type) && isNum(t.columns[5].type) && t.columns[6].type === 'text');
  const checkins = tables.filter((t) => t.columns.length === 5 && t.columns[0].type === 'text' && t.columns[1].type === 'integer' && t.columns[2].type === 'text' && isNum(t.columns[3].type) && t.columns[4].type === 'text');
  return { krs, checkins };
}

export interface KrRow { kr: string; unit: string; start: number; target: number; current: number; progress: number | null }

/** Latest value per key result (start when nothing was recorded) and the progress it implies, uncapped. */
export function currentState(krs: Table, checkins: Table): KrRow[] {
  const last = new Map<string, { no: number; v: number }>();
  for (const r of checkins.rows) {
    if (typeof r[1] !== 'number' || typeof r[3] !== 'number') continue;
    const k = String(r[0]);
    const p = last.get(k);
    if (!p || r[1] >= p.no) last.set(k, { no: r[1], v: r[3] });
  }
  return krs.rows.map((r) => {
    const start = Number(r[3]), target = Number(r[4]);
    const cur = last.get(String(r[1]))?.v ?? start;
    return { kr: String(r[1]), unit: String(r[2] ?? ''), start, target, current: cur, progress: target === start ? null : (100 * (cur - start)) / (target - start) };
  });
}

export function nextCheckinNo(checkins: Table): number {
  return checkins.rows.reduce((m, r) => (typeof r[1] === 'number' && r[1] > m ? r[1] : m), 0) + 1;
}

/** Label for the next check-in: the last label with its trailing number counted up ("W08" → "W09"), else the number. */
export function nextLabel(checkins: Table): string {
  const no = nextCheckinNo(checkins);
  let best: { no: number; label: string } | null = null;
  for (const r of checkins.rows) if (typeof r[1] === 'number' && typeof r[2] === 'string' && (!best || r[1] >= best.no)) best = { no: r[1], label: r[2] };
  const m = best ? /^(.*?)(\d+)(\D*)$/.exec(best.label) : null;
  if (!m) return String(no);
  return `${m[1]}${String(Number(m[2]) + (no - best!.no)).padStart(m[2].length, '0')}${m[3]}`;
}

/** Parses a typed value: a number (negatives allowed), or '' for "no new value". */
export function parseValue(s: string): number | null | 'bad' {
  const t = s.trim().replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0)).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/٫/g, '.').replace(/٬|,/g, '');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : 'bad';
}

export type CheckinError = 'no_label' | 'nothing' | 'bad_tables';

/** Adds one check-in: a row for every key result that got a value. */
export function addCheckin(checkins: Table, values: Record<string, number>, label: string, notes: Record<string, string> = {}): { table: Table; added: number } | { error: CheckinError } {
  if (!findOkrTables([checkins]).checkins.length) return { error: 'bad_tables' };
  if (!label.trim()) return { error: 'no_label' };
  const no = nextCheckinNo(checkins);
  const rows: Cell[][] = Object.entries(values).map(([k, v]) => [k, no, label.trim(), v, notes[k]?.trim() ? notes[k].trim() : null]);
  if (!rows.length) return { error: 'nothing' };
  return { table: { ...checkins, rows: [...checkins.rows, ...rows] }, added: rows.length };
}
