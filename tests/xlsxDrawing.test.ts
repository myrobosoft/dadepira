import test from 'node:test';
import assert from 'node:assert/strict';
import { Workbook, newSheet, setCells } from '../src/core/sheet';
import { unzip, workbookToXlsx } from '../src/core/xlsx';
import { hexOf } from '../src/core/xlsxDrawing';
import type { SheetChart } from '../src/core/sheetCharts';

const dec = new TextDecoder();
const mk = async () => {
  let sh = newSheet('s', "Sales & 'Q1'");
  sh = setCells(sh, [...['Region', 'Q1', 'Q2'].map((v, c) => ({ r: 0, c, raw: v })), ...[['N', 10, 12], ['S', 20, 18]].flatMap((row, i) => row.map((v, c) => ({ r: i + 1, c, raw: String(v) })))]);
  const base = { rect: { r1: 0, c1: 0, r2: 2, c2: 2 }, title: 'A<B', x: 10, y: 20, w: 300, h: 200, stacked: false, header: true, labels: true };
  sh.charts = [
    { ...base, id: 'a', type: 'column', stacked: true },
    { ...base, id: 'b', type: 'pie' },
    { ...base, id: 'c', type: 'scatter' },
    { ...base, id: 'd', type: 'line', shape: undefined },
    { ...base, id: 's', type: 'column', shape: { type: 'star', fill: '#f00', stroke: 'none', strokeW: 0, opacity: 1, text: 'a&b', rotate: 30 } },
  ] as SheetChart[];
  const files = await unzip(workbookToXlsx([sh], new Workbook([sh])).buffer as ArrayBuffer);
  return files;
};

test('xlsx export writes charts and shapes as drawing parts', async () => {
  const f = await mk();
  const text = (n: string) => dec.decode(f.get(n)!);
  for (const n of ['xl/drawings/drawing1.xml', 'xl/drawings/_rels/drawing1.xml.rels', 'xl/charts/chart1.xml', 'xl/charts/chart4.xml', 'xl/worksheets/_rels/sheet1.xml.rels']) assert.ok(f.has(n), n);
  assert.ok(!f.has('xl/charts/chart5.xml'), 'the shape is not a chart');
  assert.match(text('xl/worksheets/sheet1.xml'), /<drawing r:id="rId1"\/>/);
  assert.match(text('[Content_Types].xml'), /drawingml\.chart\+xml/);
  assert.match(text('xl/charts/chart1.xml'), /<c:grouping val="stacked"\/>/);
  assert.match(text('xl/charts/chart1.xml'), /'Sales &amp; ''Q1'!\$B\$2:\$B\$3/);
  assert.match(text('xl/charts/chart2.xml'), /<c:pieChart>/);
  assert.match(text('xl/charts/chart3.xml'), /<c:scatterChart>/);
  const dr = text('xl/drawings/drawing1.xml');
  assert.equal((dr.match(/<c:chart /g) ?? []).length, 4);
  assert.match(dr, /prst="star5"/); assert.match(dr, /rot="1800000"/); assert.match(dr, /a&amp;b/);
  for (const [n, d] of f) if (/\.(xml|rels)$/.test(n)) assert.ok(!/&(?!(amp|lt|gt|quot|apos|#\d+);)/.test(dec.decode(d)), 'bad entity in ' + n);
});
test('hexOf converts CSS colours', () => {
  assert.equal(hexOf('#abc'), 'AABBCC'); assert.equal(hexOf('rgb(1,2,3)'), '010203'); assert.equal(hexOf('red'), 'FF0000'); assert.equal(hexOf('weird'), '808080');
});
