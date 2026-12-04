import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { gaugeRatio, histogramBins, histogramData } from '../src/core/chartData';
import { squarify } from '../src/core/treemap';

describe('histogram', () => {
  const r = { columns: ['v'] };
  const rows = [[1], [2], [2], [3], [10], [null], ['x']];
  test('bins cover all numeric values, last bin includes max', () => {
    const b = histogramBins(r, rows, 'v', 3);
    assert.equal(b.length, 3);
    assert.equal(b.reduce((a, x) => a + x.count, 0), 5);
    assert.equal(b[2].count, 1);
    assert.equal(b[0].count, 4);
  });
  test('constant column and empty column', () => {
    assert.equal(histogramBins(r, [[5], [5]], 'v', 4).reduce((a, x) => a + x.count, 0), 2);
    assert.deepEqual(histogramBins(r, [], 'v', 4), []);
    assert.deepEqual(histogramBins(r, rows, 'nope', 4), []);
  });
  test('chart data labels', () => {
    const d = histogramData(r, [[0], [10]], 'v', 2, 'Count');
    assert.deepEqual(d.categories, ['0–5', '5–10']);
    assert.deepEqual(d.series[0].values, [1, 1]);
  });
});

describe('gauge', () => {
  test('ratio is clamped and safe', () => {
    assert.equal(gaugeRatio(50, 200), 0.25);
    assert.equal(gaugeRatio(500, 200), 1);
    assert.equal(gaugeRatio(-5, 200), 0);
    assert.equal(gaugeRatio(5, 0), 0);
    assert.equal(gaugeRatio(null, 10), 0);
    assert.equal(gaugeRatio(5, undefined), 0);
  });
});

describe('treemap', () => {
  const items = [6, 6, 4, 3, 2, 2, 1].map((value, i) => ({ key: 'k' + i, value }));
  test('areas are proportional and tiles stay inside and do not overlap', () => {
    const W = 600, H = 400;
    const rects = squarify(items, W, H);
    assert.equal(rects.length, items.length);
    const total = items.reduce((a, b) => a + b.value, 0);
    for (const r of rects) {
      assert.ok(r.x >= -1e-6 && r.y >= -1e-6 && r.x + r.w <= W + 1e-6 && r.y + r.h <= H + 1e-6);
      assert.ok(Math.abs(r.w * r.h - (r.item.value / total) * W * H) < 1e-6);
    }
    for (let i = 0; i < rects.length; i++)
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i], b = rects[j];
        const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        assert.ok(ox <= 1e-6 || oy <= 1e-6, `overlap ${i},${j}`);
      }
  });
  test('drops non-positive, handles empty', () => {
    assert.equal(squarify([{ key: 'a', value: 0 }, { key: 'b', value: -3 }], 100, 100).length, 0);
    assert.equal(squarify([{ key: 'a', value: 1 }], 0, 100).length, 0);
    assert.equal(squarify([{ key: 'a', value: 5 }], 100, 50)[0].w, 100);
  });
});
