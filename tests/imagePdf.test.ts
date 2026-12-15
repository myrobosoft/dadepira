import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jpegToPdf } from '../src/core/imagePdf';

const text = (u: Uint8Array) => Buffer.from(u).toString('latin1');

test('PDF has header, one page sized in points, the JPEG bytes untouched, and valid xref offsets', () => {
  const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9]);
  const pdf = jpegToPdf(jpeg, 800, 400);
  const s = text(pdf);
  assert.ok(s.startsWith('%PDF-1.4'));
  assert.ok(s.trimEnd().endsWith('%%EOF'));
  assert.ok(s.includes('/MediaBox [0 0 600 300]'));
  assert.ok(s.includes('/Width 800 /Height 400'));
  assert.ok(s.includes(text(jpeg)));
  const start = Number(/startxref\n(\d+)/.exec(s)![1]);
  assert.ok(s.slice(start).startsWith('xref'));
  const rows = [...s.slice(start).matchAll(/(\d{10}) 00000 n /g)].map((m) => Number(m[1]));
  assert.equal(rows.length, 5);
  rows.forEach((off, i) => assert.ok(s.slice(off).startsWith(`${i + 1} 0 obj`), `object ${i + 1}`));
  const m = /\/Length (\d+) >>\nstream\n/.exec(s.slice(rows[4]))!;
  assert.equal(Number(m[1]), jpeg.length);
});

test('very tall pictures are scaled to fit the 14 400 pt page limit', () => {
  const s = text(jpegToPdf(Uint8Array.from([1]), 1000, 40000));
  const box = /\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(s)!;
  assert.ok(Number(box[2]) <= 14400.01);
  assert.ok(Math.abs(Number(box[1]) / Number(box[2]) - 1000 / 40000) < 0.001);
});
