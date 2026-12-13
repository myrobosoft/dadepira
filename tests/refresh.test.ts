import { test } from 'node:test';
import assert from 'node:assert/strict';
import { linkSteps, refreshTable, unlink } from '../src/core/refresh';
import type { Table } from '../src/core/types';

const old: Table = {
  name: 'sales',
  columns: [{ name: 'city', type: 'text' }, { name: 'qty', type: 'integer' }, { name: 'gone', type: 'text' }],
  rows: [['Tehran', 1, 'x']],
  pk: ['city'],
};
const steps = [{ k: 'clean', col: 'city', op: 'trim' }, { k: 'dedupe' }] as never;

test('refresh replays steps by column name and keeps the old identity', () => {
  const linked = linkSteps(old, steps, 'a.csv');
  const fresh: Table = {
    name: 'a',
    columns: [{ name: 'qty', type: 'text' }, { name: 'city', type: 'text' }, { name: 'extra', type: 'text' }],
    rows: [['5', ' Tehran ', 'e'], ['5', 'Tehran', 'e'], ['x', 'Shiraz', 'e']],
  };
  const r = refreshTable(linked, fresh);
  assert.equal(r.table.name, 'sales');
  assert.deepEqual(r.table.pk, ['city']);
  assert.deepEqual(r.table.columns.map((c) => c.type), ['integer', 'text', 'text']);
  assert.deepEqual(r.table.rows, [[5, 'Tehran', 'e'], [null, 'Shiraz', 'e']]);
  assert.equal(r.unreadable, 1);
  assert.deepEqual(r.missing, ['gone']);
  assert.deepEqual(r.added, ['extra']);
  assert.equal(r.rowsBefore, 1);
  assert.equal(r.rowsAfter, 2);
  assert.equal(r.table.link?.source, 'a.csv');
});

test('a step on a missing column is skipped, not fatal; pk is dropped when its column vanished', () => {
  const linked = linkSteps(old, [{ k: 'clean', col: 'nope', op: 'trim' }] as never);
  const r = refreshTable(linked, { name: 'f', columns: [{ name: 'qty', type: 'integer' }], rows: [[2]] });
  assert.equal(r.results[0].ok, false);
  assert.equal(r.table.pk, undefined);
  assert.deepEqual(r.table.rows, [[2]]);
});

test('unlink removes the link; JSON round trip keeps it', () => {
  const l = linkSteps(old, steps, 's');
  assert.deepEqual(JSON.parse(JSON.stringify(l)), l);
  assert.equal(unlink(l).link, undefined);
});
