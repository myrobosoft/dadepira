import test from 'node:test';
import assert from 'node:assert/strict';
import { autoFill, getRaw, newSheet, setCells } from '../src/core/sheet';

const mk = (vals: string[]) => setCells(newSheet('s', 'S'), vals.map((raw, r) => ({ r, c: 0, raw })));
test('autofill continues weekday / month lists, Persian too', () => {
  for (const [seed, want] of [['Mon', 'Tue'], ['Sunday', 'Monday'], ['Dec', 'Jan'], ['شنبه', 'یکشنبه'], ['اسفند', 'فروردین']] as const) {
    const sh = autoFill(mk([seed]), { r1: 0, c1: 0, r2: 0, c2: 0 }, { r1: 1, c1: 0, r2: 1, c2: 0 });
    assert.equal(getRaw(sh, 1, 0), want, seed);
  }
});
test('Ctrl (copy) repeats instead of continuing', () => {
  const sh = autoFill(mk(['1', '2']), { r1: 0, c1: 0, r2: 1, c2: 0 }, { r1: 2, c1: 0, r2: 3, c2: 0 }, true);
  assert.deepEqual([getRaw(sh, 2, 0), getRaw(sh, 3, 0)], ['1', '2']);
  const sr = autoFill(mk(['Mon']), { r1: 0, c1: 0, r2: 0, c2: 0 }, { r1: 1, c1: 0, r2: 1, c2: 0 }, true);
  assert.equal(getRaw(sr, 1, 0), 'Mon');
});
