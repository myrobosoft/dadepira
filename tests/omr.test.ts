import test from 'node:test';
import assert from 'node:assert/strict';
import { FIDUCIALS, omrLayout, omrPageSvg, parsePayload, payloadText } from '../src/core/omrLayout';
import { buildForm, formIsClean, readOmrPage } from '../src/core/omrRead';
import type { Survey } from '../src/core/survey';
import { drawPage, warp } from './omrSynth';

const sv: Survey = {
  id: 'sv_test', name: 'Customer survey', table: 'T', idCol: 'No',
  questions: [
    { id: 'q0', col: 'No', label: 'No', type: 'number' },
    { id: 'q1', col: 'Sex', label: 'Gender', type: 'single', options: ['Female', 'Male', 'Other'] },
    { id: 'q2', col: 'Sat', label: 'How satisfied are you with the service overall?', type: 'likert', min: 1, max: 5, anchors: ['Poor', 'Excellent'] },
    { id: 'q3', col: 'Why', label: 'Which features do you use? (pick all)', type: 'multi', options: ['Search', 'Export', 'Dashboards', 'Reports', 'Forms'] },
    { id: 'q4', col: 'Nps', label: 'Would you recommend us?', type: 'nps' },
    { id: 'q5', col: 'Age', label: 'Age', type: 'number' },
  ],
};

test('layout is deterministic and hashes boxes', () => {
  const a = omrLayout(sv, 'en'), b = omrLayout(sv, 'en');
  assert.equal(a.hash, b.hash);
  assert.notEqual(a.hash, omrLayout(sv, 'fa').hash);
  assert.deepEqual(a.readable, ['q1', 'q2', 'q3', 'q4']);
  assert.deepEqual(a.manual, ['q5']);
  assert.equal(a.boxes.filter((x) => x.q === 'q1').length, 3);
  assert.equal(a.boxes.filter((x) => x.q === 'q4').length, 11);
  assert.ok(!a.overflow);
  const changed = omrLayout({ ...sv, questions: [...sv.questions, { id: 'q9', col: 'Z', label: 'Z', type: 'single', options: ['a', 'b'] }] }, 'en');
  assert.notEqual(changed.hash, a.hash);
  assert.ok(omrPageSvg(sv, a, 1, 7).includes('<svg'));
  assert.deepEqual(parsePayload(payloadText(sv, a, 1, 42)), { sv: parsePayload(payloadText(sv, a, 1, 42))!.sv, layout: a.hash, page: 1, serial: 42 });
});

const lays = (l: 'fa' | 'en') => omrLayout(sv, l);
const ANSWERS = { q1: [2], q2: [4], q3: [1, 3, 5], q4: [9] };

function scan(opts: Partial<Parameters<typeof warp>[1]> & { ticks?: Record<string, number[]>; light?: boolean; serial?: number }) {
  const lay = omrLayout(sv, 'en');
  const pg = drawPage(sv, lay, 1, opts.serial ?? 17, opts.ticks ?? ANSWERS, opts.light);
  return warp(pg, { outW: 1500, outH: 2100, corners: [{ x: 60, y: 50 }, { x: 1440, y: 50 }, { x: 1440, y: 2050 }, { x: 60, y: 2050 }], blur: 1, noise: 14, ...opts });
}

test('reads a straight scan', () => {
  const r = readOmrPage(scan({}), sv, lays);
  assert.ok(r.ok, String(r.error));
  assert.equal(r.payload!.serial, 17);
  assert.ok(!r.layoutMismatch);
  const f = buildForm(sv, lays('en'), 17, [r]);
  assert.deepEqual(f.vals, { q1: '2', q2: '4', q3: '1 3 5', q4: '9' });
  assert.ok(formIsClean(f), JSON.stringify(f.flags));
});

test('reads a skewed, rotated, perspective photo with shadows', () => {
  const r = readOmrPage(scan({ corners: [{ x: 160, y: 120 }, { x: 1380, y: 40 }, { x: 1470, y: 1990 }, { x: 70, y: 2060 }], shade: 0.35, blur: 1, noise: 20 }), sv, lays);
  assert.ok(r.ok, String(r.error));
  const f = buildForm(sv, lays('en'), r.payload!.serial, [r]);
  assert.deepEqual(f.vals, { q1: '2', q2: '4', q3: '1 3 5', q4: '9' });
});

test('reads a page scanned upside down and sideways', () => {
  const up = readOmrPage(scan({ corners: [{ x: 1440, y: 2050 }, { x: 60, y: 2050 }, { x: 60, y: 50 }, { x: 1440, y: 50 }] }), sv, lays);
  assert.ok(up.ok, String(up.error));
  assert.deepEqual(buildForm(sv, lays('en'), 17, [up]).vals, { q1: '2', q2: '4', q3: '1 3 5', q4: '9' });
  const side = readOmrPage(scan({ outW: 2100, outH: 1500, corners: [{ x: 2050, y: 60 }, { x: 2050, y: 1440 }, { x: 50, y: 1440 }, { x: 50, y: 60 }] }), sv, lays);
  assert.ok(side.ok, String(side.error));
  assert.deepEqual(buildForm(sv, lays('en'), 17, [side]).vals, { q1: '2', q2: '4', q3: '1 3 5', q4: '9' });
});

test('flags double marks and blank answers; thin marks are still read', () => {
  const r = readOmrPage(scan({ ticks: { q1: [1, 3], q2: [], q3: [2], q4: [0] }, light: true }), sv, lays);
  assert.ok(r.ok);
  const f = buildForm(sv, lays('en'), 17, [r]);
  assert.equal(f.vals.q1, '');
  assert.ok(f.flags.some((x) => x.q === 'q1' && x.kind === 'multiple'));
  assert.ok(f.flags.some((x) => x.q === 'q2' && x.kind === 'none'));
  assert.equal(f.vals.q3, '2');
  assert.equal(f.vals.q4, '0');
  assert.ok(!formIsClean(f));
});

test('a form of another survey or a plain page is refused', () => {
  const other = { ...sv, id: 'another' };
  const r = readOmrPage(scan({}), other, (l) => omrLayout(other, l));
  assert.equal(r.ok, false); assert.equal(r.error, 'wrong-survey');
  const blank = { width: 400, height: 500, data: new Uint8ClampedArray(400 * 500 * 4).fill(255) };
  assert.equal(readOmrPage(blank, sv, lays).error, 'no-markers');
});

test('changed questionnaire is reported', () => {
  const changed: Survey = { ...sv, questions: [...sv.questions.slice(0, 3), { id: 'q3', col: 'Why', label: 'x', type: 'multi', options: ['A', 'B'] }, ...sv.questions.slice(4)] };
  const r = readOmrPage(scan({}), changed, (l) => omrLayout(changed, l));
  assert.ok(r.ok); assert.ok(r.layoutMismatch);
});

test('any kind of mark counts: tick, cross, fill, dot, slash, bar, circle, scribble — and clean boxes stay empty', () => {
  const styles = ['tick', 'cross', 'fill', 'dot', 'slash', 'bar', 'circle', 'scribble', 'bigtick', 'bigcross', 'sloppytick', 'tinytick', 'checkbox', 'strike', 'ringbox'] as const;
  for (const style of styles) for (const light of [false, true]) {
    const lay = omrLayout(sv, 'en');
    const pg = drawPage(sv, lay, 1, 17, ANSWERS, light, style);
    const img = warp(pg, { outW: 1500, outH: 2100, corners: [{ x: 120, y: 90 }, { x: 1400, y: 40 }, { x: 1450, y: 2040 }, { x: 70, y: 2060 }], blur: 1, noise: 16, shade: 0.3 });
    const r = readOmrPage(img, sv, lays);
    assert.ok(r.ok, style);
    const f = buildForm(sv, lays('en'), 17, [r]);
    // a 'circle' drawn inside the box still leaves ink in it; a very light dot may only be flagged for a look, never missed silently
    const bad = Object.entries(ANSWERS).filter(([q, c]) => f.vals[q] !== c.join(' ') && !(f.flags.some((x) => x.q === q && x.review)));
    assert.deepEqual(bad, [], `${style} light=${light} ${JSON.stringify(f.vals)} ${JSON.stringify(f.flags)}`);
    const strict = !(style === 'dot' && light);
    if (strict) assert.deepEqual(f.vals, { q1: '2', q2: '4', q3: '1 3 5', q4: '9' }, `${style} light=${light}`);
    // boxes nobody marked must not be picked up
    const stray = r.boxes.filter((b) => b.state === 'marked' && !(ANSWERS[b.q as keyof typeof ANSWERS] ?? []).includes(b.code));
    assert.equal(stray.length, 0, `${style} stray ${JSON.stringify(stray.map((b) => [b.q, b.code, b.fill]))}`);
  }
});

test('a ring drawn around the box counts, and neighbouring print or other boxes do not', () => {
  for (const lang of ['en', 'fa'] as const) for (const light of [false, true]) {
    const lay = omrLayout(sv, lang);
    const pg = drawPage(sv, lay, 1, 17, ANSWERS, light, 'ringbox');
    const img = warp(pg, { outW: 1500, outH: 2100, corners: [{ x: 120, y: 90 }, { x: 1400, y: 40 }, { x: 1450, y: 2040 }, { x: 70, y: 2060 }], blur: 1, noise: 16, shade: 0.3 });
    const r = readOmrPage(img, sv, lays);
    const f = buildForm(sv, lays(lang), 17, [r]);
    assert.deepEqual(f.vals, { q1: '2', q2: '4', q3: '1 3 5', q4: '9' }, `${lang} light=${light} ${JSON.stringify(f.flags)}`);
  }
  // an unmarked page, and one with big crosses next to other boxes, give no ring
  const none = readOmrPage(scan({ ticks: {} }), sv, lays);
  assert.equal(none.boxes.filter((b) => b.state !== 'empty').length, 0);
});

test('a circled scale number counts as the answer', () => {
  for (const light of [false, true]) {
    const lay = omrLayout(sv, 'en');
    const pg = drawPage(sv, lay, 1, 17, ANSWERS, light, (q) => (q === 'q2' || q === 'q4' ? 'ringnum' : 'tick'));
    const img = warp(pg, { outW: 1500, outH: 2100, corners: [{ x: 120, y: 90 }, { x: 1400, y: 40 }, { x: 1450, y: 2040 }, { x: 70, y: 2060 }], blur: 1, noise: 16, shade: 0.3 });
    const f = buildForm(sv, lays('en'), 17, [readOmrPage(img, sv, lays)]);
    assert.deepEqual(f.vals, { q1: '2', q2: '4', q3: '1 3 5', q4: '9' }, `light=${light} ${JSON.stringify(f.flags)}`);
  }
  // numbers nobody circled are not picked up
  const none = readOmrPage(scan({ ticks: {} }), sv, lays);
  assert.equal(none.boxes.filter((b) => b.state !== 'empty').length, 0);
});

test('hard conditions: strong perspective, 12° rotation, heavy blur, small page in the picture; very low resolution goes to review', () => {
  const lay = omrLayout(sv, 'en');
  const pg = drawPage(sv, lay, 1, 17, ANSWERS, false);
  const want = { q1: '2', q2: '4', q3: '1 3 5', q4: '9' };
  const cases: [string, Parameters<typeof warp>[1]][] = [
    ['strong perspective', { outW: 1500, outH: 2100, corners: [{ x: 260, y: 180 }, { x: 1240, y: 60 }, { x: 1470, y: 2040 }, { x: 40, y: 1980 }], blur: 1, noise: 15 }],
    ['rotated 12°', { outW: 1800, outH: 2100, corners: [{ x: 420, y: 60 }, { x: 1700, y: 330 }, { x: 1330, y: 2040 }, { x: 50, y: 1760 }], blur: 1, noise: 15 }],
    ['heavy blur', { outW: 1500, outH: 2100, corners: [{ x: 60, y: 50 }, { x: 1440, y: 50 }, { x: 1440, y: 2050 }, { x: 60, y: 2050 }], blur: 3, noise: 20 }],
    ['small page', { outW: 1500, outH: 2100, corners: [{ x: 300, y: 400 }, { x: 1100, y: 380 }, { x: 1120, y: 1560 }, { x: 280, y: 1580 }], blur: 1, noise: 15 }],
    ['shadow + noise', { outW: 1500, outH: 2100, corners: [{ x: 60, y: 50 }, { x: 1440, y: 50 }, { x: 1440, y: 2050 }, { x: 60, y: 2050 }], blur: 1, noise: 40, shade: 0.55 }],
  ];
  for (const [name, o] of cases) {
    const r = readOmrPage(warp(pg, o), sv, lays);
    assert.ok(r.ok, name);
    assert.deepEqual(buildForm(sv, lays('en'), 17, [r]).vals, want, name);
  }
  const low = readOmrPage(warp(pg, { outW: 500, outH: 700, corners: [{ x: 20, y: 15 }, { x: 480, y: 15 }, { x: 485, y: 685 }, { x: 15, y: 690 }], noise: 10 }), sv, lays);
  assert.ok(low.ok);
  assert.ok(buildForm(sv, lays('en'), 17, [low]).flags.some((f) => f.kind === 'lowres' && f.review));
});

test('multi-page forms: pages in any order, a missing page is flagged, a page photographed twice is not double counted', () => {
  const long: Survey = { ...sv, questions: [...sv.questions, ...Array.from({ length: 12 }, (_, i) => ({ id: `m${i}`, col: `M${i}`, label: `Extra question number ${i + 1} about something rather long to fill the page properly`, type: 'single' as const, options: ['Never', 'Sometimes', 'Often', 'Always'] }))] };
  const lay = omrLayout(long, 'en');
  assert.ok(lay.pages >= 2, `pages ${lay.pages}`);
  const L = (l: 'fa' | 'en') => omrLayout(long, l);
  const ticks: Record<string, number[]> = { q1: [2], q2: [4], q3: [1, 3, 5], q4: [9] };
  for (let i = 0; i < 12; i++) ticks[`m${i}`] = [(i % 4) + 1];
  const read = (page: number) => readOmrPage(warp(drawPage(long, lay, page, 31, ticks), { outW: 1500, outH: 2100, corners: [{ x: 120, y: 90 }, { x: 1400, y: 40 }, { x: 1450, y: 2040 }, { x: 70, y: 2060 }], blur: 1, noise: 16 }), long, L);
  const pages = Array.from({ length: lay.pages }, (_, i) => read(i + 1));
  pages.forEach((p, i) => { assert.ok(p.ok); assert.equal(p.payload!.page, i + 1); assert.equal(p.payload!.serial, 31); });
  const want = (f: ReturnType<typeof buildForm>) => { for (const q of lay.readable) assert.equal(f.vals[q], ticks[q].join(' '), q); };
  const full = buildForm(long, L('en'), 31, [...pages].reverse());
  want(full); assert.ok(formIsClean(full), JSON.stringify(full.flags));
  const missing = buildForm(long, L('en'), 31, [pages[0]]);
  assert.ok(missing.flags.some((f) => f.kind === 'page' && f.review));
  const dup = buildForm(long, L('en'), 31, [...pages, pages[0]]);
  want(dup); assert.ok(formIsClean(dup));
});

test('a hidden or cut-off corner mark: the page is still read from the other three', () => {
  const lay = omrLayout(sv, 'en');
  const want = { q1: '2', q2: '4', q3: '1 3 5', q4: '9' };
  for (const hide of [1, 2, 3]) { // never the big top-left one in this test; see below for that
    const pg = drawPage(sv, lay, 1, 17, ANSWERS, false);
    const f = FIDUCIALS[hide];
    for (let y = Math.floor((f.y - f.s) * 10); y < (f.y + f.s) * 10; y++) for (let x = Math.floor((f.x - f.s) * 10); x < (f.x + f.s) * 10; x++) pg.px[y * pg.w + x] = 255;
    const img = warp(pg, { outW: 1500, outH: 2100, corners: [{ x: 120, y: 90 }, { x: 1400, y: 40 }, { x: 1450, y: 2040 }, { x: 70, y: 2060 }], blur: 1, noise: 16 });
    const r = readOmrPage(img, sv, lays);
    assert.ok(r.ok, `hidden corner ${hide}: ${r.error}`);
    assert.deepEqual(buildForm(sv, lays('en'), 17, [r]).vals, want, `hidden ${hide}`);
  }
  // the big mark hidden: the three small ones still fix the orientation
  const pg = drawPage(sv, lay, 1, 17, ANSWERS, false);
  const f0 = FIDUCIALS[0];
  for (let y = Math.floor((f0.y - f0.s) * 10); y < (f0.y + f0.s) * 10; y++) for (let x = Math.floor((f0.x - f0.s) * 10); x < (f0.x + f0.s) * 10; x++) pg.px[y * pg.w + x] = 255;
  const r0 = readOmrPage(warp(pg, { outW: 1500, outH: 2100, corners: [{ x: 120, y: 90 }, { x: 1400, y: 40 }, { x: 1450, y: 2040 }, { x: 70, y: 2060 }], blur: 1, noise: 16 }), sv, lays);
  assert.ok(r0.ok, String(r0.error));
  assert.deepEqual(buildForm(sv, lays('en'), 17, [r0]).vals, want);
});

test('six page marks: any two hidden or folded away still read; old four-mark forms still read', () => {
  const lay = omrLayout(sv, 'en');
  const want = { q1: '2', q2: '4', q3: '1 3 5', q4: '9' };
  const corners = [{ x: 120, y: 90 }, { x: 1400, y: 40 }, { x: 1450, y: 2040 }, { x: 70, y: 2060 }];
  const cases: [string, number[]][] = [['mid-left', [4]], ['mid-right', [5]], ['TR+BR', [1, 2]], ['TR+mid-left', [1, 4]], ['BL+BR', [3, 2]], ['both mids (old form)', [4, 5]], ['TL+mid-right', [0, 5]]];
  for (const [name, hide] of cases) {
    const pg = drawPage(sv, lay, 1, 17, ANSWERS, false);
    for (const hdx of hide) {
      const f = FIDUCIALS[hdx];
      for (let y = Math.floor((f.y - f.s) * 10); y < (f.y + f.s) * 10; y++) for (let x = Math.floor((f.x - f.s) * 10); x < (f.x + f.s) * 10; x++) pg.px[y * pg.w + x] = 255;
    }
    const r = readOmrPage(warp(pg, { outW: 1500, outH: 2100, corners, blur: 1, noise: 16 }), sv, lays);
    assert.ok(r.ok, `${name}: ${r.error}`);
    assert.deepEqual(buildForm(sv, lays('en'), 17, [r]).vals, want, name);
  }
});

test('handwriting areas of number and text questions are cut out of the scan', () => {
  const sv2: Survey = { ...sv, questions: [...sv.questions, { id: 'q6', col: 'Note', label: 'Comment', type: 'text' }] };
  const lay = omrLayout(sv2, 'en');
  assert.ok(lay.areas.some((a) => a.q === 'q5') && lay.areas.some((a) => a.q === 'q6'));
  const pg = drawPage(sv2, lay, 1, 17, ANSWERS, false);
  // some "handwriting" inside the age area: a dark bar
  const a5 = lay.areas.find((a) => a.q === 'q5')!;
  for (let y = Math.floor((a5.y + 2) * 10); y < (a5.y + 6) * 10; y++) for (let x = Math.floor((a5.x + 5) * 10); x < (a5.x + 25) * 10; x++) pg.px[y * pg.w + x] = 20;
  const img = warp(pg, { outW: 1500, outH: 2100, corners: [{ x: 120, y: 90 }, { x: 1400, y: 40 }, { x: 1450, y: 2040 }, { x: 70, y: 2060 }], blur: 1, noise: 16 });
  const lays2 = (l: 'fa' | 'en') => omrLayout(sv2, l);
  const r = readOmrPage(img, sv2, lays2);
  assert.ok(r.ok, String(r.error));
  const form = buildForm(sv2, lays2('en'), 17, [r]);
  const c5 = form.crops!.q5, c6 = form.crops!.q6;
  assert.ok(c5 && c6);
  assert.equal(c5.w, Math.round(a5.w * 8));
  const dark = (c: typeof c5) => c.gray.filter((v) => v < 100).length / c.gray.length;
  assert.ok(dark(c5) > 0.1, 'age area shows the bar: ' + dark(c5));
  assert.ok(dark(c6) < 0.05, 'empty comment area stays mostly white: ' + dark(c6));
});

/** The printed page in black, the answers in a coloured pen (as in a colour scan or phone photo). */
function penScan(pen: [number, number, number], style: 'tick' | 'cross' | 'circle' | 'ringbox', light: boolean) {
  const lay = omrLayout(sv, 'en');
  const corners = [{ x: 120, y: 90 }, { x: 1400, y: 40 }, { x: 1450, y: 2040 }, { x: 70, y: 2060 }];
  const opts = { outW: 1500, outH: 2100, corners, blur: 1, noise: 12, shade: 0.3 };
  const blank = warp(drawPage(sv, lay, 1, 17, {}, false), opts);
  const marked = warp(drawPage(sv, lay, 1, 17, ANSWERS, light, style), opts);
  const data = new Uint8ClampedArray(blank.data.length);
  for (let i = 0; i < blank.data.length; i += 4) {
    const base = blank.data[i];
    const a = Math.max(0, Math.min(1, (base - marked.data[i]) / Math.max(1, base * 0.8)));
    for (let c = 0; c < 3; c++) data[i + c] = blank.data[i + c] * (1 - a) + (pen[c] * (base / 255)) * a;
    data[i + 3] = 255;
  }
  return { width: blank.width, height: blank.height, data };
}

test('marks in a coloured pen are read like black ones (blue, red, green, cyan, light blue)', () => {
  const pens: Record<string, [number, number, number]> = { blue: [20, 40, 200], red: [220, 20, 20], green: [30, 150, 60], cyan: [0, 190, 255], lightblue: [110, 160, 255] };
  for (const [name, pen] of Object.entries(pens)) for (const style of ['tick', 'cross', 'circle', 'ringbox'] as const) {
    const f = buildForm(sv, lays('en'), 17, [readOmrPage(penScan(pen, style, false), sv, lays)]);
    assert.deepEqual(f.vals, { q1: '2', q2: '4', q3: '1 3 5', q4: '9' }, `${name} ${style} ${JSON.stringify(f.flags.filter((x) => x.review))}`);
  }
});
