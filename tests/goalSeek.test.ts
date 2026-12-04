import test from 'node:test';
import assert from 'node:assert/strict';
import { applyCellStyle, goalSeek, newSheet, setCells } from '../src/core/sheet';

test('goal seek solves linear and non-linear problems', () => {
  const sh = setCells(newSheet('a', 'S'), [{ r: 0, c: 0, raw: '3' }, { r: 0, c: 1, raw: '=A1*4+2' }, { r: 1, c: 1, raw: '=A1^2' }]);
  assert.equal(goalSeek([sh], 0, { r: 0, c: 1 }, 50, { r: 0, c: 0 }), 12);
  const v = goalSeek([sh], 0, { r: 1, c: 1 }, 49, { r: 0, c: 0 });
  assert.ok(v !== null && Math.abs(Math.abs(v) - 7) < 1e-6, String(v));
  assert.equal(goalSeek([sh], 0, { r: 1, c: 1 }, -5, { r: 0, c: 0 }), null, 'no real solution');
});
test('cell styles replace earlier look', () => {
  let sh = setCells(newSheet('a', 'S'), [{ r: 0, c: 0, raw: 'x' }]);
  const rc = { r1: 0, c1: 0, r2: 0, c2: 0 };
  sh = applyCellStyle(sh, rc, 'bad');
  assert.equal(sh.fmt['0,0'].bg, '#ffc7ce');
  sh = applyCellStyle(sh, rc, 'title');
  assert.equal(sh.fmt['0,0'].bg, undefined);
  assert.equal(sh.fmt['0,0'].fs, 18);
  sh = applyCellStyle(sh, rc, 'normal');
  assert.equal(sh.fmt['0,0'], undefined);
});
