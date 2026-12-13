import test from 'node:test';
import assert from 'node:assert/strict';
import { dateGroupLabel, dateSerialOf } from '../src/core/dateGroup';
import { serialFromUtc } from '../src/core/numfmt';
import { buildPivotSheet } from '../src/core/sheetPivot';
import { Workbook, newSheet, setCells } from '../src/core/sheet';

test('both calendars from text and serial numbers', () => {
  const ser = serialFromUtc(2026, 3, 21); // 1405/01/01
  for (const v of [ser, '2026-03-21', '2026/3/21', '۱۴۰۵/۰۱/۰۱', '1405-01-01']) {
    assert.equal(dateGroupLabel(v, 'jyearmonth'), '۱۴۰۵/۰۱', String(v));
    assert.equal(dateGroupLabel(v, 'yearmonth'), '2026-03', String(v));
  }
  assert.equal(dateGroupLabel('2026-03-20', 'jyearmonth'), '۱۴۰۴/۱۲'); // the day before Nowruz
  assert.equal(dateGroupLabel('2026-03-12', 'jquarter'), '۱۴۰۴ - فصل ۴');
  assert.equal(dateGroupLabel('2026-03-12', 'quarter'), '2026-Q1');
  assert.equal(dateGroupLabel('2026-12-31', 'year'), '2026');
  assert.equal(dateGroupLabel('2026-12-31', 'jyear'), '۱۴۰۵');
  assert.equal(dateGroupLabel('2026-03-21', 'jmonthno', 'fa'), '۰۱ فروردین');
  assert.equal(dateGroupLabel('2026-03-21', 'jyearmonth', 'en'), '۱۴۰۵/۰۱ فروردین'); // Jalali text is always Persian
  assert.equal(dateGroupLabel('2026-03-21', 'monthno', 'en'), '03 Mar');
});

test('invalid dates are not dates', () => {
  assert.equal(dateSerialOf('2026-02-31'), null);
  assert.equal(dateSerialOf('hello'), null);
  assert.equal(dateSerialOf('1404/12/30'), null); // 1404 is not a leap year
  assert.notEqual(dateSerialOf('1403/12/30'), null); // 1403 is
  assert.equal(dateSerialOf(null), null);
  assert.equal(dateSerialOf(-5), null);
});

test('pivot by Jalali month and by Gregorian month', () => {
  const rows: [string, number][] = [['2026-03-10', 10], ['2026-03-25', 20], ['2026-04-02', 5], ['2026-04-25', 7], ['junk', 1]];
  const cells = [{ r: 0, c: 0, raw: 'date' }, { r: 0, c: 1, raw: 'amt' }, ...rows.flatMap(([d, a], i) => [{ r: i + 1, c: 0, raw: `'${d}` }, { r: i + 1, c: 1, raw: String(a) }])];
  const sh = setCells(newSheet('s', 'S'), cells);
  const wb = new Workbook([sh]);
  const rect = { r1: 0, c1: 0, r2: 5, c2: 1 };
  const grid = (g: 'jyearmonth' | 'yearmonth') => {
    const out = buildPivotSheet('p', 'P', sh, wb, 0, rect, true, { rowField: 0, colField: null, valueField: 1, agg: 'sum', rowGroup: g }, false);
    return [...Array(8).keys()].map((r) => [wb.text(0, 0, 0), out.data[r]?.[0], out.data[r]?.[1]].slice(1));
  };
  const flat = (g: 'jyearmonth' | 'yearmonth') => grid(g).filter((r) => r[0]).map((r) => `${r[0]}=${r[1]}`).join(' ');
  // 2026-03-10 → 1404/12/19, 03-25 → 1405/01/05, 04-02 → 1405/01/13, 04-25 → 1405/02/05
  assert.equal(flat('jyearmonth'), 'date=SUM of amt ۱۴۰۴/۱۲=10 ۱۴۰۵/۰۱=25 ۱۴۰۵/۰۲=7 (not a date)=1 Total=43');
  assert.equal(flat('yearmonth'), 'date=SUM of amt 2026-03=30 2026-04=12 (not a date)=1 Total=43');
});

test('trend chart covers the table without the Total row/column', () => {
  const sh = setCells(newSheet('s', 'S'), [{ r: 0, c: 0, raw: 'd' }, { r: 0, c: 1, raw: 'v' }, { r: 1, c: 0, raw: "'2026-01-05" }, { r: 1, c: 1, raw: '1' }, { r: 2, c: 0, raw: "'2026-02-05" }, { r: 2, c: 1, raw: '2' }]);
  const wb = new Workbook([sh]);
  const out = buildPivotSheet('p', 'P', sh, wb, 0, { r1: 0, c1: 0, r2: 2, c2: 1 }, true, { rowField: 0, colField: null, valueField: 1, agg: 'sum', rowGroup: 'yearmonth', trend: true }, false);
  assert.equal(out.charts?.length, 1);
  assert.deepEqual(out.charts![0].rect, { r1: 0, c1: 0, r2: 2, c2: 1 }); // header + 2 months, no Total
  assert.equal(out.charts![0].type, 'line');
  const none = buildPivotSheet('p', 'P', sh, wb, 0, { r1: 0, c1: 0, r2: 2, c2: 1 }, true, { rowField: 0, colField: null, valueField: 1, agg: 'sum' }, false);
  assert.equal(none.charts, undefined);
});

test('Persian UI: totals, aggregate and not-a-date labels are Persian', () => {
  const sh = setCells(newSheet('s', 'S'), [{ r: 0, c: 0, raw: 'd' }, { r: 0, c: 1, raw: 'v' }, { r: 1, c: 0, raw: "'1405/01/05" }, { r: 1, c: 1, raw: '4' }, { r: 2, c: 0, raw: 'x' }, { r: 2, c: 1, raw: '1' }]);
  const out = buildPivotSheet('p', 'P', sh, new Workbook([sh]), 0, { r1: 0, c1: 0, r2: 2, c2: 1 }, true, { rowField: 0, colField: null, valueField: 1, agg: 'sum', rowGroup: 'jyearmonth', names: 'fa' }, true);
  const col0 = out.data.map((r) => r?.[0]);
  assert.deepEqual(col0.filter(Boolean), ['d', '۱۴۰۵/۰۱ فروردین', '(تاریخ نیست)', 'جمع کل']);
  assert.equal(out.data[0][1], 'جمع v');
});

test('pivot sheet follows the source sheet digit style', () => {
  const base = setCells(newSheet('s', 'S'), [{ r: 0, c: 0, raw: 'd' }, { r: 0, c: 1, raw: 'v' }, { r: 1, c: 0, raw: 'a' }, { r: 1, c: 1, raw: '5' }]);
  const mk = (fa: boolean) => { const sh = { ...base, faDigits: fa }; return buildPivotSheet('p', 'P', sh, new Workbook([sh]), 0, { r1: 0, c1: 0, r2: 1, c2: 1 }, true, { rowField: 0, colField: null, valueField: 1, agg: 'sum' }, false); };
  assert.equal(mk(true).faDigits, true);
  assert.equal(mk(false).faDigits, false);
});

test('PivotChart: any kind, Total row/column left out, pie takes the first series, none by default', () => {
  const sh = setCells(newSheet('s', 'S'), [['r', 'c', 'v'], ['a', 'x', '1'], ['a', 'y', '2'], ['b', 'x', '3']].flatMap((row, r) => row.map((v, c) => ({ r, c, raw: v }))));
  const wb = new Workbook([sh]);
  const mk = (chart?: 'column' | 'bar' | 'line' | 'area' | 'pie', colField: number | null = 1) => buildPivotSheet('p', 'P', sh, wb, 0, { r1: 0, c1: 0, r2: 3, c2: 2 }, true, { rowField: 0, colField, valueField: 2, agg: 'sum', chart }, false);
  // table: header + a + b + Total rows (4); columns: label, x, y, Total (4) → chart rows 0..2, cols 0..2
  for (const k of ['column', 'bar', 'line', 'area'] as const) {
    const ch = mk(k).charts![0];
    assert.equal(ch.type, k);
    assert.deepEqual(ch.rect, { r1: 0, c1: 0, r2: 2, c2: 2 });
  }
  assert.deepEqual(mk('pie').charts![0].rect, { r1: 0, c1: 0, r2: 2, c2: 1 });
  assert.deepEqual(mk('column', null).charts![0].rect, { r1: 0, c1: 0, r2: 2, c2: 1 }); // no column field: one value column
  assert.equal(mk(undefined).charts, undefined);
  // `chart` wins over the older `trend` flag
  const both = buildPivotSheet('p', 'P', sh, wb, 0, { r1: 0, c1: 0, r2: 3, c2: 2 }, true, { rowField: 0, colField: null, valueField: 2, agg: 'sum', trend: true, chart: 'bar' }, false);
  assert.equal(both.charts![0].type, 'bar');
});
