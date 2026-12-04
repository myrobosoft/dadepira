import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toneFor } from '../src/core/condFormat';

test('bar / gantt colour rules: first matching tone for a single value', () => {
  const rules = [{ col: '', op: 'ge', v: '100', tone: 'good' }, { col: '', op: 'lt', v: '30', tone: 'bad' }, { col: '', op: 'lt', v: '70', tone: 'warn' }] as never;
  assert.equal(toneFor(rules, undefined, 100), 'good');
  assert.equal(toneFor(rules, undefined, 10), 'bad');
  assert.equal(toneFor(rules, undefined, 50), 'warn');
  assert.equal(toneFor(rules, undefined, 80), null);
});
