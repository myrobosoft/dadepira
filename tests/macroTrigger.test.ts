import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matchChanges, parseTrigger, triggerCtx } from '../src/core/macroTrigger';

const ch = (sheet: string, r: number, c: number, value = 'x') => ({ sheet, r, c, old: '', value });

test('parse trigger texts', () => {
  assert.deepEqual(parseTrigger('Orders!B2:D50'), { sheet: 'Orders', rect: { r1: 1, c1: 1, r2: 49, c2: 3 } });
  assert.deepEqual(parseTrigger("'My sheet'!A1"), { sheet: 'My sheet', rect: { r1: 0, c1: 0, r2: 0, c2: 0 } });
  assert.deepEqual(parseTrigger('Orders'), { sheet: 'Orders', rect: null });
  assert.deepEqual(parseTrigger('C3:C9'), { sheet: null, rect: { r1: 2, c1: 2, r2: 8, c2: 2 } });
  assert.equal(parseTrigger('  '), null);
  assert.equal(parseTrigger('Orders!zzz zzz'), null);
});

test('matching changes by sheet and range', () => {
  const list = [ch('Orders', 1, 1), ch('Orders', 60, 1), ch('Other', 1, 1)];
  assert.equal(matchChanges(parseTrigger('Orders!B2:D50')!, list).length, 1);
  assert.equal(matchChanges(parseTrigger('orders')!, list).length, 2);
  assert.equal(matchChanges(parseTrigger('B2:D50')!, list).length, 2);
});

test('ctx for the macro', () => {
  const c = triggerCtx([ch('Orders', 1, 1, '5'), ch('Orders', 2, 1, '6')]) as { cell: string; value: string; count: number; cells: unknown[] };
  assert.equal(c.cell, 'Orders!B2');
  assert.equal(c.value, '5');
  assert.equal(c.count, 2);
  assert.equal(c.cells.length, 2);
});
