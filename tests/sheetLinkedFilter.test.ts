import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Workbook, isFilteredOut, newSheet, parseLinkRef, renameSheet, restructure, setCells } from '../src/core/sheet';

function make() {
  const data = [['City', 'Amount'], ['Tehran', '10'], ['Shiraz', '20'], ['Tabriz', '30'], ['tehran', '5']];
  let s1 = newSheet('a', 'Sheet1');
  s1 = setCells(s1, data.flatMap((row, r) => row.map((raw, c) => ({ r, c, raw }))));
  s1 = { ...s1, filter: { row: 0, c1: 0, c2: 1, hidden: {}, linked: { 0: 'Sheet2!A1' } } };
  const s2 = setCells(newSheet('b', 'Sheet2'), [{ r: 0, c: 0, raw: 'Tehran' }]);
  return [s1, s2];
}
const rowsShown = (sheets: ReturnType<typeof make>) => {
  const wb = new Workbook(sheets);
  return [1, 2, 3, 4].filter((r) => !isFilteredOut(sheets[0], wb, 0, r));
};

test('column filtered by another sheet cell; rows stay real', () => {
  const sh = make();
  assert.deepEqual(rowsShown(sh), [1, 4]); // case-insensitive equals
  sh[1] = setCells(sh[1], [{ r: 0, c: 0, raw: 'Shiraz' }]);
  assert.deepEqual(rowsShown(sh), [2]);
  sh[1] = setCells(sh[1], [{ r: 0, c: 0, raw: '' }]);
  assert.deepEqual(rowsShown(sh), [1, 2, 3, 4]); // empty cell = no filter
});

test('criteria work: wildcard, operator and number', () => {
  const sh = make();
  sh[1] = setCells(sh[1], [{ r: 0, c: 0, raw: 'T*' }]);
  assert.deepEqual(rowsShown(sh), [1, 3, 4]);
  sh[0] = { ...sh[0], filter: { ...sh[0].filter!, linked: { 1: 'Sheet2!A1' } } };
  sh[1] = setCells(sh[1], [{ r: 0, c: 0, raw: '>=20' }]);
  assert.deepEqual(rowsShown(sh), [2, 3]);
  sh[1] = setCells(sh[1], [{ r: 0, c: 0, raw: '5' }]);
  assert.deepEqual(rowsShown(sh), [4]);
});

test('a formula in the linked cell drives the filter; bad reference filters nothing', () => {
  const sh = make();
  sh[1] = setCells(sh[1], [{ r: 0, c: 0, raw: '="Sh"&"iraz"' }]);
  assert.deepEqual(rowsShown(sh), [2]);
  sh[0] = { ...sh[0], filter: { ...sh[0].filter!, linked: { 0: 'Nope!A1' } } };
  assert.deepEqual(rowsShown(sh), [1, 2, 3, 4]);
});

test('reference parsing and sheet rename', () => {
  const sh = make();
  const wb = new Workbook(sh);
  assert.deepEqual(parseLinkRef(wb, 0, "'Sheet2'!$A$1"), [1, 0, 0]);
  assert.deepEqual(parseLinkRef(wb, 0, 'B3'), [0, 2, 1]);
  assert.equal(parseLinkRef(wb, 0, 'Sheet9!A1'), null);
  const renamed = renameSheet(sh, 'b', 'Search box');
  assert.equal(renamed[0].filter!.linked![0], "'Search box'!A1");
  assert.deepEqual(rowsShown(renamed), [1, 4]);
});

test('a range of criteria shows rows matching any of them; empty cells ignored', () => {
  const sh = make();
  sh[1] = setCells(sh[1], [{ r: 0, c: 0, raw: 'Shiraz' }, { r: 1, c: 0, raw: 'Tabriz' }, { r: 3, c: 0, raw: '' }]);
  sh[0] = { ...sh[0], filter: { ...sh[0].filter!, linked: { 0: 'Sheet2!A1:A5' } } };
  assert.deepEqual(rowsShown(sh), [2, 3]);
  sh[0] = { ...sh[0], filter: { ...sh[0].filter!, linked: { 0: 'Sheet2!A:A' } } };
  assert.deepEqual(rowsShown(sh), [2, 3]);
  sh[1] = setCells(sh[1], [{ r: 0, c: 0, raw: '' }, { r: 1, c: 0, raw: '' }]);
  assert.deepEqual(rowsShown(sh), [1, 2, 3, 4]); // all empty = no filter
  assert.equal(parseLinkRef(new Workbook(sh), 0, 'Sheet2!A1:A5'), null); // multi-cell is not a single ref
});

test('the link follows inserted/deleted rows and columns of the criteria sheet', () => {
  const sh = make();
  sh[0] = { ...sh[0], filter: { ...sh[0].filter!, linked: { 0: 'Sheet2!A2:A3' } } };
  const ins = restructure(sh, 'b', 'row', 0, 2);
  assert.equal(ins[0].filter!.linked![0], 'Sheet2!A4:A5');
  const insCol = restructure(sh, 'b', 'col', 0, 1);
  assert.equal(insCol[0].filter!.linked![0], 'Sheet2!B2:B3');
  const other = restructure(sh, 'a', 'row', 0, 2); // rows of the filtered sheet do not move the link
  assert.equal(other[0].filter!.linked![0], 'Sheet2!A2:A3');
  const gone = restructure(make(), 'b', 'row', 0, -1); // the single criteria cell is deleted
  assert.deepEqual(rowsShown(gone), [1, 2, 3, 4]);
});
