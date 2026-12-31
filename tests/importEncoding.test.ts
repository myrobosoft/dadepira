import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeBytes, decodeWith, ENCODINGS, looksBinary } from '../src/core/importers';

const buf = (b: Buffer): ArrayBuffer => new Uint8Array(b).buffer;
const CSV = 'نام,شهر,سن\r\nعلی,تهران,30\r\nسارا,شیراز,25\r\n';

test('UTF-16 without a byte-order mark is read, little and big endian', () => {
  const le = buf(Buffer.from(CSV, 'utf16le'));
  const be = buf(Buffer.from(CSV, 'utf16le').swap16());
  for (const b of [le, be]) {
    assert.equal(looksBinary(b), false);
    assert.equal(decodeBytes(b), CSV);
  }
});

test('real binary files are still refused', () => {
  const zip = buf(Buffer.from([0x50, 0x4b, 3, 4, 20, 0, 0, 0, 8, 0, 0, 0, 33, 0, 1, 2, 3, 4, 0, 0]));
  const ints = buf(Buffer.from(new Uint16Array([1, 2, 3, 4, 5, 6, 7, 8]).buffer));
  assert.equal(looksBinary(zip), true);
  assert.equal(looksBinary(ints), true);
});

test('a chosen encoding overrides the automatic one', () => {
  const latin = buf(Buffer.from('name\nSeñor Ärger\n', 'latin1'));
  assert.notEqual(decodeWith(latin, 'auto'), 'name\nSeñor Ärger\n'); // read as Persian/Arabic by default
  assert.equal(decodeWith(latin, 'windows-1252'), 'name\nSeñor Ärger\n');
  assert.equal(decodeWith(buf(Buffer.from('﻿a,b', 'utf8')), 'utf-8'), 'a,b');
  for (const e of ENCODINGS) assert.equal(typeof decodeWith(latin, e.value), 'string', e.value);
});
