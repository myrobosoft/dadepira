import { test } from 'node:test';
import assert from 'node:assert/strict';
import { elementChips, stepElement } from '../src/core/slideStrip';
import type { SlideEl } from '../src/core/types';

const els = [
  { id: 'a', kind: 'text', text: 'Annual report of the company\nsecond line' },
  { id: 'b', kind: 'text', text: '   ' },
  { id: 'c', kind: 'image' },
  { id: 'd', kind: 'image' },
  { id: 'e', kind: 'shape', shape: { text: 'go' } },
] as unknown as SlideEl[];

test('chips: text shows its first words, other elements their kind, repeats are numbered', () => {
  assert.deepEqual(elementChips(els, false).map((c) => c.label), ['Annual report…', 'Text', 'Picture 1', 'Picture 2', 'go']);
  assert.deepEqual(elementChips(els, true).map((c) => c.label).slice(1, 4), ['متن', 'تصویر ۱', 'تصویر ۲']);
  assert.deepEqual(elementChips(els, false).map((c) => c.id), ['a', 'b', 'c', 'd', 'e']);
});

test('previous / next walks through the whole slide and every element, both ways round', () => {
  assert.equal(stepElement(els, null, 1), 'a');
  assert.equal(stepElement(els, 'a', 1), 'b');
  assert.equal(stepElement(els, 'e', 1), null);
  assert.equal(stepElement(els, null, -1), 'e');
  assert.equal(stepElement(els, 'a', -1), null);
  assert.equal(stepElement([], null, 1), null);
});
