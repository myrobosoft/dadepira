import test from 'node:test';
import assert from 'node:assert/strict';
import { newSheet, setCells, Workbook } from '../src/core/sheet';
import { applySubtotal, removeSubtotals, hasSubtotals } from '../src/core/subtotal';

const base = () => {
  const rows = [['Dept', 'Pay'], ['A', '10'], ['A', '20'], ['B', '5'], ['B', '7'], ['B', '8'], ['C', '100']];
  return setCells(newSheet('s', 'S'), rows.flatMap((r, i) => r.map((raw, c) => ({ r: i, c, raw }))));
};
const opts = { by: 0, fn: 9, cols: [1], replace: true, grand: true, header: true, label: (v: string) => `${v} Total`, grandLabel: () => 'Grand Total' };
const textOf = (sh: ReturnType<typeof base>) => (r: number, c: number) => sh.data[r]?.[c] ?? '';

test('subtotal inserts rows, grand total and groups', () => {
  const sh = base();
  const out = applySubtotal([sh], 's', { r1: 0, c1: 0, r2: 6, c2: 1 }, textOf(sh), opts);
  const s = out.all[0];
  assert.equal(out.rect.r2, 6 + 4);
  const wb = new Workbook(out.all);
  const col = (c: number) => s.data.map((_, r) => wb.text(0, r, c));
  assert.deepEqual(col(0), ['Dept', 'A', 'A', 'A Total', 'B', 'B', 'B', 'B Total', 'C', 'C Total', 'Grand Total']);
  assert.deepEqual(col(1), ['Pay', '10', '20', '30', '5', '7', '8', '20', '100', '100', '150']);
  assert.equal(s.groups?.length, 3);
  assert.equal(s.fmt['3,0']?.b, true);
  assert.equal(hasSubtotals(s, out.rect), true);
});

test('hidden detail rows are ignored by SUBTOTAL 109 and rerun replaces', () => {
  const sh = base();
  let out = applySubtotal([sh], 's', { r1: 0, c1: 0, r2: 6, c2: 1 }, textOf(sh), opts);
  const again = applySubtotal(out.all, 's', out.rect, (r, c) => out.all[0].data[r]?.[c] ?? '', { ...opts, fn: 1 });
  const wb = new Workbook(again.all);
  assert.equal(wb.text(0, 3, 1), '15');
  assert.equal(again.all[0].data.length, out.all[0].data.length);
  const rm = removeSubtotals(again.all, 's', again.rect);
  assert.equal(rm.rect.r2, 6);
  assert.deepEqual(rm.all[0].data.map((r) => r[0]), ['Dept', 'A', 'A', 'B', 'B', 'B', 'C']);
  assert.equal(rm.all[0].groups, undefined);
});

test('SUBTOTAL ignores nested subtotals and filtered / hidden rows', () => {
  let sh = base();
  sh = setCells(sh, [{ r: 8, c: 1, raw: '=SUBTOTAL(9,B2:B7)' }, { r: 9, c: 1, raw: '=SUBTOTAL(109,B2:B7)' }, { r: 10, c: 1, raw: '=SUM(B2:B7)' }]);
  sh = { ...sh, hiddenRows: [1] };
  const wb = new Workbook([sh]);
  assert.equal(wb.text(0, 8, 1), '150');
  assert.equal(wb.text(0, 9, 1), '140');
  const nested = setCells(sh, [{ r: 4, c: 1, raw: '=SUBTOTAL(9,B2:B4)' }, { r: 11, c: 1, raw: '=SUBTOTAL(9,B2:B6)' }]);
  assert.equal(new Workbook([nested]).text(0, 11, 1), String(10 + 20 + 5 + 8));
});
