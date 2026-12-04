import assert from 'node:assert/strict';
import { test } from 'node:test';
import { auditIntegrity, ends, integrityViolations, orphanErrors, planDelete, planKeyChange } from '../src/core/integrity';
import type { Relation, Table } from '../src/core/types';

const cust = (): Table => ({ name: 'Customers', columns: [{ name: 'id', type: 'integer' }, { name: 'name', type: 'text' }], rows: [[1, 'A'], [2, 'B'], [3, 'C']] });
const orders = (): Table => ({ name: 'Orders', columns: [{ name: 'oid', type: 'integer' }, { name: 'cust', type: 'integer' }], rows: [[10, 1], [11, 1], [12, 2], [13, null]] });
const items = (): Table => ({ name: 'Items', columns: [{ name: 'iid', type: 'integer' }, { name: 'order', type: 'integer' }], rows: [[100, 10], [101, 10], [102, 12], [103, 11]] });
const rel = (d: 'restrict' | 'cascade' | 'setnull', u: 'restrict' | 'cascade' = 'restrict'): Relation[] => [
  { id: 'r1', fromTable: 'Orders', fromColumn: 'cust', toTable: 'Customers', toColumn: 'id', integrity: { enforce: true, onDelete: d, onUpdate: u } },
  { id: 'r2', fromTable: 'Items', fromColumn: 'order', toTable: 'Orders', toColumn: 'oid', integrity: { enforce: true, onDelete: d, onUpdate: u } },
];
const T = () => [cust(), orders(), items()];

test('parent/child ends', () => {
  assert.equal(ends(rel('restrict')[0])!.parent.table, 'Customers');
  assert.equal(ends({ ...rel('restrict')[0], card: '1:N' })!.parent.table, 'Orders');
  assert.equal(ends({ ...rel('restrict')[0], card: 'N:N' }), null);
});

test('orphans are refused, empty is allowed, off means nothing', () => {
  assert.equal(orphanErrors(T(), rel('restrict'), 'Orders', [20, 9]).length, 1);
  assert.equal(orphanErrors(T(), rel('restrict'), 'Orders', [20, 2]).length, 0);
  assert.equal(orphanErrors(T(), rel('restrict'), 'Orders', [20, null]).length, 0);
  assert.equal(orphanErrors(T(), [{ ...rel('restrict')[0], integrity: undefined }], 'Orders', [20, 9]).length, 0);
});

test('restrict blocks, cascade goes down two levels, setnull empties', () => {
  const b = planDelete(T(), rel('restrict'), 'Customers', [0]);
  assert.ok(b.blocked);
  assert.equal(planDelete(T(), rel('restrict'), 'Customers', [2]).blocked, null); // C has no orders
  const c = planDelete(T(), rel('cascade'), 'Customers', [0]);
  assert.equal(c.blocked, null);
  assert.deepEqual(c.cascaded, { Orders: 2, Items: 3 });
  assert.deepEqual(c.tables[0].rows, [[2, 'B'], [3, 'C']]);
  assert.deepEqual(c.tables[1].rows, [[12, 2], [13, null]]);
  assert.deepEqual(c.tables[2].rows, [[102, 12]]);
  const n = planDelete(T(), rel('setnull'), 'Customers', [0]);
  assert.equal(n.nulled, 2);
  assert.deepEqual(n.tables[1].rows, [[10, null], [11, null], [12, 2], [13, null]]);
  assert.equal(T()[0].rows.length, 3, 'inputs are not modified');
});

test('setnull refused when the column is required; duplicate parent key keeps children', () => {
  const ts = T(); ts[1].columns[1].spec = { required: true };
  assert.ok(planDelete(ts, rel('setnull'), 'Customers', [0]).blocked);
  const d = T(); d[0].rows.push([1, 'A2']);
  const p = planDelete(d, rel('restrict'), 'Customers', [0]);
  assert.equal(p.blocked, null);
});

test('key change: restrict or cascade', () => {
  assert.ok(planKeyChange(T(), rel('restrict'), 'Customers', 0, 0, 7).blocked);
  const c = planKeyChange(T(), rel('restrict', 'cascade'), 'Customers', 0, 0, 7);
  assert.equal(c.updated, 2);
  assert.deepEqual(c.tables[1].rows.map((r) => r[1]), [7, 7, 2, null]);
  assert.equal(planKeyChange(T(), rel('restrict'), 'Customers', 2, 0, 9).blocked, null);
});

test('audit and action-query violations', () => {
  const ts = T(); ts[1].rows.push([14, 99]);
  const a = auditIntegrity(ts, rel('restrict'));
  assert.equal(a.length, 1); assert.equal(a[0].value, 99);
  const before = T()[0];
  const after = { ...before, rows: before.rows.filter((r) => r[0] !== 1) };
  assert.equal(integrityViolations(T(), rel('restrict'), 'Customers', before, after).length, 1);
  const o = T()[1];
  const o2 = { ...o, rows: [...o.rows, [15, 55]] };
  assert.equal(integrityViolations(T(), rel('restrict'), 'Orders', o, o2).length, 1);
});

import { buildMasterDetailForm, aliasOf } from '../src/core/masterDetail';
import { fillTemplate } from '../src/core/forms';

test('master–detail form: built from a relation and fills with the child rows', () => {
  const r = rel('restrict')[0];
  const f = buildMasterDetailForm(r, T(), false)!;
  assert.equal(f.alias, 'orders');
  assert.equal(f.parentCol, 'id'); assert.equal(f.childCol, 'cust');
  assert.match(f.html, /\{\{#each orders\}\}/);
  const parent = cust();
  const html = fillTemplate(f.html, parent.columns.map((c) => c.name), parent.rows[0], { index: 0, total: 3, date: '', sources: { orders: { columns: ['oid', 'cust'], rows: [[10, 1], [11, 1]] } } } as never);
  assert.match(html, /Customers/);
  assert.equal((html.match(/<td[^>]*>10<\/td>/g) ?? []).length, 1);
  assert.equal((html.match(/<td[^>]*>11<\/td>/g) ?? []).length, 1);
  assert.equal(buildMasterDetailForm({ ...r, card: 'N:N' }, T(), false), null);
  assert.equal(aliasOf('My Orders 2024'), 'my_orders_2024');
  assert.equal(aliasOf('x', ['x']), 'x2');
});
