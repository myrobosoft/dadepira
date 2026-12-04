import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Workbook, newSheet, restructure, setCells } from '../src/core/sheet';
import { chartContent, detectLayout, newChart } from '../src/core/sheetCharts';

function build(vals: (string | number)[][]) {
  const edits: { r: number; c: number; raw: string }[] = [];
  vals.forEach((row, r) => row.forEach((v, c) => edits.push({ r, c, raw: String(v) })));
  const sh = setCells(newSheet('s', 'Data'), edits);
  return { sh, wb: new Workbook([sh]) };
}
const rc = (r1: number, c1: number, r2: number, c2: number) => ({ r1, c1, r2, c2 });

test('layout detection: header row and label column', () => {
  const { sh, wb } = build([['Month', 'Sales', 'Cost'], ['Jan', 10, 4], ['Feb', 20, 5]]);
  assert.deepEqual(detectLayout(sh, wb, 0, rc(0, 0, 2, 2)), { header: true, labels: true });
  const n = build([[1, 2], [3, 4]]);
  assert.deepEqual(detectLayout(n.sh, n.wb, 0, rc(0, 0, 1, 1)), { header: false, labels: false });
});

test('category content reads series by column', () => {
  const { sh, wb } = build([['Month', 'Sales', 'Cost'], ['Jan', 10, 4], ['Feb', 20, 5]]);
  const ch = newChart('c', 'column', rc(0, 0, 2, 2), sh, wb, 0, { x: 0, y: 0 });
  const c = chartContent(wb, 0, ch);
  assert.equal(c.kind, 'cat');
  if (c.kind === 'cat') {
    assert.deepEqual(c.data.categories, ['Jan', 'Feb']);
    assert.deepEqual(c.data.series.map((s) => s.name), ['Sales', 'Cost']);
    assert.deepEqual(c.data.series[0].values, [10, 20]);
  }
  const pie = chartContent(wb, 0, { ...ch, type: 'pie' });
  if (pie.kind === 'cat') assert.equal(pie.data.series.length, 1);
});

test('scatter uses first column as X and follows formulas live', () => {
  const { sh, wb } = build([['x', 'y'], [1, '=A2*2'], [2, '=A3*2']]);
  const ch = newChart('c', 'scatter', rc(0, 0, 2, 1), sh, wb, 0, { x: 0, y: 0 });
  const c = chartContent(wb, 0, ch);
  assert.equal(c.kind, 'scatter');
  if (c.kind === 'scatter') assert.deepEqual(c.points.map((p) => [p.x, p.y]), [[1, 2], [2, 4]]);
});

test('inserting a row above shifts the chart range', () => {
  const { sh, wb } = build([['a', 'b'], [1, 2]]);
  const s2 = { ...sh, charts: [newChart('c', 'line', rc(0, 0, 1, 1), sh, wb, 0, { x: 0, y: 0 })] };
  const out = restructure([s2], s2.id, 'row', 0, 1);
  assert.equal(out[0].charts![0].rect.r1, 1);
});
