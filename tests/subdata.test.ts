import assert from 'node:assert/strict';
import { test } from 'node:test';
import { subLinks, subRows } from '../src/core/subdata';
import type { Relation, Table } from '../src/core/types';

const customers = { name: 'customers', columns: [{ name: 'id', type: 'integer' }, { name: 'name', type: 'text' }], rows: [[1, 'Ann'], [2, 'Bob'], [3, 'Cy'], [null, 'NoId']] } as unknown as Table;
const orders = { name: 'orders', columns: [{ name: 'id', type: 'integer' }, { name: 'customer_id', type: 'integer' }, { name: 'qty', type: 'integer' }], rows: [[1, 1, 5], [2, 2, 1], [3, 1, 2], [4, 9, 7], [5, null, 1]] } as unknown as Table;
const rel = (o: Partial<Relation> = {}): Relation => ({ id: 'r1', fromTable: 'orders', fromColumn: 'customer_id', toTable: 'customers', toColumn: 'id', ...o } as Relation);

test('child tables of a parent follow the relation direction; others, switched-off and many-to-many ones are left out', () => {
  assert.equal(subLinks([customers, orders], [rel()], customers).length, 1);
  assert.equal(subLinks([customers, orders], [rel()], orders).length, 0, 'orders is the child, not a parent');
  assert.equal(subLinks([customers, orders], [rel({ card: '1:N', fromTable: 'customers', fromColumn: 'id', toTable: 'orders', toColumn: 'customer_id' })], customers).length, 1, '1:N reads the other way');
  assert.equal(subLinks([customers, orders], [rel({ off: true })], customers).length, 0);
  assert.equal(subLinks([customers, orders], [rel({ card: 'N:N' })], customers).length, 0);
  assert.equal(subLinks([customers], [rel()], customers).length, 0, 'missing child table');
  assert.equal(subLinks([customers, orders], [rel({ fromColumn: 'nope' })], customers).length, 0, 'missing column');
});

test('related rows of one parent row: matched by value, an empty key has none, the list is capped but the count is whole', () => {
  const [s] = subLinks([customers, orders], [rel()], customers);
  assert.deepEqual(subRows(customers, 0, s), { rows: [0, 2], total: 2 });
  assert.deepEqual(subRows(customers, 1, s), { rows: [1], total: 1 });
  assert.deepEqual(subRows(customers, 2, s), { rows: [], total: 0 });
  assert.deepEqual(subRows(customers, 3, s), { rows: [], total: 0 }, 'a parent without a key has no children (orders with an empty key do not match it)');
  assert.deepEqual(subRows(customers, 0, s, 1), { rows: [0], total: 2 });
});

test('text keys match ignoring case and spaces, like the integrity rules', () => {
  const p = { name: 'p', columns: [{ name: 'code', type: 'text' }], rows: [['A-1'], ['b ']] } as unknown as Table;
  const c = { name: 'c', columns: [{ name: 'code', type: 'text' }, { name: 'v', type: 'integer' }], rows: [['a-1', 1], [' B', 2], ['x', 3]] } as unknown as Table;
  const [s] = subLinks([p, c], [{ id: 'r', fromTable: 'c', fromColumn: 'code', toTable: 'p', toColumn: 'code' } as Relation], p);
  assert.equal(subRows(p, 0, s).total, 1);
  assert.equal(subRows(p, 1, s).total, 1);
});
