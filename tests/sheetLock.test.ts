import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newSheet, protectViolation, setCells } from '../src/core/sheet';
import { hashPass, lockSheet, unlockSheet } from '../src/core/sheetLock';

test('write-once cells: fill once while empty, then locked; others stay locked', () => {
  let sh = newSheet('s', 'A');
  sh = lockSheet(setCells(sh, [{ r: 0, c: 0, raw: 'head' }]), { writeOnce: [{ r1: 1, c1: 0, r2: 5, c2: 0 }] });
  const fill = setCells(sh, [{ r: 1, c: 0, raw: 'x' }]);
  assert.equal(protectViolation(sh, fill), false);
  const change = setCells(fill, [{ r: 1, c: 0, raw: 'y' }]);
  assert.equal(protectViolation(fill, change), true);
  const clear = setCells(fill, [{ r: 1, c: 0, raw: '' }]);
  assert.equal(protectViolation(fill, clear), true);
  assert.equal(protectViolation(sh, setCells(sh, [{ r: 0, c: 0, raw: 'zz' }])), true);
  assert.equal(protectViolation(sh, setCells(sh, [{ r: 1, c: 1, raw: 'q' }])), true);
  assert.equal(protectViolation(sh, setCells(sh, [{ r: 6, c: 0, raw: 'q' }])), true);
  // two empty cells at once are fine, a mix with a filled one is not
  assert.equal(protectViolation(sh, setCells(sh, [{ r: 2, c: 0, raw: '1' }, { r: 3, c: 0, raw: '2' }])), false);
  assert.equal(protectViolation(fill, setCells(fill, [{ r: 1, c: 0, raw: 'k' }, { r: 2, c: 0, raw: '2' }])), true);
});

test('password: wrong rejects, right unlocks and clears the extras; protection settings cannot be edited while protected', () => {
  const sh = lockSheet(newSheet('s', 'A'), { password: 'secret', writeOnce: [{ r1: 0, c1: 0, r2: 1, c2: 1 }] });
  assert.ok(sh.protectPass && sh.protectPass !== 'secret' && sh.protectPass === hashPass('secret'));
  assert.equal(unlockSheet(sh, 'nope'), null);
  assert.equal(unlockSheet(sh, ''), null);
  const open = unlockSheet(sh, 'secret')!;
  assert.equal(open.protect, undefined);
  assert.equal(open.protectPass, undefined);
  assert.equal(open.writeOnce, undefined);
  assert.equal(protectViolation(sh, { ...sh, writeOnce: [] }), true);
  assert.equal(protectViolation(sh, { ...sh, protectPass: undefined }), true);
  assert.notEqual(hashPass('a'), hashPass('b'));
  assert.equal(unlockSheet(lockSheet(newSheet('s', 'A')), '')?.protect, undefined);
});
