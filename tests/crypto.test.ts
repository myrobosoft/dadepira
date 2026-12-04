import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { DecryptError, decryptText, encryptText, isEncryptedText, passwordStrength } from '../src/core/crypto';

const IT = 1000; // fast for tests; the real default is 600k
const SAMPLE = JSON.stringify({ format: 'dadepira-project', name: 'پروژه ✓', rows: Array.from({ length: 500 }, (_, i) => [i, 'x'.repeat(20)]) });

describe('crypto', () => {
  test('round trip with unicode password', async () => {
    const enc = await encryptText(SAMPLE, 'گذرواژه-قوی-۱۲۳', IT);
    assert.ok(isEncryptedText(enc));
    assert.ok(!enc.includes('پروژه'));
    assert.equal(await decryptText(enc, 'گذرواژه-قوی-۱۲۳'), SAMPLE);
  });
  test('wrong password is rejected', async () => {
    const enc = await encryptText(SAMPLE, 'right-password', IT);
    await assert.rejects(decryptText(enc, 'wrong-password'), (e: unknown) => e instanceof DecryptError && e.code === 'wrong-password');
  });
  test('same input encrypts differently each time (random salt + iv)', async () => {
    const a = JSON.parse(await encryptText('hi', 'pw-pw-pw-pw', IT));
    const b = JSON.parse(await encryptText('hi', 'pw-pw-pw-pw', IT));
    assert.notEqual(a.kdf.salt, b.kdf.salt);
    assert.notEqual(a.cipher.iv, b.cipher.iv);
    assert.notEqual(a.data, b.data);
  });
  test('tampering with data or header fails', async () => {
    const enc = JSON.parse(await encryptText(SAMPLE, 'pw-pw-pw-pw', IT));
    const flipped = enc.data.slice(0, 20) + (enc.data[20] === 'A' ? 'B' : 'A') + enc.data.slice(21);
    await assert.rejects(decryptText(JSON.stringify({ ...enc, data: flipped }), 'pw-pw-pw-pw'), DecryptError);
    await assert.rejects(decryptText(JSON.stringify({ ...enc, compressed: !enc.compressed }), 'pw-pw-pw-pw'), DecryptError);
    await assert.rejects(decryptText(JSON.stringify({ ...enc, kdf: { ...enc.kdf, iterations: IT + 1 } }), 'pw-pw-pw-pw'), DecryptError);
  });
  test('garbage and unsupported files', async () => {
    await assert.rejects(decryptText('nope', 'x'), (e: unknown) => e instanceof DecryptError && e.code === 'corrupt');
    const enc = JSON.parse(await encryptText('a', 'pw-pw-pw-pw', IT));
    await assert.rejects(decryptText(JSON.stringify({ ...enc, version: 2 }), 'pw-pw-pw-pw'), (e: unknown) => e instanceof DecryptError && e.code === 'unsupported');
    await assert.rejects(decryptText(JSON.stringify({ ...enc, kdf: { ...enc.kdf, iterations: 1e12 } }), 'pw-pw-pw-pw'), (e: unknown) => e instanceof DecryptError && e.code === 'unsupported');
  });
  test('strength', () => {
    assert.equal(passwordStrength(''), 0);
    assert.equal(passwordStrength('abc'), 1);
    assert.equal(passwordStrength('aaaaaaaaaaaa'), 1);
    assert.ok(passwordStrength('correct horse battery staple') >= 4);
  });
});
