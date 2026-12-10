import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { BUILTIN_THEMES, DECORS, contrastRatio, fontFamily, isTitle, mix, normalizeTheme, parseHex, resolveTheme, themeBackground, themeTextContrast, themeVars } from '../src/core/deckThemes';

describe('deck themes', () => {
  test('unique ids, 8 valid colours each, known decorations', () => {
    const ids = new Set(BUILTIN_THEMES.map((x) => x.id));
    assert.equal(ids.size, BUILTIN_THEMES.length);
    assert.ok(BUILTIN_THEMES.length >= 12);
    for (const th of BUILTIN_THEMES) {
      assert.equal(th.series.length, 8, th.id);
      for (const c of [th.text, th.text2, th.text3, th.accent, th.surface, ...th.series]) assert.ok(parseHex(c), `${th.id} ${c}`);
      assert.ok(DECORS.includes(th.decor), th.id);
    }
    for (const legacy of ['plain', 'soft', 'dark']) assert.ok(ids.has(legacy));
  });
  test('text is readable on the background (WCAG)', () => {
    for (const th of BUILTIN_THEMES) {
      assert.ok(themeTextContrast(th, th.text) >= 7, `${th.id} text ${themeTextContrast(th, th.text).toFixed(2)}`);
      assert.ok(themeTextContrast(th, th.text2) >= 4.5, `${th.id} text2 ${themeTextContrast(th, th.text2).toFixed(2)}`);
      assert.ok(themeTextContrast(th, th.text3) >= 3.5, `${th.id} text3 ${themeTextContrast(th, th.text3).toFixed(2)}`);
      assert.ok(themeTextContrast(th, th.accent) >= 3, `${th.id} accent ${themeTextContrast(th, th.accent).toFixed(2)}`);
    }
  });
  test('chart colours stand out from the chart surface', () => {
    for (const th of BUILTIN_THEMES) {
      th.series.forEach((c, i) => assert.ok(contrastRatio(c, th.surface) >= 2.0, `${th.id} series ${i + 1} ${c} on ${th.surface}: ${contrastRatio(c, th.surface).toFixed(2)}`));
    }
  });
  test('resolve falls back to the first theme; vars cover the chart palette', () => {
    assert.equal(resolveTheme('nope').id, 'plain');
    assert.equal(resolveTheme('ion').id, 'ion');
    const custom = { ...BUILTIN_THEMES[0], id: 'c1', name: 'Mine', custom: true };
    assert.equal(resolveTheme('c1', [custom]).name, 'Mine');
    const v = themeVars(resolveTheme('ion'));
    for (let i = 1; i <= 8; i++) assert.ok(v[`--series-${i}`]);
    assert.ok(v['--text'] && v['--accent'] && v['--surface']);
  });
  test('background css, fonts and colour helpers', () => {
    assert.equal(themeBackground(resolveTheme('plain')), '#ffffff');
    assert.match(themeBackground(resolveTheme('ion')), /^linear-gradient\(135deg, #0b2a3a, #17495c\)$/);
    assert.match(fontFamily('serif'), /Georgia/);
    assert.match(fontFamily('B Nazanin'), /^'B Nazanin'/);
    assert.ok(!/[;{}]/.test(fontFamily("x'; color: red}")));
    assert.equal(mix('#000000', '#ffffff', 0.5), '#808080');
    assert.ok(Math.abs(contrastRatio('#000000', '#ffffff') - 21) < 0.01);
  });
  test('legacy slides infer titles; normalize keeps surface in sync', () => {
    assert.equal(isTitle({ size: 76, bold: true }), true);
    assert.equal(isTitle({ size: 46, bold: false }), false);
    assert.equal(isTitle({ role: 'body', size: 90, bold: true }), false);
    const th = normalizeTheme({ ...resolveTheme('plain'), bg: { kind: 'solid', color: '#101010' } });
    assert.equal(th.surface, '#101010');
    assert.ok(th.border.startsWith('#ffffff'));
  });
});

import { COLOR_VARIANTS, FONT_PAIRS, FONT_STACKS, themeVariant, isDark } from '../src/core/deckThemes';
describe('more themes, fonts and variants', () => {
  test('30 themes, every pair and variant is usable', () => {
    assert.ok(BUILTIN_THEMES.length >= 30);
    for (const p of FONT_PAIRS) { assert.ok(FONT_STACKS[p.title], p.id); assert.ok(FONT_STACKS[p.body], p.id); }
    for (const th of BUILTIN_THEMES) for (const v of COLOR_VARIANTS) {
      const x = themeVariant(th, v.id);
      assert.equal(x.series.length, 8);
      assert.equal(x.bg, th.bg); // background untouched
      assert.ok(themeTextContrast(x, x.accent) >= 3, `${th.id}/${v.id} accent`);
      x.series.forEach((c, i) => assert.ok(contrastRatio(c, x.surface) >= 2.0, `${th.id}/${v.id} series ${i + 1}`));
    }
    assert.ok(isDark(BUILTIN_THEMES.find((x) => x.id === 'midnight')!.surface));
  });
});
