import { test } from 'node:test';
import assert from 'node:assert/strict';
import { combineTables, headerKey } from '../src/core/combineTables';
import type { Table } from '../src/core/types';

const jan: Table = { name: 'jan', columns: [{ name: 'نام', type: 'text' }, { name: 'Sales', type: 'integer' }, { name: 'Region', type: 'text' }], rows: [['علی', 10, 'N'], ['رضا', 20, 'S']] };
const feb: Table = { name: 'feb', columns: [{ name: ' sales ', type: 'real' }, { name: 'نام', type: 'text' }, { name: 'Note', type: 'text' }], rows: [[1.5, 'سارا', 'x']] };
const mar: Table = { name: 'mar', columns: [{ name: 'Sales', type: 'text' }, { name: 'نام', type: 'text' }], rows: [['abc', 'نگار']] };

test('headerKey ignores case, spaces, ZWNJ and Arabic letter variants', () => {
  assert.equal(headerKey('  Total   Sales '), 'total sales');
  assert.equal(headerKey('عليّ'.replace('ّ', '')), headerKey('علی'));
  assert.equal(headerKey('می‌خواهم'), headerKey('میخواهم'));
});
test('union: columns matched by header in any order, gaps empty, types unified', () => {
  const r = combineTables([{ label: 'jan', table: jan }, { label: 'feb', table: feb }], { name: 'all', mode: 'union', sourceColumn: 'file' });
  assert.deepEqual(r.table.columns.map((c) => c.name), ['file', 'نام', 'Sales', 'Region', 'Note']);
  assert.equal(r.table.columns[2].type, 'real');
  assert.equal(r.table.rows.length, 3);
  assert.deepEqual(r.table.rows[2], ['feb', 'سارا', 1.5, null, 'x']);
  assert.deepEqual(r.table.rows[0], ['jan', 'علی', 10, 'N', null]);
  assert.deepEqual(r.report.perFile[1].missing, ['Region']);
});
test('common: only columns present in every file', () => {
  const r = combineTables([{ label: 'jan', table: jan }, { label: 'feb', table: feb }, { label: 'mar', table: mar }], { name: 'c', mode: 'common' });
  assert.deepEqual(r.table.columns.map((c) => c.name), ['نام', 'Sales']);
  assert.equal(r.table.columns[1].type, 'text'); // number + text mix → text
  assert.deepEqual(r.table.rows.map((x) => x[1]), ['10', '20', '1.5', 'abc']);
  assert.deepEqual(r.report.perFile[0].extra, ['Region']);
});
test('no source column when not asked; duplicate headers in one file use the first', () => {
  const dup: Table = { name: 'd', columns: [{ name: 'a', type: 'integer' }, { name: 'A', type: 'integer' }], rows: [[1, 2]] };
  const r = combineTables([{ label: 'd', table: dup }], { name: 'x', mode: 'union' });
  assert.deepEqual(r.table.columns.map((c) => c.name), ['a']);
  assert.deepEqual(r.table.rows, [[1]]);
});

import { folderDataFiles, matchLabel } from '../src/core/combineTables';
test('matchLabel: contains, wildcards, empty', () => {
  assert.ok(matchLabel('', 'x'));
  assert.ok(matchLabel('فروردین', 'گزارش_فروردین_۱۴۰۴'));
  assert.ok(matchLabel('Month *', 'month 03'));
  assert.ok(!matchLabel('Month *', 'old month 03'));
  assert.ok(matchLabel('sheet?', 'Sheet1') && !matchLabel('sheet?', 'Sheet12'));
  assert.ok(matchLabel('a.b*', 'a.bc') && !matchLabel('a.b*', 'axbc'));
});
test('folderDataFiles: filters and natural order', () => {
  const f = ['m10.csv', 'm2.xlsx', 'readme.pdf', '~$m2.xlsx', 'p.dadepira.json', 'm1.csv'].map((name) => ({ name }));
  assert.deepEqual(folderDataFiles(f).map((x) => x.name), ['m1.csv', 'm2.xlsx', 'm10.csv']);
});
