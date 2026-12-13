// SQL dump of the project's tables (and saved queries as views): CREATE TABLE + INSERT, for SQLite / PostgreSQL / MySQL.
import { buildSql, queryTables } from './sqlBuilder';
import type { Cell, ColType, QueryDef, Table } from './types';

export type SqlDialect = 'sqlite' | 'postgres' | 'mysql';
export const SQL_DIALECTS: SqlDialect[] = ['sqlite', 'postgres', 'mysql'];

export interface SqlExportOptions {
  dialect: SqlDialect;
  /** INSERT the rows (otherwise structure only) */
  data: boolean;
  /** saved queries become CREATE VIEW */
  views: boolean;
  /** rows per INSERT statement */
  batch?: number;
}

const q = (name: string) => `"${name.replace(/"/g, '""')}"`;

function sqlType(t: ColType, d: SqlDialect): string {
  switch (t) {
    case 'integer':
      return d === 'sqlite' ? 'INTEGER' : 'BIGINT';
    case 'real':
      return d === 'postgres' ? 'DOUBLE PRECISION' : d === 'mysql' ? 'DOUBLE' : 'REAL';
    case 'boolean':
      return d === 'sqlite' ? 'INTEGER' : 'SMALLINT';
    case 'image':
    case 'file':
      return d === 'sqlite' ? 'TEXT' : d === 'postgres' ? 'TEXT' : 'LONGTEXT';
    default:
      return d === 'mysql' ? 'LONGTEXT' : 'TEXT';
  }
}

export function sqlValue(v: Cell | undefined, d: SqlDialect): string {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : 'NULL';
  let s = String(v);
  if (d === 'mysql') s = s.replace(/\\/g, '\\\\');
  return `'${s.replace(/'/g, "''")}'`;
}

export function tableToSql(t: Table, o: Pick<SqlExportOptions, 'dialect' | 'data' | 'batch'>): string {
  const out: string[] = [];
  out.push(`CREATE TABLE ${q(t.name)} (\n${t.columns.map((c) => `  ${q(c.name)} ${sqlType(c.type, o.dialect)}`).join(',\n')}\n);`);
  if (o.data && t.rows.length && t.columns.length) {
    const cols = t.columns.map((c) => q(c.name)).join(', ');
    const n = Math.max(1, o.batch ?? 500);
    for (let i = 0; i < t.rows.length; i += n) {
      const rows = t.rows.slice(i, i + n).map((r) => `(${t.columns.map((_, c) => sqlValue(r[c], o.dialect)).join(', ')})`);
      out.push(`INSERT INTO ${q(t.name)} (${cols}) VALUES\n${rows.join(',\n')};`);
    }
  }
  return out.join('\n');
}

/** The SELECT text of a saved query (hand-written or built by the designer), without a trailing semicolon. */
export function querySelect(qd: QueryDef, tables: Table[]): string {
  const sql = qd.manualSql !== null && qd.manualSql !== undefined ? qd.manualSql : buildSql(qd, queryTables(qd, tables));
  return sql.trim().replace(/;+\s*$/, '');
}

/** One .sql script: header, every table, then (optionally) the saved queries as views. */
export function projectToSql(name: string, tables: Table[], queries: QueryDef[], o: SqlExportOptions): string {
  const out: string[] = [`-- ${name}`, `-- Exported from DadePira (${o.dialect})`, ''];
  if (o.dialect === 'mysql') out.push(`SET SESSION sql_mode = CONCAT(@@sql_mode, ',ANSI_QUOTES');`, '');
  for (const t of tables) out.push(tableToSql(t, o), '');
  if (o.views) {
    const used = new Set(tables.map((t) => t.name.toLowerCase()));
    const views: string[] = [];
    for (const qd of queries) {
      if (!qd.base && !qd.manualSql) continue;
      let vn = qd.name.trim() || 'query';
      while (used.has(vn.toLowerCase())) vn += '_view';
      used.add(vn.toLowerCase());
      views.push(`CREATE VIEW ${q(vn)} AS\n${querySelect(qd, tables)};`);
    }
    if (views.length) out.push('-- Saved queries as views (custom JavaScript functions, if used, do not exist outside DadePira)', ...views.flatMap((v) => [v, '']));
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';
}

function inferType(rows: Cell[][], c: number): ColType {
  let kind: ColType | null = null;
  for (const r of rows) {
    const v = r[c];
    if (v === null || v === undefined) continue;
    if (typeof v === 'number') {
      if (!Number.isInteger(v)) return 'real';
      kind = 'integer';
    } else return 'text';
  }
  return kind ?? 'text';
}

/** A result grid (query output) as CREATE TABLE + INSERT. */
export function resultToSql(name: string, columns: string[], rows: Cell[][], o: Pick<SqlExportOptions, 'dialect' | 'data' | 'batch'>): string {
  const seen = new Set<string>();
  const cols = columns.map((c, i) => {
    let n = c || `col${i + 1}`;
    while (seen.has(n.toLowerCase())) n += '_';
    seen.add(n.toLowerCase());
    return { name: n, type: inferType(rows, i) };
  });
  return tableToSql({ name: name || 'result', columns: cols, rows }, o) + '\n';
}
