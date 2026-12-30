// Reading the tables of a SQLite database file (.db, .sqlite …) so they can be imported like CSV files.
// Only SELECTs and one metadata query are run; nothing in the file is executed or changed.
import { faLetters } from './persianLetters';
import type { SqlDriver } from './engine';
import { qi } from './sqlBuilder';
import type { Cell } from './types';

export const isSqliteName = (name: string): boolean => /\.(db|sqlite|sqlite3|db3|s3db)$/i.test(name);

/** Every SQLite file starts with the text "SQLite format 3" followed by a zero byte. */
export function hasSqliteMagic(buf: ArrayBuffer): boolean {
  if (buf.byteLength < 16) return false;
  const b = new Uint8Array(buf, 0, 16);
  return 'SQLite format 3'.split('').every((ch, i) => b[i] === ch.charCodeAt(0)) && b[15] === 0;
}

export interface SqliteTable {
  name: string;
  isView: boolean;
  columns: string[];
  rows: Cell[][];
  /** more rows existed than the limit */
  truncated: boolean;
  /** how many cells held binary data (pictures, files) — left empty */
  blobs: number;
}

const clean = (v: unknown): { v: Cell; blob: boolean } => {
  if (v === null || v === undefined) return { v: null, blob: false };
  if (typeof v === 'number') return { v, blob: false };
  if (typeof v === 'string') return { v: faLetters(v), blob: false };
  if (typeof v === 'bigint') return { v: Number(v), blob: false };
  if (typeof v === 'boolean') return { v: v ? 1 : 0, blob: false };
  return { v: null, blob: true }; // Uint8Array / ArrayBuffer: a BLOB
};

/** Tables first, then views; SQLite's own tables are skipped. */
export function readSqliteTables(d: SqlDriver, maxRows = 500_000): SqliteTable[] {
  const list = d.query("SELECT name, type FROM sqlite_master WHERE type IN ('table','view') AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' ORDER BY (type = 'view'), name", 10_000).rows;
  const out: SqliteTable[] = [];
  for (const r of list) {
    const name = String(r[0]);
    const q = d.query(`SELECT * FROM ${qi(name)}`, maxRows);
    let blobs = 0;
    const rows = q.rows.map((row) => row.map((v) => { const c = clean(v); if (c.blob) blobs++; return c.v; }));
    out.push({ name, isView: r[1] === 'view', columns: q.columns, rows, truncated: q.truncated, blobs });
  }
  return out;
}
