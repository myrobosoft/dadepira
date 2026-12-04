import test from 'node:test';
import assert from 'node:assert/strict';
import { sampleColumns, stackColumns, looksSideBySide } from '../src/core/stack';
import type { Table } from '../src/core/types';

const t: Table = { name: 'w', columns: [{ name: 'A', type: 'real' }, { name: 'gap', type: 'text' }, { name: 'B', type: 'text' }, { name: 'C', type: 'real' }], rows: [[1, null, '2٫5', 7], [2, null, '۳', 8], [3, null, null, 9], [4, null, null, null]] };
test('finds sample columns, skips spacer, reads text numbers', () => {
  assert.deepEqual(sampleColumns(t), ['A', 'B', 'C']);
  assert.equal(looksSideBySide(t), true);
});
test('stacks unequal columns and drops blanks', () => {
  const l = stackColumns(t, ['A', 'B', 'C'], { table: 'w_long', value: 'v', group: 'g' });
  assert.equal(l.rows.length, 4 + 2 + 3);
  assert.deepEqual(l.rows.filter((r) => r[0] === 'B').map((r) => r[1]), [2.5, 3]);
});
import { stackBlocks } from '../src/core/stack';
test('blocks with group label, names and units rows (Origin style)', () => {
  const T: Table = { name: 'o', columns: ['', '', 'C', '', '', '', 'D', ''].map((n) => ({ name: n || 'x', type: 'text' as const })), rows: [] };
  // columns: Temp CO2 CH4 | gap | Temp CO2 CH4
  const cols = ['Column 1', 'Column 2', 'C', 'Column 4', 'Column 5', 'Column 6', 'D'];
  const t2: Table = { name: 'o', columns: cols.map((n) => ({ name: n, type: 'text' as const })), rows: [
    ['Temp', 'CO2', 'CH4', null, 'Temp', 'CO2', 'CH4'],
    ['C', '%', '%', null, 'C', '%', '%'],
    [67, 0.03273, 11.9766, null, 39, 0.04084, 0],
    [83, 0.024, 0.14265, null, 56, '4.37E-04', 0],
    [102, 0.01855, 0, null, null, null, null],
  ] };
  void T;
  const r = stackBlocks(t2, 'o_blocks', 'group')!;
  assert.equal(r.blocks, 2);
  assert.deepEqual(r.table.columns.map((c) => c.name), ['group', 'Temp (C)', 'CO2 (%)', 'CH4 (%)']);
  assert.equal(r.table.rows.length, 5);
  assert.equal(r.table.rows[4][2], 0.000437);
});
test('adjacent X/Y pairs without spacer, four header rows', () => {
  const names = ['Column 1', 'Column 2', 'Column 3', 'Column 4', 'Column 5', 'Column 6'];
  const t3: Table = { name: 'p', columns: names.map((n) => ({ name: n, type: 'text' as const })), rows: [
    [null, null, null, 'A', null, null],
    ['Temp', 'H2O', 'Temp', 'H2O', 'Temp', 'H2O'],
    ['C', 'Ion Current [A]', 'C', 'Ion Current [A]', 'C', 'Ion Current [A]'],
    [null, 'PdCaO/SiO2', null, 'CaO/SiO2', null, 'Pd/ZnO'],
    [23.0444, '1.11E-09', 21.5071, '1.79E-09', 22.8593, '1.43E-09'],
    [23.0649, '1.11E-09', 21.5274, '1.79E-09', 22.8797, '1.43E-09'],
  ] };
  const r = stackBlocks(t3, 'p_blocks', 'group')!;
  assert.equal(r.blocks, 3);
  assert.deepEqual(r.table.columns.map((c) => c.name), ['group', 'Temp (C)', 'H2O (Ion Current [A])']);
  assert.deepEqual([...new Set(r.table.rows.map((x) => x[0]))], ['PdCaO/SiO2', 'CaO/SiO2', 'Pd/ZnO']);
  assert.equal(r.table.rows.length, 6);
  assert.equal(r.table.rows[0][2], 1.11e-9);
});
