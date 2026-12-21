import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renameSheetInFormula } from '../src/core/formula';
import { Workbook, newSheet } from '../src/core/sheet';

/** Jan, Feb, Mar hold 10/20/30 in A1 and double that in A2, "x" in B1; "Sum" holds the formulas. */
function book(sumFormulas: string[], jan = 10) {
  const sheets = [['Jan', jan], ['Feb', 20], ['Mar', 30]].map(([n, v], k) => {
    const s = newSheet(`s${k}`, n as string);
    s.data = [[String(v), 'x'], [String((v as number) * 2)]];
    return s;
  });
  const sum = newSheet('s9', 'Sum');
  sum.data = sumFormulas.map((f) => [f]);
  return { wb: new Workbook([...sheets, sum]), sum: 3 };
}

test('3-D references: SUM, AVERAGE, COUNT, MAX over a span of sheets', () => {
  const { wb, sum } = book([
    '=SUM(Jan:Mar!A1)', '=SUM(Jan:Mar!A1:A2)', '=AVERAGE(Jan:Mar!A1)', '=COUNT(Jan:Mar!A1:B2)', '=MAX(Mar:Jan!A2)', "=SUM('Jan:Mar'!A1)", '=SUM(Jan:Nope!A1)',
  ]);
  const v = (r: number) => wb.get(sum, r, 0);
  assert.equal(v(0), 60);
  assert.equal(v(1), 180);
  assert.equal(v(2), 20);
  assert.equal(v(3), 6);
  assert.equal(v(4), 60, 'the ends may be given in either order');
  assert.equal(v(5), 60);
  assert.match(String(v(6)), /#REF!/);
});

test('3-D references follow the tab order and see edits', () => {
  assert.equal(book(['=SUM(Feb:Mar!A1)']).wb.get(3, 0, 0), 50);
  assert.equal(book(['=SUM(Jan:Feb!A1)'], 25).wb.get(3, 0, 0), 45);
});

test('renaming an end sheet of a span rewrites the span', () => {
  assert.equal(renameSheetInFormula('=SUM(Jan:Mar!A1)', 'Mar', 'March'), '=SUM(Jan:March!A1)');
  assert.equal(renameSheetInFormula('=SUM(Jan:Mar!A1:B2)', 'Jan', 'Start'), '=SUM(Start:Mar!A1:B2)');
  assert.equal(renameSheetInFormula('=SUM(Jan:Mar!A1)', 'Mar', 'Last one'), "=SUM('Jan:Last one'!A1)");
  assert.equal(renameSheetInFormula('=SUM(Jan:Mar!A1)', 'Feb', 'F'), '=SUM(Jan:Mar!A1)');
});

test('3-D references survive Excel export and import', async () => {
  const { workbookToXlsx, xlsxToSheets } = await import('../src/core/xlsx');
  const { wb } = book(['=SUM(Jan:Mar!A1)', "=SUM('Jan:Mar'!A1:A2)"]);
  const bytes = workbookToXlsx(wb.sheets, wb);
  const back = await xlsxToSheets(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, (() => { let n = 0; return () => 'i' + n++; })());
  const sum = back.find((s) => s.name === 'Sum')!;
  const wb2 = new Workbook(back);
  const i = back.indexOf(sum);
  assert.equal(wb2.get(i, 0, 0), 60);
  assert.equal(wb2.get(i, 1, 0), 180);
});
