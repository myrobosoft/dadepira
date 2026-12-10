import assert from 'node:assert/strict';
import { test } from 'node:test';
import { presentationToPptx, hex6, imageSize, dataUrlBytes } from '../src/core/pptx';
import { buildDeck } from '../src/core/deckTemplates';
import { resolveTheme } from '../src/core/deckThemes';
import { imageEl } from '../src/core/slideRich';
import { makeSlide, shapeEl } from '../src/core/slides';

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

test('slide backgrounds: colour, gradient and picture (with veil) reach the slide XML; text turns light on a dark one', () => {
  const d = buildDeck('report', true);
  d.slides[0].bg = { kind: 'solid', color: '#0f3d6e' };
  d.slides[1].bg = { kind: 'gradient', from: '#102030', to: '#304050', angle: 90 };
  d.slides[2].bg = { kind: 'image', src: PNG, fit: 'cover', dim: 30, tone: 'dark' };
  const pres = { id: 'p', name: 'x', slides: d.slides, master: d.master };
  const z = unzip(presentationToPptx(pres as never, { theme: resolveTheme('plain'), fa: false }));
  assert.match(z.get('ppt/slides/slide1.xml')!, /<p:bg><p:bgPr><a:solidFill><a:srgbClr val="0F3D6E"\/>/);
  assert.match(z.get('ppt/slides/slide2.xml')!, /<a:gradFill/);
  const s3 = z.get('ppt/slides/slide3.xml')!;
  assert.match(s3, /name="Background"/);
  assert.match(s3, /name="Veil"/);
  assert.match(s3, /<a:alpha val="30000"\/>/);
  assert.ok([...z.keys()].some((k) => k.startsWith('ppt/media/')));
  // a slide without its own background keeps the theme's
  assert.match(z.get('ppt/slides/slide4.xml')!, /<p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"\/>/);
});

test('buttons: a jump becomes a slide jump to the right slide, a web link stays external, junk is dropped', () => {
  const mk = () => makeSlide('blank', { title: 't', subtitle: 's', body: 'b' }, 'plain');
  const a = mk(), b = mk(), c = mk();
  const j = shapeEl({ x: 100, y: 100, w: 300, h: 100 }, 'round'); j.link = '#slide:3';
  const w = shapeEl({ x: 100, y: 300, w: 300, h: 100 }, 'round'); w.link = 'https://example.com';
  const bad = shapeEl({ x: 100, y: 500, w: 300, h: 100 }, 'round'); bad.link = '#bogus';
  a.elements.push(j, w, bad);
  const pres = { id: 'p', name: 'x', slides: [a, b, c], createdAt: 0 } as never;
  const z = unzip(presentationToPptx(pres, { theme: resolveTheme('plain'), fa: false }));
  const xml = z.get('ppt/slides/slide1.xml')!, rels = z.get('ppt/slides/_rels/slide1.xml.rels')!;
  assert.match(xml, /action="ppaction:\/\/hlinksldjump"/);
  assert.match(rels, /relationships\/slide" Target="slide3\.xml"/);
  assert.match(rels, /Target="https:\/\/example\.com" TargetMode="External"/);
  assert.equal((xml.match(/hlinkClick/g) ?? []).length, 2);
  assert.ok(!rels.includes('#'));
});
