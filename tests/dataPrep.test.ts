import test from 'node:test';
import assert from 'node:assert/strict';
import { findOutliers, imputeColumn, missingCount, treatOutliers } from '../src/core/dataPrep';
import type { Table } from '../src/core/types';

const T = (vals: (number | string | null)[], type: 'real' | 'integer' | 'text' = 'real'): Table => ({ name: 't', columns: [{ name: 'x', type }], rows: vals.map((v) => [v]) });
const col = (r: { rows: unknown[][] } | { error: string }) => ('rows' in r ? r.rows.map((x) => x[0]) : r);

test('mean / median / mode / constant', () => {
  const t = T([1, null, 3, null, 8]);
  assert.equal(missingCount(t, 0), 2);
  assert.deepEqual(col(imputeColumn(t, 0, 'mean')), [1, 4, 3, 4, 8]);
  assert.deepEqual(col(imputeColumn(t, 0, 'median')), [1, 3, 3, 3, 8]);
  assert.deepEqual(col(imputeColumn(T(['a', null, 'b', 'a']), 0, 'mode')), ['a', 'a', 'b', 'a']);
  assert.deepEqual(col(imputeColumn(t, 0, 'constant', 0)), [1, 0, 3, 0, 8]);
  assert.deepEqual(imputeColumn(T(['a', null], 'text'), 0, 'mean'), { error: 'not_numeric' });
});
test('previous, next and linear interpolation (no extrapolation)', () => {
  const t = T([null, 2, null, null, 8, null]);
  assert.deepEqual(col(imputeColumn(t, 0, 'previous')), [null, 2, 2, 2, 8, 8]);
  assert.deepEqual(col(imputeColumn(t, 0, 'next')), [2, 2, 8, 8, 8, null]);
  assert.deepEqual(col(imputeColumn(t, 0, 'linear')), [null, 2, 4, 6, 8, null]);
});
test('integer columns stay integer', () => {
  assert.deepEqual(col(imputeColumn(T([1, null, 2], 'integer'), 0, 'mean')), [1, 2, 2]);
});
test('IQR outliers and their treatment', () => {
  const t = T([10, 11, 12, 11, 10, 12, 11, 50, 11, -30]);
  const o = findOutliers(t, 0, 'iqr')!;
  assert.deepEqual(o.indices, [7, 9]);
  assert.equal(treatOutliers(t, 0, o, 'empty').rows.filter((r) => r[0] === null).length, 2);
  assert.equal(treatOutliers(t, 0, o, 'remove').rows.length, 8);
  const clipped = treatOutliers(t, 0, o, 'clip').rows.map((r) => r[0] as number);
  assert.equal(clipped[7], o.high); assert.equal(clipped[9], o.low);
});
test('z-score method and too few values', () => {
  assert.ok(findOutliers(T([1, 2, 3]), 0) === null);
  const o = findOutliers(T([...Array(30).fill(5), 5.1, 4.9, 100]), 0, 'z', 3)!;
  assert.deepEqual(o.indices, [32]);
});
