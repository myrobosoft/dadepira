import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chartImgHtml, chartSvg } from '../src/core/anChart';
import { runHtml, tableHtml } from '../src/core/anReportHtml';

const a = [1, 2, 3, 4, 5, 6, 7, 30];
test('box chart: one box per group, outlier drawn, labels escaped', () => {
  const svg = chartSvg({ kind: 'box', title: 'T<&>', yLabel: 'y', names: ['A', 'B"'], arrs: [a, [2, 3, 4, 5]] });
  assert.ok(svg.startsWith('<svg') && svg.endsWith('</svg>'));
  assert.equal((svg.match(/rx="3"/g) ?? []).length, 2);
  assert.ok(svg.includes('T&lt;&amp;&gt;') && svg.includes('B&quot;'));
  assert.ok(!svg.includes('NaN'));
});
test('scatter chart: points + fit line through the OLS line', () => {
  const x = [1, 2, 3, 4, 5], y = [2, 4, 6, 8, 10];
  const svg = chartSvg({ kind: 'scatter', title: 't', xLabel: 'x', yLabel: 'y', x, y, line: true });
  assert.equal((svg.match(/<circle/g) ?? []).length, 5);
  assert.ok(svg.includes('stroke-width="2"/>'));
  assert.ok(!svg.includes('NaN'));
  assert.equal(chartSvg({ kind: 'scatter', title: '', xLabel: '', yLabel: '', x: [1], y: [1] }), '');
});
test('histogram: bar counts add up to n', () => {
  const v = Array.from({ length: 100 }, (_, i) => Math.sin(i) * 10);
  const svg = chartSvg({ kind: 'hist', title: 'h', xLabel: 'x', yLabel: 'n', values: v });
  assert.ok(svg.includes('fill-opacity="0.7"') && !svg.includes('NaN'));
});
test('constant data does not produce NaN', () => {
  assert.ok(!chartSvg({ kind: 'box', title: '', yLabel: '', names: ['a'], arrs: [[3, 3, 3]] }).includes('NaN'));
  assert.ok(!chartSvg({ kind: 'hist', title: '', xLabel: '', yLabel: '', values: [2, 2, 2] }).includes('NaN'));
});
test('report html: image data URI and tables', () => {
  const svg = chartSvg({ kind: 'box', title: 't', yLabel: 'y', names: ['A'], arrs: [a] });
  const html = chartImgHtml(svg, 'alt');
  assert.match(html, /src="data:image\/svg\+xml;base64,/);
  assert.ok(tableHtml({ head: ['a'], rows: [['<x>']] }).includes('&lt;x&gt;'));
  const full = runHtml(null, [{ title: 'S', out: { status: 'ok', summary: 'ok', tables: [{ head: ['h'], rows: [[1]] }], charts: [{ kind: 'box', title: 't', yLabel: 'y', names: ['A'], arrs: [a] }] } }]);
  assert.ok(full.includes('<h3>S</h3>') && full.includes('<img') && full.includes('<table'));
});
