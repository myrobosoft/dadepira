import test from 'node:test';
import assert from 'node:assert/strict';
import { SMART_KINDS, smartArt, smartItems } from '../src/core/smartArt';
import { SLIDE_H, SLIDE_W } from '../src/core/types';

const R = { x: 160, y: 260, w: 1600, h: 700 };

test('lines become items: bullets and numbers stripped, blank lines dropped', () => {
  assert.deepEqual(smartItems('- one\n2) two\n\n  • three\n۴. چهار'), ['one', 'two', 'three', 'چهار']);
  assert.equal(smartItems('a\nb\nc\nd\ne', 3).length, 3);
});

test('every kind draws shapes inside the slide for 2…max items', () => {
  for (const k of SMART_KINDS) for (const n of [k.min, Math.ceil((k.min + k.max) / 2), k.max]) {
    const items = Array.from({ length: n }, (_, i) => `Step ${i + 1}`);
    const els = smartArt(k.id, items, R);
    assert.ok(els.length >= n, `${k.id} ${n}`);
    for (const e of els) {
      assert.ok(e.rect.w > 0 && e.rect.h > 0, `${k.id} size`);
      assert.ok(e.rect.x >= -1 && e.rect.y >= -1 && e.rect.x + e.rect.w <= SLIDE_W + 1 && e.rect.y + e.rect.h <= SLIDE_H + 1, `${k.id}/${n} inside slide: ${JSON.stringify(e.rect)}`);
    }
    const texts = els.map((e) => (e.kind === 'shape' ? e.shape.text : e.kind === 'text' ? e.text : '')).filter(Boolean);
    assert.deepEqual(texts.sort(), items.slice().sort(), `${k.id} shows every item once`);
  }
});

test('more items than the kind allows are cut; no items → nothing', () => {
  assert.equal(smartArt('process', Array.from({ length: 12 }, (_, i) => String(i)), R).length, 6);
  assert.equal(smartArt('cards', [], R).length, 0);
});

test('right-to-left: the first step is on the right', () => {
  const items = ['A', 'B', 'C'];
  const x = (rtl: boolean) => smartArt('process', items, R, { rtl }).map((e) => e.rect.x);
  const ltr = x(false), rtl = x(true);
  assert.ok(ltr[0] < ltr[1] && ltr[1] < ltr[2]);
  assert.ok(rtl[0] > rtl[1] && rtl[1] > rtl[2]);
  const cards = (rtl: boolean) => smartArt('cards', ['1', '2', '3'], R, { rtl }).map((e) => e.rect.x);
  assert.ok(cards(true)[0] > cards(true)[2]);
});

test('text colour reads on the accent', () => {
  const dark = smartArt('cards', ['x'], R, { accent: '#0b3a6e' })[0];
  const light = smartArt('cards', ['x'], R, { accent: '#ffd166' })[0];
  assert.equal(dark.kind === 'shape' && dark.shape.textColor, '#ffffff');
  assert.equal(light.kind === 'shape' && light.shape.textColor, '#14171c');
});

import { agendaElements, slideTitleOf } from '../src/core/smartArt';
import { makeSlide } from '../src/core/slides';

test('agenda: one linked button per slide, titles used, untitled slides numbered, skip and limit respected', () => {
  const mk = (title: string) => makeSlide('title', { title, subtitle: 's', body: 'b' }, 'plain');
  const slides = [mk('Intro'), mk('Results'), makeSlide('blank', { title: '', subtitle: '', body: '' }, 'plain'), mk('End')];
  assert.equal(slideTitleOf(slides[1]), 'Results');
  const els = agendaElements(slides, new Set([0]), 'Agenda', 'Slide', false, 0);
  const shifted = agendaElements(slides, new Set(), 'Agenda', 'Slide', false, 1).filter((e) => e.kind === 'shape');
  assert.deepEqual(shifted.map((e) => e.kind === 'shape' && e.link), ['#slide:2', '#slide:3', '#slide:4', '#slide:5']);
  const btns = els.filter((e) => e.kind === 'shape');
  assert.deepEqual(btns.map((e) => e.kind === 'shape' && e.link), ['#slide:2', '#slide:3', '#slide:4']);
  assert.deepEqual(btns.map((e) => e.kind === 'shape' && e.shape.text), ['2. Results', '3. Slide 3', '4. End']);
  const many = agendaElements(Array.from({ length: 12 }, (_, i) => mk(`T${i}`)), new Set(), 'A', 'S', true);
  assert.equal(many.filter((e) => e.kind === 'shape').length, 8);
  for (const e of many) assert.ok(e.rect.x >= 0 && e.rect.x + e.rect.w <= 1920 && e.rect.y + e.rect.h <= 1080);
  const x = (rtl: boolean) => agendaElements(Array.from({ length: 6 }, (_, i) => mk(`T${i}`)), new Set(), 'A', 'S', rtl).filter((e) => e.kind === 'shape').map((e) => e.rect.x);
  assert.ok(x(true)[0] > x(true)[5] && x(false)[0] < x(false)[5]);
});
