import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { categoryData, filterRows, formatCompact, isNumericColumn, kpiValue, niceScale, scatterData } from '../src/core/chartData';
import { GRID_COLS, applyRect, clampRect, compact, findFreeSpot, overlaps, resolveCollisions } from '../src/core/gridLayout';
import type { DashFilter, QueryResult, Widget } from '../src/core/types';

const res = {
  columns: ['city', 'status', 'qty', 'price'],
  rows: [
    ['A', 'ok', 2, 10],
    ['A', 'bad', 3, 20],
    ['B', 'ok', 5, 30],
    ['C', 'ok', null, 40],
    [null, 'ok', 1, 50],
    ['B', 'bad', 4, null],
  ],
} as unknown as QueryResult;

const w = (over: Partial<Widget> = {}): Pick<Widget, 'x' | 'y' | 'agg' | 'sort' | 'limit'> => ({ x: 'city', y: ['qty'], agg: 'sum', sort: 'none', limit: 0, ...over });

describe('chart data', () => {
  test('groups duplicate categories and keeps first-seen order', () => {
    const d = categoryData(res, res.rows, w());
    assert.deepEqual(d.categories, ['A', 'B', 'C', '(empty)']);
    assert.deepEqual(d.series[0].values, [5, 9, null, 1]); // C has only a null -> gap, not 0
  });
  test('aggregations: avg, max, count', () => {
    assert.deepEqual(categoryData(res, res.rows, w({ agg: 'avg' })).series[0].values, [2.5, 4.5, null, 1]);
    assert.deepEqual(categoryData(res, res.rows, w({ agg: 'max' })).series[0].values, [3, 5, null, 1]);
    assert.deepEqual(categoryData(res, res.rows, w({ agg: 'count' })).series[0].values, [2, 2, 1, 1]);
  });
  test('sorting and top-N with "Other"', () => {
    const d = categoryData(res, res.rows, w({ sort: 'desc' }));
    assert.deepEqual(d.categories.slice(0, 2), ['B', 'A']);
    const top = categoryData(res, res.rows, w({ sort: 'desc', limit: 2 }), 'Other');
    assert.deepEqual(top.categories, ['B', 'A', 'Other']);
    assert.deepEqual(top.series[0].values, [9, 5, 1]);
    const noOther = categoryData(res, res.rows, w({ sort: 'desc', limit: 2 }));
    assert.deepEqual(noOther.categories, ['B', 'A']);
  });
  test('top-N keeps the biggest even when sorted ascending', () => {
    const d = categoryData(res, res.rows, w({ sort: 'asc', limit: 2 }));
    assert.deepEqual(d.categories.sort(), ['A', 'B']);
  });
  test('multiple value columns; unknown columns are ignored', () => {
    const d = categoryData(res, res.rows, w({ y: ['qty', 'price', 'nope'] }));
    assert.deepEqual(d.series.map((s) => s.name), ['qty', 'price']);
    assert.deepEqual(d.series[1].values, [30, 30, 40, 50]);
  });
  test('scatter and kpi', () => {
    assert.equal(scatterData(res, res.rows, 'qty', 'price', 'city').length, 4); // rows with a null on either axis are dropped
    assert.equal(kpiValue(res, res.rows, 'qty', 'sum'), 15);
    assert.equal(kpiValue(res, res.rows, 'qty', 'avg'), 3);
    assert.equal(kpiValue(res, res.rows, 'qty', 'count'), 6);
    assert.equal(kpiValue(res, [], 'qty', 'sum'), null);
    assert.equal(kpiValue(res, res.rows, 'missing', 'sum'), null);
  });
  test('numeric column detection', () => {
    assert.equal(isNumericColumn(res, 2), true);
    assert.equal(isNumericColumn(res, 0), false);
  });
});

describe('global filters', () => {
  const f = (over: Partial<DashFilter>): DashFilter => ({ id: 'f', column: 'city', values: ['A'], ...over });
  test('keeps matching rows; empty values and unknown columns do nothing', () => {
    assert.equal(filterRows(res, [f({})]).length, 2);
    assert.equal(filterRows(res, [f({ values: [] })]).length, 6);
    assert.equal(filterRows(res, [f({ column: 'nope' })]).length, 6);
  });
  test('filters combine with AND; empty category is addressable as ""', () => {
    assert.equal(filterRows(res, [f({}), f({ id: 'g', column: 'status', values: ['bad'] })]).length, 1);
    assert.equal(filterRows(res, [f({ values: [''] })]).length, 1);
  });
  test('a widget is not filtered by its own selection', () => {
    assert.equal(filterRows(res, [f({ sourceWidgetId: 'w1' })], 'w1').length, 6);
    assert.equal(filterRows(res, [f({ sourceWidgetId: 'w1' })], 'w2').length, 2);
  });
});

describe('axis helpers', () => {
  test('nice scale', () => {
    assert.deepEqual(niceScale(0, 228), { min: 0, max: 250, ticks: [0, 50, 100, 150, 200, 250] });
    assert.deepEqual(niceScale(0, 0).ticks, [0, 0.5, 1]);
    const n = niceScale(-30, 70);
    assert.ok(n.min <= -30 && n.max >= 70 && n.ticks.includes(0));
    assert.deepEqual(niceScale(5, 5, 4, false).ticks.length > 1, true);
    assert.deepEqual(niceScale(0.1, 0.3).ticks.map((t) => Number(t.toFixed(2))), [0, 0.1, 0.2, 0.3]);
  });
  test('compact format', () => {
    assert.equal(formatCompact(1200), '1.2K');
    assert.equal(formatCompact(0), '0');
    assert.equal(formatCompact(2_500_000), '2.5M');
  });
});

describe('grid layout', () => {
  const it = (id: string, x: number, y: number, ww: number, h: number) => ({ id, rect: { x, y, w: ww, h } });
  test('clamp keeps widgets inside 12 columns', () => {
    assert.deepEqual(clampRect({ x: 11, y: -3, w: 4, h: 1 }), { x: 8, y: 0, w: 4, h: 2 });
    assert.equal(clampRect({ x: 0, y: 0, w: 99, h: 3 }).w, GRID_COLS);
  });
  test('moving onto another widget pushes it down; nothing overlaps afterwards', () => {
    const items = [it('a', 0, 0, 6, 3), it('b', 6, 0, 6, 3), it('c', 0, 3, 12, 2)];
    const out = applyRect(items, 'b', { x: 0, y: 0, w: 6, h: 3 });
    const rects = out.map((i) => i.rect);
    for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) assert.equal(overlaps(rects[i], rects[j]), false, `${i}/${j}`);
    assert.deepEqual(out.find((i) => i.id === 'b')!.rect, { x: 0, y: 0, w: 6, h: 3 });
    assert.ok(out.find((i) => i.id === 'a')!.rect.y >= 3);
  });
  test('cascading push and gap closing', () => {
    const pushed = resolveCollisions([it('a', 0, 0, 12, 2), it('b', 0, 2, 12, 2), it('c', 0, 4, 12, 2)], 'a');
    assert.deepEqual(pushed.map((i) => i.rect.y), [0, 2, 4]);
    const grown = resolveCollisions([it('a', 0, 0, 12, 3), it('b', 0, 2, 12, 2), it('c', 0, 4, 12, 2)], 'a');
    assert.deepEqual(grown.map((i) => i.rect.y), [0, 3, 5]);
    assert.deepEqual(compact([it('a', 0, 5, 6, 2), it('b', 6, 9, 6, 2)]).map((i) => i.rect.y), [0, 0]);
  });
  test('free spot search', () => {
    assert.deepEqual(findFreeSpot([], 4, 3), { x: 0, y: 0, w: 4, h: 3 });
    assert.deepEqual(findFreeSpot([it('a', 0, 0, 8, 3)], 4, 3), { x: 8, y: 0, w: 4, h: 3 });
    assert.deepEqual(findFreeSpot([it('a', 0, 0, 12, 3)], 6, 2), { x: 0, y: 3, w: 6, h: 2 });
  });
});
