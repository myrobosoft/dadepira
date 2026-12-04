import test from 'node:test';
import assert from 'node:assert/strict';
import { newSheet, setCells, groupOp } from '../src/core/sheet';
import { makeTable } from '../src/core/tables';
import { workbookToXlsx, xlsxToSheets } from '../src/core/xlsx';

const back = async (sheets: ReturnType<typeof newSheet>[]) => {
  const b = workbookToXlsx(sheets);
  return xlsxToSheets(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, () => 'id' + Math.random());
};

test('groups, page setup, print area/titles and names survive Excel export/import', async () => {
  let a = setCells(newSheet('a', 'Data'), [{ r: 0, c: 0, raw: 'x' }, { r: 5, c: 0, raw: '1' }]);
  a = groupOp(a, 'group', 'row', 1, 3);
  a = groupOp(a, 'group', 'row', 2, 3);
  a = groupOp(a, 'group', 'col', 2, 4);
  a = groupOp(a, 'collapse', 'row', 1, 1);
  a = { ...a, names: { Total: '=Data!$A$6' }, page: { orient: 'landscape', paper: 'A3', margin: 'narrow', scale: 80, header: 'Report &N', footer: 'Page {page} of {pages}', center: true, headings: true, grid: true, breaks: [4], area: { r1: 0, c1: 0, r2: 9, c2: 3 }, repRows: { r1: 0, r2: 1 }, repCols: { c1: 0, c2: 1 } } };
  const [r] = await back([a]);
  assert.deepEqual(r.groups!.map((g) => [g.axis, g.axis === 'row' ? g.rect.r1 : g.rect.c1, g.axis === 'row' ? g.rect.r2 : g.rect.c2]).sort(), [['col', 2, 4], ['row', 1, 3], ['row', 2, 3]].sort());
  assert.deepEqual(r.hiddenRows, [1, 2, 3]);
  assert.deepEqual(r.page, a.page);
  assert.equal(r.names?.Total, '=Data!$A$6');
});

test('fit-to-width page setup and tables survive', async () => {
  let a = setCells(newSheet('a', 'T'), [
    { r: 0, c: 0, raw: 'Item' }, { r: 0, c: 1, raw: 'Price' }, { r: 1, c: 0, raw: 'a' }, { r: 1, c: 1, raw: '10' }, { r: 2, c: 0, raw: 'b' }, { r: 2, c: 1, raw: '20' },
  ]);
  a = makeTable([a], a, { r1: 0, c1: 0, r2: 2, c2: 1 }, 'green', 'Sales');
  a = { ...a, page: { fit: true } };
  const [r] = await back([a]);
  assert.deepEqual([r.page?.fitW, r.page?.fitH], [1, 0]);
  assert.equal(r.tables?.length, 1);
  assert.deepEqual([r.tables![0].name, r.tables![0].style, r.tables![0].banded, r.tables![0].total], ['Sales', 'green', true, false]);
  assert.deepEqual(r.tables![0].rect, { r1: 0, c1: 0, r2: 2, c2: 1 });
  assert.ok(r.filter, 'filter buttons come back with the table');
});

test('a table whose header is not plain text is written as a normal range (no corrupt file)', async () => {
  let a = setCells(newSheet('a', 'T'), [{ r: 0, c: 0, raw: '2023' }, { r: 0, c: 1, raw: 'Price' }, { r: 1, c: 0, raw: 'a' }, { r: 1, c: 1, raw: '10' }]);
  a = { ...a, tables: [{ name: 'T1', rect: { r1: 0, c1: 0, r2: 1, c2: 1 }, style: 'blue', banded: true, total: false }] };
  const [r] = await back([a]);
  assert.equal(r.tables, undefined);
  assert.equal(r.data[1][1], '10');
});

test('tab colour and hidden sheets survive Excel export/import', async () => {
  const a = { ...newSheet('a', 'One'), tabColor: '#e5484d' };
  const b2 = { ...newSheet('b', 'Two'), hiddenSheet: true };
  const [x, y] = await back([a, b2]);
  assert.equal(x.tabColor, '#e5484d');
  assert.equal(x.hiddenSheet, undefined);
  assert.equal(y.hiddenSheet, true);
  const [z] = await back([{ ...newSheet('c', 'Only'), hiddenSheet: true }]);
  assert.equal(z.hiddenSheet, undefined);
});

test('fit to N pages wide by M tall round-trips, including "all rows on one page"', async () => {
  for (const [w, h] of [[1, 1], [0, 1], [2, 3]]) {
    const a = { ...newSheet('a', 'S'), page: { fitW: w, fitH: h } };
    const [r] = await back([a]);
    assert.deepEqual([r.page?.fitW ?? 0, r.page?.fitH ?? 0], [w, h]);
  }
});
