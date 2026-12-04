import test from 'node:test';
import assert from 'node:assert/strict';
import { Workbook, getRaw, newSheet, pasteSpecial, setCells, patchFmt } from '../src/core/sheet';
import { linkOf } from '../src/core/keys';

const clipOf = (sh: ReturnType<typeof newSheet>, rect: { r1: number; c1: number; r2: number; c2: number }) => {
  const raw: string[][] = [];
  const fmt: (undefined | object)[][] = [];
  for (let r = rect.r1; r <= rect.r2; r++) { raw.push([]); fmt.push([]); for (let c = rect.c1; c <= rect.c2; c++) { raw[raw.length - 1].push(getRaw(sh, r, c)); fmt[fmt.length - 1].push(sh.fmt[`${r},${c}`]); } }
  return { raw, fmt, rect, sheetId: sh.id, text: raw.map((x) => x.join('\t')).join('\n'), cut: false } as never;
};
test('Paste special: operations, skip blanks, transpose, formulas keep destination format', () => {
  let sh = setCells(newSheet('a', 'S'), [{ r: 0, c: 0, raw: '2' }, { r: 1, c: 0, raw: '' }, { r: 2, c: 0, raw: '4' }, { r: 0, c: 2, raw: '10' }, { r: 1, c: 2, raw: '20' }, { r: 2, c: 2, raw: '30' }]);
  sh = patchFmt(sh, { r1: 0, c1: 2, r2: 0, c2: 2 }, { b: true });
  const clip = clipOf(sh, { r1: 0, c1: 0, r2: 2, c2: 0 });
  const mul = pasteSpecial(sh, clip, { r: 0, c: 2 }, { what: 'all', op: 'mul', skipBlanks: false, transpose: false });
  assert.deepEqual([getRaw(mul, 0, 2), getRaw(mul, 1, 2), getRaw(mul, 2, 2)], ['20', '20', '120']);
  const add = pasteSpecial(sh, clip, { r: 0, c: 2 }, { what: 'all', op: 'add', skipBlanks: false, transpose: false });
  assert.deepEqual([getRaw(add, 0, 2), getRaw(add, 2, 2)], ['12', '34']);
  const skip = pasteSpecial(sh, clip, { r: 0, c: 2 }, { what: 'all', op: 'none', skipBlanks: true, transpose: false });
  assert.equal(getRaw(skip, 1, 2), '20');
  assert.equal(getRaw(skip, 2, 2), '4');
  const tr = pasteSpecial(sh, clip, { r: 5, c: 0 }, { what: 'all', op: 'none', skipBlanks: false, transpose: true });
  assert.deepEqual([getRaw(tr, 5, 0), getRaw(tr, 5, 2)], ['2', '4']);
  const fo = pasteSpecial(sh, clipOf(sh, { r1: 0, c1: 0, r2: 0, c2: 0 }), { r: 0, c: 2 }, { what: 'formulas', op: 'none', skipBlanks: false, transpose: false });
  assert.equal(getRaw(fo, 0, 2), '2');
  assert.equal(fo.fmt['0,2']?.b, true);
});
test('HYPERLINK shows its text and linkOf only allows safe schemes', () => {
  const sh = setCells(newSheet('a', 'S'), [{ r: 0, c: 0, raw: '=HYPERLINK("https://x.org","Site")' }, { r: 1, c: 0, raw: '=HYPERLINK("https://x.org")' }]);
  const wb = new Workbook([sh]);
  assert.equal(wb.get(0, 0, 0), 'Site');
  assert.equal(wb.get(0, 1, 0), 'https://x.org');
  assert.equal(linkOf('=HYPERLINK("javascript:alert(1)","x")'), null);
  assert.equal(linkOf('=HYPERLINK("example.com/a")'), 'https://example.com/a');
  assert.equal(linkOf('=HYPERLINK("mailto:a@b.c")'), 'mailto:a@b.c');
});
