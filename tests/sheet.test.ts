import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Workbook, newSheet, setCells, restructure, sortRange, removeDuplicates, pasteText, makeClip, pasteClip, autoFill, fillRange, sheetFromCsv, matrixToCsv, exportMatrix, sheetToTable, sheetFromTable, renameSheet, parseTsv, summarize, findCells } from '../src/core/sheet';
import type { Sheet } from '../src/core/sheet';
import { parseCsv } from '../src/core/importers';
import { adjustFormula, shiftFormula, validateFormula } from '../src/core/formula';
import { parseTyped, serialToJalali, jalaliToSerial, serialFromUtc, formatValue, serialToParts } from '../src/core/numfmt';
import { isErr } from '../src/core/a1';

function mk(cells: Record<string, string>, name = 'Sheet1'): Sheet {
  let sh = newSheet('s1', name);
  const edits = Object.entries(cells).map(([k, raw]) => {
    const m = /^([A-Z]+)(\d+)$/.exec(k)!;
    let c = 0;
    for (const ch of m[1]) c = c * 26 + ch.charCodeAt(0) - 64;
    return { r: +m[2] - 1, c: c - 1, raw };
  });
  sh = setCells(sh, edits);
  return sh;
}
const val = (sh: Sheet | Sheet[], ref: string, extra?: Sheet[]) => {
  const sheets = Array.isArray(sh) ? sh : [sh, ...(extra ?? [])];
  const wb = new Workbook(sheets);
  const m = /^([A-Z]+)(\d+)$/.exec(ref)!;
  let c = 0;
  for (const ch of m[1]) c = c * 26 + ch.charCodeAt(0) - 64;
  return wb.get(0, +m[2] - 1, c - 1);
};
const f = (formula: string, cells: Record<string, string> = {}) => val(mk({ ...cells, Z99: formula }), 'Z99');

test('arithmetic, precedence and operators', () => {
  assert.equal(f('=1+2*3'), 7);
  assert.equal(f('=(1+2)*3'), 9);
  assert.equal(f('=-2^2'), 4);
  assert.equal(f('=2^3^2'), 512);
  assert.equal(f('=10%'), 0.1);
  assert.equal(f('=50*10%'), 5);
  assert.equal(f('="a"&"b"&1'), 'ab1');
  assert.equal(f('=1<2'), true);
  assert.equal(f('="a"="A"'), true);
  assert.equal(f('=1/0') instanceof Object && isErr(f('=1/0')), true);
  assert.equal((f('=1/0') as { code: string }).code, '#DIV/0!');
  assert.equal((f('=NOPE(1)') as { code: string }).code, '#NAME?');
  assert.equal((f('=1+') as { code: string }).code, '#ERROR!');
});

test('references, ranges and aggregate functions', () => {
  const c = { A1: '1', A2: '2', A3: '3', A4: 'x', B1: '10', B2: '20', B3: '30' };
  assert.equal(f('=SUM(A1:A3)', c), 6);
  assert.equal(f('=SUM(A1:A4)', c), 6); // text in ranges is ignored
  assert.equal(f('=AVERAGE(A1:A3)', c), 2);
  assert.equal(f('=COUNT(A1:A4)', c), 3);
  assert.equal(f('=COUNTA(A1:A4)', c), 4);
  assert.equal(f('=MAX(A1:B3)', c), 30);
  assert.equal(f('=SUM(A:A)', c), 6);
  assert.equal(f('=SUM(1:2)', c), 33);
  assert.equal(f('=SUMPRODUCT(A1:A3,B1:B3)', c), 140);
  assert.equal(f('=SUMPRODUCT((A1:A3>1)*(B1:B3))', c), 50);
  assert.equal(f('=MEDIAN(B1:B3,5)', c), 15);
  assert.equal(f('=ROUND(2.345,2)', c), 2.35);
  assert.equal(f('=ROUND(-2.5,0)', c), -3);
  assert.equal(f('=STDEV.S(2,4,4,4,5,5,7,9)'), Math.sqrt(32 / 7));
});

test('conditional aggregates and lookups', () => {
  const c = { A1: 'a', A2: 'b', A3: 'a', B1: '1', B2: '2', B3: '3', C1: 'a', D1: '5' };
  assert.equal(f('=COUNTIF(A1:A3,"a")', c), 2);
  assert.equal(f('=SUMIF(A1:A3,"a",B1:B3)', c), 4);
  assert.equal(f('=SUMIF(B1:B3,">1")', c), 5);
  assert.equal(f('=COUNTIFS(A1:A3,"a",B1:B3,">1")', c), 1);
  assert.equal(f('=AVERAGEIF(A1:A3,"a",B1:B3)', c), 2);
  assert.equal(f('=COUNTIF(A1:A3,"<>a")', c), 1);
  assert.equal(f('=VLOOKUP("b",A1:B3,2,FALSE)', c), 2);
  assert.equal((f('=VLOOKUP("z",A1:B3,2,FALSE)', c) as { code: string }).code, '#N/A');
  assert.equal(f('=IFERROR(VLOOKUP("z",A1:B3,2,FALSE),"none")', c), 'none');
  assert.equal(f('=INDEX(B1:B3,MATCH("a",A1:A3,0))', c), 1);
  assert.equal(f('=XLOOKUP("b",A1:A3,B1:B3)', c), 2);
  assert.equal(f('=IF(B1>0,"pos","neg")', c), 'pos');
  assert.equal(f('=IFS(B1>5,"big",B1>0,"small")', c), 'small');
  assert.equal(f('=SWITCH(2,1,"a",2,"b","z")'), 'b');
});

test('text, logic and date functions', () => {
  assert.equal(f('=UPPER("abc")&LEFT("hello",2)&RIGHT("hello",3)&MID("hello",2,3)'), 'ABChe' + 'llo' + 'ell');
  assert.equal(f('=LEN(TRIM("  a   b "))'), 3);
  assert.equal(f('=SUBSTITUTE("a-b-c","-","+")'), 'a+b+c');
  assert.equal(f('=TEXT(1234.5,"#,##0.00")'), '1,234.50');
  assert.equal(f('=TEXT(0.256,"0%")'), '26%');
  assert.equal(f('=TEXT(DATE(2026,10,28),"yyyy-mm-dd")'), '2026-10-28');
  assert.equal(f('=TEXTJOIN(", ",TRUE,"a","","b")'), 'a, b');
  assert.equal(f('=AND(TRUE,1,2>1)'), true);
  assert.equal(f('=OR(FALSE,0)'), false);
  assert.equal(f('=YEAR(DATE(2026,10,28))'), 2026);
  assert.equal(f('=DAY(EOMONTH(DATE(2026,2,10),0))'), 28);
  assert.equal(f('=DATEDIF(DATE(2020,1,15),DATE(2026,10,28),"Y")'), 6);
  assert.equal(f('=DATE(2026,10,28)-DATE(2026,10,1)'), 27);
  assert.equal(f('=PMT(0.01,12,-1000)') as number > 88 && (f('=PMT(0.01,12,-1000)') as number) < 89, true);
  assert.equal(f('=VALUE("1,234")'), 1234);
  assert.equal(f('=VALUE("۱۲")'), 12);
});

test('jalali calendar', () => {
  const s = serialFromUtc(2026, 10, 28);
  assert.deepEqual(serialToJalali(s), { y: 1405, m: 8, d: 6 });
  assert.equal(jalaliToSerial(1405, 8, 6), s);
  assert.equal(jalaliToSerial(1405, 1, 1), serialFromUtc(2026, 3, 21));
  assert.equal(jalaliToSerial(1403, 1, 1), serialFromUtc(2024, 3, 20));
  assert.equal(f('=JYEAR(DATE(2026,10,28))'), 1405);
  assert.equal(f('=JDATE(1405,8,6)-DATE(2026,10,28)'), 0);
  assert.equal(f('=JTEXT(DATE(2026,10,28))'), '1405/08/06');
  const p = parseTyped('1405/8/6');
  assert.equal(p.raw, String(s));
  assert.equal(p.fmt?.nf, 'jdate');
  assert.equal(formatValue(s, { nf: 'jdate' }), '1405/08/06');
  assert.equal(formatValue(s, { nf: 'date' }), '2026-10-28');
  assert.deepEqual(serialToParts(s), { y: 2026, m: 10, d: 28, hh: 0, mm: 0, ss: 0 });
});

test('typed input and formatting', () => {
  assert.deepEqual(parseTyped('۱۲۳'), { raw: '123' });
  assert.deepEqual(parseTyped('12%'), { raw: '0.12', fmt: { nf: 'percent', dec: 0 } });
  assert.equal(parseTyped('1,234.5').raw, '1234.5');
  assert.equal(parseTyped('hello').raw, 'hello');
  assert.equal(parseTyped('=sum(A1)').raw, '=sum(A1)');
  assert.equal(formatValue(1234.567, { nf: 'number', dec: 1 }), '1,234.6');
  assert.equal(formatValue(0.256, { nf: 'percent', dec: 1 }), '25.6%');
  assert.equal(formatValue(-5, { nf: 'currency', cur: '$', dec: 0 }), '-$5');
  assert.equal(formatValue(5, { nf: 'currency', cur: 'تومان', dec: 0 }), '5 تومان');
  assert.equal(formatValue(1234, { nf: 'number', dec: 0 }, true), '۱,۲۳۴');
});

test('circular references and long dependency chains', () => {
  const sh = mk({ A1: '=A2', A2: '=A1', B1: '=B1+1' });
  assert.equal((val(sh, 'A1') as { code: string }).code, '#CIRC!');
  assert.equal((val(sh, 'B1') as { code: string }).code, '#CIRC!');
  const cells: Record<string, string> = { A1: '1' };
  for (let i = 2; i <= 3000; i++) cells['A' + i] = `=A${i - 1}+1`;
  assert.equal(val(mk(cells), 'A3000'), 3000);
  const run: Record<string, string> = { B1: '1' };
  for (let i = 2; i <= 2000; i++) run['B' + i] = `=SUM(B$1:B${i - 1})+1`;
  assert.ok((val(mk(run), 'B30') as number) > 1000);
});

test('cross-sheet references and rename', () => {
  const a = mk({ A1: '=Data!B2*2' }, 'Main');
  const b = { ...mk({ B2: '21' }, 'Data'), id: 's2' };
  assert.equal(val([a, b], 'A1'), 42);
  const [a2] = renameSheet([a, b], 's2', 'My Data');
  assert.equal(a2.data[0][0], "=''My Data'!B2*2".replace("''", "'"));
  const wb = new Workbook([a2, { ...b, name: 'My Data' }]);
  assert.equal(wb.get(0, 0, 0), 42);
  assert.equal((val(mk({ A1: '=Nope!A1' }), 'A1') as { code: string }).code, '#REF!');
});

test('copying formulas shifts relative references only', () => {
  assert.equal(shiftFormula('=A1+$B$2+C$3+$D4', 1, 1), '=B2+$B$2+D$3+$D5');
  assert.equal(shiftFormula('=SUM(A1:B2)', 2, 0), '=SUM(A3:B4)');
  assert.equal(shiftFormula('=Sheet2!A1', 1, 0), '=Sheet2!A2');
  assert.equal(shiftFormula('="A1"&A1', 0, 1), '="A1"&B1');
});

test('inserting and deleting rows and columns fixes formulas', () => {
  assert.equal(adjustFormula('=A1+A5', 'S', 'S', 'row', 2, 1), '=A1+A6');
  assert.equal(adjustFormula('=SUM(A1:A5)', 'S', 'S', 'row', 2, 2), '=SUM(A1:A7)');
  assert.equal(adjustFormula('=A3', 'S', 'S', 'row', 2, -1), '=#REF!');
  assert.equal(adjustFormula('=SUM(A1:A5)', 'S', 'S', 'row', 1, -2), '=SUM(A1:A3)');
  assert.equal(adjustFormula('=B1', 'S', 'S', 'col', 0, 1), '=C1');
  assert.equal(adjustFormula('=Other!B1', 'S', 'S', 'col', 0, 1), '=Other!B1');
  let sh = mk({ A1: '1', A2: '2', A3: '=SUM(A1:A2)' });
  const out = restructure([sh], 's1', 'row', 1, 1);
  assert.equal(out[0].data[3][0], '=SUM(A1:A3)');
  assert.equal(new Workbook(out).get(0, 3, 0), 3);
  const del = restructure(out, 's1', 'row', 1, -1);
  assert.equal(new Workbook(del).get(0, 2, 0), 3);
  assert.equal(del[0].data[2][0], '=SUM(A1:A2)');
  sh = out[0];
});

test('sort moves rows with relative formulas and keeps blanks last', () => {
  const sh = mk({ A1: 'name', B1: 'n', A2: 'c', B2: '3', C2: '=B2*2', A3: 'a', B3: '1', C3: '=B3*2', A4: 'b', B4: '2', C4: '=B4*2', A5: '', B5: '' });
  const wb = new Workbook([sh]);
  const sorted = sortRange(sh, wb, 0, { r1: 0, c1: 0, r2: 3, c2: 2 }, [{ col: 1, asc: true }], true);
  assert.deepEqual([1, 2, 3].map((r) => sorted.data[r][0]), ['a', 'b', 'c']);
  const wb2 = new Workbook([sorted]);
  assert.deepEqual([1, 2, 3].map((r) => wb2.get(0, r, 2)), [2, 4, 6]);
  const desc = sortRange(sh, wb, 0, { r1: 0, c1: 0, r2: 3, c2: 2 }, [{ col: 0, asc: false }], true);
  assert.deepEqual([1, 2, 3].map((r) => desc.data[r][0]), ['c', 'b', 'a']);
});

test('remove duplicates, find, summarize', () => {
  const sh = mk({ A1: 'k', A2: 'x', A3: 'y', A4: 'X', A5: 'z' });
  const wb = new Workbook([sh]);
  const r = removeDuplicates(sh, wb, 0, { r1: 0, c1: 0, r2: 4, c2: 0 }, [0], true);
  assert.equal(r.removed, 1);
  assert.deepEqual(r.sheet.data.map((x) => x[0]).slice(0, 5), ['k', 'x', 'y', 'z', '']);
  assert.equal(findCells(sh, wb, 0, { text: 'x', matchCase: false, whole: true, inFormulas: false }).length, 2);
  assert.equal(findCells(sh, wb, 0, { text: 'x', matchCase: true, whole: true, inFormulas: false }).length, 1);
  const s2 = mk({ A1: '1', A2: '2', A3: '3', A4: 'x' });
  const sm = summarize(new Workbook([s2]), 0, { r1: 0, c1: 0, r2: 3, c2: 0 });
  assert.deepEqual([sm.count, sm.nums, sm.sum, sm.min, sm.max], [4, 3, 6, 1, 3]);
});

test('clipboard, fill and autofill', () => {
  const sh = mk({ A1: '1', B1: '=A1*2', A2: '3' });
  const wb = new Workbook([sh]);
  const clip = makeClip(sh, wb, 0, { r1: 0, c1: 0, r2: 0, c2: 1 }, false);
  assert.equal(clip.text, '1\t2');
  const pasted = pasteClip(sh, clip, { r: 4, c: 0 });
  assert.equal(pasted.data[4][1], '=A5*2');
  const filled = fillRange(sh, { r1: 0, c1: 1, r2: 3, c2: 1 }, 'down');
  assert.deepEqual([1, 2, 3].map((r) => filled.data[r][1]), ['=A2*2', '=A3*2', '=A4*2']);
  const series = mk({ A1: '1', A2: '2' });
  const af = autoFill(series, { r1: 0, c1: 0, r2: 1, c2: 0 }, { r1: 2, c1: 0, r2: 4, c2: 0 });
  assert.deepEqual([2, 3, 4].map((r) => af.data[r][0]), ['3', '4', '5']);
  const lab = mk({ A1: 'Item 1' });
  const al = autoFill(lab, { r1: 0, c1: 0, r2: 0, c2: 0 }, { r1: 1, c1: 0, r2: 2, c2: 0 });
  assert.deepEqual([1, 2].map((r) => al.data[r][0]), ['Item 2', 'Item 3']);
  const pt = pasteText(newSheet('x', 'X'), '1\t2\nhello\t"a\tb"', { r: 1, c: 1 });
  assert.equal(pt.data[1][1], '1');
  assert.equal(pt.data[2][2], 'a\tb');
  assert.deepEqual(parseTsv('a\tb\nc\td'), [['a', 'b'], ['c', 'd']]);
});

test('CSV round trip and table conversion', () => {
  const sh = sheetFromCsv('s', 'People', 'name,age,id,joined\nAli,30,007,2026-01-05\n"Sara, J",25,008,2025-12-31\n', parseCsv, false);
  const wb = new Workbook([sh]);
  assert.equal(wb.get(0, 1, 1), 30);
  assert.equal(wb.get(0, 1, 2), '007'); // leading zeros stay text
  assert.equal(wb.text(0, 1, 3), '2026-01-05');
  assert.equal(wb.get(0, 2, 0), 'Sara, J');
  const csv = matrixToCsv(exportMatrix(sh, wb, 0), ',', false);
  assert.equal(csv, 'name,age,id,joined\r\nAli,30,007,2026-01-05\r\n"Sara, J",25,008,2025-12-31\r\n');
  const t = sheetToTable(sh, wb, 0, 'People');
  assert.equal(t.rows.length, 2);
  assert.equal(t.columns[1].type, 'integer');
  const back = sheetFromTable('s2', t, false);
  assert.equal(back.data[1][0], 'Ali');
  assert.equal(back.source, 'People');
});

test('validateFormula', () => {
  assert.equal(validateFormula('=SUM(A1:A3)'), null);
  assert.notEqual(validateFormula('=SUM(A1:A3'), null);
  assert.notEqual(validateFormula('=1+*2'), null);
});

import { sheetFromMatrix } from '../src/core/sheet';
import { autoSumPlan, currentRegion, guessHeader, textToColumns } from '../src/core/sheetOps';

test('sheet ops: region, header guess, autosum, text to columns', () => {
  let sh = sheetFromMatrix('a', 'S', [['Name', 'Qty'], ['x', '3'], ['y', '4'], [], ['far', '9']], false);
  sh = setCells(sh, [{ r: 0, c: 0, raw: 'Name' }]);
  let wb = new Workbook([sh]);
  const rc = currentRegion(sh, 1, 1);
  assert.deepEqual(rc, { r1: 0, c1: 0, r2: 2, c2: 1 });
  assert.equal(guessHeader(sh, wb, 0, rc), true);
  const plan = autoSumPlan(sh, wb, 0, { r1: 3, c1: 1, r2: 3, c2: 1 });
  assert.equal(plan.length, 1);
  assert.deepEqual(plan[0].range, { r1: 1, r2: 2, c1: 1, c2: 1 });
  const t = textToColumns(setCells(sh, [{ r: 5, c: 0, raw: 'a,b,12' }]), { r1: 5, c1: 0, r2: 5, c2: 0 }, ',');
  wb = new Workbook([t.sheet]);
  assert.equal(t.width, 3);
  assert.equal(wb.get(0, 5, 2), 12);
});

import { editText } from '../src/core/numfmt';
import { getEditRaw } from '../src/core/sheet';

test('dates are edited as dates: Jalali stays Jalali and round-trips through typing', () => {
  const serial = jalaliToSerial(1405, 8, 9);
  const shown = editText(String(serial), { nf: 'jdate' });
  assert.equal(shown, '1405/08/09');
  const back = parseTyped(shown);
  assert.equal(back.raw, String(serial));
  assert.equal(back.fmt?.nf, 'jdate');
  assert.equal(parseTyped('۱۴۰۵/۸/۹').raw, String(serial));
  assert.equal(parseTyped('1405.08.09').raw, String(serial));
  const g = editText(String(serialFromUtc(2026, 1, 5)), { nf: 'date' });
  assert.equal(g, '2026-01-05');
  assert.equal(parseTyped(g).raw, String(serialFromUtc(2026, 1, 5)));
});

test('date with time and plain time round-trip; other cells are untouched', () => {
  const n = jalaliToSerial(1404, 12, 29) + (14 * 3600 + 30 * 60) / 86400;
  const t = editText(String(n), { nf: 'jdate' });
  assert.equal(t, '1404/12/29 14:30');
  assert.equal(Number(parseTyped(t).raw), Number(n.toPrecision(12)));
  assert.equal(editText('0.5', { nf: 'time' }), '12:00:00');
  assert.equal(editText('42', undefined), '42');
  assert.equal(editText('=A1', { nf: 'jdate' }), '=A1');
  assert.equal(parseTyped('1405/13/01').fmt, undefined);
  assert.equal(parseTyped('1405/12/30').fmt?.nf === 'jdate' || parseTyped('1405/12/30').raw === '1405/12/30', true);
});

test('getEditRaw uses the cell format', () => {
  let sh = newSheet('s', 'S');
  sh = setCells(sh, [{ r: 0, c: 0, raw: String(jalaliToSerial(1405, 1, 1)) }]);
  sh = { ...sh, fmt: { '0,0': { nf: 'jdate' } } };
  assert.equal(getEditRaw(sh, 0, 0), '1405/01/01');
});
