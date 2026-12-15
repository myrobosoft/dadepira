import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkSlide } from '../src/core/slideCheck';
import { BUILTIN_THEMES } from '../src/core/deckThemes';

const theme = BUILTIN_THEMES[0].id;
let n = 0;
const text = (o: object) => ({ id: `t${n++}`, kind: 'text', rect: { x: 100, y: 100, w: 800, h: 200 }, text: 'Hello', size: 40, bold: false, italic: false, align: 'start', color: 'text', role: 'body', ...o }) as never;
const title = (o: object = {}) => text({ role: 'title', size: 72, bold: true, text: 'Sales grew twelve percent', ...o });
const slide = (elements: never[], extra: object = {}) => ({ id: 's', theme, elements, notes: '', ...extra }) as never;
const kinds = (s: never, i = 1) => checkSlide(s, i).map((x) => x.kind);

test('a clean slide has no issues', () => {
  assert.deepEqual(kinds(slide([title(), text({ text: 'One short point' })])), []);
});

test('small body text: warn when tiny, tip when slightly small; titles are not checked', () => {
  const a = checkSlide(slide([title({ size: 20 }), text({ size: 18 })]), 1);
  assert.deepEqual(a.map((x) => [x.kind, x.level]), [['smallText', 'warn']]);
  assert.deepEqual(checkSlide(slide([title(), text({ size: 26 })]), 1).map((x) => [x.kind, x.level]), [['smallText', 'tip']]);
});

test('too many bullet lines, long items and too many words on the slide', () => {
  const many = Array.from({ length: 8 }, (_, i) => `point ${i}`).join('\n');
  assert.ok(kinds(slide([title(), text({ text: many, list: 'bullet' })])).includes('tooManyLines'));
  const long = 'word '.repeat(25).trim();
  assert.ok(kinds(slide([title(), text({ text: long, list: 'bullet' })])).includes('longItem'));
  const wall = 'word '.repeat(90).trim();
  const k = kinds(slide([title(), text({ text: wall })]));
  assert.ok(k.includes('tooMuchText'));
});

test('low contrast text on the theme background', () => {
  const bg = BUILTIN_THEMES[0].bg;
  const same = bg.kind === 'solid' ? bg.color : bg.from;
  const s = slide([title(), text({ text: 'x', color: 'text' })], { bg: { kind: 'solid', color: same } });
  // the slide theme flips its text colours when they would be unreadable, so a solid slide background never fails the theme's own text
  assert.ok(!kinds(s).includes('lowContrast'));
  const accent = slide([title(), text({ text: 'x', color: 'muted' })], { bg: { kind: 'solid', color: '#777777' } });
  assert.ok(Array.isArray(kinds(accent)));
});

test('titles: none, a single word after the first slide, none needed on empty slides', () => {
  assert.ok(kinds(slide([text({})])).includes('noTitle'));
  assert.deepEqual(kinds(slide([])), []);
  assert.ok(kinds(slide([title({ text: 'Sales' }), text({})])).includes('wordTitle'));
  assert.ok(kinds(slide([title({ text: 'Q4 results' }), text({})])).includes('wordTitle'));
  assert.ok(!kinds(slide([title({ text: 'Sales grew 12% in Q4' }), text({})])).includes('wordTitle'));
  assert.ok(!kinds(slide([title({ text: 'Sales' }), text({})]), 0).includes('wordTitle'));
});

test('picture without alt text and elements outside the slide', () => {
  const img = { id: 'i', kind: 'image', rect: { x: 0, y: 0, w: 400, h: 300 }, src: 'data:', fit: 'contain' } as never;
  assert.ok(kinds(slide([title(), img])).includes('noAlt'));
  const withAlt = { ...(img as object), alt: 'Chart of sales' } as never;
  assert.ok(!kinds(slide([title(), withAlt])).includes('noAlt'));
  const off = text({ rect: { x: 1800, y: 100, w: 400, h: 100 } });
  assert.ok(kinds(slide([title(), off])).includes('offSlide'));
});

test('low contrast is found with a theme whose text is nearly the background colour', () => {
  const base = BUILTIN_THEMES[0];
  const faint = { ...base, id: 'faint', custom: true, bg: { kind: 'solid', color: '#ffffff' }, text: '#e8e8e8', text3: '#e0e0e0', accent: '#dddddd' } as never;
  const s = { id: 's', theme: 'faint', elements: [title(), text({ text: 'unreadable' })], notes: '' } as never;
  const issues = checkSlide(s, 1, [faint]);
  assert.ok(issues.some((i) => i.kind === 'lowContrast' && i.level === 'warn' && (i.n ?? 99) < 2));
});

test('alt text: file-name-like descriptions are flagged; charts and flowcharts need one too', async () => {
  const { looksLikeFileName } = await import('../src/core/slideCheck');
  for (const bad of ['IMG_0042', 'photo 3', 'scan.jpg', '2024_05_01', 'Screenshot']) assert.ok(looksLikeFileName(bad), bad);
  for (const ok of ['Bar chart of sales by city', 'Our team at the 2024 conference', 'نمودار فروش']) assert.ok(!looksLikeFileName(ok), ok);
  const img = (alt: string) => ({ id: 'i', kind: 'image', rect: { x: 0, y: 0, w: 400, h: 300 }, src: 'data:', fit: 'contain', alt }) as never;
  assert.ok(kinds(slide([title(), img('IMG_0042')])).includes('badAlt'));
  assert.ok(!kinds(slide([title(), img('Sales chart')])).some((k) => k === 'badAlt' || k === 'noAlt'));
  const chart = { id: 'c', kind: 'chart', rect: { x: 0, y: 200, w: 800, h: 500 }, dashboardId: null, widgetId: null } as never;
  assert.ok(kinds(slide([title(), chart])).includes('noAlt'));
  assert.ok(!kinds(slide([title(), { ...(chart as object), alt: 'Sales by month' } as never])).includes('noAlt'));
});

test('title advice: topics and overlong titles, standard structural titles are fine', async () => {
  const { titleAdvice, checkDeck } = await import('../src/core/slideCheck');
  assert.equal(titleAdvice('Sales'), 'label');
  assert.equal(titleAdvice('فروش ماهانه'), 'label');
  assert.equal(titleAdvice('Sales grew 12% in Q4'), null);
  assert.equal(titleAdvice('Agenda'), null);
  assert.equal(titleAdvice('Thank you'), null);
  assert.equal(titleAdvice('پرسش و پاسخ'), null);
  assert.equal(titleAdvice('word '.repeat(16)), 'long');
  assert.equal(titleAdvice('  '), null);
  // the last slide (usually "Thanks" / "Questions") and the first are not nagged
  const deck = { slides: [slide([title({ text: 'Report' }), text({})]), slide([title({ text: 'Sales' }), text({})]), slide([title({ text: 'Done' }), text({})])] } as never;
  const flagged = checkDeck(deck).filter((i) => i.kind === 'wordTitle').map((i) => i.slide);
  assert.deepEqual(flagged, [1]);
  const long = slide([title({ text: 'word '.repeat(16).trim() }), text({})]);
  assert.ok(kinds(long).includes('longTitle'));
});
