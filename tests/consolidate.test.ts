import test from 'node:test';
import assert from 'node:assert/strict';
import { consolidate } from '../src/core/consolidate';

const a = [['', 'Q1', 'Q2'], ['x', '1', '2'], ['y', '3', '4']];
const b = [['', 'Q1', 'Q3'], ['y', '10', '20'], ['z', '5', '6']];
test('by position', () => {
  assert.deepEqual(consolidate([a, a], 'SUM', false), [['', 'Q1', 'Q2'], ['x', '2', '4'], ['y', '6', '8']]);
});
test('by labels', () => {
  assert.deepEqual(consolidate([a, b], 'SUM', true), [['', 'Q1', 'Q2', 'Q3'], ['x', '1', '2', ''], ['y', '13', '4', '20'], ['z', '5', '', '6']]);
  assert.equal(consolidate([a, b], 'AVERAGE', true)[2][1], '6.5');
});
