import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Workbook, getEditRaw, newSheet, setCells } from '../src/core/sheet';
import { jalaliToSerial } from '../src/core/numfmt';
import { crc32, unzip, workbookToXlsx, xlsxToSheets, zipStore } from '../src/core/xlsx';

let n = 0;
const id = () => 'x' + n++;

test('crc32 and the zip writer/reader agree', async () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  const z = zipStore([{ name: 'a.txt', data: new TextEncoder().encode('hello') }, { name: 'dir/b.txt', data: new Uint8Array([1, 2, 3]) }]);
  const m = await unzip(z.buffer.slice(z.byteOffset, z.byteOffset + z.byteLength) as ArrayBuffer);
  assert.equal(new TextDecoder().decode(m.get('a.txt')), 'hello');
  assert.deepEqual([...m.get('dir/b.txt')!], [1, 2, 3]);
});

test('reads an Excel-written file: values, formulas, dates, formats, view settings, validation', async () => {
  const b = readFileSync(new URL('./fixtures/sample.xlsx', import.meta.url));
  const sheets = await xlsxToSheets(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, id);
  assert.deepEqual(sheets.map((s) => s.name), ['Orders', 'Second']);
  const o = sheets[0];
  assert.equal(o.data[0][0], 'Name');
  assert.equal(o.data[1][1], '3');
  assert.equal(o.data[1][3], '=B2*C2');
  assert.equal(o.data[1][4], '46027'); // 2026-01-05
  assert.equal(o.fmt['1,4']?.nf, 'date');
  assert.equal(o.fmt['1,2']?.nf, 'currency');
  assert.equal(o.fmt['1,6']?.nf, 'percent');
  assert.equal(o.fmt['1,6']?.dec, 1);
  assert.equal(o.fmt['1,1']?.nf, 'number');
  assert.equal(o.fmt['0,0']?.b, true);
  assert.equal(o.fmt['0,0']?.i, true);
  assert.equal(o.fmt['0,0']?.bg, '#ffeb9c');
  assert.equal(o.fmt['0,0']?.fg, '#9c0006');
  assert.equal(o.fmt['1,0']?.al, 'c');
  assert.equal(o.fmt['1,0']?.wrap, true);
  assert.equal(o.fmt['2,0']?.bds, 'tblr');
  assert.equal(o.data[3][1], "'12", 'text that looks like a number stays text');
  assert.equal(o.data[1][5], 'TRUE');
  assert.equal(o.rtl, true);
  assert.equal(o.showGrid, false);
  assert.deepEqual(o.freeze, { rows: 1, cols: 1 });
  assert.equal(o.colW[0], 147);
  assert.equal(o.rowH[0], 40);
  assert.equal(o.dv?.length, 2);
  assert.equal(o.dv![0].kind, 'list');
  assert.equal(o.dv![0].list, 'yes,no');
  assert.equal(o.dv![1].kind, 'whole');
  assert.equal(o.dv![1].alert, 'warn');
  assert.equal(sheets[1].data[1][0], '=Orders!B2*2');
  const wb = new Workbook(sheets);
  assert.equal(wb.get(0, 1, 3), 7.5);
  assert.equal(wb.get(1, 1, 0), 6);
  assert.equal(getEditRaw(o, 1, 4), '2026-01-05');
});

test('export then import keeps the data', async () => {
  let sh = newSheet('s', 'Report');
  sh = setCells(sh, [
    { r: 0, c: 0, raw: 'Item' }, { r: 0, c: 1, raw: 'Qty' }, { r: 1, c: 0, raw: 'سیب & <b>' }, { r: 1, c: 1, raw: '4' },
    { r: 2, c: 1, raw: '=B2*2' }, { r: 3, c: 0, raw: "'0042" }, { r: 3, c: 1, raw: String(jalaliToSerial(1405, 1, 1)) },
  ]);
  sh = { ...sh, fmt: { '3,1': { nf: 'jdate' }, '0,0': { b: true } }, rtl: true, freeze: { rows: 1, cols: 0 },
    cf: [{ id: 'a', rect: { r1: 1, c1: 1, r2: 2, c2: 1 }, kind: 'cell', op: 'gt', a: '3', bg: '#ffc7ce' }],
    dv: [{ id: 'd', rect: { r1: 1, c1: 1, r2: 5, c2: 1 }, kind: 'whole', op: 'between', a: '1', b: '9', list: '', blank: true, alert: 'stop', msg: 'm' }] };
  const bytes = workbookToXlsx([sh]);
  const back = await xlsxToSheets(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, id);
  const r = back[0];
  assert.equal(r.name, 'Report');
  assert.equal(r.data[0][0], 'Item');
  assert.equal(r.data[1][0], 'سیب & <b>');
  assert.equal(r.data[2][1], '=B2*2');
  assert.equal(r.data[3][0], "'0042");
  assert.equal(r.data[3][1], '1405/01/01', 'Jalali dates are exported as their text');
  assert.equal(r.fmt['0,0']?.b, true);
  assert.equal(r.rtl, true);
  assert.deepEqual(r.freeze, { rows: 1, cols: 0 });
  assert.equal(r.dv?.[0].kind, 'whole');
  assert.equal(r.dv?.[0].msg, 'm');
});
