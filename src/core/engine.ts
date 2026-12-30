import { indexColumns } from './tableDesign';
import { ddStat, expandSqlStats, needsJalali, needsStat, sqlJalaliFunctions } from './sqlExtra';
import { mcdmSqlFunctions, sqlDecisions } from './mcdm/sqlFuncs';
import { qi } from './sqlBuilder';
import { persianOrderBy, persianSortKey } from './persianSort';
import { normalizeDigits, normalizeJdate } from './typeDetect';
import type { Cell, ColType, QueryResult, Table } from './types';
import { XlError } from './a1';
import type { Res } from './formula';
import { expandSqlMacros } from './sqlMacros';
import { isTransform, parseTransform, pivotRows } from './crosstab';
import { looseNumber } from './typeDetect';
import { lastUdfError, rewriteUdfCalls, udfFlush, udfNames, udfPeek, udfPending, udfTrusted } from './udf';

/**
 * Minimal contract the app needs from an SQLite-compatible engine.
 * The browser uses sql.js (see sqljsDriver.ts); tests use node:sqlite.
 */
export interface SqlDriver {
  exec(sql: string): void;
  insertMany(sql: string, rows: Cell[][]): void;
  query(sql: string, maxRows: number): { columns: string[]; rows: Cell[][]; truncated: boolean };
  close(): void;
  /** Registers a scalar SQL function (optional: used for custom JavaScript functions). */
  registerFunction?(name: string, fn: (...args: unknown[]) => unknown): void;
}

export type DriverFactory = () => Promise<SqlDriver> | SqlDriver;

export const SQL_TYPE: Record<ColType, string> = {
  integer: 'INTEGER',
  real: 'REAL',
  text: 'TEXT',
  date: 'TEXT',
  jdate: 'TEXT',
  image: 'TEXT',
  file: 'TEXT',
  boolean: 'INTEGER',
};

export class SqlError extends Error {
  code: 'multiple' | 'readonly' | 'empty' | 'engine';
  constructor(code: SqlError['code'], message: string) {
    super(message);
    this.code = code;
  }
}

/** Removes comments and string/identifier contents so structure checks are not fooled by them. */
export function stripSqlNoise(sql: string): string {
  let out = '';
  let i = 0;
  const n = sql.length;
  while (i < n) {
    const ch = sql[i];
    const next = sql[i + 1];
    if (ch === '-' && next === '-') {
      while (i < n && sql[i] !== '\n') i++;
    } else if (ch === '/' && next === '*') {
      i += 2;
      while (i < n && !(sql[i] === '*' && sql[i + 1] === '/')) i++;
      i += 2;
      out += ' ';
    } else if (ch === "'" || ch === '"' || ch === '`') {
      const q = ch;
      i++;
      while (i < n) {
        if (sql[i] === q) {
          if (sql[i + 1] === q) {
            i += 2;
            continue;
          }
          break;
        }
        i++;
      }
      i++;
      out += `${q}${q}`;
    } else if (ch === '[') {
      while (i < n && sql[i] !== ']') i++;
      i++;
      out += '[]';
    } else {
      out += ch;
      i++;
    }
  }
  return out;
}

/**
 * A Persian keyboard types «،», «؛» and ۱۲۳ where SQL needs , ; and 123. Outside quotes and comments these are only ever mistakes,
 * so they are read as meant. Digits that are part of a name (جدول۱) are left alone.
 */
export function latinPunctuation(sql: string): string {
  if (!/[\u060C\u061B\u06F0-\u06F9\u0660-\u0669]/.test(sql)) return sql;
  return sql.replace(/'(?:[^']|'')*'|"(?:[^"]|"")*"|`[^`]*`|\[[^\]]*\]|--[^\n]*|\/\*[\s\S]*?\*\/|[\p{L}\p{N}_]+(?:[\u066B.][\p{N}]+)?|،|؛/gu, (m) => {
    if (m === '،') return ',';
    if (m === '؛') return ';';
    return /^[\u06F0-\u06F9\u0660-\u0669]+(?:[\u066B.][\u06F0-\u06F9\u0660-\u06690-9]+)?$/.test(m) ? normalizeDigits(m) : m;
  });
}

/** Throws unless `sql` is exactly one read-only statement. */
export function assertReadOnlySingle(sql: string): void {
  const clean = stripSqlNoise(sql).trim();
  if (clean === '') throw new SqlError('empty', 'empty');
  const parts = clean.split(';').filter((p) => p.trim() !== '');
  if (parts.length > 1) throw new SqlError('multiple', 'multiple');
  if (!/^\(*\s*(select|with|values)\b/i.test(parts[0])) throw new SqlError('readonly', 'readonly');
}

export class Engine {
  private driver: SqlDriver | null = null;
  private loadedVersion = -1;
  private building: Promise<void> | null = null;

  constructor(private factory: DriverFactory) {}

  /**
   * Brings the in-memory database up to date. With `needed`, only those tables are (re)loaded: a dashboard that
   * reads one table no longer pays for inserting every other table, which is what made big projects slow to open.
   */
  async ensure(tables: Table[], version: number, needed?: Set<string>): Promise<void> {
    const want = (): string[] => (needed ? [...needed] : tables.map((t) => t.name));
    const fresh = () =>
      !!this.driver &&
      this.loadedVersion === version &&
      want().every((n) => {
        const t = tables.find((x) => x.name === n);
        return !t || this.loaded.get(n) === t;
      });
    if (fresh()) return;
    if (this.building) await this.building;
    if (fresh()) return;
    this.building = this.rebuild(tables, version, needed).finally(() => {
      this.building = null;
    });
    await this.building;
  }

  /** Table objects currently loaded in the database (a table that is the same object needs no reload). */
  private loaded = new Map<string, Table>();

  private async rebuild(tables: Table[], version: number, needed?: Set<string>): Promise<void> {
    let driver = this.driver;
    if (!driver) {
      driver = await this.factory();
      this.loaded.clear();
    }
    // unload tables that disappeared or changed, then (re)load the changed and new ones
    const next = new Map(tables.map((t) => [t.name, t]));
    for (const [name, t] of this.loaded) {
      if (next.get(name) !== t) {
        driver.exec(`DROP TABLE IF EXISTS ${qi(name)}`);
        this.loaded.delete(name);
      }
    }
    for (const t of tables) {
      if (this.loaded.get(t.name) === t) continue;
      if (needed && !needed.has(t.name)) continue;
      const cols = t.columns.map((c) => `${qi(c.name)} ${SQL_TYPE[c.type]}`).join(', ');
      driver.exec(`CREATE TABLE ${qi(t.name)} (${cols})`);
      if (t.rows.length > 0 && t.columns.length > 0) {
        const marks = t.columns.map(() => '?').join(', ');
        driver.insertMany(`INSERT INTO ${qi(t.name)} VALUES (${marks})`, t.rows);
      }
      // indexes (primary key and columns marked "indexed" in the table design) are built after the rows are in
      if (t.rows.length > 1 && t.columns.length > 0) {
        indexColumns(t).forEach((cols, i) => driver.exec(`CREATE INDEX ${qi(`dd_ix_${t.name}_${i}`)} ON ${qi(t.name)} (${cols.map(qi).join(', ')})`));
      }
      this.loaded.set(t.name, t);
    }
    this.driver = driver;
    this.loadedVersion = version;
  }

  async run(sql: string, tables: Table[], version: number, maxRows = 200_000): Promise<QueryResult> {
    sql = latinPunctuation(sql);
    if (isTransform(sql)) {
      // Access-style crosstab: run the grouped SELECT, then spread the pivot values over columns
      let plan;
      try { plan = parseTransform(sql); } catch (e) { throw new SqlError('engine', e instanceof Error ? e.message : String(e)); }
      const r = await this.run(plan.inner, tables, version, maxRows);
      const tr = plan.total ? await this.run(plan.total, tables, version, maxRows) : null;
      let bottom: { cols: Cell[][]; grand: Cell } | null = null;
      if (plan.colTotal && plan.grand) {
        const ct = await this.run(plan.colTotal, tables, version, maxRows);
        const gt = await this.run(plan.grand, tables, version, maxRows);
        bottom = { cols: ct.rows, grand: gt.rows[0]?.[0] ?? null };
      }
      const fa = /[\u0600-\u06FF]/.test(sql);
      const subs: { level: number; rows: Cell[][]; totals: Cell[][] | null }[] = [];
      for (const sb of plan.subs) subs.push({ level: sb.level, rows: (await this.run(sb.sql, tables, version, maxRows)).rows, totals: sb.total ? (await this.run(sb.total, tables, version, maxRows)).rows : null });
      const p = pivotRows(r.columns, r.rows, plan.keys, plan.order, tr ? tr.rows : null, fa ? 'جمع' : 'Total', bottom, subs, (v) => (fa ? `جمع ${String(v ?? '')}` : `${String(v ?? '')} Total`));
      return { ...r, ...p };
    }
    assertReadOnlySingle(sql);
    sql = expandSqlStats(expandSqlMacros(canonJalaliLiterals(sql)));
    await this.ensure(tables, version, neededTables(sql, tables));
    const start = performance.now();
    try {
      const rw = this.driver!.registerFunction ? rewriteUdfCalls(sql, udfNames()) : { sql, aliases: new Map<string, { name: string; arity: number }>() };
      if (rw.aliases.size && !udfTrusted()) throw new SqlError('engine', 'Custom functions are blocked: allow them first (Sheets → Formulas → Custom functions).');
      const used = [...rw.aliases];
      const failed = new Set<string>();
      for (const [alias, { name, arity }] of used) {
        const impl = (...a: unknown[]) => {
          const r = udfPeek(name, a as Res[]);
          const v = Array.isArray(r) ? r[0]?.[0] : r;
          if (v instanceof XlError && v.code !== '#BUSY!') failed.add(name);
          return v === undefined || v === null || v instanceof XlError ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v;
        };
        Object.defineProperty(impl, 'length', { value: arity });
        this.driver!.registerFunction!(alias, impl);
      }
      sql = rw.sql;
      // DD_NUM(x): text that is really a number ("12", "۱۲", "1,234", "50%") → the number; used by the IF / SUMIF… macros
      if (needsStat(sql) && this.driver!.registerFunction) this.driver!.registerFunction('DD_STAT', (k: unknown, l: unknown, p?: unknown) => ddStat(k, l, p));
      if (needsJalali(sql) && this.driver!.registerFunction) for (const [fn, impl] of Object.entries(sqlJalaliFunctions)) this.driver!.registerFunction(fn, impl as (...a: unknown[]) => unknown);
      if (sql.includes('DD_NUM') && this.driver!.registerFunction) this.driver!.registerFunction('DD_NUM', (v: unknown) => (typeof v === 'string' ? looseNumber(v) ?? v : v));
      if (/\b(MCDM_SCORE|MCDM_RANK|DECISION_SCORE|DECISION_RANK|TREE_EMV|TREE_BEST|TREE_EVPI|TREE_STAT|TREE_NODE)\s*\(/i.test(sql) && this.driver!.registerFunction) {
        for (const f of mcdmSqlFunctions(tables, sqlDecisions())) {
          const impl = (...a: unknown[]) => f.fn(...a);
          Object.defineProperty(impl, 'length', { value: f.arity });
          this.driver!.registerFunction(f.name, impl);
        }
      }
      const sorted = this.driver!.registerFunction ? persianOrderBy(sql) : null;
      if (sorted) this.driver!.registerFunction!('DD_SORT', (v: unknown) => persianSortKey(v));
      let r;
      try {
        r = this.driver!.query(sorted ?? sql, maxRows);
        if (sorted) sql = sorted;
      } catch (e) {
        if (!sorted) throw e;
        r = this.driver!.query(sql, maxRows); // e.g. ORDER BY of a UNION accepts column names only
      }
      for (let pass = 0; used.length && udfPending() > 0 && pass < 3; pass++) {
        await udfFlush();
        r = this.driver!.query(sql, maxRows);
      }
      const warning = failed.size ? `Custom function ${[...failed].join(', ')} returned an error for some rows (shown as NULL): ${[...failed].map((n) => lastUdfError(n) ?? 'error').join('; ')}` : undefined;
      return { ...r, elapsedMs: Math.round(performance.now() - start), ...(warning ? { warning } : {}) };
    } catch (e) {
      throw new SqlError('engine', e instanceof Error ? e.message : String(e));
    }
  }

  dispose(): void {
    this.driver?.close();
    this.driver = null;
    this.loadedVersion = -1;
    this.loaded.clear();
  }
}

/**
 * Tables a statement may read: every table whose name appears in the text (quoted or not). Erring on the side of
 * "needed" is harmless; missing one would not be, so anything unusual loads everything.
 */
export function neededTables(sql: string, tables: Table[]): Set<string> | undefined {
  const low = sql.toLowerCase();
  if (/sqlite_(master|schema|temp)|pragma|\battach\b/.test(low)) return undefined;
  const out = new Set<string>();
  for (const t of tables) {
    const n = t.name.toLowerCase();
    if (low.includes(n) || low.includes(n.replace(/"/g, '""'))) out.add(t.name);
  }
  return out;
}

/**
 * Hand-written SQL may compare a Jalali column with '1405-01-31', '1405.1.31' or Persian digits. Stored values are
 * 'YYYY/MM/DD', so any string literal that is a valid Jalali date is rewritten to that form (identifiers are untouched).
 */
export function canonJalaliLiterals(sql: string): string {
  return sql.replace(/"(?:[^"]|"")*"|'((?:[^']|'')*)'/g, (m, inner: string | undefined) => {
    if (inner === undefined) return m;
    const j = normalizeJdate(inner);
    return j && j !== inner ? `'${j}'` : m;
  });
}
