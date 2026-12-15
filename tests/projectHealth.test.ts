import assert from 'node:assert/strict';
import { test } from 'node:test';
import { projectHealth } from '../src/core/projectHealth';
import { newSheet, setCells } from '../src/core/sheet';
import type { Dashboard, QueryDef, Relation, Table } from '../src/core/types';

const none = { sheets: [], tables: [], relations: [], queries: [], dashboards: [] };
const q = (id: string, base: string | null): QueryDef => ({ id, name: id, base, joins: [], fields: [], filters: [] } as unknown as QueryDef);

test('an empty project is healthy', () => {
  assert.deepEqual(projectHealth(none), []);
});

test('sheet errors, text numbers and broken references are grouped per sheet', () => {
  const sh = setCells(newSheet('s', 'Sales'), [{ r: 0, c: 0, raw: '=1/0' }, { r: 1, c: 0, raw: '=1/0' }, { r: 2, c: 0, raw: "'42" }]);
  const h = projectHealth({ ...none, sheets: [sh] });
  const err = h.find((i) => i.kind === 'sheetError')!;
  assert.equal(err.count, 2);
  assert.equal(err.where, 'Sales');
  assert.equal(err.area, 'sheets');
  assert.equal(err.level, 'warn');
  assert.ok(err.example.startsWith('A1'));
  assert.equal(h.find((i) => i.kind === 'sheetTextNum')!.count, 1);
});

test('duplicate rows are counted (the first copy is not), empty rows are ignored', () => {
  const t: Table = { name: 'T', columns: [{ name: 'a', type: 'integer' }, { name: 'b', type: 'text' }], rows: [[1, 'x'], [1, 'x'], [1, 'x'], [2, 'y'], [null, null], [null, null]] };
  const d = projectHealth({ ...none, tables: [t] }).find((i) => i.kind === 'tableDuplicates')!;
  assert.equal(d.count, 2);
  assert.equal(d.level, 'tip');
});

test('child values without a parent are reported once per relation, only when the rule is on', () => {
  const c: Table = { name: 'C', columns: [{ name: 'id', type: 'integer' }], rows: [[1]] };
  const o: Table = { name: 'O', columns: [{ name: 'cust', type: 'integer' }], rows: [[1], [7], [8]] };
  const rel = (enforce: boolean): Relation[] => [{ id: 'r', fromTable: 'O', fromColumn: 'cust', toTable: 'C', toColumn: 'id', integrity: { enforce } }];
  const on = projectHealth({ ...none, tables: [c, o], relations: rel(true) }).filter((i) => i.kind === 'orphans');
  assert.equal(on.length, 1);
  assert.equal(on[0].count, 2);
  assert.equal(projectHealth({ ...none, tables: [c, o], relations: rel(false) }).filter((i) => i.kind === 'orphans').length, 0);
});

test('a query on a deleted table, and a widget whose query is gone', () => {
  const t: Table = { name: 'Here', columns: [{ name: 'a', type: 'integer' }], rows: [[1]] };
  const dash = { id: 'd', name: 'Dash', widgets: [{ id: 'w', type: 'bar', title: 'W1', queryId: 'gone', x: '', y: [] }] } as unknown as Dashboard;
  const h = projectHealth({ ...none, tables: [t], queries: [q('ok', 'Here'), q('bad', 'Deleted')], dashboards: [dash] });
  assert.deepEqual(h.filter((i) => i.kind === 'queryMissingTable').map((i) => i.where), ['bad']);
  const w = h.find((i) => i.kind === 'widgetMissingQuery')!;
  assert.equal(w.where, 'Dash');
  assert.equal(w.example, 'W1');
});

test('warnings come before tips', () => {
  const t: Table = { name: 'T', columns: [{ name: 'a', type: 'integer' }], rows: [[1], [1]] };
  const sh = setCells(newSheet('s', 'S'), [{ r: 0, c: 0, raw: '=1/0' }]);
  const levels = projectHealth({ ...none, sheets: [sh], tables: [t] }).map((i) => i.level);
  assert.deepEqual(levels, [...levels].sort((a, b) => (a === b ? 0 : a === 'warn' ? -1 : 1)));
  assert.equal(levels[0], 'warn');
  assert.equal(levels.at(-1), 'tip');
});

test('values that break a table rule are reported with a readable example', () => {
  const t: Table = { name: 'People', columns: [{ name: 'Name', type: 'text', spec: { required: true } }, { name: 'Age', type: 'integer', spec: { min: 0, max: 120 } }], rows: [['Ali', 30], ['', 40], ['Sara', 200]] };
  const d = projectHealth({ ...none, tables: [t] }, false).find((i) => i.kind === 'tableDesign')!;
  assert.equal(d.count, 2);
  assert.equal(d.level, 'warn');
  assert.ok(d.example.length > 5);
  assert.notEqual(projectHealth({ ...none, tables: [t] }, true).find((i) => i.kind === 'tableDesign')!.example, d.example);
});
