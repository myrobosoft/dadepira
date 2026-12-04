import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generatedColor, seriesColor } from '../src/components/charts/chartUtils';

test('first eight series use the theme variables', () => {
  assert.equal(seriesColor(0), 'var(--series-1)');
  assert.equal(seriesColor(7), 'var(--series-8)');
});

test('generated colours stay distinct across 60 series', () => {
  const seen = new Set<string>();
  for (let i = 8; i < 68; i++) seen.add(seriesColor(i));
  assert.equal(seen.size, 60);
  const hues = Array.from({ length: 30 }, (_, k) => parseFloat(generatedColor(k).slice(4)));
  for (let i = 0; i < hues.length; i++) for (let j = i + 1; j < hues.length; j++) {
    const d = Math.abs(hues[i] - hues[j]); assert.ok(Math.min(d, 360 - d) > 3, `${i}/${j}`);
  }
});
