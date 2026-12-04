import test from 'node:test';
import assert from 'node:assert/strict';
import { pivot, transpose, unpivot } from '../src/core/reshape';
import type { Table } from '../src/core/types';

const W: Table = { name: 'w', columns: [{ name: 'id', type: 'integer' }, { name: 'A', type: 'real' }, { name: 'B', type: 'real' }], rows: [[1, 1.5, 2.5], [2, null, 4]] };

test('unpivot drops empty values by default', () => {
  const r = unpivot(W, [0], [1, 2], 'group', 'value');
  assert.ok('table' in r);
  if ('table' in r) {
    assert.deepEqual(r.table.columns.map((c) => c.name), ['id', 'group', 'value']);
    assert.deepEqual(r.table.rows, [[1, 'A', 1.5], [1, 'B', 2.5], [2, 'B', 4]]);
    assert.equal(r.table.columns[2].type, 'real');
  }
  const k = unpivot(W, [0], [1, 2], 'group', 'value', false);
  if ('table' in k) assert.equal(k.table.rows.length, 4);
  assert.deepEqual(unpivot(W, [0], [], 'g', 'v'), { error: 'no_values' });
  assert.deepEqual(unpivot(W, [0], [1], 'id', 'v'), { error: 'bad_names' });
});
test('transpose with header column and back', () => {
  const r = transpose(W);
  assert.ok('table' in r);
  if ('table' in r) {
    assert.deepEqual(r.table.columns.map((c) => c.name), ['id', '1', '2']);
    assert.deepEqual(r.table.rows, [['A', 1.5, null], ['B', 2.5, 4]]);
    const b = transpose(r.table);
    if ('table' in b) assert.deepEqual(b.table.rows, [['1', 1.5, 2.5], ['2', null, 4]]);
  }
});
test('pivot aggregates', () => {
  const L: Table = { name: 'l', columns: [{ name: 'id', type: 'integer' }, { name: 'g', type: 'text' }, { name: 'v', type: 'real' }], rows: [[1, 'A', 1], [1, 'A', 3], [1, 'B', 5], [2, 'B', 7]] };
  const m = pivot(L, 0, 1, 2, 'mean');
  assert.ok('table' in m);
  if ('table' in m) { assert.deepEqual(m.table.columns.map((c) => c.name), ['id', 'A', 'B']); assert.deepEqual(m.table.rows, [[1, 2, 5], [2, null, 7]]); }
  const c = pivot(L, 0, 1, 2, 'count');
  if ('table' in c) assert.deepEqual(c.table.rows, [[1, 2, 1], [2, 0, 1]]);
  assert.deepEqual(pivot(L, 0, 0, 2), { error: 'bad_cols' });
});
