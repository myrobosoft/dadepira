// Risk register: quick edit of probability / impact / status and quick add of a new risk.
// Table = ID, Risk, Category, Owner, Probability, Impact, Target probability, Target impact, Status, Mitigation.
import type { Cell, Table } from './types';

const isNum = (t: string) => t === 'integer' || t === 'real';

export function findRiskTables(tables: Table[]): Table[] {
  return tables.filter((t) => t.columns.length === 10 && [0, 1, 2, 3, 8, 9].every((i) => t.columns[i].type === 'text') && [4, 5, 6, 7].every((i) => isNum(t.columns[i].type)));
}

export interface RiskRow { rowIndex: number; id: string; risk: string; prob: number; impact: number; status: string }
export interface RiskUpdate { prob?: number; impact?: number; status?: string }
export interface NewRisk { risk: string; category: string; owner: string; prob: number; impact: number; tProb: number; tImpact: number; status: string; mitigation: string }

const valid = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 5;

export const riskRows = (t: Table): RiskRow[] =>
  t.rows.map((r, i) => ({ rowIndex: i, id: String(r[0] ?? ''), risk: String(r[1] ?? ''), prob: Number(r[4]) || 0, impact: Number(r[5]) || 0, status: String(r[8] ?? '') }));

/** The status words already used in the table, in order of first appearance. */
export function statusOptions(t: Table): string[] {
  const out: string[] = [];
  for (const r of t.rows) { const s = String(r[8] ?? ''); if (s && !out.includes(s)) out.push(s); }
  return out;
}

/** Applies probability / impact (whole numbers 1–5) and status changes keyed by row index. */
export function applyRiskUpdates(t: Table, updates: Record<number, RiskUpdate>): { rows: Cell[][]; changed: number } | { error: 'range'; rowIndex: number } {
  let changed = 0;
  const rows = t.rows.map((r) => r.slice());
  for (const [k, u] of Object.entries(updates)) {
    const i = Number(k);
    const row = rows[i];
    if (!row) continue;
    let ch = false;
    if (u.prob !== undefined) { if (!valid(u.prob)) return { error: 'range', rowIndex: i }; if (row[4] !== u.prob) { row[4] = u.prob; ch = true; } }
    if (u.impact !== undefined) { if (!valid(u.impact)) return { error: 'range', rowIndex: i }; if (row[5] !== u.impact) { row[5] = u.impact; ch = true; } }
    if (u.status !== undefined && u.status !== '' && row[8] !== u.status) { row[8] = u.status; ch = true; }
    if (ch) changed++;
  }
  return { rows, changed };
}

/** Next ID: the prefix of the last ID that ends in a number, plus the highest number + 1 (R9 → R10). */
export function nextRiskId(t: Table): string {
  let prefix = 'R', max = 0;
  for (const r of t.rows) {
    const m = /^(.*?)(\d+)$/.exec(String(r[0] ?? '').trim());
    if (m) { prefix = m[1]; max = Math.max(max, Number(m[2])); }
  }
  return `${prefix}${max + 1}`;
}

export function addRisk(t: Table, n: NewRisk): { table: Table; id: string } | { error: 'name' | 'range' } {
  if (!n.risk.trim()) return { error: 'name' };
  if (![n.prob, n.impact, n.tProb, n.tImpact].every(valid)) return { error: 'range' };
  const id = nextRiskId(t);
  return { table: { ...t, rows: [...t.rows, [id, n.risk.trim(), n.category.trim(), n.owner.trim(), n.prob, n.impact, n.tProb, n.tImpact, n.status, n.mitigation.trim()]] }, id };
}
