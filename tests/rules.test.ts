import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Workbook, newSheet, restructure, setCells } from '../src/core/sheet';
import type { Sheet } from '../src/core/sheet';
import { dvAt, dvItems, makeCf, shiftRectList, validateInput } from '../src/core/sheetRules';
import type { CfRule, DvRule } from '../src/core/sheetRules';

function sheetWith(vals: (string | number)[][]): Sheet {
  let sh = newSheet('s', 'Data');
  const edits: { r: number; c: number; raw: string }[] = [];
  vals.forEach((row, r) => row.forEach((v, c) => edits.push({ r, c, raw: String(v) })));
  sh = setCells(sh, edits);
  return sh;
}
const hostFor = (sh: Sheet) => {
  const wb = new Workbook([sh]);
  return { wb, host: { get: (r: number, c: number) => wb.get(0, r, c), evalAt: (f: string, r: number, c: number) => wb.evalAt(0, f, r, c) } };
};
const rect = (r1: number, c1: number, r2: number, c2: number) => ({ r1, c1, r2, c2 });

test('cell rules: greater than, between, text, duplicates, top N', () => {
  const sh = sheetWith([[5, 'apple'], [20, 'Apple'], [35, 'pear'], [20, 'plum']]);
  const { host } = hostFor(sh);
  const R = (p: Partial<CfRule>): CfRule => ({ id: 'x', rect: rect(0, 0, 3, 1), kind: 'cell', bg: '#ff0000', ...p });
  let f = makeCf([R({ op: 'gt', a: '10' })], host, 4, 2)!;
  assert.equal(f(0, 0), undefined);
  assert.equal(f(1, 0)?.bg, '#ff0000');
  f = makeCf([R({ op: 'between', a: '10', b: '30' })], host, 4, 2)!;
  assert.deepEqual([0, 1, 2, 3].map((r) => !!f(r, 0)), [false, true, false, true]);
  f = makeCf([R({ op: 'text', a: 'APP' })], host, 4, 2)!;
  assert.deepEqual([0, 1, 2, 3].map((r) => !!f(r, 1)), [true, true, false, false]);
  f = makeCf([R({ op: 'dup' })], host, 4, 2)!;
  assert.deepEqual([0, 1, 2, 3].map((r) => !!f(r, 0)), [false, true, false, true]);
  assert.equal(!!f(0, 1) && !!f(1, 1), true, 'apple/Apple are duplicates ignoring case');
  f = makeCf([R({ op: 'top', n: 1 })], host, 4, 2)!;
  assert.deepEqual([0, 1, 2, 3].map((r) => !!f(r, 0)), [false, false, true, false]);
  f = makeCf([R({ op: 'above' })], host, 4, 2)!;
  assert.deepEqual([0, 1, 2, 3].map((r) => !!f(r, 0)), [false, false, true, false]);
});

test('custom formula rule is relative to the top-left cell of the range (whole-row highlight)', () => {
  const sh = sheetWith([['a', 5], ['b', 50], ['c', 7]]);
  const { host } = hostFor(sh);
  const f = makeCf([{ id: 'x', rect: rect(0, 0, 2, 1), kind: 'cell', op: 'formula', a: '=$B1>10', bg: '#00ff00' }], host, 3, 2)!;
  assert.deepEqual([0, 1, 2].map((r) => [!!f(r, 0), !!f(r, 1)]), [[false, false], [true, true], [false, false]]);
});

test('color scale and data bars', () => {
  const sh = sheetWith([[0], [50], [100]]);
  const { host } = hostFor(sh);
  const sc = makeCf([{ id: 's', rect: rect(0, 0, 2, 0), kind: 'scale', colors: ['#000000', '#ffffff'] }], host, 3, 1)!;
  assert.equal(sc(0, 0)?.bg, '#000000');
  assert.equal(sc(2, 0)?.bg, '#ffffff');
  assert.equal(sc(1, 0)?.bg, '#808080');
  const bar = makeCf([{ id: 'b', rect: rect(0, 0, 2, 0), kind: 'bar' }], host, 3, 1)!;
  assert.equal(bar(1, 0)?.bar?.pct, 50);
  assert.equal(bar(2, 0)?.bar?.pct, 100);
});

test('earlier rule wins per property', () => {
  const sh = sheetWith([[50]]);
  const { host } = hostFor(sh);
  const f = makeCf([{ id: '1', rect: rect(0, 0, 0, 0), kind: 'cell', op: 'gt', a: '10', bg: '#111111' }, { id: '2', rect: rect(0, 0, 0, 0), kind: 'cell', op: 'gt', a: '1', bg: '#222222', fg: '#333333' }], host, 1, 1)!;
  assert.deepEqual([f(0, 0)?.bg, f(0, 0)?.fg], ['#111111', '#333333']);
});

test('rules follow inserted / deleted rows and columns', () => {
  const rule: CfRule = { id: 'x', rect: rect(2, 1, 5, 3), kind: 'cell', op: 'gt', a: '1' };
  assert.deepEqual(shiftRectList([rule], 'row', 0, 2)[0].rect, rect(4, 1, 7, 3));
  assert.deepEqual(shiftRectList([rule], 'row', 3, 1)[0].rect, rect(2, 1, 6, 3));
  assert.deepEqual(shiftRectList([rule], 'row', 2, -2)[0].rect, rect(2, 1, 3, 3));
  assert.deepEqual(shiftRectList([rule], 'col', 0, -1)[0].rect, rect(2, 0, 5, 2));
  assert.equal(shiftRectList([rule], 'row', 2, -4).length, 0);
  let sh = newSheet('s', 'S');
  sh = { ...sh, cf: [rule], dv: [{ id: 'd', rect: rect(0, 0, 0, 0), kind: 'list', op: 'between', a: '', b: '', list: 'a,b', blank: true, alert: 'stop', msg: '' }] };
  const out = restructure([sh], 's', 'row', 0, 3)[0];
  assert.deepEqual(out.cf![0].rect, rect(5, 1, 8, 3));
  assert.deepEqual(out.dv![0].rect, rect(3, 0, 3, 0));
});

test('validation: list (typed and range), numbers, length, custom, blanks', () => {
  const sh = sheetWith([['red'], ['green'], ['blue']]);
  const wb = new Workbook([sh]);
  const host = { range: (name: string | null, rc: { r1: number; c1: number; r2: number; c2: number }) => { void name; const o = []; for (let r = rc.r1; r <= rc.r2; r++) o.push(wb.get(0, r, rc.c1)); return o; }, evalAt: (f: string, r: number, c: number) => wb.evalAt(0, f, r, c) };
  const base: DvRule = { id: 'd', rect: rect(0, 5, 9, 5), kind: 'list', op: 'between', a: '', b: '', list: 'yes, no', blank: true, alert: 'stop', msg: '' };
  assert.equal(validateInput(base, 'YES', host, 0, 5), null);
  assert.notEqual(validateInput(base, 'maybe', host, 0, 5), null);
  assert.equal(validateInput(base, '', host, 0, 5), null);
  assert.notEqual(validateInput({ ...base, blank: false }, '', host, 0, 5), null);
  const fromRange = { ...base, list: '=A1:A3' };
  assert.deepEqual(dvItems(fromRange, host), ['red', 'green', 'blue']);
  assert.equal(validateInput(fromRange, 'green', host, 0, 5), null);
  const whole: DvRule = { ...base, kind: 'whole', op: 'between', a: '1', b: '10' };
  assert.equal(validateInput(whole, '5', host, 0, 5), null);
  assert.notEqual(validateInput(whole, '11', host, 0, 5), null);
  assert.notEqual(validateInput(whole, '2.5', host, 0, 5), null);
  assert.notEqual(validateInput(whole, 'abc', host, 0, 5), null);
  assert.equal(validateInput(whole, '۷', host, 0, 5), null, 'Persian digits are numbers');
  const len: DvRule = { ...base, kind: 'length', op: 'le', a: '3' };
  assert.equal(validateInput(len, 'abc', host, 0, 5), null);
  assert.notEqual(validateInput(len, 'abcd', host, 0, 5), null);
  const dec: DvRule = { ...base, kind: 'decimal', op: 'gt', a: '0', msg: 'must be > 0' };
  assert.equal(validateInput(dec, '-1', host, 0, 5), 'must be > 0');
  assert.equal(validateInput(dec, '=A1', host, 0, 5), null, 'formulas are not checked');
  const date: DvRule = { ...base, kind: 'date', op: 'ge', a: '1405/01/01' };
  assert.equal(validateInput(date, '1405/02/01', host, 0, 5), null);
  assert.notEqual(validateInput(date, '1404/02/01', host, 0, 5), null);
  assert.equal(dvAt([base], 3, 5)?.id, 'd');
  assert.equal(dvAt([base], 3, 4), undefined);
});

test('validation: a custom formula is relative to the first cell of the range (Excel behaviour)', () => {
  const sh = sheetWith([[1, 'x'], [2, 'y'], [3, 'z']]);
  const wb = new Workbook([sh]);
  const host = { range: () => [], evalAt: (f: string, r: number, c: number) => wb.evalAt(0, f, r, c) };
  // rule for B1:B3: the cell to the left must be odd. The formula is written for B1 and shifts down with the cell.
  const rule: DvRule = { id: 'c', rect: rect(0, 1, 2, 1), kind: 'custom', op: 'between', a: '=ISODD(A1)', b: '', list: '', blank: true, alert: 'stop', msg: '' };
  assert.equal(validateInput(rule, 'q', host, 0, 1), null, 'B1: A1 = 1 is odd');
  assert.notEqual(validateInput(rule, 'q', host, 1, 1), null, 'B2: A2 = 2 is even');
  assert.equal(validateInput(rule, 'q', host, 2, 1), null, 'B3: A3 = 3 is odd');
});
