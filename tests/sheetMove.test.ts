import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moveRefsInFormula } from '../src/core/formula';
import { Workbook, clearRange, makeClip, moveRefs, newSheet, pasteClip, setCells } from '../src/core/sheet';
import type { Sheet } from '../src/core/sheet';

const rc = { r1: 0, c1: 0, r2: 2, c2: 0 }; // A1:A3 moves five columns to the right (to F1:F3)

test('single references and whole ranges inside the moved cells follow them; others stay', () => {
  assert.equal(moveRefsInFormula('=A1*10', 'S', 'S', rc, 0, 5), '=F1*10');
  assert.equal(moveRefsInFormula('=$A$2+B1', 'S', 'S', rc, 0, 5), '=$F$2+B1', 'absolute references follow as well');
  assert.equal(moveRefsInFormula('=SUM(A1:A3)', 'S', 'S', rc, 0, 5), '=SUM(F1:F3)');
  assert.equal(moveRefsInFormula('=SUM(A1:A5)', 'S', 'S', rc, 0, 5), '=SUM(A1:A5)', 'a range only partly moved stays');
  assert.equal(moveRefsInFormula('=B1+A4', 'S', 'S', rc, 0, 5), '=B1+A4');
});

test('references to another sheet are only touched when that sheet is the one that moved', () => {
  assert.equal(moveRefsInFormula('=S!A1+T!A1', 'U', 'S', rc, 0, 5), '=S!F1+T!A1');
  assert.equal(moveRefsInFormula("='S'!A1", 'U', 'S', rc, 0, 5), "='S'!F1");
  assert.equal(moveRefsInFormula('=A1', 'T', 'S', rc, 0, 5), '=A1', 'an unqualified reference on another sheet points at that other sheet');
});

test('text, numbers and no movement are returned unchanged', () => {
  assert.equal(moveRefsInFormula('hello', 'S', 'S', rc, 0, 5), 'hello');
  assert.equal(moveRefsInFormula('=A1', 'S', 'S', rc, 0, 0), '=A1');
  assert.equal(moveRefsInFormula('="A1"&A1', 'S', 'S', rc, 1, 0), '="A1"&A2', 'a reference inside quotes is text and stays');
});

test('moving cells keeps every formula that used them pointing at the same values', () => {
  let sh: Sheet = newSheet('s', 'S');
  sh = setCells(sh, [
    { r: 0, c: 0, raw: '1' }, { r: 1, c: 0, raw: '2' }, { r: 2, c: 0, raw: '3' },
    { r: 0, c: 2, raw: '=A1*10' }, { r: 1, c: 2, raw: '=SUM(A1:A3)' }, { r: 2, c: 2, raw: '=B1+A3' },
    { r: 0, c: 1, raw: '=A1+A2' }, // stays where it is, but points at moved cells
  ]);
  const before = new Workbook([sh]);
  const want = [before.get(0, 0, 2), before.get(0, 1, 2), before.get(0, 2, 2), before.get(0, 0, 1)];
  const clip = makeClip(sh, before, 0, rc, true);
  const at = { r: 0, c: 5 };
  let sheets = [clearRange(sh, clip.rect, 'all')];
  sheets = [pasteClip(sheets[0], clip, at, 'all', undefined, true)];
  sheets = moveRefs(sheets, 's', rc, 0, 5);
  const after = new Workbook(sheets);
  assert.deepEqual([after.get(0, 0, 2), after.get(0, 1, 2), after.get(0, 2, 2), after.get(0, 0, 1)], want);
  assert.equal(sheets[0].data[0][2], '=F1*10');
  assert.equal(sheets[0].data[0][0] ?? '', '', 'the old place is empty');
  assert.equal(sheets[0].data[0][5], '1');
});

test('formulas that move with the cells keep working when they use other moved cells', () => {
  let sh: Sheet = newSheet('s', 'S');
  sh = setCells(sh, [{ r: 0, c: 0, raw: '4' }, { r: 0, c: 1, raw: '=A1*2' }]);
  const r = { r1: 0, c1: 0, r2: 0, c2: 1 }; // A1:B1 to A3:B3
  const wb = new Workbook([sh]);
  const clip = makeClip(sh, wb, 0, r, true);
  let sheets = [clearRange(sh, clip.rect, 'all')];
  sheets = [pasteClip(sheets[0], clip, { r: 2, c: 0 }, 'all', undefined, true)];
  sheets = moveRefs(sheets, 's', r, 2, 0);
  assert.equal(sheets[0].data[2][1], '=A3*2');
  assert.equal(new Workbook(sheets).get(0, 2, 1), 8);
});

test('defined names and charts that read exactly the moved cells follow them', () => {
  let sh: Sheet = newSheet('s', 'S');
  sh = setCells(sh, [{ r: 0, c: 0, raw: '1' }, { r: 1, c: 0, raw: '2' }]);
  sh = { ...sh, names: { Nums: '=S!$A$1:$A$2', Other: '=S!$B$1' }, charts: [{ id: 'c1', type: 'column', rect: { r1: 0, c1: 0, r2: 1, c2: 0 }, title: '', x: 0, y: 0, w: 300, h: 200, stacked: false, header: false, labels: false }] } as Sheet;
  const out = moveRefs([sh], 's', { r1: 0, c1: 0, r2: 1, c2: 0 }, 0, 4)[0];
  assert.equal(out.names?.Nums, '=S!$E$1:$E$2');
  assert.equal(out.names?.Other, '=S!$B$1');
  assert.deepEqual(out.charts?.[0].rect, { r1: 0, c1: 4, r2: 1, c2: 4 });
});

test('conditional-format and validation rules that cover exactly the moved cells follow them; partial ones stay', () => {
  let sh: Sheet = newSheet('s', 'S');
  sh = setCells(sh, [{ r: 0, c: 0, raw: '1' }, { r: 1, c: 0, raw: '2' }]);
  const rule = (id: string, rect: { r1: number; c1: number; r2: number; c2: number }) => ({ id, rect, kind: 'cell' }) as never;
  sh = { ...sh, cf: [rule('a', { r1: 0, c1: 0, r2: 1, c2: 0 }), rule('b', { r1: 0, c1: 0, r2: 5, c2: 0 })], dv: [rule('d', { r1: 0, c1: 0, r2: 0, c2: 0 })] } as Sheet;
  const out = moveRefs([sh], 's', { r1: 0, c1: 0, r2: 1, c2: 0 }, 0, 3)[0];
  assert.deepEqual(out.cf?.map((x) => x.rect), [{ r1: 0, c1: 3, r2: 1, c2: 3 }, { r1: 0, c1: 0, r2: 5, c2: 0 }]);
  assert.deepEqual(out.dv?.[0].rect, { r1: 0, c1: 3, r2: 0, c2: 3 });
});
