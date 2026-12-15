import { test } from 'node:test';
import assert from 'node:assert/strict';
import { takeaway } from '../src/core/takeaway';

const num = (n: number) => String(n);
const cat = (cs: string[], vs: (number | null)[], name = 'sales') => ({ categories: cs, series: [{ name, values: vs }] });

test('bars: highest and lowest with share of the total', () => {
  const s = takeaway(cat(['Tehran', 'Qom', 'Yazd'], [400, 100, 500]), 'bar', 'sum', 'en', num);
  assert.equal(s, 'Highest: Yazd (500 — 50% of the total). Lowest: Qom (100 — 10% of the total)');
});

test('no share for averages or negative values; two categories show no share for the lowest', () => {
  assert.equal(takeaway(cat(['a', 'b', 'c'], [1, 2, 3]), 'column', 'avg', 'en', num), 'Highest: c (3). Lowest: a (1)');
  assert.equal(takeaway(cat(['a', 'b', 'c'], [-1, 2, 3]), 'column', 'sum', 'en', num), 'Highest: c (3). Lowest: a (-1)');
  assert.equal(takeaway(cat(['a', 'b'], [30, 10]), 'pie', 'sum', 'en', num), 'Highest: a (30 — 75% of the total). Lowest: b (10)');
});

test('persian wording', () => {
  assert.equal(takeaway(cat(['تهران', 'قم'], [30, 10]), 'column', 'sum', 'fa', num), 'بیشترین: تهران (30 — 75% از کل)؛ کمترین: قم (10)');
});

test('lines: change from first to last point and the peak in between', () => {
  assert.equal(takeaway(cat(['Jan', 'Feb', 'Mar'], [100, 180, 150]), 'line', 'sum', 'en', num), 'From Jan to Mar it rose 50%. Peak: Feb (180)');
  assert.equal(takeaway(cat(['Jan', 'Feb'], [200, 150]), 'area', 'sum', 'en', num), 'From Jan to Feb it fell 25%');
  assert.equal(takeaway(cat(['Jan', 'Feb'], [0, 5]), 'line', 'sum', 'en', num), 'From Jan to Feb it rose 5');
  assert.equal(takeaway(cat(['Jan', 'Feb'], [5, 5]), 'line', 'sum', 'en', num), 'From Jan to Feb it stayed flat');
});

test('nothing to say: one point, no data, other chart kinds, all equal', () => {
  assert.equal(takeaway(cat(['a'], [1]), 'bar', 'sum', 'en', num), null);
  assert.equal(takeaway(cat(['a', 'b'], [null, null]), 'bar', 'sum', 'en', num), null);
  assert.equal(takeaway(cat(['a', 'b'], [1, 2]), 'radar', 'sum', 'en', num), null);
  assert.equal(takeaway({ categories: [], series: [] }, 'bar', 'sum', 'en', num), null);
  assert.equal(takeaway(cat(['a', 'b'], [2, 2]), 'bar', 'sum', 'en', num), 'All values are equal (2)');
});

test('several series: the first one is described and named', () => {
  const d = { categories: ['a', 'b'], series: [{ name: 'sales', values: [3, 1] }, { name: 'cost', values: [9, 9] }] };
  assert.equal(takeaway(d, 'column', 'sum', 'en', num), 'sales: Highest: a (3 — 75% of the total). Lowest: b (1)');
});
