import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { SqlDriver } from '../src/core/engine';
import { hasSqliteMagic, isSqliteName, readSqliteTables } from '../src/core/sqliteImport';

const file = join(mkdtempSync(join(tmpdir(), 'dd-')), 'shop.db');
const db = new DatabaseSync(file);
db.exec(`CREATE TABLE customers (id INTEGER PRIMARY KEY, name TEXT, city TEXT);
INSERT INTO customers VALUES (1,'Ali','Tehran'),(2,'Sara',NULL);
CREATE TABLE "order items" (id INTEGER, cust INTEGER, price REAL, photo BLOB);
INSERT INTO "order items" VALUES (1,1,9.5,x'ff00'),(2,1,3,NULL),(3,2,1.25,NULL);
CREATE VIEW big AS SELECT * FROM "order items" WHERE price > 2;
CREATE TABLE empty_one (a TEXT);`);
db.close();

const driverOf = (path: string): SqlDriver => {
  const d = new DatabaseSync(path, { readOnly: true });
  return {
    exec: (s) => d.exec(s), insertMany() {}, close: () => d.close(),
    query(sql, max) {
      const st = d.prepare(sql); st.setReturnArrays(true);
      const columns = st.columns().map((c) => c.name);
      const all = st.all() as unknown as never[][];
      return { columns, rows: all.slice(0, max), truncated: all.length > max };
    },
  };
};

test('tables first, then views; names with spaces work; empty tables are kept', () => {
  const t = readSqliteTables(driverOf(file));
  assert.deepEqual(t.map((x) => [x.name, x.isView]), [['customers', false], ['empty_one', false], ['order items', false], ['big', true]]);
  assert.deepEqual(t[0].columns, ['id', 'name', 'city']);
  assert.deepEqual(t[0].rows, [[1, 'Ali', 'Tehran'], [2, 'Sara', null]]);
  assert.equal(t[1].rows.length, 0);
});

test('BLOB cells become empty and are counted', () => {
  const t = readSqliteTables(driverOf(file)).find((x) => x.name === 'order items')!;
  assert.equal(t.blobs, 1);
  assert.deepEqual(t.rows[0], [1, 1, 9.5, null]);
});

test('the row limit is applied per table and reported', () => {
  const t = readSqliteTables(driverOf(file), 2).find((x) => x.name === 'order items')!;
  assert.equal(t.rows.length, 2);
  assert.equal(t.truncated, true);
});

test('magic bytes and file names', () => {
  const b = readFileSync(file);
  assert.equal(hasSqliteMagic(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer), true);
  assert.equal(hasSqliteMagic(new TextEncoder().encode('id,name\n1,a\n2,b\n3,c\n').buffer as ArrayBuffer), false);
  assert.equal(isSqliteName('a.DB') && isSqliteName('a.sqlite3') && !isSqliteName('a.csv'), true);
});
