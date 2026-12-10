import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDraft, draftToTable } from '../src/core/importers';

const tab = (name: string, text: string) => { const d = buildDraft(name, text); return { d, t: draftToTable(d) }; };

test('Arabic ي / ك become Persian ی / ک, so one city is not two values', () => {
  const { t, d } = tab('a.csv', 'نام,شهر\nعلي,كرج\nعلی,کرج\nسارا,كرج\nرضا,کرج');
  assert.deepEqual([...new Set(t.rows.map((r) => r[1]))], ['کرج']);
  assert.equal(t.rows[0][0], 'علی');
  assert.ok(d.notes?.some((n) => /ي/.test(n.en)));
});

test('a title above the table is skipped (and kept as metadata), the header is the real one', () => {
  const { t, d } = tab('a.csv', 'گزارش فروش سال ۱۴۰۳\n\nنام,مبلغ,تعداد\nA,100,2\nB,200,3\nC,300,4\nD,400,5');
  assert.deepEqual(t.columns.map((c) => c.name), ['نام', 'مبلغ', 'تعداد']);
  assert.equal(t.rows.length, 4);
  assert.equal(d.meta?.length, 1);
});

test('an ordinary table whose header is as wide as its rows is left alone', () => {
  const { t } = tab('a.csv', 'a,b,c\n1,2,3\n4,5,6\n7,8,9');
  assert.deepEqual(t.columns.map((c) => c.name), ['a', 'b', 'c']);
  assert.equal(t.rows.length, 3);
});

test('empty rows and nameless empty columns are dropped; named empty columns stay', () => {
  const { t } = tab('a.csv', 'a,b,c,,\n1,2,3,,\n4,5,,,\n7,8,9,,\n,,,,');
  assert.deepEqual(t.columns.map((c) => c.name), ['a', 'b', 'c']);
  assert.equal(t.rows.length, 3);
  const k = tab('k.csv', 'a,b,notes\n1,2,\n3,4,\n5,6,');
  assert.equal(k.t.columns.length, 3);
});

test('percent, currency, bracket negatives and European numbers become numbers', () => {
  let r = tab('a.csv', 'a,b\n12%,$5\n15%,$7\n20%,$9\n8%,$1').t;
  assert.deepEqual(r.columns.map((c) => c.name), ['a (%)', 'b']);
  assert.deepEqual(r.rows[0], [12, 5]);
  r = tab('a.csv', 'a,b\n(1200),5-\n(300),7-\n(10),2-\n(5),1-').t;
  assert.deepEqual(r.rows[0], [-1200, -5]);
  r = tab('a.csv', 'a;b\n1.250,5;3\n2.500,25;4\n10.000,0;5\n999,9;6').t;
  assert.equal(r.rows[0][0], 1250.5);
  assert.equal(r.rows[2][0], 10000);
  r = tab('a.csv', 'کالا,قیمت\nx,۱۲۰۰ تومان\ny,۲۵۰۰ تومان\nz,۹۰۰ تومان').t;
  assert.deepEqual(r.rows.map((x) => x[1]), [1200, 2500, 900]);
});

test('mixed text and numbers in a column are not touched; plain 1.250 alone stays a decimal', () => {
  const m = tab('a.csv', 'a,b\n12%,x\n15,y\n20%,z').t;
  assert.equal(m.rows[0][0], '12%');
  const d = tab('a.csv', 'a,b\n1.250,1\n2.500,2\n3.750,3').t;
  assert.equal(d.rows[0][0], 1.25);
});

test('a total row at the bottom and a second table are reported, not removed', () => {
  const a = tab('a.csv', 'item,amount\na,100\nb,200\nc,300\nجمع,600');
  assert.equal(a.t.rows.length, 4);
  assert.ok(a.d.notes?.some((n) => /total/.test(n.en)));
  const b = tab('b.csv', 'name,age\nx,1\ny,2\nz,3\n\ncity,pop\nA,10\nB,20\nC,30');
  assert.ok(b.d.notes?.some((n) => /more than one table/.test(n.en)));
  assert.equal(tab('c.csv', 'a,b\n1,2\n3,4\n5,6').d.notes, undefined);
});

test('safeFileName: long names are cut, trailing dots/spaces removed, empty falls back', async () => {
  const { safeFileName } = await import('../src/core/exporters');
  assert.ok(safeFileName('a'.repeat(300)).length <= 120);
  assert.equal(safeFileName('report. '), 'report');
  assert.equal(safeFileName('  '), 'export');
});

import { toCsv, csvNeutralize, setCsvSafe, csvSafe } from '../src/core/exporters';
import { matrixToCsv } from '../src/core/sheet';
test('CSV safe for Excel: formula-looking text gets an apostrophe, numbers do not (opt-in)', () => {
  assert.equal(csvNeutralize('=1+1'), "'=1+1");
  assert.equal(csvNeutralize('@SUM(A1)'), "'@SUM(A1)");
  assert.equal(csvNeutralize('+1-2'), "'+1-2");
  assert.equal(csvNeutralize('-5'), '-5');
  assert.equal(csvNeutralize('+98912'), '+98912');
  assert.equal(csvNeutralize('hello'), 'hello');
  const rows = [['=cmd', 'ok', -3 as never]] as never;
  assert.equal(toCsv(['a', 'b', 'c'], rows, false, false), 'a,b,c\r\n=cmd,ok,-3\r\n'); // default: unchanged
  assert.equal(toCsv(['a', 'b', 'c'], rows, false, true), "a,b,c\r\n'=cmd,ok,-3\r\n");
  assert.equal(matrixToCsv([['=x', '5']], ',', false, true), "'=x,5\r\n");
  assert.equal(matrixToCsv([['=x', '5']], ',', false), '=x,5\r\n');
  assert.equal(csvSafe(), false); // no localStorage here → off
  setCsvSafe(true); // must not throw without localStorage
});
