import test from 'node:test';
import assert from 'node:assert/strict';
import { validateTable } from '../src/core/validate';
import { applyClusters, findClusters, normalizeText, similarity } from '../src/core/fuzzy';
import { diffTables } from '../src/core/tableDiff';
import type { Table } from '../src/core/types';

const T: Table = { name: 't', columns: [{ name: 'id', type: 'integer' }, { name: 'age', type: 'integer' }, { name: 'city', type: 'text' }], rows: [[1, 30, 'Tehran'], [2, 200, 'tehran '], [2, null, 'Tehrann'], [4, 25, 'Shiraz'], [5, 41, 'Tabriz']] };

test('validation rules', () => {
  const r = validateTable(T, [
    { k: 'range', col: 'age', min: 0, max: 120 }, { k: 'required', col: 'age' }, { k: 'unique', col: 'id' },
    { k: 'oneOf', col: 'city', values: ['tehran', 'shiraz', 'tabriz'] }, { k: 'pattern', col: 'city', regex: '^[A-Z]' }, { k: 'required', col: 'nope' },
  ]);
  assert.deepEqual(r.violations.map((v) => `${v.row}:${v.col}:${v.rule.k}`), ['1:1:range', '1:2:pattern', '2:0:unique', '2:1:required', '2:2:oneOf']);
  assert.equal(r.skipped.length, 1);
  assert.equal(validateTable(T, [{ k: 'pattern', col: 'city', regex: '(' }]).skipped.length, 1);
});
test('normalization, similarity and clusters', () => {
  assert.equal(normalizeText('  Tehran_ '), 'tehran');
  assert.equal(normalizeText('كتاب'), normalizeText('کتاب'));
  assert.equal(normalizeText('۱۲۳'), '123');
  assert.ok(similarity('tehran', 'tehrann') > 0.8);
  const c = findClusters(T, 2);
  assert.equal(c.length, 1);
  assert.equal(c[0].members.length, 3);
  assert.equal(c[0].canonical, 'Tehran'); // most frequent first, ties by order
  const a = applyClusters(T, 2, c);
  assert.equal(a.changed, 2);
  assert.deepEqual(a.rows.map((r) => r[2]), ['Tehran', 'Tehran', 'Tehran', 'Shiraz', 'Tabriz']);
});
test('different words are not merged', () => {
  const t: Table = { name: 't', columns: [{ name: 'c', type: 'text' }], rows: [['Ali'], ['Ala'], ['Alireza'], ['Sara'], ['Sana']] };
  assert.equal(findClusters(t, 0).length, 0);
});
test('table diff by key', () => {
  const before: Table = { name: 'b', columns: [{ name: 'id', type: 'integer' }, { name: 'v', type: 'real' }], rows: [[1, 1], [2, 2], [3, 3]] };
  const after: Table = { name: 'a', columns: [{ name: 'id', type: 'integer' }, { name: 'v', type: 'real' }, { name: 'w', type: 'real' }], rows: [[1, 1, 0], [2, 9, 0], [4, 4, 0]] };
  const d = diffTables(before, after, 'id');
  assert.ok('added' in d);
  if ('added' in d) { assert.equal(d.added.length, 1); assert.equal(d.removed.length, 1); assert.equal(d.unchanged, 1); assert.deepEqual(d.changed[0].cells, [{ col: 'v', before: 2, after: 9 }]); assert.deepEqual(d.columnsAdded, ['w']); }
  assert.deepEqual(diffTables(before, after, 'zz'), { error: 'no_key' });
  assert.deepEqual(diffTables({ ...before, rows: [[1, 1], [1, 2]] }, after, 'id'), { error: 'dup_key' });
});
