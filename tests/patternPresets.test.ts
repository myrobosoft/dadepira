import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PATTERN_PRESETS, patternOf, presetOf } from '../src/core/tableDesign';

const GOOD: Record<string, string[]> = {
  email: ['name@example.com', 'a.b+c@mail.co.ir'], 'mobile-ir': ['09121234567'], 'national-id': ['0012345678'], 'postal-ir': ['1234567890'],
  phone: ['+98 21 1234 5678', '021-12345678', '09121234567'], url: ['https://example.com', 'http://a.b/c?d=1'], ipv4: ['192.168.1.10', '0.0.0.0', '255.255.255.255'],
  digits: ['0', '12345'], letters: ['Ali Reza', 'علی رضا'],
};
const BAD: Record<string, string[]> = {
  email: ['name@', 'a b@c.com', 'x@y'], 'mobile-ir': ['9121234567', '0912123456', '091212345678'], 'national-id': ['123456789', '12345678901', '00123456ab'], 'postal-ir': ['12345'],
  phone: ['abc', '1'], url: ['example.com', 'ftp://x.y'], ipv4: ['256.1.1.1', '1.2.3', '1.2.3.4.5'], digits: ['12a', ''], letters: ['Ali1', ''],
};

test('every ready-made format is a valid expression that accepts its examples and refuses typical mistakes', () => {
  for (const p of PATTERN_PRESETS) {
    const re = patternOf(p.pattern);
    if (!re) throw new Error(`${p.id}: not a valid expression`);
    assert.ok(re.test(p.example), `${p.id} accepts its own example`);
    for (const g of GOOD[p.id] ?? []) assert.ok(re.test(g), `${p.id}: ${g}`);
    for (const b of BAD[p.id] ?? []) assert.ok(!re.test(b), `${p.id} refuses ${b}`);
  }
  assert.equal(presetOf(PATTERN_PRESETS[0].pattern)?.id, 'email');
  assert.equal(presetOf('nope'), undefined);
});
