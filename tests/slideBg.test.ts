import test from 'node:test';
import assert from 'node:assert/strict';
import { slideBgCss, slideTheme } from '../src/core/slideBg';
import { BUILTIN_THEMES, themeTextContrast } from '../src/core/deckThemes';

const plain = BUILTIN_THEMES.find((x) => x.id === 'plain')!;
const dark = BUILTIN_THEMES.find((x) => x.id === 'midnight')!;

test('no slide background → theme unchanged', () => { assert.equal(slideTheme(plain, undefined), plain); });

test('dark background on a light theme switches the text to light and stays readable', () => {
  const th = slideTheme(plain, { kind: 'solid', color: '#0f3d6e' });
  assert.ok(themeTextContrast(th, th.text) >= 7);
  assert.ok(themeTextContrast(th, th.text2) >= 4.5);
  assert.notEqual(th.text, plain.text);
});

test('light background on a dark theme switches the text to dark', () => {
  const th = slideTheme(dark, { kind: 'gradient', from: '#ffffff', to: '#e8eefc', angle: 90 });
  assert.ok(themeTextContrast(th, th.text) >= 7);
});

test('a background the theme already reads on keeps the theme colours', () => {
  const th = slideTheme(plain, { kind: 'solid', color: '#fff7d6' });
  assert.equal(th.text, plain.text);
});

test('picture: css has a veil, the picture and the stand-in colour; tone picks text colour', () => {
  const css = slideBgCss({ kind: 'image', src: 'data:image/png;base64,AAAA', fit: 'cover', dim: 30, tone: 'dark' });
  assert.match(css, /rgba\(0,0,0,0\.3\)/);
  assert.match(css, /url\("data:image\/png;base64,AAAA"\) center \/ cover no-repeat/);
  const th = slideTheme(plain, { kind: 'image', src: 'data:image/png;base64,AAAA', fit: 'cover', dim: 30, tone: 'dark' });
  assert.ok(themeTextContrast(th, th.text) >= 7);
  assert.equal(th.decor, 'none');
  // quotes cannot break out of the url()
  assert.ok(!slideBgCss({ kind: 'image', src: 'x"); evil(', fit: 'cover', dim: 0, tone: 'light' }).includes('x");'));
});

test('mid-tone gradient: text is chosen by the worst end, not by the darkest', () => {
  const th = slideTheme(plain, { kind: 'gradient', from: '#0f3d6e', to: '#1b7fa8', angle: 135 });
  assert.equal(th.text, '#ffffff');
  assert.ok(themeTextContrast(th, th.text) >= 4.5);
});

import { applySlideStyle } from '../src/core/slideBg';
test('apply one slide\'s style to all: theme, background, transition; content untouched, no shared objects', () => {
  type T = { id: string; theme: string; elements: string[]; bg?: unknown; transition?: unknown };
  const mk = (id: string, extra: Partial<T> = {}): T => ({ id, theme: 'plain', elements: [id], ...extra });
  const from = mk('a', { theme: 'ocean', bg: { kind: 'solid', color: '#123456' }, transition: { kind: 'fade', ms: 300 } });
  const out = applySlideStyle([from, mk('b'), mk('c', { bg: { kind: 'gradient' } })], from);
  assert.deepEqual(out.map((s) => s.theme), ['ocean', 'ocean', 'ocean']);
  assert.deepEqual(out[1].bg, from.bg); assert.notEqual(out[1].bg, from.bg);
  assert.deepEqual(out[2].bg, from.bg);
  assert.deepEqual(out[1].transition, { kind: 'fade', ms: 300 });
  assert.deepEqual(out[1].elements, ['b']);
  const only = applySlideStyle([from, mk('b', { bg: { kind: 'x' } })], from, { transition: true });
  assert.deepEqual(only[1].bg, { kind: 'x' }); assert.equal(only[1].theme, 'plain');
  const clear = applySlideStyle([mk('z'), mk('b', { bg: { kind: 'x' } })], mk('z'));
  assert.equal(clear[1].bg, undefined);
});
