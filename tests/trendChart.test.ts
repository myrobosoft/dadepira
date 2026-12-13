import test from 'node:test';
import assert from 'node:assert/strict';
import { Workbook, newSheet, setCells } from '../src/core/sheet';
import { unzip, workbookToXlsx } from '../src/core/xlsx';
import type { SheetChart } from '../src/core/sheetCharts';
import { seriesTrend } from '../src/core/trend';

const dec = new TextDecoder();

test('seriesTrend over categories: x counts from 1, gaps are skipped, label has equation and R²', () => {
  const c = seriesTrend([3, 5, null, 9, 11], { kind: 'linear', equation: true, r2: true })!;
  assert.equal(c.label, 'y = 2x + 1   R² = 1');
  assert.equal(c.pts[0].x, 1);
  assert.equal(c.pts[c.pts.length - 1].x, 5);
  assert.ok(Math.abs(c.pts[c.pts.length - 1].y - 11) < 1e-9);
});

test('seriesTrend: unfit data gives null, moving average has no label', () => {
  assert.equal(seriesTrend([4], { kind: 'linear' }), null);
  const m = seriesTrend([1, 2, 3, 4], { kind: 'ma', period: 2, equation: true })!;
  assert.equal(m.label, '');
  assert.deepEqual(m.pts, [{ x: 2, y: 1.5 }, { x: 3, y: 2.5 }, { x: 4, y: 3.5 }]);
});

const build = async (type: SheetChart['type'], trend: SheetChart['trend'], stacked = false) => {
  let sh = newSheet('s', 'S');
  sh = setCells(sh, [['x', 'y'], ['1', '2'], ['2', '4'], ['3', '7'], ['4', '8']].flatMap((row, r) => row.map((v, c) => ({ r, c, raw: v }))));
  sh.charts = [{ id: 'a', type, rect: { r1: 0, c1: 0, r2: 4, c2: 1 }, title: '', x: 0, y: 0, w: 300, h: 200, stacked, header: true, labels: true, trend }] as SheetChart[];
  const f = await unzip(workbookToXlsx([sh], new Workbook([sh])).buffer as ArrayBuffer);
  return dec.decode(f.get('xl/charts/chart1.xml')!);
};

test('xlsx export writes <c:trendline> for line, column and scatter', async () => {
  for (const t of ['line', 'column', 'scatter'] as const) {
    const x = await build(t, { kind: 'linear', equation: true, r2: false });
    assert.match(x, /<c:trendlineType val="linear"\/>/, t);
    assert.match(x, /<c:dispRSqr val="0"\/><c:dispEq val="1"\/>/, t);
    // schema order: trendline sits before the data references
    assert.ok(x.indexOf('<c:trendline>') < x.search(/<c:(val|yVal)>/), t);
  }
  const p = await build('line', { kind: 'poly', order: 3 });
  assert.match(p, /<c:trendlineType val="poly"\/><c:order val="3"\/>/);
  const m = await build('line', { kind: 'ma', period: 4, equation: true });
  assert.match(m, /<c:trendlineType val="movingAvg"\/><c:period val="4"\/><c:dispRSqr val="0"\/><c:dispEq val="0"\/>/);
});

test('no trendline for stacked columns, bars or pies; none when unset', async () => {
  assert.ok(!(await build('column', { kind: 'linear' }, true)).includes('<c:trendline>'));
  assert.ok(!(await build('bar', { kind: 'linear' })).includes('<c:trendline>'));
  assert.ok(!(await build('pie', { kind: 'linear' })).includes('<c:trendline>'));
  assert.ok(!(await build('line', undefined)).includes('<c:trendline>'));
});
