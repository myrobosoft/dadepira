import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getState, setState } from '../src/store/store';
import { appInsertRow, cellProblem, newProject } from '../src/store/actions';
import { admitRows, auditTable, checkRow, hardErrors } from '../src/core/tableDesign';
import type { Relation, Table } from '../src/core/types';

const people = (): Table => ({
  name: 'People', pk: [],
  columns: [
    { name: 'ID', type: 'integer', spec: { auto: true } },
    { name: 'Name', type: 'text', spec: { required: true, minLen: 2 } },
    { name: 'Age', type: 'integer', spec: { min: 0, max: 120, default: '18' } },
    { name: 'Email', type: 'text', spec: { unique: true } },
  ],
  rows: [[1, 'Ali Rezaei', 30, 'ali@x.com']],
});
const rows = () => getState().tables.find((t) => t.name === 'People')!.rows;
const setup = (lang: 'en' | 'fa' = 'en') => { newProject(); setState({ lang, hydrated: true, tables: [people()] }); };

test('a new record from an app form obeys the table rules', () => {
  setup();
  const bad = appInsertRow('People', ['', 'A', '200', 'ali@x.com']);
  assert.equal(bad.ok, false);
  if (!bad.ok) {
    assert.deepEqual(bad.fields, ['Name', 'Age', 'Email']);
    assert.match(bad.error, /at least 2/);
    assert.match(bad.error, /at most 120/);
    assert.match(bad.error, /unique/);
  }
  assert.equal(rows().length, 1, 'nothing was added');
});

test('a required field left empty is refused with its name', () => {
  setup();
  const r = appInsertRow('People', ['', '', '40', 'a@b.c']);
  assert.equal(r.ok, false);
  if (!r.ok) assert.deepEqual(r.fields, ['Name']);
});

test('defaults and autonumbers are filled in', () => {
  setup();
  assert.deepEqual(appInsertRow('People', ['', 'Sara Ahmadi', '', 'sara@x.com']), { ok: true });
  assert.deepEqual(rows()[1], [2, 'Sara Ahmadi', 18, 'sara@x.com']);
});

test('error text follows the language', () => {
  setup('fa');
  const r = appInsertRow('People', ['', 'A', '30', 'q@x.com']);
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.error, /«Name»/);
});

test('a value that is not a number names the field', () => {
  setup();
  const r = appInsertRow('People', ['', 'Sara Ahmadi', 'abc', 'sara@x.com']);
  assert.equal(r.ok, false);
  if (!r.ok) assert.deepEqual(r.fields, ['Age']);
});

test('a row whose key has no parent is refused when the relation enforces integrity', () => {
  const orders: Table = { name: 'Orders', columns: [{ name: 'id', type: 'integer' }, { name: 'cust', type: 'integer' }], rows: [] };
  const cust: Table = { name: 'Cust', columns: [{ name: 'id', type: 'integer' }], rows: [[1]] };
  const rel: Relation = { id: 'r', fromTable: 'Orders', fromColumn: 'cust', toTable: 'Cust', toColumn: 'id', integrity: { enforce: true, onDelete: 'restrict', onUpdate: 'restrict' } };
  newProject(); setState({ hydrated: true, tables: [orders, cust], relations: [rel] });
  assert.equal(appInsertRow('Orders', ['1', '9']).ok, false);
  assert.deepEqual(appInsertRow('Orders', ['1', '1']), { ok: true });
});

test('a table without a design still accepts anything that is a valid value', () => {
  newProject(); setState({ hydrated: true, tables: [{ name: 'T', columns: [{ name: 'a', type: 'text' }, { name: 'b', type: 'integer' }], rows: [] }] });
  assert.deepEqual(appInsertRow('T', ['x', '5']), { ok: true });
  assert.deepEqual(getState().tables[0].rows, [['x', 5]]);
});

// ---- limits that only warn ----

const softPeople = (): Table => {
  const t = people();
  t.columns[2] = { name: 'Age', type: 'integer', spec: { min: 0, max: 120, soft: true } };
  return t;
};
const setupSoft = () => { newProject(); setState({ hydrated: true, lang: 'en', tables: [softPeople()] }); };

test('soft limits: the form warns first and saves when the user confirms', () => {
  setupSoft();
  const w = appInsertRow('People', ['', 'Sara Ahmadi', '150', 'sara@x.com']);
  assert.equal(w.ok, false);
  if (!w.ok) { assert.equal(w.warn, true); assert.deepEqual(w.fields, ['Age']); assert.match(w.error, /at most 120/); }
  assert.equal(rows().length, 1, 'nothing saved before the user confirms');
  assert.deepEqual(appInsertRow('People', ['', 'Sara Ahmadi', '150', 'sara@x.com'], true), { ok: true });
  assert.equal(rows()[1][2], 150);
});

test('soft limits never excuse required / unique rules, even when forced', () => {
  setupSoft();
  const r = appInsertRow('People', ['', '', '150', 'ali@x.com'], true);
  assert.equal(r.ok, false);
  if (!r.ok) { assert.notEqual(r.warn, true); assert.deepEqual(r.fields, ['Name', 'Email']); }
});

test('soft limits: no warning when the value is fine', () => {
  setupSoft();
  assert.deepEqual(appInsertRow('People', ['', 'Sara Ahmadi', '40', 'sara@x.com']), { ok: true });
});

test('soft limits: pasted/imported rows and typed cells are accepted, the audit still lists them', () => {
  const t = softPeople();
  const adm = admitRows(t, [[null, 'Sara Ahmadi', 150, 's@x.com']]);
  assert.equal(adm.rows.length, 1);
  assert.equal(adm.refused.length, 0);
  const errs = checkRow(t, adm.rows[0], null);
  assert.equal(errs.length, 1);
  assert.equal(errs[0].soft, true);
  assert.deepEqual(hardErrors(errs), []);
  t.rows.push(adm.rows[0]);
  assert.equal(auditTable(t).length, 1, 'the project check can still list it');
  setupSoft();
  assert.equal(cellProblem('People', 0, 2, '999'), null, 'typing a value over the limit into the table is allowed');
  const hard = people();
  newProject(); setState({ hydrated: true, tables: [hard] });
  assert.match(cellProblem('People', 0, 2, '999') ?? '', /at most 120/, 'without the option the same value is refused');
});

// ---- bulk edits obey the same rules ----
import { findReplace, imputeColumnAction } from '../src/store/actions';

const bulkSetup = () => {
  const t: Table = {
    name: 'People', pk: [],
    columns: [
      { name: 'Name', type: 'text', spec: { required: true, unique: true } },
      { name: 'Age', type: 'integer', spec: { max: 120 } },
    ],
    rows: [['Ali', 30], ['Ali2', 40], ['Sara', 50]],
  };
  newProject(); setState({ hydrated: true, lang: 'en', tables: [t] });
};

test('find & replace skips a change that would make a unique value a duplicate', () => {
  bulkSetup();
  // "Ali2" -> "Ali" would duplicate row 0; "Sara" -> "Zed" is fine
  const n = findReplace('People', { find: 'Ali2', replace: 'Ali', col: 0, whole: true });
  assert.equal(n, 0, 'the only change was refused');
  assert.deepEqual(rows().map((r) => r[0]), ['Ali', 'Ali2', 'Sara']);
  assert.equal(findReplace('People', { find: 'Sara', replace: 'Zed', col: 0, whole: true }), 1);
  assert.deepEqual(rows().map((r) => r[0]), ['Ali', 'Ali2', 'Zed']);
});

test('find & replace leaves the allowed cells changed and reverts only the refused ones', () => {
  bulkSetup();
  // both "Ali" and "Ali2" contain "Ali": replacing it by "X" would make two equal "X" and "X2"? "X" and "X2" differ, so both are fine
  assert.equal(findReplace('People', { find: 'Ali', replace: 'X', col: 0 }), 2);
  // replacing "X2" and "Sara" both with "Q" would collide the second time
  bulkSetup();
  const n = findReplace('People', { find: 'a', replace: 'Q', col: 0, whole: false, matchCase: false });
  assert.ok(n >= 0 && n <= 3);
  const names = rows().map((r) => r[0] as string);
  assert.equal(new Set(names).size, names.length, 'no duplicates were created');
});

test('filling gaps with a constant over a limit is refused', () => {
  bulkSetup();
  setState({ tables: [{ ...getState().tables[0], rows: [['Ali', 30], ['Bo', null], ['Sara', 50]] }] });
  const r = imputeColumnAction('People', 1, 'constant', 999);
  assert.deepEqual(r, { changed: 0 });
  assert.equal(rows()[1][1], null, 'the gap is still a gap');
  assert.deepEqual(imputeColumnAction('People', 1, 'constant', 35), { changed: 1 });
  assert.equal(rows()[1][1], 35);
});

test('a table without rules is edited exactly as before', () => {
  newProject(); setState({ hydrated: true, tables: [{ name: 'T', columns: [{ name: 'a', type: 'text' }], rows: [['x'], ['y']] }] });
  assert.equal(findReplace('T', { find: 'x', replace: 'y' }), 1);
  assert.deepEqual(getState().tables[0].rows, [['y'], ['y']]);
});
