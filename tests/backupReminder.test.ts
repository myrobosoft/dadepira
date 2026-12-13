import test from 'node:test';
import assert from 'node:assert/strict';
import { backupDue, daysSince, emptyBackup } from '../src/core/backupReminder';

const D = 86_400_000;
const T0 = 1_700_000_000_000;

test('never reminds when off, clean, or empty', () => {
  const st = { ...emptyBackup(), lastSaved: T0 };
  assert.equal(backupDue(st, 0, true, true, T0 + 99 * D), false);
  assert.equal(backupDue(st, 7, false, true, T0 + 99 * D), false);
  assert.equal(backupDue(st, 7, true, false, T0 + 99 * D), false);
});
test('due only after the chosen number of days since the last saved file', () => {
  const st = { ...emptyBackup(), lastSaved: T0 };
  assert.equal(backupDue(st, 7, true, true, T0 + 6 * D), false);
  assert.equal(backupDue(st, 7, true, true, T0 + 7 * D), true);
  assert.equal(backupDue(st, 1, true, true, T0 + D), true);
});
test('without any saved file the clock starts at the first change', () => {
  assert.equal(backupDue(emptyBackup(), 3, true, true, T0), false);
  const st = { ...emptyBackup(), firstDirty: T0 };
  assert.equal(backupDue(st, 3, true, true, T0 + 2 * D), false);
  assert.equal(backupDue(st, 3, true, true, T0 + 3 * D), true);
});
test('snooze hides the reminder until it ends', () => {
  const st = { lastSaved: T0, firstDirty: null, snoozeUntil: T0 + 10 * D };
  assert.equal(backupDue(st, 7, true, true, T0 + 9 * D), false);
  assert.equal(backupDue(st, 7, true, true, T0 + 10 * D), true);
});
test('daysSince', () => {
  assert.equal(daysSince(emptyBackup(), T0), null);
  assert.equal(daysSince({ ...emptyBackup(), lastSaved: T0 }, T0 + 3.5 * D), 3);
});
