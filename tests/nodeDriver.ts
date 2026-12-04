// Test-only driver: real SQLite via Node's built-in node:sqlite, same dialect as sql.js.
import { DatabaseSync } from 'node:sqlite';
import type { SqlDriver } from '../src/core/engine';
import type { Cell } from '../src/core/types';

export function createNodeDriver(): SqlDriver {
  const db = new DatabaseSync(':memory:');
  return {
    exec: (sql) => db.exec(sql),
    insertMany(sql, rows) {
      const st = db.prepare(sql);
      db.exec('BEGIN');
      try {
        for (const r of rows) st.run(...(r as (string | number | null)[]));
        db.exec('COMMIT');
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
    query(sql, maxRows) {
      const st = db.prepare(sql);
      st.setReturnArrays(true);
      const columns = st.columns().map((c) => c.name);
      const all = st.all() as unknown as Cell[][];
      const truncated = all.length > maxRows;
      return { columns, rows: truncated ? all.slice(0, maxRows) : all, truncated };
    },
    registerFunction: (name, fn) => (db as unknown as { function(n: string, o: { varargs: boolean }, f: unknown): void }).function(name, { varargs: true }, fn),
    close: () => db.close(),
  };
}
