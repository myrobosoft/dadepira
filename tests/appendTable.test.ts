import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeIncoming, planAppend } from '../src/core/appendTable';
import type { Table } from '../src/core/types';

const E: Table = { name: 'e', columns: [{ name: 'Time', type: 'real' }, { name: 'Mass', type: 'real' }, { name: 'Note', type: 'text' }], rows: [[0, 3.99, 'a']] };

test('columns match by name, any order and case; missing stay empty, extra are left out', () => {
  const inc: Table = { name: 'i', columns: [{ name: 'mass', type: 'real' }, { name: 'TIME', type: 'real' }, { name: 'Temp', type: 'real' }], rows: [[3.98, 1, 25], [3.97, 2, 26]] };
  const p = planAppend(E, inc);
  assert.deepEqual(p.map, [1, 0, -1]);
  assert.deepEqual(p.extra, ['Temp']);
  assert.deepEqual(p.missing, ['Note']);
  const r = mergeIncoming(E, inc);
  assert.equal(r.added, 2);
  assert.deepEqual(r.rows, [[0, 3.99, 'a'], [1, 3.98, null], [2, 3.97, null]]);
});
test('values are converted to the existing type; misfits are counted', () => {
  const inc: Table = { name: 'i', columns: [{ name: 'Time', type: 'text' }, { name: 'Mass', type: 'text' }], rows: [['5', 'abc'], ['6', '2.5']] };
  const r = mergeIncoming(E, inc);
  assert.equal(r.bad, 1);
  assert.deepEqual(r.rows.slice(1), [[5, null, null], [6, 2.5, null]]);
});
test('no common column', () => {
  const p = planAppend(E, { name: 'i', columns: [{ name: 'zzz', type: 'real' }], rows: [[1]] });
  assert.equal(p.matched, 0);
});
