import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatMask, maskComplete, maskExample } from '../src/core/inputMask';

test('typing digits fills dashes and brackets by itself', () => {
  assert.equal(formatMask('(000) 000-0000', '1'), '(1');
  assert.equal(formatMask('(000) 000-0000', '123'), '(123');
  assert.equal(formatMask('(000) 000-0000', '1234'), '(123) 4');
  assert.equal(formatMask('(000) 000-0000', '1234567890'), '(123) 456-7890');
  assert.equal(formatMask('000-00-0000', '123456789'), '123-45-6789');
});

test('a trailing literal is not forced, so Backspace works', () => {
  assert.equal(formatMask('000-00-0000', '123'), '123');
  assert.equal(formatMask('000-00-0000', '123-'), '123');
  assert.equal(formatMask('000-00-0000', '123-4'), '123-4');
});

test('formatting its own output changes nothing; typed literals are accepted', () => {
  for (const [m, t] of [['(000) 000-0000', '(123) 456-7890'], ['000-00-0000', '123-45-6789'], ['LL-0000', 'ab-1234'], ['00/00/0000', '12/05/2026']] as const) {
    assert.equal(formatMask(m, t), t, `${m} / ${t}`);
    assert.equal(formatMask(m, formatMask(m, t)), t);
  }
});

test('wrong characters are dropped, extra ones are cut, Persian digits become Latin', () => {
  assert.equal(formatMask('000-00-0000', '12a3b45'), '123-45');
  assert.equal(formatMask('000-00', '123456789'), '123-45');
  assert.equal(formatMask('000-0000', '۱۲۳۴۵۶۷'), '123-4567');
  assert.equal(formatMask('LL-0000', 'ab34'), 'ab-34');
  assert.equal(formatMask('\\0 00', '12'), '0 12', 'backslash makes a literal');
});

test('complete means every required place filled; optional places may be left out', () => {
  assert.ok(maskComplete('000-00-0000', '123-45-6789'));
  assert.ok(!maskComplete('000-00-0000', '123-45-678'));
  assert.ok(!maskComplete('000-00-0000', '123456789'), 'must be in the masked form');
  assert.ok(maskComplete('000-999', '123-45'));
  assert.ok(maskComplete('000-999', '123'));
  assert.ok(!maskComplete('LL-0000', 'a1-1234'));
  assert.ok(!maskComplete('00', '123'), 'too long');
});

test('example shows the shape', () => {
  assert.equal(maskExample('(000) 000-0000'), '(123) 456-7890');
  assert.equal(maskExample('LL-0000'), 'AA-1234');
});
