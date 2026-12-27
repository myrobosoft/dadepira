import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyGrid, buildGrid, parseAmount, parseBlock } from '../src/core/planGrid';
import type { Cell, Table } from '../src/core/types';

const plan = (rows: Cell[][], weighted = false): Table => ({
  name: 'plan',
  columns: [{ name: 'item', type: 'text' }, { name: 'mno', type: 'integer' }, { name: 'month', type: 'text' }, { name: 'plan', type: 'real' }, { name: 'actual', type: 'real' }, ...(weighted ? [{ name: 'w', type: 'real' as const }] : [])],
  rows,
});

test('grid: items in order, at least twelve months with their labels', () => {
  const g = buildGrid(plan([['B', 2, 'two', 5, null], ['A', 1, 'one', 3, 4], ['B', 1, 'one', 1, 1]]), ['C', 'A']);
  assert.deepEqual(g.items, ['B', 'A', 'C']);
  assert.equal(g.months.length, 12);
  assert.deepEqual(g.months.slice(0, 3), [{ no: 1, label: 'one' }, { no: 2, label: 'two' }, { no: 3, label: '03' }]);
  assert.deepEqual(g.cell('B', 2), { rows: [0], plan: 5, actual: null, budget: null, cost: null });
  assert.deepEqual(g.cell('C', 1), { rows: [], plan: null, actual: null, budget: null, cost: null });
});

test('apply: changes existing rows, adds a missing month, ignores what did not change', () => {
  const t = plan([['A', 1, 'one', 3, 4, 1]], true);
  const r = applyGrid(t, [
    { item: 'A', month: 1, field: 'plan', value: 3 },
    { item: 'A', month: 1, field: 'actual', value: null },
    { item: 'A', month: 2, field: 'plan', value: 7 },
    { item: 'A', month: 2, field: 'actual', value: 2 },
    { item: 'A', month: 3, field: 'plan', value: null },
  ]);
  assert.deepEqual(r.rows, [['A', 1, 'one', 3, null, 1], ['A', 2, '02', 7, 2, 1]]);
  assert.equal(r.changed, 3);
  assert.deepEqual(t.rows, [['A', 1, 'one', 3, 4, 1]], 'the input is not modified');
});

test('apply: a month with two records is left alone', () => {
  const t = plan([['A', 1, 'one', 3, 1], ['A', 1, 'one', 2, 1]]);
  assert.deepEqual(buildGrid(t).cell('A', 1), { rows: [0, 1], plan: 5, actual: 2, budget: null, cost: null });
  assert.equal(applyGrid(t, [{ item: 'A', month: 1, field: 'plan', value: 9 }]).changed, 0);
});

test('amounts: Persian digits, thousands separators, decimals', () => {
  assert.equal(parseAmount('۱۲'), 12);
  assert.equal(parseAmount('1,500'), 1500);
  assert.equal(parseAmount('۱٬۲۳۴٬۵۶۷'), 1234567);
  assert.equal(parseAmount('1,234.5'), 1234.5);
  assert.equal(parseAmount('2,5'), 2.5);
  assert.equal(parseAmount('۲٫۵'), 2.5);
  assert.equal(parseAmount('  '), null);
  assert.equal(parseAmount('-1'), 'bad');
  assert.equal(parseAmount('x'), 'bad');
});

test('pasted block from a spreadsheet', () => {
  assert.deepEqual(parseBlock('1\t2\r\n3\t\r\n'), [['1', '2'], ['3', '']]);
  assert.equal(parseBlock('12'), null, 'a single value is an ordinary paste');
});
