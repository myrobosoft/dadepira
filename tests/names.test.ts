import test from 'node:test';
import assert from 'node:assert/strict';
import { Workbook, newSheet, setCells } from '../src/core/sheet';

test('defined names work in formulas, also across sheets', () => {
  let a = setCells(newSheet('a', 'Data'), [{ r: 0, c: 0, raw: '2' }, { r: 1, c: 0, raw: '3' }, { r: 0, c: 1, raw: '=SUM(Nums)*Rate' }]);
  a = { ...a, names: { Nums: '=Data!$A$1:$A$2', Rate: '=Data!$A$1' } };
  const b = setCells(newSheet('b', 'Other'), [{ r: 0, c: 0, raw: '=SUM(Nums)' }, { r: 1, c: 0, raw: '=Rate+1' }]);
  const wb = new Workbook([a, b]);
  assert.equal(wb.get(0, 0, 1), 10);
  assert.equal(wb.get(1, 0, 0), 5);
  assert.equal(wb.get(1, 1, 0), 3);
});
