import test from 'node:test';
import assert from 'node:assert/strict';
import { Workbook, newSheet, setCells } from '../src/core/sheet';
import { growTables, makeTable, tableLook, totalRowEdits, tableHeaders } from '../src/core/tables';

const base = () => {
  let sh = setCells(newSheet('a', 'Data'), [
    { r: 0, c: 0, raw: 'Item' }, { r: 0, c: 1, raw: 'Price' }, { r: 0, c: 2, raw: 'Qty' },
    { r: 1, c: 0, raw: 'a' }, { r: 1, c: 1, raw: '10' }, { r: 1, c: 2, raw: '2' },
    { r: 2, c: 0, raw: 'b' }, { r: 2, c: 1, raw: '20' }, { r: 2, c: 2, raw: '3' },
  ]);
  sh = makeTable([sh], sh, { r1: 0, c1: 0, r2: 2, c2: 2 }, 'blue', 'Sales');
  return sh;
};
test('structured references resolve', () => {
  let sh = base();
  sh = setCells(sh, [
    { r: 5, c: 0, raw: '=SUM(Sales[Price])' }, { r: 5, c: 1, raw: '=SUM(Sales)' }, { r: 5, c: 2, raw: '=COUNTA(Sales[#Headers])' },
    { r: 5, c: 3, raw: '=ROWS(Sales[[#All],[Qty]])' },
    { r: 1, c: 3, raw: '=[@Price]*[@Qty]' }, { r: 2, c: 3, raw: '=Sales[@Price]*Sales[@[Qty]]' },
    { r: 6, c: 0, raw: '="Sales[Price]"' },
  ]);
  const wb = new Workbook([sh]);
  assert.equal(wb.get(0, 5, 0), 30);
  assert.equal(wb.get(0, 5, 1), 35);
  assert.equal(wb.get(0, 5, 2), 3);
  assert.equal(wb.get(0, 5, 3), 3);
  assert.equal(wb.get(0, 1, 3), 20);
  assert.equal(wb.get(0, 2, 3), 60);
  assert.equal(wb.get(0, 6, 0), 'Sales[Price]', 'text inside quotes is left alone');
});
test('a table grows when you type below or beside it, and styles apply', () => {
  const sh = base();
  const prev = sh;
  const next = growTables(prev, setCells(sh, [{ r: 3, c: 0, raw: 'c' }]));
  assert.equal(next.tables![0].rect.r2, 3);
  const wide = growTables(next, setCells(next, [{ r: 1, c: 3, raw: 'x' }]));
  assert.equal(wide.tables![0].rect.c2, 3);
  assert.equal(tableHeaders(wide, wide.tables![0])[3], 'Column4');
  assert.equal(tableLook(sh, 0, 0)?.b, true);
  assert.ok(tableLook(sh, 1, 0)?.bg, 'banded odd row');
  assert.equal(tableLook(sh, 2, 0)?.bg, undefined);
  assert.equal(tableLook(sh, 9, 9), null);
});
test('total row sums numeric columns via structured ref', () => {
  let sh = base();
  const t = { ...sh.tables![0], total: true, rect: { ...sh.tables![0].rect, r2: 3 } };
  sh = { ...sh, tables: [t] };
  sh = setCells(sh, totalRowEdits(sh, t));
  const wb = new Workbook([sh]);
  assert.equal(wb.get(0, 3, 0), 'Total');
  assert.equal(wb.get(0, 3, 1), 30);
  assert.equal(wb.get(0, 3, 2), 5);
});
import { renameTableRefs } from '../src/core/tables';
test('renaming a table rewrites formulas', () => {
  let sh = base();
  sh = setCells(sh, [{ r: 5, c: 0, raw: '=SUM(Sales[Price])+LEN("Sales[x]")' }, { r: 5, c: 1, raw: '=SUM(Sales)' }]);
  const out = renameTableRefs([sh], 'Sales', 'Orders')[0];
  assert.equal(out.data[5][0], '=SUM(Orders[Price])+LEN("Sales[x]")');
  assert.equal(out.data[5][1], '=SUM(Orders)');
});
test('Excel export writes structured references as plain ranges', async () => {
  const { workbookToXlsx, xlsxToSheets } = await import('../src/core/xlsx');
  const sh = setCells(base(), [{ r: 5, c: 0, raw: '=SUM(Sales[Price])' }]);
  const bytes = workbookToXlsx([sh]);
  const back = await xlsxToSheets(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, () => 'x');
  assert.equal(back[0].data[5][0], '=SUM(Data!$B$2:$B$3)');
});

import { convertToRange } from '../src/core/tables';
test('convert to range keeps data and rewrites structured references', () => {
  let sh = setCells(newSheet('s', 'S'), [{ r: 0, c: 0, raw: 'A' }, { r: 1, c: 0, raw: '1' }, { r: 2, c: 0, raw: '2' }, { r: 4, c: 0, raw: '=SUM(Sales[A])' }]);
  sh = makeTable([sh], sh, { r1: 0, c1: 0, r2: 2, c2: 0 }, 'blue', 'Sales');
  const out = convertToRange([sh], 's', 'Sales')[0];
  assert.equal(out.tables, undefined);
  assert.equal(out.data[4][0], '=SUM(S!$A$2:$A$3)');
  assert.equal(out.data[1][0], '1');
});
