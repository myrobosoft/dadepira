import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Engine } from '../src/core/engine';
import { monthlyDeck, planApp, planDashboard } from '../src/core/planViews';
import { monthlyFigures } from '../src/core/monthlyReport';
import { createNodeDriver } from './nodeDriver';
import type { Cell, Table } from '../src/core/types';

const sample = JSON.parse(readFileSync(new URL('../samples/farsi/plan-vs-actual.dadepira.json', import.meta.url), 'utf8')) as { tables: Table[] };
const num = (v: Cell) => v as number;

test('dashboard: live queries give the same numbers as the monthly report', async () => {
  const made = planDashboard(sample.tables, 8, 'fa')!;
  const run = async (name: string) => {
    const q = made.queries.find((x) => x.name === name)!;
    const r = await new Engine(() => createNodeDriver()).run(q.manualSql!, sample.tables, 1);
    return r.rows.map((row) => Object.fromEntries(r.columns.map((c, i) => [c, row[i]])));
  };
  const figures = monthlyFigures(sample.tables, 8).plans[0];
  const month = (await run('پیش‌بینی و عملکرد ماه')).filter((r) => String(r['ماه']).includes('آبان'));
  const toDate = (await run('پیش‌بینی و عملکرد تجمعی')).filter((r) => String(r['ماه']).includes('آبان'));
  assert.equal(month.length, figures.items.length);
  figures.items.forEach((i, k) => {
    assert.equal(month[k]['قلم'], i.item);
    assert.equal(month[k]['پیش‌بینی مقدار'], i.plan);
    assert.equal(month[k]['عملکرد مقدار'], i.actual);
    assert.equal(month[k]['پیش‌بینی مبلغ'], i.money!.budget);
    assert.equal(month[k]['عملکرد مبلغ'], i.money!.cost);
    assert.ok(Math.abs(num(toDate[k]['درصد مقدار']) - i.cumPct!) < 0.051);
    assert.ok(Math.abs(num(toDate[k]['درصد مبلغ']) - i.money!.pct!) < 0.051);
    assert.equal(toDate[k]['عملکرد مبلغ'], i.money!.cumCost);
  });
  const overall = (await run('درصد کل ماه')).find((r) => String(r['ماه']).includes('آبان'))!;
  assert.ok(Math.abs(num(overall['درصد کل مقدار']) - figures.overall!) < 0.051);
  // months without any result are not listed
  assert.equal(new Set((await run('پیش‌بینی و عملکرد تجمعی')).map((r) => r['ماه'])).size, 8);
});

test('dashboard: every widget has a query and the month filter starts on the chosen month', () => {
  const made = planDashboard(sample.tables, 3, 'fa')!;
  assert.equal(made.dashboard.filters[0].column, 'ماه');
  assert.match(made.dashboard.filters[0].values[0], /خرداد/);
  const ids = new Set(made.queries.map((q) => q.id));
  assert.ok(made.dashboard.widgets.length >= 5 && made.dashboard.widgets.every((w) => w.queryId && ids.has(w.queryId)));
  assert.equal(planDashboard([], 1, 'fa'), null);
});

test('a plan without money and without an items table still works', async () => {
  const plan: Table = { name: 'plan', columns: [{ name: 'item', type: 'text' }, { name: 'mno', type: 'integer' }, { name: 'month', type: 'text' }, { name: 'plan', type: 'real' }, { name: 'actual', type: 'real' }], rows: [['A', 1, 'one', 10, 5]] };
  const made = planDashboard([plan], 1, 'en')!;
  for (const q of made.queries) await new Engine(() => createNodeDriver()).run(q.manualSql!, [plan], 1);
  assert.ok(!made.queries.some((q) => /Amount/.test(q.manualSql!)));
});

test('presentation: title, summary, the two tables, a chart and the causes slide', () => {
  const slides = monthlyDeck(sample.tables, 8, 'fa', 'پروژه');
  const text = JSON.stringify(slides);
  assert.match(text, /آبان/);
  assert.match(text, /پیش‌بینی مبلغ/);
  assert.match(text, /data:image\/svg\+xml/);
  assert.match(text, /علت/);
  assert.doesNotMatch(text, /undefined|NaN|&lt;|<b>/);
  for (const sl of slides) for (const e of sl.elements) {
    assert.ok(e.rect.x >= 0 && e.rect.y >= 0 && e.rect.x + e.rect.w <= 1920 && e.rect.y + e.rect.h <= 1080, 'inside the slide');
    if (e.kind === 'table') assert.ok(e.cells.length <= 9, 'a long table is split over slides');
  }
});

test('app: one source, a month filter that starts on the newest month, forecast and actual tables', () => {
  const made = planApp(sample.tables, 'fa', 'پروژه')!;
  assert.equal(made.app.sources.length, 1);
  assert.equal(made.app.sources[0].ref, made.queries[0].id);
  const filters = made.app.page.body.filter((b) => b.type === 'filter');
  assert.equal(filters[0].p.col, 'ماه');
  assert.equal(filters[0].p.start, 'last');
  assert.equal(made.app.page.body.filter((b) => b.type === 'records').length, 2);
});
