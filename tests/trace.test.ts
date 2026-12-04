import test from 'node:test';
import assert from 'node:assert/strict';
import { newSheet, setCells } from '../src/core/sheet';
import { dependents, formulaRefs, precedents } from '../src/core/trace';

test('formula references', () => {
  assert.deepEqual(formulaRefs('=A1+SUM($B$2:C4)+"D9"').map((h) => h.rect), [{ r1: 0, c1: 0, r2: 0, c2: 0 }, { r1: 1, c1: 1, r2: 3, c2: 2 }]);
  assert.equal(formulaRefs("='My Sheet'!B2*Data!C3")[0].sheet, 'My Sheet');
  assert.deepEqual(formulaRefs('=LOG10(5)'), []);
  assert.deepEqual(formulaRefs('plain A1'), []);
});
test('precedents and dependents', () => {
  const sh = setCells(newSheet('s', 'S'), [{ r: 0, c: 0, raw: '1' }, { r: 1, c: 0, raw: '=A1*2' }, { r: 2, c: 0, raw: '=SUM(A1:A2)' }, { r: 3, c: 0, raw: '=Other!A1' }]);
  assert.deepEqual(precedents(sh, 2, 0), [{ r1: 0, c1: 0, r2: 1, c2: 0 }]);
  assert.deepEqual(dependents(sh, 0, 0).map((r) => r.r1), [1, 2]);
  assert.deepEqual(precedents(sh, 3, 0), []);
});
