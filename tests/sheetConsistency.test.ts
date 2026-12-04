import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Workbook, autoFill, clearRange, fillRange, makeClip, mergeCells, newSheet, pasteClip, removeDuplicates, restructure, setCells, sortRange, transposeClip } from '../src/core/sheet';

const base = () => ({
  ...setCells(newSheet('s', 'S'), [{ r: 0, c: 0, raw: 'b' }, { r: 1, c: 0, raw: 'a' }, { r: 2, c: 0, raw: 'c' }, { r: 0, c: 1, raw: '1' }, { r: 1, c: 1, raw: '2' }, { r: 2, c: 1, raw: '3' }]),
  notes: { '0,0': 'note b' } as Record<string, string>,
});

test('notes: copy/paste, cut (clear all), transpose, fill', () => {
  const s = base();
  const clip = makeClip(s, new Workbook([s]), 0, { r1: 0, c1: 0, r2: 0, c2: 1 }, false);
  assert.deepEqual(clip.notes, { '0,0': 'note b' });
  assert.equal(pasteClip(s, clip, { r: 5, c: 3 }).notes?.['5,3'], 'note b');
  assert.equal(pasteClip(s, clip, { r: 5, c: 3 }, 'values').notes?.['5,3'], undefined);
  assert.equal(pasteClip(s, transposeClip(clip), { r: 5, c: 3 }).notes?.['5,3'], 'note b');
  const t = pasteClip(s, transposeClip(makeClip(s, new Workbook([s]), 0, { r1: 0, c1: 0, r2: 1, c2: 1 }, false)), { r: 5, c: 3 });
  assert.equal(t.notes?.['5,3'], 'note b');
  // cut = clear all at the source, then paste: the note moves
  const moved = pasteClip(clearRange(s, clip.rect, 'all'), clip, { r: 5, c: 3 });
  assert.deepEqual(moved.notes, { '5,3': 'note b' });
  assert.equal(autoFill(s, { r1: 0, c1: 0, r2: 0, c2: 0 }, { r1: 1, c1: 0, r2: 2, c2: 0 }).notes?.['2,0'], 'note b');
  assert.equal(fillRange(s, { r1: 0, c1: 0, r2: 2, c2: 0 }, 'down').notes?.['1,0'], 'note b');
});

test('clear all / clear formats unmerge; clear contents keeps the merge', () => {
  const m = mergeCells(base(), { r1: 0, c1: 0, r2: 0, c2: 1 });
  assert.equal(clearRange(m, { r1: 0, c1: 0, r2: 0, c2: 1 }, 'contents').merges?.length, 1);
  assert.equal(clearRange(m, { r1: 0, c1: 0, r2: 0, c2: 1 }, 'all').merges, undefined);
  assert.equal(clearRange(m, { r1: 0, c1: 0, r2: 0, c2: 1 }, 'formats').merges, undefined);
  assert.equal(clearRange(m, { r1: 0, c1: 0, r2: 0, c2: 1 }, 'all').notes, undefined);
});

test('sort and remove duplicates carry notes with their rows', () => {
  const s = base();
  const so = sortRange(s, new Workbook([s]), 0, { r1: 0, c1: 0, r2: 2, c2: 1 }, [{ col: 0, asc: true }], false);
  assert.deepEqual(so.data.map((r) => r[0]), ['a', 'b', 'c']);
  assert.deepEqual(so.notes, { '1,0': 'note b' });
  const d = { ...s, data: [['x', '1'], ['y', '2'], ['x', '3']], notes: { '2,0': 'dup', '1,0': 'keep' } as Record<string, string> };
  const rd = removeDuplicates(d, new Workbook([d]), 0, { r1: 0, c1: 0, r2: 2, c2: 1 }, [0], false);
  assert.equal(rd.removed, 1);
  assert.deepEqual(rd.sheet.notes, { '1,0': 'keep' });
});

test('inserting/deleting rows moves write-once ranges and scenario cells', () => {
  const s = { ...base(), writeOnce: [{ r1: 4, c1: 0, r2: 4, c2: 0 }], scenarios: [{ name: 'x', cells: [{ r: 3, c: 0, v: '1' }, { r: 0, c: 0, v: '2' }] }] };
  const ins = restructure([s], 's', 'row', 1, 2)[0];
  assert.deepEqual(ins.writeOnce, [{ r1: 6, c1: 0, r2: 6, c2: 0 }]);
  assert.deepEqual(ins.scenarios?.[0].cells.map((c) => c.r), [5, 0]);
  const del = restructure([s], 's', 'row', 3, -1)[0];
  assert.deepEqual(del.scenarios?.[0].cells.map((c) => c.r), [0]);
  assert.deepEqual(del.writeOnce, [{ r1: 3, c1: 0, r2: 3, c2: 0 }]);
});

import { workbookToXlsx, xlsxToSheets } from '../src/core/xlsx';
test('xlsx: cell notes survive export and import (with their text intact)', async () => {
  const s = { ...base(), notes: { '0,0': 'note <b> & "q"\nline 2', '2,1': 'two' } };
  const bytes = workbookToXlsx([s]);
  const back = await xlsxToSheets(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, () => 'x');
  assert.deepEqual(back[0].notes, s.notes);
});

import { mergesBlockSort } from '../src/core/sheet';
const withRules = () => ({
  ...base(),
  dv: [{ id: 'd1', rect: { r1: 0, c1: 1, r2: 0, c2: 1 }, kind: 'list', op: 'between', a: '', b: '', list: 'x,y' } as never],
  cf: [{ id: 'c1', rect: { r1: 0, c1: 1, r2: 0, c2: 1 }, kind: 'cell' } as never],
});

test('validation and conditional-format rules follow copy, cut and fill', () => {
  const s = withRules();
  const clip = makeClip(s, new Workbook([s]), 0, { r1: 0, c1: 0, r2: 0, c2: 1 }, false);
  const p = pasteClip(s, clip, { r: 6, c: 4 });
  assert.deepEqual(p.dv?.map((x) => x.rect), [{ r1: 0, c1: 1, r2: 0, c2: 1 }, { r1: 6, c1: 5, r2: 6, c2: 5 }]);
  assert.equal(p.cf?.length, 2);
  assert.equal(new Set(p.dv?.map((x) => x.id)).size, 2);
  assert.equal(pasteClip(s, clip, { r: 6, c: 4 }, 'values').dv?.length, 1);
  assert.equal(pasteClip(s, transposeClip(clip), { r: 6, c: 4 }).dv?.length, 1);
  // cut: the rules move
  const moved = pasteClip(clearRange(s, clip.rect, 'all'), clip, { r: 6, c: 4 });
  assert.deepEqual(moved.dv?.map((x) => x.rect), [{ r1: 6, c1: 5, r2: 6, c2: 5 }]);
  // fill down copies them to every filled row; Ctrl+D too
  const f = autoFill(s, { r1: 0, c1: 0, r2: 0, c2: 1 }, { r1: 1, c1: 0, r2: 3, c2: 1 });
  assert.deepEqual(f.dv?.map((x) => x.rect.r1), [0, 1, 2, 3]);
  assert.equal(fillRange(s, { r1: 0, c1: 0, r2: 2, c2: 1 }, 'down').cf?.length, 3);
  // a rule that is larger than the source already covers the filled cells: nothing is added
  const big = { ...s, dv: [{ ...(s.dv![0] as object), rect: { r1: 0, c1: 1, r2: 9, c2: 1 } } as never] };
  assert.equal(autoFill(big, { r1: 0, c1: 0, r2: 0, c2: 1 }, { r1: 1, c1: 0, r2: 3, c2: 1 }).dv?.length, 1);
  // but copying one cell of it elsewhere takes the rule along (list rules do not depend on position)
  const bigClip = makeClip(big, new Workbook([big]), 0, { r1: 2, c1: 1, r2: 2, c2: 1 }, false);
  assert.deepEqual(pasteClip(big, bigClip, { r: 20, c: 5 }).dv?.map((x) => x.rect).slice(1), [{ r1: 20, c1: 5, r2: 20, c2: 5 }]);
  // a rule that depends on position (custom formula) stays where it is
  const cust = { ...s, dv: [{ ...(s.dv![0] as object), kind: 'custom', rect: { r1: 0, c1: 1, r2: 9, c2: 1 } } as never] };
  assert.equal(pasteClip(cust, makeClip(cust, new Workbook([cust]), 0, { r1: 2, c1: 1, r2: 2, c2: 1 }, false), { r: 20, c: 5 }).dv?.length, 1);
});

test('sorting and removing duplicates refuse merged cells', () => {
  const m = mergeCells(base(), { r1: 0, c1: 0, r2: 0, c2: 1 });
  const rc = { r1: 0, c1: 0, r2: 2, c2: 1 };
  assert.equal(mergesBlockSort(m, rc), true);
  assert.equal(sortRange(m, new Workbook([m]), 0, rc, [{ col: 0, asc: true }], false), m);
  assert.equal(removeDuplicates(m, new Workbook([m]), 0, rc, [0], false).removed, 0);
  assert.equal(mergesBlockSort(base(), rc), false);
});

test('slicers follow inserted and deleted columns', () => {
  const s = { ...base(), slicers: [{ id: 'a', col: 2, title: 't', x: 0, y: 0 }, { id: 'b', col: 4, title: 'u', x: 0, y: 0 }] };
  assert.deepEqual(restructure([s], 's', 'col', 1, 1)[0].slicers?.map((x) => x.col), [3, 5]);
  assert.deepEqual(restructure([s], 's', 'col', 2, -1)[0].slicers?.map((x) => [x.id, x.col]), [['b', 3]]);
});
