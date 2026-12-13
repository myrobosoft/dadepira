import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Workbook, newSheet, setCells } from '../src/core/sheet';

const wbOf = (cells: [number, number, string][]) => new Workbook([setCells(newSheet('s', 'S'), cells.map(([r, c, raw]) => ({ r, c, raw })))]);
const col = (vals: (number | string)[], c = 0): [number, number, string][] => vals.map((v, i) => [i, c, String(v)]);

test('FORECAST.ETS on a straight line and on dates', () => {
  const y = Array.from({ length: 12 }, (_, i) => 10 + 3 * i);
  const cells = [...col(y, 0), ...col(y.map((_, i) => i + 1), 1), [0, 5, '=FORECAST.ETS(13,A1:A12,B1:B12)'], [1, 5, '=FORECAST.ETS(15,A1:A12,B1:B12)'], [2, 5, '=FORECAST.ETS.CONFINT(13,A1:A12,B1:B12)'], [3, 5, '=FORECAST.ETS(0,A1:A12,B1:B12)'], [4, 5, '=FORECAST.ETS(13,A1:A12,B1:B11)'], [5, 5, '=FORECAST.ETS.STAT(A1:A12,B1:B12,8)'], [6, 5, '=FORECAST.ETS.SEASONALITY(A1:A12,B1:B12)'], [7, 5, '=FORECAST.ETS.STAT(A1:A12,B1:B12,9)']] as [number, number, string][];
  const wb = wbOf(cells);
  const v = (r: number) => wb.get(0, r, 5) as number;
  assert.ok(Math.abs(v(0) - 46) < 0.01, String(v(0)));
  assert.ok(Math.abs(v(1) - 52) < 0.01, String(v(1)));
  assert.ok(v(2) >= 0 && v(2) < 0.01);
  assert.equal(String(wb.get(0, 3, 5)), '#NUM!');   // before the first date
  assert.equal(String(wb.get(0, 4, 5)), '#N/A');    // sizes differ
  assert.equal(v(5), 1);                             // step size
  assert.equal(v(6), 1);                             // no pattern
  assert.equal(String(wb.get(0, 7, 5)), '#NUM!');   // unknown statistic
});

test('FORECAST.ETS finds a seasonal pattern and spills for a range of targets', () => {
  const pat = [5, -3, 1, -3];
  const y = Array.from({ length: 24 }, (_, i) => 100 + 2 * i + pat[i % 4]);
  const cells = [...col(y, 0), ...col(y.map((_, i) => i + 1), 1), [0, 5, '=FORECAST.ETS.SEASONALITY(A1:A24,B1:B24)'], [1, 5, '=FORECAST.ETS(25,A1:A24,B1:B24)'], [0, 7, '=FORECAST.ETS(D1:D2,A1:A24,B1:B24)'], [0, 3, '25'], [1, 3, '26']] as [number, number, string][];
  const wb = wbOf(cells);
  assert.equal(wb.get(0, 0, 5), 4);
  assert.ok(Math.abs((wb.get(0, 1, 5) as number) - (100 + 2 * 24 + pat[0])) < 0.1);
  assert.ok(Math.abs((wb.get(0, 1, 7) as number) - (100 + 2 * 25 + pat[1])) < 0.1);
});

test('GETPIVOTDATA reads cells and totals of a pivot-shaped table', () => {
  const rows: [number, number, string][] = [];
  const t = [['city', 'x', 'y', 'Total'], ['A', '10', '20', '30'], ['B', '30', '8', '38'], ['Total', '40', '28', '68']];
  t.forEach((r, i) => r.forEach((v, j) => rows.push([i, j, v])));
  const f = (s: string) => `=GETPIVOTDATA(${s})`;
  rows.push([0, 7, f('"amt",A1,"city","B","kind","y"')], [1, 7, f('"amt",A1,"city","A"')], [2, 7, f('"amt",A1,"kind","x"')], [3, 7, f('"amt",A1')], [4, 7, f('"amt",A1,"city","Z"')], [5, 7, f('"amt",A1:D4,"city","Total","kind","x"')], [6, 7, f('"amt",A1,"city","A","kind"')]);
  const wb = wbOf(rows);
  assert.equal(wb.get(0, 0, 7), 8);
  assert.equal(wb.get(0, 1, 7), 30);
  assert.equal(wb.get(0, 2, 7), 40);
  assert.equal(wb.get(0, 3, 7), 68);
  assert.equal(String(wb.get(0, 4, 7)), '#REF!');
  assert.equal(wb.get(0, 5, 7), 40);
  assert.equal(String(wb.get(0, 6, 7)), '#REF!');
});
