import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Workbook, distinctColors, isFilteredOut, newSheet, sortRange } from '../src/core/sheet';
import type { Sheet } from '../src/core/sheet';

/** Column A: names a..f; B: numbers. Fill: a red, b none, c green, d red, e none, f green. Font: c blue, others none. */
function make(): Sheet {
  let sh = newSheet('s', 'S');
  sh.data = [['name', 'n'], ['a', '1'], ['b', '2'], ['c', '3'], ['d', '4'], ['e', '5'], ['f', '6']];
  const bg: Record<number, string> = { 1: '#FF0000', 3: '#00ff00', 4: '#ff0000', 6: '#00FF00' };
  const fmt: Sheet['fmt'] = {};
  for (const [r, c] of Object.entries(bg)) fmt[`${r},0`] = { bg: c };
  fmt['3,0'] = { ...fmt['3,0'], fg: '#0000ff' };
  sh = { ...sh, fmt };
  return sh;
}
const col = (sh: Sheet, c = 0) => sh.data.slice(1).map((r) => r[c]).join('');
const rect = { r1: 0, c1: 0, r2: 6, c2: 1 };

test('sort by fill colour: that colour first, the rest keep their order, formats travel with the rows', () => {
  const sh = make();
  const wb = new Workbook([sh]);
  const out = sortRange(sh, wb, 0, rect, [{ col: 0, asc: true, by: 'bg', color: '#ff0000', onTop: true }], true);
  assert.equal(col(out), 'adbcef');
  assert.equal(out.fmt['1,0']?.bg, '#FF0000');
  assert.equal(out.fmt['3,0']?.bg, undefined, 'row 3 now holds b, which has no fill');
  assert.equal(col(out, 1), '142356', 'the other columns move with their rows');
});

test('sort by colour at the bottom, then by value as the second key', () => {
  const sh = make();
  const wb = new Workbook([sh]);
  const out = sortRange(sh, wb, 0, rect, [{ col: 0, asc: true, by: 'bg', color: '#00FF00', onTop: false }, { col: 1, asc: false }], true);
  assert.equal(col(out), 'edbafc');
});

test('sort by font colour and "no colour"', () => {
  const sh = make();
  const wb = new Workbook([sh]);
  assert.equal(col(sortRange(sh, wb, 0, rect, [{ col: 0, asc: true, by: 'fg', color: '#0000FF' }], true)), 'cabdef');
  assert.equal(col(sortRange(sh, wb, 0, rect, [{ col: 0, asc: true, by: 'bg', color: '' }], true)), 'beacdf');
});

test('distinct colours: counted, most used first, "no colour" last', () => {
  const sh = make();
  assert.deepEqual(distinctColors(sh, 0, 'bg', 1, 6), [{ color: '#ff0000', count: 2 }, { color: '#00ff00', count: 2 }, { color: '', count: 2 }]);
});

test('filter by colour hides the rows of other colours', () => {
  const sh = { ...make(), filter: { row: 0, c1: 0, c2: 1, hidden: {}, colors: { 0: { by: 'bg' as const, color: '#FF0000' } } } };
  const wb = new Workbook([sh]);
  const shown = [1, 2, 3, 4, 5, 6].filter((r) => !isFilteredOut(sh, wb, 0, r));
  assert.deepEqual(shown, [1, 4]);
});
