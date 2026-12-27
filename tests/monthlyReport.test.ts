import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { monthlyMonths, monthlyFigures, monthlyReportHtml } from '../src/core/monthlyReport';
import { barChartImg } from '../src/core/surveyReport';
import type { Cell, ColType, Table } from '../src/core/types';

const tbl = (name: string, cols: [string, ColType][], rows: Cell[][]): Table => ({ name, columns: cols.map(([n, type]) => ({ name: n, type })), rows });
const items = (rows: Cell[][]) => tbl('items', [['item', 'text'], ['unit', 'text'], ['weight', 'real']], rows);
const plan = (rows: Cell[][]) => tbl('plan', [['item', 'text'], ['mno', 'integer'], ['month', 'text'], ['plan', 'real'], ['actual', 'real']], rows);
const budget = (rows: Cell[][]) => tbl('money', [['cat', 'text'], ['line', 'text'], ['mno', 'integer'], ['month', 'text'], ['budget', 'real'], ['actual', 'real']], rows);

const base = [
  items([['A', 'n', 3], ['B', 'n', 1], ['C', 'n', 1]]),
  plan([
    ['A', 1, '01 One', 10, 10], ['A', 2, '02 Two', 10, 5],
    ['B', 1, '01 One', 100, 120], ['B', 2, '02 Two', 100, 100],
    ['C', 1, '01 One', 4, null], ['C', 2, '02 Two', 4, null],
  ]),
];

test('months: every month of the tables, and the latest one that has a result', () => {
  const t = [...base, budget([['x', 'y', 3, '03 Three', 5, null]])];
  const m = monthlyMonths(t);
  assert.deepEqual(m.months.map((x) => x.no), [1, 2, 3]);
  assert.equal(m.latest, 2);
  assert.deepEqual(monthlyMonths([tbl('other', [['a', 'text']], [['1']])]), { months: [], latest: null });
});

test('plan figures: month, cumulative, status and the weighted overall', () => {
  const p = monthlyFigures(base, 2).plans[0];
  const [a, b, c] = p.items;
  assert.deepEqual([a.plan, a.actual, a.pct, a.status], [10, 5, 50, 'red']);
  assert.deepEqual([a.cumPlan, a.cumActual, a.cumPct, a.cumStatus], [20, 15, 75, 'red']);
  assert.deepEqual([b.pct, b.status, b.cumPct, b.cumStatus], [100, 'green', 110, 'green']);
  assert.deepEqual([c.plan, c.actual, c.pct, c.status, c.cumPct, c.cumStatus], [4, null, null, 'missing', null, 'missing']);
  // item weights 3 and 1; C has nothing reported and stays out
  assert.equal(p.overall, (3 * 75 + 1 * 110) / 4);
  assert.deepEqual(p.trend.map((x) => [x.no, x.pct]), [[1, (3 * 100 + 120) / 4], [2, 83.75]]);
});

test('an earlier month ignores later results', () => {
  const p = monthlyFigures(base, 1).plans[0];
  assert.equal(p.items[0].cumPct, 100);
  assert.equal(p.trend.length, 1);
});

test('zero counts as "not reported" when the settings table says so; record weights count', () => {
  const settings = tbl('s', [['k', 'text'], ['v', 'integer']], [['zero', 0]]);
  const weighted = tbl('plan', [['item', 'text'], ['mno', 'integer'], ['month', 'text'], ['plan', 'real'], ['actual', 'real'], ['w', 'real']], [
    ['A', 1, 'm1', 10, 10, 3], ['A', 2, 'm2', 10, 2, 1], ['B', 1, 'm1', 10, 10, 1], ['B', 2, 'm2', 10, 0, 1],
  ]);
  const p = monthlyFigures([weighted, settings], 2).plans[0];
  assert.equal(p.items[0].cumPct, (100 * 32) / 40);
  assert.equal(p.items[1].status, 'missing');
  assert.equal(p.items[1].cumPct, 100);
});

test('budget figures: compared only on lines that have an actual, grouped by category', () => {
  const b = monthlyFigures([budget([
    ['staff', 'pay', 1, 'm1', 100, 90], ['staff', 'pay', 2, 'm2', 100, 110], ['it', 'hw', 1, 'm1', 50, 50], ['it', 'hw', 2, 'm2', 50, null],
  ])], 2).budgets[0];
  assert.equal(b.targetName, 'budget');
  assert.deepEqual(b.rows.map((r) => [r.category, r.target, r.actual, r.cumTarget, r.cumActual, r.missing]), [['staff', 100, 110, 200, 200, 0], ['it', null, null, 50, 50, 1]]);
  assert.deepEqual([b.total.target, b.total.actual, b.total.cumTarget, b.total.cumActual, b.total.missing], [100, 110, 250, 250, 1]);
});

test('report html: Persian summary, tables, charts and a blank cause/action table for behind items', () => {
  const html = monthlyReportHtml(base, 2, 'fa', 'پروژه', new Date('2026-05-20T00:00:00Z'));
  assert.match(html, /^<div dir="rtl">/);
  assert.match(html, /گزارش ماهانه — Two/);
  assert.match(html, /علت/);
  assert.match(html, /اقدام/);
  assert.match(html, /data:image\/svg\+xml/);
  assert.match(html, /۸۳٫۸|۸۳٫۷/);
  const causes = html.slice(html.indexOf('data-part="causes"'));
  assert.match(causes, /<td>A<\/td>/);
  assert.doesNotMatch(causes, /<td>B<\/td>/);
  assert.doesNotMatch(html, /undefined|NaN/);
});

test('report html: names from the file are escaped', () => {
  const t = [plan([['<img src=x onerror=alert(1)>', 1, '<b>m</b>', 10, 1]])];
  const html = monthlyReportHtml(t, 1, 'en', '<script>x</script>');
  assert.doesNotMatch(html, /<img src=x|<b>m<\/b>|<script>/);
  assert.match(html, /&lt;img src=x/);
});

test('a full-length bar still leaves room for its number, in both directions', () => {
  for (const rtl of [true, false]) {
    const svg = decodeURIComponent(/src="data:image\/svg\+xml;charset=utf-8,([^"]+)"/.exec(barChartImg([{ label: 'a', pct: 130 }], { rtl, fmt: String, alt: 'a' }))![1]);
    const x = Number(/<rect x="([\d.]+)"/.exec(svg)![1]);
    const w = Number(/<rect [^>]*width="([\d.]+)"/.exec(svg)![1]);
    assert.ok(rtl ? x >= 60 : 560 - (x + w) >= 60, `rtl=${rtl}: the number would be cut off`);
  }
});

test('the Persian template gives a report for its latest month', () => {
  const p = JSON.parse(readFileSync(new URL('../samples/farsi/plan-vs-actual.dadepira.json', import.meta.url), 'utf8')) as { tables: Table[] };
  const { latest } = monthlyMonths(p.tables);
  assert.equal(latest, 8);
  const f = monthlyFigures(p.tables, 8);
  assert.equal(f.plans[0].items.length, 5);
  assert.ok(f.plans[0].overall! > 0);
  assert.doesNotMatch(monthlyReportHtml(p.tables, 8, 'fa', 'x'), /undefined|NaN/);
});
