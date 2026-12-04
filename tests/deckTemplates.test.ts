import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DECK_TEMPLATES, buildDeck } from '../src/core/deckTemplates';
import { SLIDE_LAYOUTS, makeSlide } from '../src/core/slides';

test('every layout builds with elements inside the slide', () => {
  for (const l of SLIDE_LAYOUTS) {
    const s = makeSlide(l, { title: 'T', subtitle: 'S', body: 'B' });
    for (const e of s.elements) assert.ok(e.rect.x >= 0 && e.rect.y >= 0 && e.rect.x + e.rect.w <= 1920 && e.rect.y + e.rect.h <= 1080, `${l} ${e.kind}`);
  }
  assert.equal(makeSlide('blank', { title: '', subtitle: '', body: '' }).elements.length, 0);
  assert.ok(makeSlide('table', { title: 'T', subtitle: '', body: '' }).elements.some((e) => e.kind === 'table'));
});

test('deck templates: slides, unique ids, both languages, master', () => {
  for (const tpl of DECK_TEMPLATES) for (const fa of [false, true]) {
    const d = buildDeck(tpl.id, fa);
    assert.ok(d.slides.length >= 5, tpl.id);
    assert.ok(d.master.length >= 1);
    const ids = d.slides.flatMap((s) => s.elements.map((e) => e.id)).concat(d.master.map((e) => e.id), d.slides.map((s) => s.id));
    assert.equal(new Set(ids).size, ids.length, `unique ${tpl.id}`);
    assert.ok(d.slides.every((s) => s.theme === tpl.theme));
    for (const s of d.slides) for (const e of s.elements) assert.ok(e.rect.x + e.rect.w <= 1920 + 1 && e.rect.y + e.rect.h <= 1080 + 1, `${tpl.id} ${e.kind}`);
  }
  assert.match(JSON.stringify(buildDeck('report', true)), /گزارش/);
  assert.match(JSON.stringify(buildDeck('report', false)), /Report title/);
});
