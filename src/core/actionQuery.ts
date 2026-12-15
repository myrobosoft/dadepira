// Action queries (Access style): UPDATE / INSERT / DELETE / make-table. Nothing is changed by running one:
// the statement runs on a scratch copy of the tables, the difference becomes a *plan* (counts + examples + design
// violations) and only an explicit "Apply" puts the plan's rows into the project. The SELECT-only engine is untouched.
import { expandSqlStats } from './sqlExtra';
import { SQL_TYPE, canonJalaliLiterals, stripSqlNoise, SqlError } from './engine';
import type { DriverFactory } from './engine';
import { expandSqlMacros } from './sqlMacros';
import { qi } from './sqlBuilder';
import { checkRow, describeError, fillRow, hardErrors, hasDesign } from './tableDesign';
import { tableFromResult } from './importers';
import { integrityViolations, planDelete, planKeyChange } from './integrity';
import type { Cell, Relation, Table } from './types';

export type ActionKind = 'update' | 'insert' | 'delete' | 'make';

const NAME = String.raw`("(?:[^"]|"")+"|\x60[^\x60]+\x60|\[[^\]]+\]|[^\s("\x60\[;,]+)`;
const RES: Record<ActionKind, RegExp> = {
  update: new RegExp(String.raw`^update\s+(?:or\s+\w+\s+)?${NAME}`, 'i'),
  insert: new RegExp(String.raw`^(?:insert|replace)\s+(?:or\s+\w+\s+)?(?:into\s+)?${NAME}`, 'i'),
  delete: new RegExp(String.raw`^delete\s+from\s+${NAME}`, 'i'),
  make: new RegExp(String.raw`^create\s+table\s+(?:if\s+not\s+exists\s+)?${NAME}\s+as\s`, 'i'),
};

function unquote(n: string): string {
  if (n.startsWith('"')) return n.slice(1, -1).replace(/""/g, '"');
  if (n.startsWith('`') || n.startsWith('[')) return n.slice(1, -1);
  return n;
}

/** Is `sql` an action query? Returns its kind and the table it writes to, or null (a SELECT or anything else). */
export function classifyAction(sql: string): { kind: ActionKind; table: string } | null {
  const text = sql.replace(/^(?:\s+|--[^\n]*\n|\/\*[\s\S]*?\*\/)+/, '').replace(/;\s*$/, '');
  for (const kind of Object.keys(RES) as ActionKind[]) {
    const m = RES[kind].exec(text);
    if (m) return { kind, table: unquote(m[1]) };
  }
  return null;
}

export interface PlanChange { kind: 'update' | 'insert' | 'delete'; row: number | null; before: Cell[] | null; after: Cell[] | null }
export interface ActionPlan {
  kind: ActionKind;
  table: string;
  sql: string;
  /** The table as it was when planned (null for make-table); apply refuses if it has changed since. */
  before: Table | null;
  after: Table;
  updated: number;
  inserted: number;
  deleted: number;
  changes: PlanChange[];
  /** Why the statement cannot be applied (design violations). Empty = can be applied. */
  violations: string[];
  /** Other tables changed by the relation rules (cascade delete / key change / emptied keys): the whole new table list. */
  cascade?: { tables: Table[]; counts: Record<string, number>; nulled: number; base: Table[] };
}

const same = (a: Cell, b: Cell) => a === b || (typeof a === 'number' && typeof b === 'number' && Number.isNaN(a) && Number.isNaN(b));
const MAX_SAMPLE = 200;

/** Runs `sql` on a scratch database and returns the plan. Throws SqlError for anything that is not exactly one action query. */
export async function planAction(sql: string, tables: Table[], factory: DriverFactory, fa = false, now = new Date(), relations: Relation[] = []): Promise<ActionPlan> {
  const clean = stripSqlNoise(sql).trim();
  if (clean === '') throw new SqlError('empty', 'empty');
  if (clean.split(';').filter((p) => p.trim() !== '').length > 1) throw new SqlError('multiple', 'multiple');
  const info = classifyAction(sql);
  if (!info) throw new SqlError('readonly', 'readonly');
  const before = tables.find((t) => t.name === info.table) ?? null;
  if (info.kind !== 'make' && !before) throw new SqlError('engine', fa ? `جدول «${info.table}» وجود ندارد.` : `Table “${info.table}” does not exist.`);
  if (info.kind === 'make' && before) throw new SqlError('engine', fa ? `جدول «${info.table}» از قبل هست؛ نام دیگری بدهید.` : `Table “${info.table}” already exists; choose another name.`);

  const text = expandSqlStats(expandSqlMacros(canonJalaliLiterals(sql))).replace(/;\s*$/, '');
  const driver = await factory();
  let cols: string[]; let out: Cell[][];
  try {
    for (const t of tables) {
      driver.exec(`CREATE TABLE ${qi(t.name)} (${t.columns.map((c) => `${qi(c.name)} ${SQL_TYPE[c.type]}`).join(', ')})`);
      if (t.rows.length && t.columns.length) driver.insertMany(`INSERT INTO ${qi(t.name)} VALUES (${t.columns.map(() => '?').join(', ')})`, t.rows);
    }
    try { driver.exec(text); } catch (e) { throw new SqlError('engine', e instanceof Error ? e.message : String(e)); }
    const r = driver.query(`SELECT rowid, * FROM ${qi(info.table)} ORDER BY rowid`, Number.MAX_SAFE_INTEGER);
    cols = r.columns.slice(1); out = r.rows;
  } finally { driver.close(); }

  if (info.kind === 'make') {
    const tb = tableFromResult(info.table, cols, out.map((r) => r.slice(1)));
    return { kind: 'make', table: info.table, sql, before: null, after: tb, updated: 0, inserted: tb.rows.length, deleted: 0, violations: [], changes: tb.rows.slice(0, MAX_SAMPLE).map((r, i) => ({ kind: 'insert' as const, row: i, before: null, after: r })) };
  }

  const t0 = before!;
  const n = t0.rows.length;
  const seen = new Set<number>();
  const rows: Cell[][] = [];
  const kinds: ('same' | 'update' | 'insert')[] = [];
  const changes: PlanChange[] = [];
  const changedCols: number[][] = [];
  let updated = 0; let inserted = 0;
  for (const r of out) {
    const rid = r[0] as number;
    const cells = r.slice(1);
    if (rid >= 1 && rid <= n && !seen.has(rid)) {
      seen.add(rid);
      const old = t0.rows[rid - 1];
      const diff = cells.map((v, i) => (same(v, old[i] ?? null) ? -1 : i)).filter((i) => i >= 0);
      rows.push(cells); kinds.push(diff.length ? 'update' : 'same'); changedCols.push(diff);
      if (diff.length) { updated++; if (changes.length < MAX_SAMPLE) changes.push({ kind: 'update', row: rid - 1, before: old, after: cells }); }
    } else {
      rows.push(cells); kinds.push('insert'); changedCols.push([]); inserted++;
    }
  }
  let deleted = 0;
  for (let i = 1; i <= n; i++) if (!seen.has(i)) { deleted++; if (changes.length < MAX_SAMPLE) changes.push({ kind: 'delete', row: i - 1, before: t0.rows[i - 1], after: null }); }

  // The table design decides: defaults and autonumbers for new rows, then every changed row is checked against the final table.
  const violations: string[] = [];
  const viol = (m: string) => { if (violations.length < 20) violations.push(m); };
  if (hasDesign(t0)) {
    const result: Cell[][] = [];
    rows.forEach((r, i) => {
      if (kinds[i] !== 'insert') { result.push(r); return; }
      const filled = fillRow({ ...t0, rows: result }, r, now);
      // a number typed for an autonumber stays as typed: if it is taken, the checks below refuse it
      t0.columns.forEach((c, k) => { if (c.spec?.auto && r[k] !== null && r[k] !== undefined) filled[k] = r[k]; });
      result.push(filled);
    });
    result.forEach((cells, i) => {
      if (kinds[i] === 'same') return;
      const at = `${fa ? 'ردیف' : 'Row'} ${i + 1}: `;
      if (kinds[i] === 'update') for (const c of changedCols[i]) if (t0.columns[c].spec?.auto) viol(at + describeError(t0, { code: 'auto', col: c }, fa));
      for (const e of hardErrors(checkRow(t0, cells, i, [], result))) viol(at + describeError(t0, e, fa));
    });
    rows.splice(0, rows.length, ...result);
  }
  let cascade: ActionPlan['cascade'];
  if (relations.length) {
    for (const m of integrityViolations(tables, relations, info.table, t0, { ...t0, rows }, fa, true)) viol(m);
    // parents that are deleted or change their key: the relation rules decide (refuse / cascade / empty)
    const deletedIdx = t0.rows.map((_, i) => i).filter((i) => !seen.has(i + 1));
    const counts: Record<string, number> = {};
    let nulled = 0;
    let next: Table[] | null = null;
    if (deletedIdx.length) {
      const d = planDelete(tables, relations, info.table, deletedIdx, fa);
      if (d.blocked) viol(d.blocked);
      else if (Object.keys(d.cascaded).length || d.nulled) { next = d.tables; Object.assign(counts, d.cascaded); nulled += d.nulled; }
    }
    if (info.kind === 'update') {
      let cur = next ?? tables;
      let touched = false;
      out.forEach((r) => {
        const rid = r[0] as number;
        if (rid < 1 || rid > n) return;
        const old = t0.rows[rid - 1];
        const cells = r.slice(1);
        cells.forEach((v, c) => {
          if (same(v, old[c] ?? null)) return;
          const k = planKeyChange(cur, relations, info.table, rid - 1, c, v, fa);
          if (k.blocked) { viol(k.blocked); return; }
          if (k.updated) { cur = k.tables; touched = true; counts['↻'] = (counts['↻'] ?? 0) + k.updated; }
        });
      });
      if (touched) next = cur;
    }
    if (next && !violations.length) cascade = { tables: next.map((x) => (x.name === info.table ? { ...x, rows } : x)), counts, nulled, base: tables };
  }
  changes.push(...rows.flatMap((r, i) => (kinds[i] === 'insert' ? [{ kind: 'insert' as const, row: null, before: null, after: r }] : [])).slice(0, MAX_SAMPLE));
  return { kind: info.kind, table: info.table, sql, before: t0, after: { ...t0, rows }, updated, inserted, deleted, changes, violations, cascade };
}
