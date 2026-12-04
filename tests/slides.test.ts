import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { clampSlideRect, cloneSlide, makeSlide, moveItem } from '../src/core/slides';
import { SLIDE_H, SLIDE_W } from '../src/core/types';

const T = { title: 'T', subtitle: 'S', body: 'B' };

describe('slides', () => {
  test('layouts', () => {
    assert.equal(makeSlide('title', T).elements.length, 2);
    assert.equal(makeSlide('chart', T).elements.map((e) => e.kind).join(), 'text,chart');
    assert.equal(makeSlide('blank', T).elements.length, 0);
  });
  test('clamp keeps rects on the slide', () => {
    const r = clampSlideRect({ x: -50, y: 5000, w: 99999, h: 3 });
    assert.deepEqual(r, { x: 0, y: SLIDE_H - 40, w: SLIDE_W, h: 40 });
  });
  test('clone gets fresh ids', () => {
    const s = makeSlide('content', T);
    const c = cloneSlide(s);
    assert.notEqual(c.id, s.id);
    assert.notEqual(c.elements[0].id, s.elements[0].id);
    assert.deepEqual(c.elements[0].rect, s.elements[0].rect);
  });
  test('moveItem', () => {
    assert.deepEqual(moveItem([1, 2, 3], 0, 2), [2, 3, 1]);
    assert.deepEqual(moveItem([1, 2, 3], 0, 5), [1, 2, 3]);
  });
});

import { deckQueryIds, slideFilters } from '../src/core/slides';
test('deck and slide filters combine; query ids come from the charts', () => {
  const f = (c: string) => ({ id: c, column: c, values: ['x'] });
  assert.deepEqual(slideFilters([f('a')], { filters: [f('b')] }).map((x) => x.column), ['a', 'b']);
  assert.deepEqual(slideFilters(undefined, {}), []);
  const dashboards = [{ id: 'd', widgets: [{ id: 'w1', queryId: 'q1' }, { id: 'w2', queryId: 'q2' }] }];
  const mk = (w: string) => ({ id: 's' + w, theme: 'plain', notes: '', elements: [{ id: 'e', kind: 'chart' as const, rect: { x: 0, y: 0, w: 1, h: 1 }, dashboardId: 'd', widgetId: w }] });
  const pres = { slides: [mk('w1'), mk('w2'), mk('w1')] };
  assert.deepEqual(deckQueryIds(pres, dashboards), ['q1', 'q2']);
  assert.deepEqual(deckQueryIds(pres, dashboards, pres.slides[1]), ['q2']);
  const c = cloneSlide({ ...mk('w1'), filters: [f('a')] });
  assert.notEqual(c.filters?.[0].id, 'a');
});
