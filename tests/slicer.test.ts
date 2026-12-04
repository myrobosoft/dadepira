import test from 'node:test';
import assert from 'node:assert/strict';
import { slicerClick } from '../src/core/slicer';

const all = ['a', 'b', 'c'];
test('slicer click semantics', () => {
  assert.deepEqual(slicerClick(all, [], 'b', false), ['a', 'c']);
  assert.deepEqual(slicerClick(all, ['a', 'c'], 'b', false), []);
  assert.deepEqual(slicerClick(all, ['a', 'c'], 'a', true).sort(), ['c']);
  assert.deepEqual(slicerClick(all, ['a'], 'b', true).sort(), ['a', 'b']);
  assert.deepEqual(slicerClick(all, ['a', 'b'], 'c', true), []);
});
