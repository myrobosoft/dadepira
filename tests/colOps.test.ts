import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeColumns, splitColumn } from '../src/core/colOps';
import type { Table } from '../src/core/types';

const T: Table = { name: 't', columns: [{ name: 'id', type: 'integer' }, { name: 'full', type: 'text' }], rows: [[1, 'Ali Rezaei, 30'], [2, 'Sara Ahmadi, 41'], [3, null], [4, 'Reza']] };

test('split by text keeps original and detects types', () => {
  const r = splitColumn(T, 1, { mode: 'text', sep: ', ' });
  assert.ok('table' in r);
  if ('table' in r) {
    assert.deepEqual(r.table.columns.map((c) => c.name), ['id', 'full', 'full_1', 'full_2']);
    assert.equal(r.table.columns[3].type, 'integer');
    assert.deepEqual(r.table.rows[0], [1, 'Ali Rezaei, 30', 'Ali Rezaei', 30]);
    assert.deepEqual(r.table.rows[2], [3, null, null, null]);
    assert.deepEqual(r.table.rows[3], [4, 'Reza', 'Reza', null]);
  }
});
test('split by regex, replacing the original, and errors', () => {
  const r = splitColumn(T, 1, { mode: 'regex', sep: '\\s*[ ,]\\s*', keepOriginal: false });
  assert.ok('table' in r);
  if ('table' in r) { assert.equal(r.table.columns[1].name, 'full_1'); assert.equal(r.parts, 3); assert.equal(r.table.rows[0].length, 4); }
  assert.deepEqual(splitColumn(T, 1, { mode: 'text', sep: '' }), { error: 'no_separator' });
  assert.deepEqual(splitColumn(T, 1, { mode: 'regex', sep: '(' }), { error: 'bad_regex' });
  assert.deepEqual(splitColumn(T, 1, { mode: 'text', sep: '#' }), { error: 'nothing' });
});
test('maxParts keeps the rest in the last part', () => {
  const r = splitColumn({ ...T, rows: [[1, 'a-b-c-d']] }, 1, { mode: 'text', sep: '-', maxParts: 2 });
  assert.ok('table' in r);
  if ('table' in r) assert.deepEqual(r.table.rows[0].slice(2), ['a', 'b-c-d']);
});
test('merge columns', () => {
  const t: Table = { name: 't', columns: [{ name: 'a', type: 'text' }, { name: 'b', type: 'text' }, { name: 'c', type: 'integer' }], rows: [['x', 'y', 1], ['p', null, 2]] };
  const r = mergeColumns(t, { cols: [0, 1], sep: '-', name: 'ab' });
  assert.ok('table' in r);
  if ('table' in r) { assert.deepEqual(r.table.columns.map((c) => c.name), ['a', 'b', 'ab', 'c']); assert.deepEqual(r.table.rows.map((x) => x[2]), ['x-y', 'p']); }
  const r2 = mergeColumns(t, { cols: [0, 2], sep: '', name: 'ac', keepOriginals: false });
  if ('table' in r2) assert.deepEqual(r2.table.columns.map((c) => c.name), ['b', 'ac']);
  assert.deepEqual(mergeColumns(t, { cols: [0], sep: '', name: 'z' }), { error: 'few_columns' });
  assert.deepEqual(mergeColumns(t, { cols: [0, 1], sep: '', name: 'c' }), { error: 'bad_name' });
});
