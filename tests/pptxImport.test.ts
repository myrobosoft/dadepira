import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { importPptx, parseXml } from '../src/core/pptxImport';
import { presentationToPptx } from '../src/core/pptx';
import { resolveTheme } from '../src/core/deckThemes';
import { makeSlide } from '../src/core/slides';
import type { Presentation, SlideEl, SlideText } from '../src/core/types';

const bytes = (b: Uint8Array) => b.slice().buffer as ArrayBuffer;
const sample = () => importPptx(bytes(new Uint8Array(fs.readFileSync(new URL('./fixtures/sample.pptx', import.meta.url)))));
const kind = <K extends SlideEl['kind']>(els: SlideEl[], k: K) => els.filter((e): e is Extract<SlideEl, { kind: K }> => e.kind === k);

test('xml: elements, attributes, entities, self-closing tags and comments', () => {
  const x = parseXml('<?xml version="1.0"?><a:r x="1 &amp; 2"><!-- no --><a:t>a &lt; b &#x6A9;</a:t><a:br/></a:r>');
  assert.equal(x.name, 'r');
  assert.equal(x.attrs.x, '1 & 2');
  assert.deepEqual(x.kids.map((k) => k.name), ['t', 'br']);
  assert.equal(x.kids[0].text, 'a < b ک');
});

test('a PowerPoint file made by another library: titles, inherited positions, bullets and notes', async () => {
  const { slides, skipped } = await sample();
  assert.equal(slides.length, 3);
  assert.deepEqual(skipped, {});
  const [title, sub] = kind(slides[0].elements, 'text');
  assert.equal(title.text, 'گزارش سالانه');
  assert.equal(title.role, 'title');
  assert.equal(sub.text, 'Sales & <growth>');
  assert.ok(title.rect.w > 800 && title.rect.y > 0 && sub.rect.y > title.rect.y, 'positions come from the layout');
  assert.ok(title.size > sub.size, 'sizes come from the layout / master');
  assert.equal(slides[0].notes, 'first line\nsecond line');
  const body = kind(slides[1].elements, 'text')[1];
  assert.equal(body.text, 'one\ntwo');
  assert.equal(body.list, 'bullet');
  assert.equal(kind(slides[1].elements, 'text')[0].list, undefined);
});

test('pictures, tables, shapes, lines, groups and the background', async () => {
  const s = (await sample()).slides[2];
  assert.deepEqual(s.bg, { kind: 'solid', color: '#102030' });
  const [img] = kind(s.elements, 'image');
  assert.match(img.src, /^data:image\/png;base64,/);
  assert.deepEqual(img.rect, { x: 144, y: 144, w: 288, h: 144 });
  const [tbl] = kind(s.elements, 'table');
  assert.deepEqual(tbl.cells, [['r0c0', 'r0c1', 'r0c2'], ['r1c0', 'r1c1', 'r1c2']]);
  const shapes = kind(s.elements, 'shape');
  const oval = shapes.find((x) => x.shape.type === 'ellipse')!;
  assert.equal(oval.shape.text, 'go');
  assert.equal(oval.shape.fill, '#00aa00');
  assert.ok(shapes.some((x) => x.shape.type === 'line'));
  const grouped = kind(s.elements, 'text').find((x) => x.text === 'in group')!;
  assert.deepEqual([grouped.size, grouped.bold], [40, true]);
  assert.deepEqual(grouped.rect, { x: 1152, y: 720, w: 432, h: 144 });
});

test('our own export comes back: text, lists, alignment, table, notes', async () => {
  const slide = makeSlide('content', { title: 'Title', subtitle: '', body: 'a\nb' });
  (slide.elements[1] as SlideText).list = 'number';
  slide.notes = 'say this';
  slide.elements.push({ id: 't', kind: 'table', rect: { x: 100, y: 700, w: 600, h: 200 }, cells: [['h'], ['1']], header: true, zebra: false, size: 30 });
  const pres: Presentation = { id: 'p', name: 'x', slides: [slide] };
  const got = (await importPptx(bytes(presentationToPptx(pres, { theme: resolveTheme('plain') })))).slides[0];
  const [t, b] = kind(got.elements, 'text');
  assert.deepEqual([t.text, t.size, t.bold], ['Title', 76, true]);
  assert.deepEqual([b.text, b.list, b.size], ['a\nb', 'number', 46]);
  assert.deepEqual(b.rect, slide.elements[1].rect);
  assert.deepEqual(kind(got.elements, 'table')[0].cells, [['h'], ['1']]);
  assert.equal(got.notes, 'say this');
});

test('files that are not PowerPoint are refused with a clear error', async () => {
  await assert.rejects(importPptx(new TextEncoder().encode('hello world, not a zip at all').buffer as ArrayBuffer), /pptx/);
});

const colours = () => importPptx(bytes(new Uint8Array(fs.readFileSync(new URL('./fixtures/colors.pptx', import.meta.url)))));

test('text colours are kept; plain black text still follows the theme', async () => {
  const [light, dark, ghost] = (await colours()).slides;
  assert.equal(kind(ghost.elements, 'text')[0].colorHex, undefined, 'white on the white slide would be invisible');
  assert.deepEqual(kind(light.elements, 'text').map((x) => [x.text, x.colorHex]), [['plain', undefined], ['red', '#c00000'], ['accent', '#4f81bd'], ['soft', '#808080']]);
  assert.deepEqual(kind(dark.elements, 'text').map((x) => [x.text, x.colorHex]), [['white', '#ffffff'], ['black', '#000000']]);
});

test('a kept text colour is written back into PowerPoint', async () => {
  const { slides } = await colours();
  const out = presentationToPptx({ id: 'p', name: 'x', slides } as unknown as Presentation, { theme: resolveTheme('plain') });
  const again = await importPptx(bytes(out));
  assert.equal(kind(again.slides[0].elements, 'text')[1].colorHex, '#c00000');
});
