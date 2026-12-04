import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { pivotData } from '../src/core/pivot';

const result = { columns: ['city', 'cat', 'amount'] };
const rows = [
  ['A', 'x', 10], ['A', 'x', 30], ['A', 'y', 5],
  ['B', 'x', 20], ['B', 'y', 40], ['B', 'y', null],
  [null, 'x', 1],
];

describe('pivot', () => {
  test('sum with totals', () => {
    const p = pivotData(result, rows, { rowField: 'city', colField: 'cat', valueField: 'amount', agg: 'sum' });
    assert.deepEqual(p.rows, ['A', 'B', '(empty)']);
    assert.deepEqual(p.cols, ['x', 'y']);
    assert.deepEqual(p.cells, [[40, 5], [20, 40], [1, null]]);
    assert.deepEqual(p.rowTotals, [45, 60, 1]);
    assert.deepEqual(p.colTotals, [61, 45]);
    assert.equal(p.grandTotal, 106);
  });
  test('average totals are true averages', () => {
    const p = pivotData(result, rows, { rowField: 'city', colField: 'cat', valueField: 'amount', agg: 'avg' });
    assert.equal(p.cells[0][0], 20);
    assert.equal(p.rowTotals[0], 15); // (10+30+5)/3, not (20+5)/2
  });
  test('count counts rows, nulls included', () => {
    const p = pivotData(result, rows, { rowField: 'city', colField: 'cat', valueField: 'amount', agg: 'count' });
    assert.equal(p.cells[1][1], 2);
    assert.equal(p.grandTotal, 7);
  });
  test('no column field gives a single column; sort and top N', () => {
    const p = pivotData(result, rows, { rowField: 'city', valueField: 'amount', agg: 'sum', sort: 'desc', limit: 2 });
    assert.deepEqual(p.rows, ['B', 'A']);
    assert.equal(p.cols.length, 1);
    assert.deepEqual(p.cells, [[60], [45]]);
  });
  test('too many columns keeps the biggest', () => {
    const many = Array.from({ length: 40 }, (_, i) => ['r', 'c' + i, i + 1]);
    const p = pivotData(result, many, { rowField: 'city', colField: 'cat', valueField: 'amount', agg: 'sum' });
    assert.equal(p.cols.length, 24);
    assert.ok(p.colsTruncated);
    assert.ok(p.cols.includes('c39') && !p.cols.includes('c0'));
  });
});
