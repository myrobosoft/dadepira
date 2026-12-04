import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pdfImages } from '../src/core/pdfImages';
import { deflateSync } from 'node:zlib';

const pdfFile = '/tmp/omr/two.pdf';
test('pdf: JPEG pages are cut out of a scanner-style PDF', { skip: !fs.existsSync(pdfFile) }, async () => {
  const imgs = await pdfImages(new Uint8Array(fs.readFileSync(pdfFile)));
  assert.equal(imgs.length, 2);
  for (const i of imgs) { assert.equal(i.kind, 'jpeg'); if (i.kind === 'jpeg') { assert.equal(i.bytes[0], 0xff); assert.equal(i.bytes[1], 0xd8); } }
});

test('pdf: Flate RGB picture is rebuilt as pixels, predictors included', async () => {
  const w = 4, h = 3;
  const px = new Uint8Array(w * h * 3).map((_, i) => (i * 7) & 255);
  const raw = Buffer.from(px);
  const mk = (data: Buffer, extra: string) => Buffer.concat([Buffer.from(`%PDF-1.4\n1 0 obj\n<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode ${extra} /Length ${data.length} >>\nstream\n`, 'latin1'), data, Buffer.from('\nendstream\nendobj\n%%EOF', 'latin1')]);
  const a = await pdfImages(new Uint8Array(mk(deflateSync(raw), '')));
  assert.equal(a.length, 1); assert.equal(a[0].kind, 'raw');
  if (a[0].kind === 'raw') { assert.equal(a[0].rgba[0], px[0]); assert.equal(a[0].rgba[4 * 5 + 1], px[5 * 3 + 1]); }
  // PNG "Up" predictor on every row
  const stride = w * 3, filt = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) { filt[y * (stride + 1)] = 2; for (let x = 0; x < stride; x++) filt[y * (stride + 1) + 1 + x] = (px[y * stride + x] - (y ? px[(y - 1) * stride + x] : 0)) & 255; }
  const b = await pdfImages(new Uint8Array(mk(deflateSync(filt), `/DecodeParms << /Predictor 15 /Columns ${w} /Colors 3 >>`)));
  assert.equal(b.length, 1);
  if (b[0].kind === 'raw') for (let i = 0; i < w * h; i++) assert.equal(b[0].rgba[i * 4 + 2], px[i * 3 + 2]);
});

test('pdf: nothing usable → empty list, not an error', async () => {
  assert.deepEqual(await pdfImages(new TextEncoder().encode('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF')), []);
});
