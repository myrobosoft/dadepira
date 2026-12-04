import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  admitRows, auditTable, checkRow, checkValue, defaultCell, describeError, dropFromDesign, fillRow, nextAuto, normalizeDesign,
  renameColumnInDesign, renameTableInDesign, summarizeRefused,
} from '../src/core/tableDesign';
import type { Table } from '../src/core/types';

const people = (): Table => ({
  name: 'People', pk: ['ID'],
  columns: [
    { name: 'ID', type: 'integer', spec: { auto: true } },
    { name: 'Name', type: 'text', spec: { required: true, minLen: 2, maxLen: 20 } },
    { name: 'Age', type: 'integer', spec: { min: 0, max: 120 } },
    { name: 'Email', type: 'text', spec: { unique: true, pattern: '[^@ ]+@[^@ ]+\\.[a-z]+' } },
    { name: 'Dept', type: 'text', spec: { list: ['Sales', 'IT'], default: 'IT' } },
    { name: 'City', type: 'text', spec: { lookup: { table: 'Cities', column: 'Name' } } },
    { name: 'Since', type: 'date', spec: { default: '=today' } },
  ],
  rows: [
    [1, 'Ada', 36, 'ada@x.org', 'IT', 'Tehran', '2020-01-01'],
    [2, 'Bob', 41, 'bob@x.org', 'Sales', 'Shiraz', '2021-02-02'],
  ],
});
const cities = (): Table => ({ name: 'Cities', columns: [{ name: 'Name', type: 'text' }], rows: [['Tehran'], ['Shiraz']] });
const codes = (t: Table, col: number, v: string | number | null, row: number | null = null) => checkValue(t, col, v, row, [cities()]).map((e) => e.code);

test('autonumber, defaults and new rows', () => {
  const t = people();
  assert.equal(nextAuto(t, 0), 3);
  const now = new Date(2026, 10, 29);
  assert.equal(defaultCell(t.columns[6], now), '2026-11-29');
  assert.equal(defaultCell({ name: 'd', type: 'jdate', spec: { default: '=today' } }, now), '1405/09/08');
  const r = fillRow(t, [null, 'Cy', null, 'cy@x.org', null, null, null], now);
  assert.deepEqual(r, [3, 'Cy', null, 'cy@x.org', 'IT', null, '2026-11-29']);
  // two new rows in one go get 3 and 4; a free given number is kept, a taken one is replaced
  const adm = admitRows(t, [[null, 'Di', 20, 'di@x.org', 'IT', 'Tehran', null], [null, 'Ed', 22, 'ed@x.org', 'Sales', 'Shiraz', null]], [cities()], now);
  assert.deepEqual(adm.rows.map((x) => x[0]), [3, 4]);
  assert.equal(fillRow(t, [9, 'x'])[0], 9);
  assert.equal(fillRow(t, [1, 'x'])[0], 3);
});

test('cell rules: required, limits, pattern, list, lookup, unique, primary key', () => {
  const t = people();
  assert.deepEqual(codes(t, 1, null), ['required']);
  assert.deepEqual(codes(t, 1, 'A'), ['minLen']);
  assert.deepEqual(codes(t, 1, 'x'.repeat(21)), ['maxLen']);
  assert.deepEqual(codes(t, 2, 130), ['max']);
  assert.deepEqual(codes(t, 2, -1), ['min']);
  assert.deepEqual(codes(t, 3, 'nope'), ['pattern']);
  assert.deepEqual(codes(t, 3, 'ada@x.org'), ['unique']);
  assert.deepEqual(codes(t, 3, 'ada@x.org', 0), []); // the same row may keep its own value
  assert.deepEqual(codes(t, 4, 'HR'), ['list']);
  assert.deepEqual(codes(t, 4, 'sales'), []); // case does not matter
  assert.deepEqual(codes(t, 5, 'Paris'), ['lookup']);
  assert.deepEqual(codes(t, 5, 'tehran'), []);
  assert.deepEqual(codes(t, 5, null), []); // not required → may stay empty
  assert.deepEqual(codes(t, 0, 2), ['unique']); // autonumber counts as unique
  const e = checkValue(t, 5, 'Paris', null, [cities()])[0];
  assert.match(describeError(t, e, false), /must exist in Cities\.Name/);
  assert.match(describeError(t, e, true), /باید در Cities\.Name/);
  assert.equal(describeError(t, { ...e, custom: 'Pick a known city' }, false), 'Pick a known city');
});

test('composite primary key', () => {
  const t: Table = { name: 'Enrol', pk: ['Student', 'Course'], columns: [{ name: 'Student', type: 'text' }, { name: 'Course', type: 'text' }, { name: 'Grade', type: 'integer' }], rows: [['a', 'x', 1], ['a', 'y', 2]] };
  assert.deepEqual(checkRow(t, ['a', 'z', 3], null).map((e) => e.code), []);
  assert.deepEqual(checkRow(t, ['A', 'X', 3], null).map((e) => e.code), ['pk']); // same pair, case-insensitive
  assert.deepEqual(checkRow(t, ['a', null, 3], null).map((e) => e.code), ['pkEmpty']);
  assert.deepEqual(checkRow(t, ['a', 'x', 3], 0).map((e) => e.code), []); // editing row 0 itself
  const dup: Table = { ...t, rows: [...t.rows, ['a', 'x', 9]] };
  const bad = auditTable(dup);
  assert.deepEqual(bad.map((b) => [b.row, b.code]), [[0, 'pk'], [2, 'pk']]);
});

test('admitRows refuses bad rows with reasons and keeps the good ones', () => {
  const t = people();
  const adm = admitRows(t, [
    [null, 'Fay', 30, 'fay@x.org', 'IT', 'Tehran', null],
    [null, 'Gus', 200, 'gus@x.org', 'IT', 'Tehran', null], // age too big
    [null, 'Hal', 30, 'fay@x.org', 'IT', 'Tehran', null], // e-mail repeats the row accepted just before
  ], [cities()]);
  assert.equal(adm.rows.length, 1);
  assert.deepEqual(adm.refused.map((x) => [x.index, x.errors[0].code]), [[1, 'max'], [2, 'unique']]);
  assert.match(summarizeRefused(t, adm.refused, false), /^2 row\(s\) refused \(row 2: "Age" must be at most 120/);
  // a table without any design is passed through untouched
  const plain: Table = { name: 'P', columns: [{ name: 'a', type: 'text' }], rows: [] };
  assert.deepEqual(admitRows(plain, [['x'], [null]]).rows, [['x'], [null]]);
});

test('renames and deletes keep the design consistent', () => {
  const tabs = [people(), cities()];
  const a = renameColumnInDesign(tabs, 'Cities', 'Name', 'Title');
  assert.equal(a[0].columns[5].spec!.lookup!.column, 'Title');
  const b = renameColumnInDesign(tabs, 'People', 'ID', 'Key');
  assert.deepEqual(b[0].pk, ['Key']);
  const c = renameTableInDesign(tabs, 'Cities', 'Towns');
  assert.equal(c[0].columns[5].spec!.lookup!.table, 'Towns');
  const d = dropFromDesign(tabs, 'Cities');
  assert.equal(d[0].columns[5].spec!.lookup, undefined);
  const e = dropFromDesign(tabs, 'People', 'ID');
  assert.equal(e[0].pk, undefined);
});

test('normalizeDesign drops empty rules, autonumber on non-integers and unknown key columns', () => {
  const t: Table = { name: 'T', pk: ['x', 'ghost'], columns: [{ name: 'x', type: 'text', spec: { auto: true, required: false, list: [], default: '' } }, { name: 'y', type: 'integer', spec: { auto: true, min: 1 } }], rows: [] };
  const n = normalizeDesign(t);
  assert.equal(n.columns[0].spec, undefined);
  assert.deepEqual(n.columns[1].spec, { auto: true, min: 1 });
  assert.deepEqual(n.pk, ['x']);
});

test('the design survives a JSON round trip of the table (project file)', () => {
  const t = people();
  const back = JSON.parse(JSON.stringify(t)) as Table;
  assert.deepEqual(back, t);
});
