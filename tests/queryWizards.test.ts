import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Engine } from '../src/core/engine';
import { duplicatesSql, unmatchedSql } from '../src/core/queryWizards';
import { createNodeDriver } from './nodeDriver';
import type { Table } from '../src/core/types';

const cust: Table = { name: 'customers', columns: [{ name: 'id', type: 'integer' }, { name: 'name', type: 'text' }, { name: 'city', type: 'text' }],
  rows: [[1, 'Ali', 'Tehran'], [2, 'Sara', 'Rasht'], [3, 'Ali', 'Tehran'], [4, 'Omid', null], [5, 'Neda', null], [6, 'Sara', 'Shiraz']] };
const orders: Table = { name: 'orders', columns: [{ name: 'oid', type: 'integer' }, { name: 'cust', type: 'integer' }], rows: [[10, 1], [11, 1], [12, 4]] };

test('find duplicates: rows sharing the chosen columns, with the number of copies (empty cells match each other)', async () => {
  const e = new Engine(createNodeDriver);
  const r = await e.run(duplicatesSql('customers', ['name', 'city']), [cust, orders], 1);
  assert.deepEqual(r.columns, ['name', 'city', 'Copies']);
  assert.deepEqual(r.rows, [['Ali', 'Tehran', 2], ['Ali', 'Tehran', 2]]);
  const one = await e.run(duplicatesSql('customers', ['name'], ['id']), [cust, orders], 1);
  assert.equal(one.rows.length, 4);
  assert.deepEqual(one.columns, ['name', 'id', 'Copies']);
});

test('find unmatched: customers without any order; names with quotes are escaped', async () => {
  const e = new Engine(createNodeDriver);
  const r = await e.run(unmatchedSql('customers', 'id', 'orders', 'cust', ['id', 'name']), [cust, orders], 1);
  assert.deepEqual(r.rows.map((x) => x[0]), [2, 3, 5, 6]);
  const all = await e.run(unmatchedSql('orders', 'cust', 'customers', 'id'), [cust, orders], 1);
  assert.equal(all.rows.length, 0);
  assert.match(duplicatesSql('a"b', ['c"d']), /"a""b"/);
});
