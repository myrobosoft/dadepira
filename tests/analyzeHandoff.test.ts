import { test } from 'node:test';
import assert from 'node:assert/strict';
import { queueHandoff, tableToTsv, takeHandoff } from '../src/core/analyzeHandoff';

test('tableToTsv flattens tabs/newlines and nulls', () => {
  assert.equal(tableToTsv(['a', 'b'], [[1, null], ['x\ty', 'p\nq']]), 'a\tb\n1\t\nx y\tp q');
});
test('handoff is taken once', () => {
  queueHandoff('a\n1');
  assert.equal(takeHandoff(), 'a\n1');
  assert.equal(takeHandoff(), null);
});
