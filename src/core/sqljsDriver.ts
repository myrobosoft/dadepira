import initSqlJs from 'sql.js';
import type { Database, SqlJsStatic } from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import type { Cell } from './types';
import type { SqlDriver } from './engine';

function base64ToBytes(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

let sqlPromise: Promise<SqlJsStatic> | null = null;

function loadSql(): Promise<SqlJsStatic> {
  if (!sqlPromise) {
    // The standalone single-file build carries the wasm inline (no server, no fetch); otherwise it is loaded by URL.
    const inline = (window as unknown as { __DD_WASM_B64?: string }).__DD_WASM_B64;
    sqlPromise = initSqlJs((inline ? { wasmBinary: base64ToBytes(inline).buffer } : { locateFile: () => wasmUrl }) as unknown as Parameters<typeof initSqlJs>[0]);
    // Allow a retry if the wasm fetch fails once.
    sqlPromise.catch(() => {
      sqlPromise = null;
    });
  }
  return sqlPromise;
}

class SqlJsDriver implements SqlDriver {
  constructor(private db: Database) {}

  exec(sql: string): void {
    this.db.run(sql);
  }

  insertMany(sql: string, rows: Cell[][]): void {
    const stmt = this.db.prepare(sql);
    this.db.run('BEGIN');
    try {
      for (const r of rows) {
        stmt.bind(r as (string | number | null)[]);
        stmt.step();
        stmt.reset();
      }
      this.db.run('COMMIT');
    } catch (e) {
      this.db.run('ROLLBACK');
      throw e;
    } finally {
      stmt.free();
    }
  }

  query(sql: string, maxRows: number) {
    const stmt = this.db.prepare(sql);
    try {
      const columns = stmt.getColumnNames();
      const rows: Cell[][] = [];
      let truncated = false;
      while (stmt.step()) {
        if (rows.length >= maxRows) {
          truncated = true;
          break;
        }
        rows.push(stmt.get() as Cell[]);
      }
      return { columns, rows, truncated };
    } finally {
      stmt.free();
    }
  }

  registerFunction(name: string, fn: (...args: unknown[]) => unknown): void {
    (this.db as unknown as { create_function(n: string, f: (...a: unknown[]) => unknown): void }).create_function(name, fn);
  }

  close(): void {
    this.db.close();
  }
}

/** Opens an existing SQLite file (as bytes) for reading its tables. */
export async function openSqliteBytes(bytes: Uint8Array): Promise<SqlDriver> {
  const SQL = await loadSql();
  return new SqlJsDriver(new SQL.Database(bytes));
}

export async function createSqlJsDriver(): Promise<SqlDriver> {
  const SQL = await loadSql();
  return new SqlJsDriver(new SQL.Database());
}
