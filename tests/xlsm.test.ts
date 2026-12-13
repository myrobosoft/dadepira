import test from 'node:test';
import assert from 'node:assert/strict';
import { Workbook, newSheet, setCells } from '../src/core/sheet';
import { excelBaseName, isExcelName, unzip, workbookToXlsx, xlsxMacroInfo, xlsxToSheets, zipStore } from '../src/core/xlsx';

const make = () => {
  let sh = newSheet('s', 'Data');
  sh = setCells(sh, [['a', 'b'], ['1', '2'], ['3', '=A3+B3']].flatMap((row, r) => row.map((v, c) => ({ r, c, raw: v }))));
  return workbookToXlsx([sh], new Workbook([sh]));
};
const withParts = async (extra: Record<string, string>) => {
  const f = await unzip(make().buffer as ArrayBuffer);
  const files = [...f.entries()].map(([name, data]) => ({ name, data }));
  for (const [name, text] of Object.entries(extra)) files.push({ name, data: new TextEncoder().encode(text) });
  // like Excel does for .xlsm: the workbook part gets the macro-enabled content type
  const ct = files.find((x) => x.name === '[Content_Types].xml')!;
  ct.data = new TextEncoder().encode(new TextDecoder().decode(ct.data).replace('spreadsheetml.sheet.main+xml', 'ms-excel.sheet.macroEnabled.main+xml'));
  const z = zipStore(files);
  return z.buffer.slice(z.byteOffset, z.byteOffset + z.byteLength) as ArrayBuffer;
};

test('file names: xlsx, xlsm and templates are Excel files, old xls and csv are not', () => {
  for (const n of ['a.xlsx', 'a.XLSM', 'a.xltx', 'a.xltm']) assert.equal(isExcelName(n), true, n);
  for (const n of ['a.xls', 'a.csv', 'a.xlsm.txt', 'xlsx']) assert.equal(isExcelName(n), false, n);
  assert.equal(excelBaseName('Budget.final.xlsm'), 'Budget.final');
});

test('a plain workbook has no macros', async () => {
  assert.deepEqual(await xlsxMacroInfo(make().buffer as ArrayBuffer), { vba: false, xlm: false });
});

test('xlsm: VBA is detected, never read, and data, formulas still import', async () => {
  const buf = await withParts({ 'xl/vbaProject.bin': 'not really vba' });
  assert.deepEqual(await xlsxMacroInfo(buf), { vba: true, xlm: false });
  const [sh] = await xlsxToSheets(buf, () => 'id');
  assert.equal(sh.name, 'Data');
  assert.equal(sh.data[1][0], '1');
  assert.equal(sh.data[2][1], '=A3+B3');
});

test('Excel 4 macro sheets are noticed too', async () => {
  const buf = await withParts({ 'xl/macrosheets/sheet1.xml': '<x/>' });
  assert.equal((await xlsxMacroInfo(buf)).xlm, true);
});

test('a file that is not a zip fails cleanly', async () => {
  await assert.rejects(() => xlsxMacroInfo(new TextEncoder().encode('hello world, not a zip file at all').buffer as ArrayBuffer));
});
