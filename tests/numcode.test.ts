import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatCustom, formatTextCode } from '../src/core/numcode';
import { jalaliToSerial } from '../src/core/numfmt';

const f = (x: number, c: string) => formatCustom(x, c);
test('basic digit codes', () => {
  assert.equal(f(1234.5, '#,##0.00'), '1,234.50');
  assert.equal(f(0.256, '0.0%'), '25.6%');
  assert.equal(f(5, '000'), '005');
  assert.equal(f(1234567, '#,##0'), '1,234,567');
  assert.equal(f(1234567, '#,##0,'), '1,235');
  assert.equal(f(1500000, '0.0,,"M"'), '1.5M');
  assert.equal(f(0.5, '#.##'), '.5');
  assert.equal(f(12, '0.0#'), '12.0');
  assert.equal(f(2.345, '0.0#'), '2.35');
  assert.equal(f(9876543210, '000-000-0000'), '987-654-3210');
  assert.equal(f(12345, '0.00E+00'), '1.23E+04');
});
test('sections: negative / zero / conditions', () => {
  assert.equal(f(-5, '#,##0;[Red](#,##0)'), '(5)');
  assert.equal(f(-5, '#,##0'), '-5');
  assert.equal(f(0, '0;-0;"zero"'), 'zero');
  assert.equal(f(150, '[>100]"big";"small"'), 'big');
  assert.equal(f(50, '[>100]"big";"small"'), 'small');
});
test('literals', () => {
  assert.equal(f(12, '0" kg"'), '12 kg');
  assert.equal(f(12, '$0.00'), '$12.00');
  assert.equal(f(12, '\\#0'), '#12');
});
test('dates', () => {
  const ser = 45000; // 2023-03-15
  assert.equal(f(ser, 'yyyy-mm-dd'), '2023-03-15');
  assert.equal(f(ser + 0.75, 'hh:mm AM/PM'), '06:00 PM');
  assert.equal(f(ser, 'dd mmm yyyy'), '15 Mar 2023');
  assert.equal(f(jalaliToSerial(1403, 2, 5), 'jyyyy/jmm/jdd'), '1403/02/05');
});
test('text section', () => {
  assert.equal(formatTextCode('abc', '0;0;0;"x-"@'), 'x-abc');
  assert.equal(formatTextCode('abc', '0'), 'abc');
});

test('xlsx round-trips a custom code and formats through the sheet', async () => {
  const { newSheet, setCells, Workbook } = await import('../src/core/sheet');
  const { workbookToXlsx, xlsxToSheets } = await import('../src/core/xlsx');
  let sh = setCells(newSheet('s', 'S'), [{ r: 0, c: 0, raw: '-1234.5' }]);
  sh = { ...sh, fmt: { '0,0': { nf: 'custom', code: '#,##0.0;[Red](#,##0.0)' } } };
  assert.equal(new Workbook([sh]).text(0, 0, 0), '(1,234.5)');
  const bytes = workbookToXlsx([sh]);
  const back = await xlsxToSheets(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, () => 'x');
  assert.deepEqual(back[0].fmt['0,0'], { nf: 'custom', code: '#,##0.0;[Red](#,##0.0)' });
});
