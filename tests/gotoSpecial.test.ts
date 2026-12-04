import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Workbook, newSheet, setCells } from '../src/core/sheet';
import { findSpecial, pointsToRects } from '../src/core/gotoSpecial';

const mk = () => {
  let sh = newSheet('s1', 'S');
  sh = setCells(sh, [{ r: 0, c: 0, raw: '1' }, { r: 0, c: 1, raw: 'x' }, { r: 0, c: 2, raw: '=A1+1' }, { r: 1, c: 0, raw: '=1/0' }, { r: 1, c: 2, raw: '5' }]);
  sh = { ...sh, notes: { '1,1': 'hi' } };
  return new Workbook([sh]);
};
const all = { r1: 0, c1: 0, r2: 5, c2: 5 };

test('special kinds', () => {
  const wb = mk();
  assert.equal(findSpecial(wb, 0, 'formulas', all).length, 2);
  assert.deepEqual(findSpecial(wb, 0, 'errors', all), [{ r: 1, c: 0 }]);
  assert.equal(findSpecial(wb, 0, 'constants', all).length, 3);
  assert.equal(findSpecial(wb, 0, 'text', all).length, 1);
  assert.equal(findSpecial(wb, 0, 'numbers', all).length, 3);
  assert.deepEqual(findSpecial(wb, 0, 'notes', all), [{ r: 1, c: 1 }]);
  assert.deepEqual(findSpecial(wb, 0, 'lastCell', all), [{ r: 1, c: 2 }]);
  assert.deepEqual(findSpecial(wb, 0, 'blanks', { r1: 0, c1: 0, r2: 1, c2: 2 }), [{ r: 1, c: 1 }]);
});

test('runs merge into rects', () => {
  assert.deepEqual(pointsToRects([{ r: 0, c: 0 }, { r: 0, c: 1 }, { r: 1, c: 0 }]), [{ r1: 0, c1: 0, r2: 0, c2: 1 }, { r1: 1, c1: 0, r2: 1, c2: 0 }]);
});
