import test from 'node:test';
import assert from 'node:assert/strict';
import { newSheet, setCells, patchFmt, setBorders, borderSides } from '../src/core/sheet';

test('Borders menu: outline, inside, none', () => {
  let sh = setCells(newSheet('a', 'S'), [{ r: 0, c: 0, raw: '1' }]);
  const rc = { r1: 0, c1: 0, r2: 2, c2: 2 };
  sh = setBorders(sh, rc, 'outside');
  assert.equal(borderSides(sh.fmt['0,0']).split('').sort().join(''), 'lt');
  assert.equal(borderSides(sh.fmt['1,1']), '');
  assert.equal(borderSides(sh.fmt['2,2']).split('').sort().join(''), 'br');
  sh = setBorders(sh, rc, 'inside');
  assert.equal(borderSides(sh.fmt['1,1']).split('').sort().join(''), 'blrt');
  sh = setBorders(sh, rc, 'none');
  assert.equal(Object.keys(sh.fmt).length, 0);
});

test('strike, vertical align, indent, font, borders survive Excel export/import', async () => {
  const { workbookToXlsx, xlsxToSheets } = await import('../src/core/xlsx');
  let sh = setCells(newSheet('a', 'S'), [{ r: 0, c: 0, raw: 'x' }]);
  sh = patchFmt(sh, { r1: 0, c1: 0, r2: 0, c2: 0 }, { s: true, va: 'm', ind: 2, ff: 'Tahoma' });
  sh = setBorders(sh, { r1: 0, c1: 0, r2: 0, c2: 0 }, 'bottom', 3);
  const bytes = workbookToXlsx([sh]);
  const back = await xlsxToSheets(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, () => 'x');
  const f = back[0].fmt['0,0'];
  assert.equal(f.s, true); assert.equal(f.va, 'm'); assert.equal(f.ind, 2); assert.equal(f.ff, 'Tahoma');
  assert.equal(f.bds, 'b'); assert.equal(f.bdw, 3);
});
