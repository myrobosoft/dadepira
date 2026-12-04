import test from 'node:test';
import assert from 'node:assert/strict';
import { keyOf } from '../src/core/keys';

test('keyOf follows the physical key, not the layout', () => {
  assert.equal(keyOf({ key: 'ز', code: 'KeyZ' }), 'z');
  assert.equal(keyOf({ key: 'Z', code: 'KeyZ' }), 'z');
  assert.equal(keyOf({ key: 'ک', code: 'Semicolon' }), ';');
  assert.equal(keyOf({ key: '۵', code: 'Digit5' }), '5');
  assert.equal(keyOf({ key: 'PageDown', code: 'PageDown' }), 'PageDown');
  assert.equal(keyOf({ key: 'x' }), 'x');
});
