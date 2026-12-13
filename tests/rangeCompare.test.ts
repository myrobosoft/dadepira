import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareRanges, emptyCompareSpec, highlightDiffs, reportMatrix, CMP_COLORS } from '../src/core/rangeCompare';
import { newSheet, setCells, fmtKey } from '../src/core/sheet';
import type { Sheet } from '../src/core/sheet';

function sheet(id: string, name: string, rows: string[][], at = { r: 0, c: 0 }): Sheet {
  const edits: { r: number; c: number; raw: string }[] = [];
  rows.forEach((row, r) => row.forEach((raw, c) => edits.push({ r: at.r + r, c: at.c + c, raw })));
  return setCells(newSheet(id, name), edits);
}
const spec = (o: Partial<ReturnType<typeof emptyCompareSpec>>) => ({ ...emptyCompareSpec(), ...o });

test('by position: changed, only in A, only in B', () => {
  const s = sheet('1', 'S', [['1', '2', '3'], ['a', 'b', 'c']]);
  const t = setCells(s, [{ r: 0, c: 5, raw: '1' }, { r: 0, c: 6, raw: '9' }, { r: 1, c: 5, raw: 'A' }, { r: 1, c: 6, raw: 'b' }]);
  const r = compareRanges([t], 0, spec({ a: 'A1:C2', b: 'F1:G2' }));
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.deepEqual(r.diffs.map((d) => d.kind), ['changed', 'onlyA', 'changed', 'onlyA']);
  assert.equal(r.diffs[0].kind === 'changed' && r.diffs[0].vb, '9');
  const ic = compareRanges([t], 0, spec({ a: 'A1:B2', b: 'F1:G2', ignoreCase: true }));
  assert.ok(ic.ok && ic.diffs.length === 1);
});

test('numbers use a tolerance; blanks equal blanks; trim option', () => {
  const t = sheet('1', 'S', [['1.0001', ' x ', ''], ['1', 'x', '']]);
  const r = compareRanges([t], 0, spec({ a: 'A1:C1', b: 'A2:C2', tol: 0.001 }));
  assert.ok(r.ok && r.diffs.length === 0);
  const r2 = compareRanges([t], 0, spec({ a: 'A1:C1', b: 'A2:C2', tol: 0, trim: false }));
  assert.ok(r2.ok && r2.diffs.length === 2);
});

test('by key with header: columns matched by name, extra rows reported', () => {
  const a = sheet('1', 'Old', [['id', 'name', 'qty'], ['1', 'x', '5'], ['2', 'y', '6'], ['3', 'z', '7']]);
  const b = sheet('2', 'New', [['qty', 'id', 'name'], ['5', '1', 'x'], ['9', '2', 'y'], ['1', '4', 'w']]);
  const r = compareRanges([a, b], 0, spec({ a: 'A1:C4', b: 'New!A1:C4', mode: 'key', header: true }));
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.deepEqual(r.diffs.map((d) => d.kind).sort(), ['changed', 'onlyA', 'onlyB']);
  const ch = r.diffs.find((d) => d.kind === 'changed');
  assert.ok(ch && ch.kind === 'changed' && ch.key === '2' && ch.col === 'qty' && ch.va === '6' && ch.vb === '9');
  assert.ok(r.diffs.some((d) => d.kind === 'onlyA' && d.key === '3'));
  assert.ok(r.diffs.some((d) => d.kind === 'onlyB' && d.key === '4'));
});

test('duplicate keys are paired in order', () => {
  const a = sheet('1', 'A', [['k', 'v'], ['1', 'a'], ['1', 'b']]);
  const b = sheet('2', 'B', [['k', 'v'], ['1', 'a']]);
  const r = compareRanges([a, b], 0, spec({ a: 'A1:B3', b: 'B!A1:B2', mode: 'key', header: true }));
  assert.ok(r.ok && r.diffs.length === 1 && r.diffs[0].kind === 'onlyA');
});

test('formulas compare by computed value; errors reported for bad input', () => {
  const t = sheet('1', 'S', [['=1+1', '2']]);
  const r = compareRanges([t], 0, spec({ a: 'A1', b: 'B1' }));
  assert.ok(r.ok && r.diffs.length === 0);
  assert.equal(compareRanges([t], 0, spec({ a: 'zz', b: 'B1' })).ok, false);
  assert.equal(compareRanges([t], 0, spec({ a: 'A1', b: 'Nope!B1' })).ok, false);
  assert.equal(compareRanges([t], 0, spec({ a: 'A1:B1', b: 'A1:B1' })).ok, false);
});

test('highlight paints both sides; report lists every difference', () => {
  const t = sheet('1', 'S', [['1', '2'], ['1', '3']]);
  const r = compareRanges([t], 0, spec({ a: 'A1:B1', b: 'A2:B2' }));
  if (!r.ok) throw new Error('x');
  const out = highlightDiffs([t], r);
  assert.equal(out[0].fmt[fmtKey(0, 1)]?.bg, CMP_COLORS.changed);
  assert.equal(out[0].fmt[fmtKey(1, 1)]?.bg, CMP_COLORS.changed);
  assert.equal(out[0].fmt[fmtKey(0, 0)]?.bg, undefined);
  const m = reportMatrix(r, [t], false);
  assert.equal(m.length, 2);
  assert.deepEqual(m[1].slice(0, 1), ['Changed']);
});
