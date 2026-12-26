import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const css = fs.readFileSync(fileURLToPath(new URL('../src/styles/themes.css', import.meta.url)), 'utf8');

const luminance = (hex: string): number => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

// WCAG AA for small text is 4.5:1
test('every theme: text, secondary and faint text can be read on every background', () => {
  for (const theme of ['light', 'sand', 'dark', 'midnight', 'forest']) {
    const block = new RegExp(`\\[data-theme='${theme}'\\] \\{([^}]*)\\}`).exec(css)?.[1] ?? '';
    const v = Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/g)].map((m) => [m[1], m[2]]));
    for (const ink of ['text', 'text-2', 'text-3']) {
      for (const bg of ['bg', 'surface', 'surface-2', 'surface-3', 'sidebar-bg']) {
        assert.ok(v[ink] && v[bg], `${theme}: --${ink} and --${bg} are defined`);
        const r = contrast(v[ink], v[bg]);
        assert.ok(r >= 4.5, `${theme}: --${ink} on --${bg} is ${r.toFixed(2)}`);
      }
    }
  }
});
