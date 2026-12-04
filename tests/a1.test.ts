import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cycleRef } from '../src/core/a1';

test('F4 cycles A1 -> $A$1 -> A$1 -> $A1 -> A1', () => {
  let t = '=SUM(A1:B2)+C3';
  const r1 = cycleRef(t, 7)!; // inside A1
  assert.equal(r1.text, '=SUM($A$1:B2)+C3');
  const r2 = cycleRef(r1.text, r1.caret)!;
  assert.equal(r2.text, '=SUM(A$1:B2)+C3');
  const r3 = cycleRef(r2.text, r2.caret)!;
  assert.equal(r3.text, '=SUM($A1:B2)+C3');
  const r4 = cycleRef(r3.text, r3.caret)!;
  assert.equal(r4.text, '=SUM(A1:B2)+C3');
  t = '=A1+B2';
  assert.equal(cycleRef(t, t.length)!.text, '=A1+$B$2');
});

test('F4 ignores non-formulas and functions with digits', () => {
  assert.equal(cycleRef('A1', 1), null);
  assert.equal(cycleRef('=LOG10(5)', 5), null);
  assert.equal(cycleRef('=1+2', 2), null);
});
