import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SHAPE_GROUPS, SHAPE_NAMES, shapePath, shapeSvgMarkup, defaultShape, lineHeads, isLine } from '../src/core/shapes';

test('every shape has a name and a finite path', () => {
  for (const g of SHAPE_GROUPS) for (const t of g.types) {
    assert.ok(SHAPE_NAMES[t], t);
    const d = shapePath(t, 200, 120);
    assert.ok(d.startsWith('M'), t);
    assert.ok(!/NaN|Infinity/.test(d), t);
  }
});

test('lines and arrow heads', () => {
  assert.ok(isLine('arrowLine') && !isLine('rect'));
  assert.equal(lineHeads('line', 100, 20, 4).length, 0);
  assert.equal(lineHeads('arrowLine', 100, 20, 4).length, 1);
  assert.equal(lineHeads('dblArrowLine', 100, 20, 4).length, 2);
});

test('svg markup escapes text and keeps rotation', () => {
  const st = { ...defaultShape('round'), text: 'a<b', rotate: 30 };
  const svg = shapeSvgMarkup(st, 100, 50);
  assert.ok(svg.includes('a&lt;b'));
  assert.ok(svg.includes('rotate(30 50 25)'));
});

import { arrange, breakApart, mergeCandidates, mergeShapes } from '../src/core/shapes';

test('layer order', () => {
  const l = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.deepEqual(arrange(l, 'a', 'front').map((x) => x.id), ['b', 'c', 'a']);
  assert.deepEqual(arrange(l, 'c', 'back').map((x) => x.id), ['c', 'a', 'b']);
  assert.deepEqual(arrange(l, 'b', 'forward').map((x) => x.id), ['a', 'c', 'b']);
  assert.deepEqual(arrange(l, 'b', 'backward').map((x) => x.id), ['b', 'a', 'c']);
  assert.deepEqual(arrange(l, 'a', 'backward').map((x) => x.id), ['a', 'b', 'c']);
});

test('merge and break apart', () => {
  const a = { id: 'a', rect: { x: 0, y: 0, w: 100, h: 100 }, shape: defaultShape('rect') };
  const b = { id: 'b', rect: { x: 50, y: 50, w: 100, h: 100 }, shape: defaultShape('ellipse') };
  const far = { id: 'c', rect: { x: 500, y: 500, w: 10, h: 10 }, shape: defaultShape('rect') };
  assert.deepEqual(mergeCandidates([a, b, far], 'a').map((x) => x.id), ['b']);
  const m = mergeShapes([a, b], 'subtract')!;
  assert.deepEqual(m.rect, { x: 0, y: 0, w: 150, h: 150 });
  assert.equal(m.shape.parts!.length, 2);
  for (const op of ['union', 'combine', 'intersect', 'subtract'] as const) {
    const svg = shapeSvgMarkup({ ...m.shape, op }, 150, 150);
    assert.ok(!/NaN/.test(svg), op);
  }
  const back = breakApart(m);
  assert.deepEqual(back.map((x) => x.rect), [a.rect, b.rect]);
  assert.equal(mergeShapes([a, { ...far, shape: defaultShape('line') }], 'union'), null);
});

import { alignBoxes } from '../src/core/shapes';
test('align and distribute', () => {
  const a = { id: 'a', rect: { x: 0, y: 0, w: 10, h: 10 } };
  const b = { id: 'b', rect: { x: 100, y: 50, w: 20, h: 10 } };
  const c = { id: 'c', rect: { x: 30, y: 20, w: 10, h: 10 } };
  assert.equal(alignBoxes([a, b], 'left').b.x, 0);
  assert.equal(alignBoxes([a, b], 'right').a.x, 110);
  assert.equal(alignBoxes([a, b], 'center').a.x, 55);
  assert.equal(alignBoxes([a, b], 'bottom').a.y, 50);
  const d = alignBoxes([a, b, c], 'hdist');
  assert.equal(d.c.x, 50);
  assert.equal(d.b.x, 100);
});

import { docShape, readShape, shapeImgHtml } from '../src/core/shapeImg';
import { sanitizeHtml } from '../src/core/sanitizeHtml';
test('shape images survive sanitising and read back', () => {
  const html = shapeImgHtml({ ...docShape('star'), text: 'x"y' });
  const clean = sanitizeHtml(html);
  assert.ok(clean.includes('data:image/svg+xml'));
  assert.ok(clean.includes('data-shape='));
  const tmp = { getAttribute: (k: string) => (k === 'data-shape' ? html.match(/data-shape="([^"]*)"/)![1].replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&amp;/g, '&') : null) } as unknown as Element;
  assert.equal(readShape(tmp)?.text, 'x"y');
});

import { FILL_FX, METALS, shade } from '../src/core/shapes';
test('every fill effect renders clean SVG', () => {
  for (const fx of FILL_FX) for (const type of ['rect', 'star', 'ellipse'] as const) {
    const svg = shapeSvgMarkup({ ...defaultShape(type), fill: '#2a78d6', fx, fillAlpha: 0.8 }, 120, 80);
    assert.ok(!/NaN|undefined/.test(svg), fx);
    if (fx !== 'solid') assert.ok(/url\(#sf\d+\)/.test(svg), fx);
  }
  for (const m of METALS) assert.ok(shapeSvgMarkup({ ...defaultShape('rect'), fx: 'metal', metal: m }, 50, 50).includes('linearGradient'));
  assert.equal(shade('#000000', 0.5), '#808080');
  assert.equal(shade('#ffffff', -0.5), '#808080');
});
test('merged shapes accept gradient fills', () => {
  const a = { rect: { x: 0, y: 0, w: 10, h: 10 }, shape: defaultShape('rect') };
  const m = mergeShapes([a, { rect: { x: 5, y: 5, w: 10, h: 10 }, shape: defaultShape('ellipse') }], 'union')!;
  const svg = shapeSvgMarkup({ ...m.shape, fx: 'metal', metal: 'gold' }, 15, 15);
  assert.ok(svg.includes('url(#sf'));
});
