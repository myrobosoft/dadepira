import test from 'node:test';
import assert from 'node:assert/strict';
import { isDeckLink, slideJump, webLink } from '../src/core/slideLink';

test('deck links jump and clamp', () => {
  assert.equal(slideJump('#next', 2, 5), 3);
  assert.equal(slideJump('#next', 4, 5), 4);
  assert.equal(slideJump('#prev', 0, 5), 0);
  assert.equal(slideJump('#first', 3, 5), 0);
  assert.equal(slideJump('#last', 1, 5), 4);
  assert.equal(slideJump('#slide:3', 0, 5), 2);
  assert.equal(slideJump('#slide:99', 0, 5), 4);
  assert.equal(slideJump('#slide:0', 2, 5), 0);
});
test('web links and junk are not jumps', () => {
  assert.equal(slideJump('https://example.com', 0, 3), null);
  assert.equal(slideJump('#bogus', 0, 3), null);
  assert.equal(slideJump('javascript:alert(1)', 0, 3), null);
  assert.equal(slideJump(undefined, 0, 3), null);
  assert.equal(webLink('#next'), '');
  assert.equal(webLink('https://a.b'), 'https://a.b');
  assert.equal(webLink('javascript:alert(1)'), '');
  assert.ok(isDeckLink('#slide:2'));
});
