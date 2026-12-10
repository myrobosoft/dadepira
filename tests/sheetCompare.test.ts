import test from 'node:test';
import assert from 'node:assert/strict';
import { compareSheets } from '../src/core/sheetCompare';

const labels = { title: 'Differences', sheetA: 'A', sheetB: 'B', cell: 'Cell', key: 'Key', column: 'Column', kind: 'Kind', changed: 'changed', onlyA: 'only in A', onlyB: 'only in B', none: 'No differences', summary: '{a} vs {b}: {n} rows ({c} changed, {oa} only A, {ob} only B)' };
const base = { header: true, ignoreCase: false, labels };

test('cell mode: changed, only-A and only-B cells are listed with addresses', () => {
  const a = [['x', 'y'], ['1', '2'], ['3', '']];
  const b = [['x', 'z'], ['1', '2'], ['3', '4'], ['5', '6']];
  const r = compareSheets(a, b, 'S1', 'S2', { ...base, mode: 'cell' });
  assert.equal(r.changed, 1);
  assert.equal(r.onlyB, 3);
  assert.equal(r.onlyA, 0);
  const body = r.grid.slice(4);
  assert.deepEqual(body[0], ['B1', 'y', 'z', 'changed']);
  assert.deepEqual(body[1], ['B3', '', '4', 'only in B']);
});

test('numbers equal as numbers (1 = 1.0 = "1,000" = 1000); case option', () => {
  const r = compareSheets([['1', '1,000', 'Abc']], [['1.0', '1000', 'abc']], 'a', 'b', { ...base, mode: 'cell' });
  assert.equal(r.changed, 1);
  const r2 = compareSheets([['Abc']], [['abc']], 'a', 'b', { ...base, mode: 'cell', ignoreCase: true });
  assert.equal(r2.changed, 0);
  assert.equal(r2.grid[4][0], 'No differences');
});

test('key mode finds changes even when rows are in a different order or were inserted', () => {
  const a = [['id', 'name', 'qty'], ['1', 'Ali', '5'], ['2', 'Reza', '7'], ['3', 'Sara', '9']];
  const b = [['id', 'name', 'qty'], ['3', 'Sara', '9'], ['9', 'New', '1'], ['1', 'Ali', '6']];
  const r = compareSheets(a, b, 'a', 'b', { ...base, mode: 'key', keyCols: ['id'] });
  assert.equal(r.changed, 1);
  assert.equal(r.onlyA, 1);
  assert.equal(r.onlyB, 1);
  const body = r.grid.slice(4);
  assert.deepEqual(body.find((x) => x[0] === '1'), ['1', 'qty', '5', '6', 'changed']);
  assert.deepEqual(body.find((x) => x[0] === '2'), ['2', '', '', '', 'only in A']);
  assert.deepEqual(body.find((x) => x[0] === '9'), ['9', '', '', '', 'only in B']);
  assert.ok(body.every((x) => x.length === 5));
});

test('identical sheets give a clear "no differences" result', () => {
  const g = [['a', 'b'], ['1', '2']];
  const r = compareSheets(g, g, 'a', 'b', { ...base, mode: 'cell' });
  assert.equal(r.total, 4);
  assert.equal(r.changed + r.onlyA + r.onlyB, 0);
});

test('key mode: combined key (first + last name), only the chosen columns are compared', () => {
  const a = [['first', 'last', 'natid', 'job', 'kids'], ['Ali', 'Ahmadi', '1', 'driver', '2'], ['Sara', 'Karimi', '2', 'nurse', '1']];
  const b = [['natid', 'kids', 'job', 'last', 'first'], ['2', '1', 'doctor', 'Karimi', 'Sara'], ['1', '3', 'driver', 'Ahmadi', 'Ali']];
  const r = compareSheets(a, b, 'last month', 'this month', { ...base, mode: 'key', keyCols: ['natid'], compareCols: ['job', 'kids'] });
  const body = r.grid.slice(4);
  assert.equal(r.changed, 2);
  assert.deepEqual(body.find((x) => x[1] === 'job'), ['2', 'job', 'nurse', 'doctor', 'changed']);
  assert.deepEqual(body.find((x) => x[1] === 'kids'), ['1', 'kids', '2', '3', 'changed']);
  const only = compareSheets(a, b, 'a', 'b', { ...base, mode: 'key', keyCols: ['first', 'last'], compareCols: ['job'] });
  assert.equal(only.changed, 1);
  assert.deepEqual(only.grid.slice(4)[0], ['Sara', 'Karimi', 'job', 'nurse', 'doctor', 'changed']);
});

test('key mode: a key column missing from one sheet is reported, not guessed', () => {
  const r = compareSheets([['a', 'b'], ['1', '2']], [['a', 'c'], ['1', '2']], 'x', 'y', { ...base, mode: 'key', keyCols: ['b'] });
  assert.deepEqual(r.missingKeys, ['b']);
});

test('key mode: a repeated ID is reported (only its first row is compared)', () => {
  const a = [['id', 'v'], ['1', 'x'], ['1', 'y'], ['2', 'z']];
  const b = [['id', 'v'], ['1', 'x'], ['2', 'z'], ['2', 'q']];
  const r = compareSheets(a, b, 'a', 'b', { ...base, mode: 'key', keyCols: ['id'] });
  assert.deepEqual(r.duplicates, [{ sheet: 'A', key: ['1'] }, { sheet: 'B', key: ['2'] }]);
  assert.equal(r.changed, 0);
});

import { compareSummary } from '../src/core/sheetCompare';
test('summary: counts, per-column changes, totals and % change', () => {
  const L = { title: 'T', rowsA: 'rA', rowsB: 'rB', added: 'add', removed: 'rem', changedRows: 'chg', unchanged: 'same', byColumn: 'by', column: 'col', changes: 'n', totalA: 'tA', totalB: 'tB', diff: 'd', pct: 'p', none: 'none' };
  const a = [['id', 'job', 'pay'], ['1', 'x', '100'], ['2', 'y', '200'], ['3', 'z', '300']];
  const b = [['id', 'job', 'pay'], ['1', 'x', '110'], ['2', 'q', '200'], ['4', 'w', '50']];
  const g = compareSummary(a, b, 'A', 'B', { mode: 'key', keyCols: ['id'], header: true, ignoreCase: false, labels: {} as never }, L)!;
  const row = (k: string) => g.find((r) => r[0] === k)!;
  assert.equal(row('add')[1], '1');
  assert.equal(row('rem')[1], '1');
  assert.equal(row('chg')[1], '2');
  assert.equal(row('same')[1], '0');
  assert.deepEqual(row('pay'), ['pay', '1', '600', '360', '-240', '-40%']);
  assert.deepEqual(row('job').slice(0, 2), ['job', '1']);
  assert.equal(row('job').length, 2); // text column: no totals
  assert.equal(compareSummary(a, b, 'A', 'B', { mode: 'cell', header: true, ignoreCase: false, labels: {} as never }, L), null);
});

test('marks: changed cells and new rows of the second sheet', () => {
  const a = [['id', 'job', 'pay'], ['1', 'x', '100'], ['2', 'y', '200']];
  const b = [['id', 'pay', 'job'], ['2', '200', 'q'], ['1', '110', 'x'], ['9', '5', 'n']];
  const r = compareSheets(a, b, 'A', 'B', { mode: 'key', keyCols: ['id'], header: true, ignoreCase: false, labels });
  const has = (row: number, col: number, kind: string) => r.marks!.some((m) => m.r === row && m.c === col && m.kind === kind);
  assert.ok(has(1, 2, 'changed'));   // id 2: job y → q (column order differs)
  assert.ok(has(2, 1, 'changed'));   // id 1: pay 100 → 110
  assert.ok(has(3, 0, 'new') && has(3, 2, 'new')); // id 9 only in B
  assert.equal(r.marks!.filter((m) => m.kind === 'changed').length, 2);
  const c = compareSheets([['a', 'b']], [['a', 'z'], ['n', 'm']], 'A', 'B', { mode: 'cell', header: false, ignoreCase: false, labels });
  assert.deepEqual(c.marks, [{ r: 0, c: 1, kind: 'changed' }, { r: 1, c: 0, kind: 'new' }, { r: 1, c: 1, kind: 'new' }]);
});

test('saved compare setups live on the sheet object and survive JSON', async () => {
  const { newSheet } = await import('../src/core/sheet');
  const sh = { ...newSheet('s', 'S'), compareSetups: [{ name: 'Monthly', mode: 'key' as const, keyCols: ['id'], offCols: ['note'], header: true, ignoreCase: false, summary: true, highlight: true }] };
  const back = JSON.parse(JSON.stringify(sh));
  assert.deepEqual(back.compareSetups, sh.compareSetups);
});
