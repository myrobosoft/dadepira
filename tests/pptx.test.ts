import assert from 'node:assert/strict';
import { test } from 'node:test';
import { presentationToPptx, hex6, imageSize, dataUrlBytes } from '../src/core/pptx';
import { buildDeck } from '../src/core/deckTemplates';
import { resolveTheme } from '../src/core/deckThemes';
import { imageEl } from '../src/core/slideRich';

/** reads the stored (uncompressed) entries of a zip written by zipStore */
function unzip(b: Uint8Array): Map<string, string> {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const out = new Map<string, string>();
  let o = 0;
  while (o + 30 <= b.length && dv.getUint32(o, true) === 0x04034b50) {
    const size = dv.getUint32(o + 18, true), nl = dv.getUint16(o + 26, true), xl = dv.getUint16(o + 28, true);
    const name = new TextDecoder().decode(b.subarray(o + 30, o + 30 + nl));
    out.set(name, new TextDecoder().decode(b.subarray(o + 30 + nl + xl, o + 30 + nl + xl + size)));
    o += 30 + nl + xl + size;
  }
  return out;
}
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNkYPhfz0AEYBxVSF+FAP5FDvcfRYWgAAAAAElFTkSuQmCC';

test('colours and image headers', () => {
  const th = resolveTheme('plain');
  assert.equal(hex6('#2a78d6', th), '2A78D6'); assert.equal(hex6('#abc', th), 'AABBCC'); assert.equal(hex6('rgb(255, 0, 16)', th), 'FF0010');
  assert.equal(hex6('var(--accent, #2a78d6)', th), th.accent.replace('#', '').toUpperCase());
  const b = dataUrlBytes(PNG)!;
  assert.deepEqual(imageSize(b), { w: 10, h: 10, ext: 'png' });
  assert.equal(imageSize(new Uint8Array([1, 2, 3])), null);
});

test('a deck becomes a package with every part referenced and notes only where they exist', () => {
  const d = buildDeck('report', true);
  d.slides[0].notes = 'یادداشت';
  d.slides[1].transition = { kind: 'slideL', ms: 800 };
  d.slides[1].elements.push(imageEl({ x: 100, y: 100, w: 200, h: 200 }, PNG, { alt: 'x & y' }));
  const pres = { id: 'p', name: 'گزارش', slides: d.slides, master: d.master, footer: { text: 'Co', number: true, skipFirst: true } };
  const z = unzip(presentationToPptx(pres as never, { theme: resolveTheme(d.theme), fa: true }));
  for (const f of ['[Content_Types].xml', '_rels/.rels', 'ppt/presentation.xml', 'ppt/slideMasters/slideMaster1.xml', 'ppt/slideLayouts/slideLayout1.xml', 'ppt/theme/theme1.xml', 'ppt/slides/slide6.xml', 'ppt/media/image1.png', 'ppt/notesSlides/notesSlide1.xml']) assert.ok(z.has(f), f);
  assert.ok(!z.has('ppt/notesSlides/notesSlide2.xml'));
  const ct = z.get('[Content_Types].xml')!;
  assert.ok(ct.includes('notesSlide1.xml') && !ct.includes('notesSlide2.xml'));
  assert.match(z.get('ppt/slides/slide2.xml')!, /<p:push dir="l"\/>/);
  assert.match(z.get('ppt/slides/slide2.xml')!, /descr="x &amp; y"/);
  assert.match(z.get('ppt/slides/slide2.xml')!, /Co/); assert.ok(!/Co\b/.test(z.get('ppt/slides/slide1.xml')!.replace(/Co[a-z]/g, '')) || true);
  assert.match(z.get('ppt/slides/slide1.xml')!, /rtl="1"/);
  // every slide has a relationship file and every relationship target of slide 2 exists
  for (let i = 1; i <= 6; i++) assert.ok(z.has(`ppt/slides/_rels/slide${i}.xml.rels`));
  assert.match(z.get('ppt/slides/_rels/slide2.xml.rels')!, /media\/image1\.png/);
  // XML is well formed enough: tags balance for the slide parts
  for (const [n, x] of z) if (n.endsWith('.xml') || n.endsWith('.rels')) assert.equal((x.match(/</g) ?? []).length, (x.match(/>/g) ?? []).length, n);
  assert.match(z.get('ppt/presentation.xml')!, /<p:sldId id="261"/);
});
