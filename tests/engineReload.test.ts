import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Engine } from '../src/core/engine';
import { createNodeDriver } from './nodeDriver';
import type { Table } from '../src/core/types';

const mk = (name: string, vals: number[]): Table => ({ name, columns: [{ name: 'v', type: 'integer' }], rows: vals.map((v) => [v]) });

test('only changed tables are reloaded', async () => {
  let inserts = 0;
  const eng = new Engine(() => {
    const d = createNodeDriver();
    const ins = d.insertMany;
    d.insertMany = (sql, rows) => { inserts++; ins(sql, rows); };
    return d;
  });
  const a = mk('a', [1, 2]);
  const b = mk('b', [10]);
  assert.deepEqual((await eng.run('SELECT SUM(v) FROM a', [a, b], 1)).rows, [[3]]);
  assert.equal(inserts, 1, 'table b is not needed yet, so it is not loaded');
  const a2 = mk('a', [1, 2, 3]);
  assert.deepEqual((await eng.run('SELECT SUM(v) FROM a', [a2, b], 2)).rows, [[6]]);
  assert.equal(inserts, 2, 'only table a reloaded');
  assert.deepEqual((await eng.run('SELECT SUM(v) FROM b', [a2, b], 2)).rows, [[10]]);
  assert.equal(inserts, 3, 'b is loaded when a query reads it');
  assert.deepEqual((await eng.run('SELECT SUM(v) FROM a', [a2, b], 2)).rows, [[6]]);
  assert.equal(inserts, 3, 'nothing is loaded twice');
  assert.deepEqual((await eng.run('SELECT COUNT(*) FROM b', [a2], 3).catch(() => 'gone')), 'gone', 'removed table is dropped');
  const c = mk('c', [5]);
  assert.deepEqual((await eng.run('SELECT SUM(v) FROM c', [a2, c], 4)).rows, [[5]]);
});

test('a big unused table is never inserted; unusual statements load everything', async () => {
  let inserted = 0;
  const eng = new Engine(() => {
    const d = createNodeDriver();
    const ins = d.insertMany;
    d.insertMany = (sql, rows) => { inserted += rows.length; ins(sql, rows); };
    return d;
  });
  const big = mk('big_log', Array.from({ length: 50_000 }, (_, i) => i));
  const small = mk('kpi', [7]);
  assert.deepEqual((await eng.run('SELECT v FROM "kpi"', [big, small], 1)).rows, [[7]]);
  assert.equal(inserted, 1);
  assert.deepEqual((await eng.run('SELECT COUNT(*) FROM sqlite_master', [big, small], 1)).rows[0][0], 2);
  assert.equal(inserted, 50_001);
});
