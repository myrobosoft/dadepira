import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Workbook, newSheet, restructure, setCells } from '../src/core/sheet';

const mk = (cells: [number, number, string][], extra: object = {}) => {
  const sh = { ...setCells(newSheet('s', 'S'), cells.map(([r, c, raw]) => ({ r, c, raw }))), ...extra };
  return [sh];
};
const data = (): [number, number, string][] => [[0, 0, 'b'], [1, 0, 'a'], [2, 0, 'c'], [0, 1, '3'], [1, 1, '1'], [2, 1, '2']];

test('SORT spills down and over', () => {
  const wb = new Workbook(mk([...data(), [0, 3, '=SORT(A1:B3,2)']]));
  assert.equal(wb.get(0, 0, 3), 'a');
  assert.equal(wb.get(0, 1, 3), 'c');
  assert.equal(wb.get(0, 2, 3), 'b');
  assert.equal(wb.get(0, 2, 4), 3);
  assert.equal(wb.text(0, 1, 4), '2');
});

test('FILTER / UNIQUE / SEQUENCE', () => {
  const wb = new Workbook(mk([...data(), [0, 3, '=FILTER(A1:A3,B1:B3>1)'], [0, 5, '=SEQUENCE(3,1,10,5)'], [0, 6, '=SUM(FILTER(B1:B3,B1:B3>1))'], [5, 0, '=UNIQUE(A1:A3)']]));
  assert.equal(wb.get(0, 0, 3), 'b');
  assert.equal(wb.get(0, 1, 3), 'c');
  assert.equal(wb.get(0, 2, 3), null);
  assert.equal(wb.get(0, 2, 5), 20);
  assert.equal(wb.get(0, 0, 6), 5);
});

test('blocked spill shows #SPILL!', () => {
  const wb = new Workbook(mk([...data(), [0, 3, '=SEQUENCE(3)'], [1, 3, 'x']]));
  assert.equal(String(wb.get(0, 0, 3)), '#SPILL!');
});

test('defined names resolve and follow row inserts', () => {
  const sheets = mk([...data(), [0, 3, '=SUM(Qty)'], [1, 3, '=Rate*2']], { names: { Qty: '=S!$B$1:$B$3', Rate: '=2.5' } });
  assert.equal(new Workbook(sheets).get(0, 0, 3), 6);
  assert.equal(new Workbook(sheets).get(0, 1, 3), 5);
  const out = restructure(sheets, 's', 'row', 0, 1);
  assert.equal(out[0].names?.Qty, '=S!$B$2:$B$4');
  assert.equal(new Workbook(out).get(0, 1, 3), 6);
});

test('SPARKLINE gives block text and data', () => {
  const wb = new Workbook(mk([[0, 0, '1'], [0, 1, '5'], [0, 2, '3'], [1, 0, '=SPARKLINE(A1:C1)']]));
  assert.equal(wb.get(0, 1, 0), '▁█▅');
  assert.deepEqual(wb.sparkAt(0, 1, 0)?.vals, [1, 5, 3]);
});

test('xlsx export keeps spilled values', async () => {
  const { workbookToXlsx, xlsxToSheets } = await import('../src/core/xlsx');
  const sheets = mk([...data(), [0, 3, '=SORT(A1:A3)']]);
  const bytes = workbookToXlsx(sheets);
  const back = await xlsxToSheets(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, () => 'x');
  assert.equal(back[0].data[1][3], 'b');
  assert.equal(back[0].data[2][3], 'c');
});

test('pivot sheet from a range', async () => {
  const { buildPivotSheet } = await import('../src/core/sheetPivot');
  const rows: [number, number, string][] = [[0, 0, 'city'], [0, 1, 'cat'], [0, 2, 'amt'], [1, 0, 'A'], [1, 1, 'x'], [1, 2, '10'], [2, 0, 'A'], [2, 1, 'y'], [2, 2, '5'], [3, 0, 'B'], [3, 1, 'x'], [3, 2, '20']];
  const sheets = mk(rows);
  const wb = new Workbook(sheets);
  const p = buildPivotSheet('p', 'Pivot', sheets[0], wb, 0, { r1: 0, c1: 0, r2: 3, c2: 2 }, true, { rowField: 0, colField: 1, valueField: 2, agg: 'sum' }, false);
  assert.deepEqual(p.data.map((r) => r.slice(0, 4)), [['city', 'x', 'y', 'Total'], ['A', '10', '5', '15'], ['B', '20', '', '20'], ['Total', '30', '5', '35']]);
});
