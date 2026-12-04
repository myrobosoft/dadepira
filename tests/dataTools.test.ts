import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendPasted, cleanColumn, dedupeRows, deleteColumnIn, duplicateColumnIn, moveColumnIn, parseTsv, profileColumn, renameColumnIn, replaceIn, rowMatches } from '../src/core/dataTools';
import type { Table } from '../src/core/types';

const T = (): Table => ({
  name: 't',
  columns: [{ name: 'name', type: 'text' }, { name: 'qty', type: 'integer' }, { name: 'city', type: 'text' }],
  rows: [[' ali ', 5, 'Tehran'], ['sara', 10, 'tehran'], ['sara', 10, 'tehran'], ['omid', null, null]],
});

test('filters', () => {
  const t = T();
  const f = (op: any, value: string, col = 1) => t.rows.filter((r) => rowMatches(r, t.columns, [{ col, op, value }])).length;
  assert.equal(f('gt', '5'), 2);
  assert.equal(f('gte', '5'), 3);
  assert.equal(f('eq', '10'), 2);
  assert.equal(f('empty', '', 1), 1);
  assert.equal(f('contains', 'TEH', 2), 3);
  assert.equal(f('notEmpty', '', 2), 3);
  assert.equal(f('startsWith', 'sa', 0), 2);
});

test('profile', () => {
  const p = profileColumn(T(), 1);
  assert.equal(p.nulls, 1); assert.equal(p.distinct, 2); assert.equal(p.min, 5); assert.equal(p.max, 10);
  assert.equal(p.median, 10); assert.equal(p.sum, 25);
  assert.equal(p.bins!.reduce((s, b) => s + b.n, 0), 3);
  assert.equal(profileColumn(T(), 0).untrimmed, 1);
  assert.equal(profileColumn(T(), 0).top[0].value, 'sara');
});

test('cleaning', () => {
  const t = T();
  assert.equal(cleanColumn(t, 0, 'trim').rows[0][0], 'ali');
  assert.equal(cleanColumn(t, 2, 'title').rows[1][2], 'Tehran');
  assert.equal(cleanColumn(t, 2, 'upper').changed, 3);
  assert.equal(cleanColumn(t, 2, 'fillDown').rows[3][2], 'tehran');
  const fa = cleanColumn({ ...t, rows: [['۱۲۳', 1, 'x']] }, 0, 'digitsEn');
  assert.equal(fa.rows[0][0], '123');
  assert.equal(cleanColumn({ ...t, rows: [['12', 1, 'x']] }, 0, 'digitsFa').rows[0][0], '۱۲');
});

test('structure', () => {
  const t = T();
  assert.equal(renameColumnIn(t, 0, 'QTY'), null);
  assert.equal(renameColumnIn(t, 0, 'who')!.columns[0].name, 'who');
  assert.equal(deleteColumnIn(t, 1)!.rows[0].length, 2);
  assert.deepEqual(moveColumnIn(t, 0, 2).columns.map((c) => c.name), ['qty', 'city', 'name']);
  assert.equal(moveColumnIn(t, 0, 2).rows[0][2], ' ali ');
  const d = duplicateColumnIn(t, 1);
  assert.equal(d.columns[3].name, 'qty_copy'); assert.equal(d.rows[0][3], 5);
});

test('dedupe and replace', () => {
  const t = T();
  assert.equal(dedupeRows(t).removed, 1);
  assert.equal(dedupeRows(t, [1]).removed, 1);
  const r = replaceIn(t, { find: 'tehran', replace: 'Karaj', col: 2 });
  assert.equal(r.changed, 3); assert.equal(r.rows[0][2], 'Karaj');
  assert.equal(replaceIn(t, { find: '10', replace: '11', col: 1, whole: true }).rows[1][1], 11);
  assert.equal(replaceIn(t, { find: 'tehran', replace: 'x', col: 2, matchCase: true }).changed, 2);
});

test('paste', () => {
  const g = parseTsv('a\t1\tx\r\n"b\tq"\t2\ty\n\n');
  assert.deepEqual(g, [['a', '1', 'x'], ['b\tq', '2', 'y']]);
  const r = appendPasted(T(), [['z', 'abc', 'k'], ['w', '7']]);
  assert.equal(r.added, 2); assert.equal(r.bad, 1); assert.equal(r.rows[5][1], 7); assert.equal(r.rows[4][1], null);
});
