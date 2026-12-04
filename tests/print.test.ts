import test from 'node:test';
import assert from 'node:assert/strict';
import { Workbook, newSheet, setCells, patchFmt, setBorders } from '../src/core/sheet';
import { sheetPrintHtml } from '../src/core/sheetOps';

const html = (sh: ReturnType<typeof newSheet>, sel?: { r1: number; c1: number; r2: number; c2: number }) => sheetPrintHtml(sh, new Workbook([sh]), 0, true, sel);
test('print keeps merges, borders, widths and honours page setup', () => {
  let sh = setCells(newSheet('a', 'S'), [{ r: 0, c: 0, raw: 'Title' }, { r: 1, c: 0, raw: 'a' }, { r: 2, c: 0, raw: 'b' }, { r: 3, c: 0, raw: 'c' }]);
  sh = { ...sh, merges: [{ r1: 0, c1: 0, r2: 0, c2: 1 }], colW: { 0: 150 } };
  sh = patchFmt(sh, { r1: 0, c1: 0, r2: 0, c2: 0 }, { b: true, s: true, fs: 20 });
  sh = setBorders(sh, { r1: 1, c1: 0, r2: 1, c2: 0 }, 'bottom', 2);
  sh = { ...sh, page: { orient: 'landscape', paper: 'A3', margin: 'narrow', titleRows: 1, header: 'Report &N', footer: 'Page {page} of {pages}', breaks: [3], headings: true } };
  const h = html(sh);
  assert.match(h, /colspan="2"/);
  assert.match(h, /line-through/);
  assert.match(h, /font-size:20px/);
  assert.match(h, /border-bottom:2px solid/);
  assert.match(h, /width:150px/);
  assert.match(h, /size:420mm 297mm/);
  assert.match(h, /margin:6mm/);
  assert.match(h, /<thead>/);
  assert.match(h, /class="brk"/);
  assert.match(h, /counter\(page\)/);
  assert.match(h, /"Report S"/);
  assert.match(h, /<th>A<\/th>/);
  assert.doesNotMatch(html({ ...sh, page: { ...sh.page, fitW: 1, fitH: 1 } }), /class="brk"/); // Excel ignores manual breaks when fitting to pages
});
test('print area and selection restrict the output', () => {
  let sh = setCells(newSheet('a', 'S'), [{ r: 0, c: 0, raw: 'x1' }, { r: 5, c: 5, raw: 'far' }]);
  assert.match(html(sh), /far/);
  sh = { ...sh, page: { area: { r1: 0, c1: 0, r2: 1, c2: 1 } } };
  assert.doesNotMatch(html(sh), /far/);
  assert.doesNotMatch(html(sh, { r1: 0, c1: 0, r2: 0, c2: 0 }), /far/);
});
test('<script> in cells is escaped in print output', () => {
  const sh = setCells(newSheet('a', '<b>S'), [{ r: 0, c: 0, raw: '<script>alert(1)</script>' }]);
  assert.doesNotMatch(html(sh), /<script>/);
});

test('fit to pages scales by width, height or both and never enlarges', () => {
  const rows = Array.from({ length: 120 }, (_, r) => Array.from({ length: 12 }, (_, c) => ({ r, c, raw: `x${r}${c}` }))).flat();
  const base = setCells(newSheet('s', 'S'), rows);
  const zoomOf = (page: object) => {
    const html = sheetPrintHtml({ ...base, page }, new Workbook([{ ...base, page }]), 0, true);
    const m = /zoom:\s*([\d.]+)/.exec(html);
    return m ? +m[1] : 1;
  };
  const none = zoomOf({});
  const w = zoomOf({ fitW: 1, fitH: 0 });
  const h = zoomOf({ fitW: 0, fitH: 1 });
  const both = zoomOf({ fitW: 1, fitH: 1 });
  assert.equal(none, 1);
  assert.ok(w < 1 && h < 1);
  assert.ok(both <= Math.min(w, h) + 1e-9);
  assert.equal(zoomOf({ fit: true }), w);
});

test('repeated rows in the middle and repeated columns with column bands', () => {
  const cells = Array.from({ length: 8 }, (_, r) => Array.from({ length: 30 }, (_, c) => ({ r, c, raw: r === 2 ? `H${c}` : `v${r}-${c}` }))).flat();
  const base = setCells(newSheet('s', 'S'), cells);
  const h1 = (page: object) => html({ ...base, page });
  // rows 3..3 repeat: rows 1-2 print once above, row 3 becomes the header of the next table
  const narrow = setCells(newSheet('n', 'N'), cells.filter((x) => x.c < 3));
  const m = html({ ...narrow, page: { repRows: { r1: 2, r2: 2 } } });
  assert.equal((m.match(/<table>/g) ?? []).length, 2);
  assert.match(m.split('<thead>')[1], /^<tr[^>]*><td[^>]*>H0/);
  // 30 columns of 100px do not fit one page: bands, each starting with the repeated column A
  const b = h1({ repCols: { c1: 0, c2: 0 } });
  const bands = b.split('class="band').length - 1;
  assert.ok(bands >= 2, String(bands));
  assert.ok(b.split('class="band bandbrk"')[1].includes('>v0-0<'));
  // legacy "first N rows" still works
  assert.match(h1({ titleRows: 2 }), /<thead>/);
});

import { restructure } from '../src/core/sheet';
test('repeated rows move with inserted rows and vanish when deleted', () => {
  let sh = { ...newSheet('s', 'S'), page: { repRows: { r1: 2, r2: 3 }, repCols: { c1: 0, c2: 1 } } };
  let out = restructure([sh], 's', 'row', 0, 2)[0];
  assert.deepEqual(out.page?.repRows, { r1: 4, r2: 5 });
  out = restructure([sh], 's', 'row', 2, -2)[0];
  assert.equal(out.page?.repRows, undefined);
  out = restructure([sh], 's', 'col', 0, 1)[0];
  assert.deepEqual(out.page?.repCols, { c1: 1, c2: 2 });
});
