import test from 'node:test';
import assert from 'node:assert/strict';
import { Engine } from '../src/core/engine';
import { indexColumns, normalizeDesign } from '../src/core/tableDesign';
import { createNodeDriver } from './nodeDriver';
import type { Table } from '../src/core/types';

const t: Table = { name: 'p', pk: ['id'], columns: [{ name: 'id', type: 'integer' }, { name: 'city', type: 'text', spec: { indexed: true } }, { name: 'n', type: 'real' }], rows: [[1, 'a', 1], [2, 'b', 2], [3, 'a', 3]] };

test('indexColumns lists the key and the marked columns once', () => {
  assert.deepEqual(indexColumns(t), [['id'], ['city']]);
  assert.deepEqual(indexColumns({ ...t, pk: ['id', 'city'] }), [['id', 'city'], ['city']]);
  assert.deepEqual(indexColumns({ ...t, pk: undefined, columns: t.columns.map((c) => ({ ...c, spec: undefined })) }), []);
});
test('"indexed" survives normalizeDesign and false is dropped', () => {
  assert.equal(normalizeDesign(t).columns[1].spec?.indexed, true);
  const off = normalizeDesign({ ...t, columns: [{ name: 'x', type: 'text', spec: { indexed: false } }] });
  assert.equal(off.columns[0].spec, undefined);
});
test('engine builds the indexes and queries still answer correctly', async () => {
  const e = new Engine(() => createNodeDriver());
  const r = await e.run("SELECT name FROM sqlite_master WHERE type='index' ORDER BY name", [t], 1);
  assert.deepEqual(r.rows.map((x) => x[0]), ['dd_ix_p_0', 'dd_ix_p_1']);
  assert.deepEqual((await e.run("SELECT SUM(n) FROM p WHERE city = 'a'", [t], 1)).rows, [[4]]);
  // reload after the table changes: the old index goes away with the table, no name clash
  const t2: Table = { ...t, rows: [...t.rows, [4, 'c', 9]] };
  assert.deepEqual((await e.run('SELECT COUNT(*) FROM p', [t2], 2)).rows, [[4]]);
});
