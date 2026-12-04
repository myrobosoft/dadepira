import test from 'node:test';
import assert from 'node:assert/strict';
import { newSheet, setCells, patchFmt, protectViolation } from '../src/core/sheet';

test('protected sheet: locked cells and layout are guarded, unlocked cells stay editable', () => {
  let a = setCells(newSheet('a', 'S'), [{ r: 0, c: 0, raw: '1' }, { r: 0, c: 1, raw: '2' }]);
  a = patchFmt(a, { r1: 0, c1: 1, r2: 0, c2: 1 }, { lock: false });
  a = { ...a, protect: true };
  assert.equal(protectViolation(a, setCells(a, [{ r: 0, c: 0, raw: '9' }])), true, 'locked cell');
  assert.equal(protectViolation(a, setCells(a, [{ r: 0, c: 1, raw: '9' }])), false, 'unlocked cell');
  assert.equal(protectViolation(a, patchFmt(a, { r1: 0, c1: 0, r2: 0, c2: 0 }, { b: true })), true, 'format of locked cell');
  assert.equal(protectViolation(a, patchFmt(a, { r1: 0, c1: 1, r2: 0, c2: 1 }, { b: true })), false, 'format of unlocked cell');
  assert.equal(protectViolation(a, { ...a, merges: [{ r1: 0, c1: 0, r2: 0, c2: 1 }] }), true, 'layout');
  assert.equal(protectViolation(a, { ...a, protect: undefined }), false, 'unprotecting is allowed');
  const open = { ...a, protect: undefined };
  assert.equal(protectViolation(open, setCells(open, [{ r: 0, c: 0, raw: '9' }])), false, 'not protected');
});

test('protection survives Excel export/import', async () => {
  const { workbookToXlsx, xlsxToSheets } = await import('../src/core/xlsx');
  let a = setCells(newSheet('a', 'S'), [{ r: 0, c: 0, raw: '1' }, { r: 0, c: 1, raw: '2' }]);
  a = patchFmt(a, { r1: 0, c1: 1, r2: 0, c2: 1 }, { lock: false });
  a = { ...a, protect: true };
  const bytes = workbookToXlsx([a]);
  const back = await xlsxToSheets(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, () => 'x');
  assert.equal(back[0].protect, true);
  assert.equal(back[0].fmt['0,1']?.lock, false);
  assert.equal(back[0].fmt['0,0']?.lock, undefined);
});
