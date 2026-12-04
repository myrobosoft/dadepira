import test from 'node:test';
import assert from 'node:assert/strict';
import { relationStats, suggestJoin } from '../src/core/relations';
import type { Relation, Table } from '../src/core/types';

const cust: Table = { name: 'customers', columns: [{ name: 'id', type: 'integer' }, { name: 'name', type: 'text' }], rows: [[1, 'a'], [2, 'b'], [3, 'c']] };
const ord: Table = { name: 'orders', columns: [{ name: 'id', type: 'integer' }, { name: 'customer_id', type: 'integer' }], rows: [[1, 1], [2, 1], [3, 2], [4, 9], [5, null]] };
const rel: Relation = { id: 'r', fromTable: 'orders', fromColumn: 'customer_id', toTable: 'customers', toColumn: 'id' };

test('relation integrity report', () => {
  const s = relationStats([cust, ord], rel)!;
  assert.deepEqual([s.fromRows, s.orphans, s.samples, s.toDuplicates, s.actual, s.unusedTo], [4, 1, ['9'], false, 'N:1', 1]);
  assert.equal(relationStats([cust], rel), null);
  const one: Table = { ...ord, rows: [[1, 1], [2, 2]] };
  assert.equal(relationStats([cust, one], rel)!.actual, '1:1');
});

test('join suggestions honour join type, direction and disabled relations', () => {
  assert.deepEqual(suggestJoin([{ ...rel, join: 'LEFT' }], ['orders'], 'customers'), { leftTable: 'orders', leftColumn: 'customer_id', rightColumn: 'id', join: 'LEFT' });
  assert.equal(suggestJoin([{ ...rel, join: 'LEFT' }], ['customers'], 'orders')!.join, 'RIGHT');
  assert.equal(suggestJoin([{ ...rel, off: true }], ['orders'], 'customers'), null);
});
