import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Workbook, autoFill, fillRange, paintMerges, expandForMerges, makeClip, mergeAt, mergeCells, newSheet, pasteClip, restructure, setCells, transposeClip, unmergeCells } from '../src/core/sheet';
import { workbookToXlsx, xlsxToSheets } from '../src/core/xlsx';

const base = () => setCells(newSheet('s', 'S'), [{ r: 0, c: 0, raw: 'A' }, { r: 0, c: 1, raw: 'B' }, { r: 1, c: 0, raw: '3' }, { r: 1, c: 1, raw: '4' }]);

test('merge keeps top-left, clears the rest, unmerge restores structure', () => {
  const m = mergeCells(base(), { r1: 0, c1: 0, r2: 1, c2: 1 });
  assert.equal(m.data[0][0], 'A');
  assert.equal(m.data[0][1] ?? '', '');
  assert.deepEqual(mergeAt(m, 1, 1), { r1: 0, c1: 0, r2: 1, c2: 1 });
  assert.deepEqual(expandForMerges(m, { r1: 1, c1: 1, r2: 1, c2: 1 }), { r1: 0, c1: 0, r2: 1, c2: 1 });
  assert.equal(unmergeCells(m, { r1: 0, c1: 0, r2: 0, c2: 0 }).merges, undefined);
});

test('merge across makes one block per row; overlap replaces old merge', () => {
  const m = mergeCells(base(), { r1: 0, c1: 0, r2: 1, c2: 1 }, 'across');
  assert.equal(m.merges?.length, 2);
  const n = mergeCells(m, { r1: 0, c1: 0, r2: 1, c2: 1 });
  assert.equal(n.merges?.length, 1);
});

test('inserting rows shifts merges and notes', () => {
  let sh = mergeCells(base(), { r1: 1, c1: 0, r2: 1, c2: 1 });
  sh = { ...sh, notes: { '1,0': 'hi' } };
  const out = restructure([sh], 's', 'row', 0, 2)[0];
  assert.deepEqual(out.merges, [{ r1: 3, c1: 0, r2: 3, c2: 1 }]);
  assert.equal(out.notes?.['3,0'], 'hi');
});

test('transpose paste swaps rows and columns', () => {
  const sh = setCells(newSheet('s', 'S'), [{ r: 0, c: 0, raw: '1' }, { r: 0, c: 1, raw: '2' }, { r: 0, c: 2, raw: '3' }]);
  const wb = new Workbook([sh]);
  const clip = makeClip(sh, wb, 0, { r1: 0, c1: 0, r2: 0, c2: 2 }, false);
  const out = pasteClip(sh, transposeClip(clip), { r: 2, c: 0 }, 'all', undefined, true);
  assert.deepEqual([out.data[2][0], out.data[3][0], out.data[4][0]], ['1', '2', '3']);
});

test('xlsx round-trips merged cells', async () => {
  const sh = mergeCells(base(), { r1: 0, c1: 0, r2: 1, c2: 1 });
  const bytes = workbookToXlsx([sh]);
  const back = await xlsxToSheets(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, () => 'x');
  assert.deepEqual(back[0].merges, [{ r1: 0, c1: 0, r2: 1, c2: 1 }]);
});

test('fill down repeats merged blocks (drag-fill and Ctrl+D)', () => {
  const m = mergeCells(setCells(newSheet('s', 'S'), [{ r: 0, c: 0, raw: 'x' }]), { r1: 0, c1: 0, r2: 0, c2: 1 });
  const d = autoFill(m, { r1: 0, c1: 0, r2: 0, c2: 1 }, { r1: 1, c1: 0, r2: 3, c2: 1 });
  for (const r of [1, 2, 3]) assert.deepEqual(mergeAt(d, r, 1), { r1: r, c1: 0, r2: r, c2: 1 });
  assert.equal(d.merges?.length, 4);
  const k = fillRange(m, { r1: 0, c1: 0, r2: 2, c2: 1 }, 'down');
  assert.equal(k.merges?.length, 3);
  // two-row merge in the source repeats every two rows; a block that does not fit is skipped
  const m2 = mergeCells(setCells(newSheet('s', 'S'), [{ r: 0, c: 0, raw: 'x' }]), { r1: 0, c1: 0, r2: 1, c2: 0 });
  const d2 = autoFill(m2, { r1: 0, c1: 0, r2: 1, c2: 0 }, { r1: 2, c1: 0, r2: 4, c2: 0 });
  assert.deepEqual(d2.merges?.map((x) => [x.r1, x.r2]), [[0, 1], [2, 3]]);
  // fill right and upward
  const m3 = mergeCells(setCells(newSheet('s', 'S'), [{ r: 3, c: 0, raw: 'x' }]), { r1: 3, c1: 0, r2: 4, c2: 0 });
  assert.equal(autoFill(m3, { r1: 3, c1: 0, r2: 4, c2: 0 }, { r1: 3, c1: 1, r2: 4, c2: 2 }).merges?.length, 3);
  assert.equal(autoFill(m, { r1: 0, c1: 0, r2: 0, c2: 1 }, { r1: 0, c1: 2, r2: 0, c2: 5 }).merges?.length, 3);
});

test('format painter takes over the merge layout; pasting copies merges', () => {
  const m = mergeCells(setCells(newSheet('s', 'S'), [{ r: 0, c: 0, raw: 'x' }, { r: 5, c: 0, raw: 'y' }, { r: 5, c: 1, raw: 'z' }]), { r1: 0, c1: 0, r2: 0, c2: 1 });
  const p = paintMerges(m, { r1: 0, c1: 0, r2: 0, c2: 1 }, { r1: 5, c1: 0, r2: 5, c2: 0 });
  assert.deepEqual(mergeAt(p, 5, 1), { r1: 5, c1: 0, r2: 5, c2: 1 });
  assert.equal(p.data[5][0], 'y');
  assert.equal(p.data[5][1] ?? '', '');
  // plain source onto a merged target unmerges it
  const u = paintMerges(p, { r1: 9, c1: 0, r2: 9, c2: 0 }, { r1: 5, c1: 0, r2: 5, c2: 0 });
  assert.equal(mergeAt(u, 5, 1), undefined);
  // copy / paste
  const wb = new Workbook([m]);
  const clip = makeClip(m, wb, 0, { r1: 0, c1: 0, r2: 0, c2: 1 }, false);
  const q = pasteClip(m, clip, { r: 7, c: 3 });
  assert.deepEqual(mergeAt(q, 7, 4), { r1: 7, c1: 3, r2: 7, c2: 4 });
  const t = pasteClip(m, transposeClip(clip), { r: 7, c: 3 });
  assert.deepEqual(mergeAt(t, 8, 3), { r1: 7, c1: 3, r2: 8, c2: 3 });
});
