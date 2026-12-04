import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { projectToSql, resultToSql, sqlValue } from '../src/core/sqlExport';
import { subsetProject } from '../src/core/exportSubset';
import { emptyQuery } from '../src/core/sqlBuilder';
import type { ProjectSnapshot } from '../src/core/storage';
import type { Table } from '../src/core/types';

const people: Table = { name: 'people', columns: [{ name: 'id', type: 'integer' }, { name: 'نام', type: 'text' }, { name: 'score', type: 'real' }], rows: [[1, "O'Brien", 1.5], [2, 'علی', null], [3, 'a\\b', 3]] };
const orders: Table = { name: 'orders', columns: [{ name: 'id', type: 'integer' }, { name: 'pid', type: 'integer' }], rows: [[1, 1], [2, 1]] };
const lonely: Table = { name: 'lonely', columns: [{ name: 'x', type: 'text' }], rows: [['z']] };

test('sqlite dump re-creates the tables and views', () => {
  const q = { ...emptyQuery('q1', 'adults'), manualSql: 'SELECT * FROM people WHERE id > 1;' };
  const sql = projectToSql('demo', [people, orders], [q], { dialect: 'sqlite', data: true, views: true });
  const db = new DatabaseSync(':memory:');
  db.exec(sql);
  assert.equal((db.prepare('SELECT count(*) c FROM people').get() as { c: number }).c, 3);
  assert.equal((db.prepare('SELECT "نام" n FROM people WHERE id=1').get() as { n: string }).n, "O'Brien");
  assert.equal((db.prepare('SELECT count(*) c FROM adults').get() as { c: number }).c, 2);
  assert.equal((db.prepare('SELECT score s FROM people WHERE id=2').get() as { s: null }).s, null);
});

test('structure only, batching and dialects', () => {
  const s = projectToSql('d', [people], [], { dialect: 'postgres', data: false, views: false });
  assert.ok(s.includes('DOUBLE PRECISION') && !s.includes('INSERT'));
  const m = projectToSql('d', [people], [], { dialect: 'mysql', data: true, views: false });
  assert.ok(m.includes('ANSI_QUOTES') && m.includes("'a\\\\b'"));
  assert.equal(sqlValue(NaN, 'sqlite'), 'NULL');
});

test('query result becomes a table', () => {
  const sql = resultToSql('r', ['a', 'a', 'b'], [[1, 'x', 1.5], [2, null, 2]], { dialect: 'sqlite', data: true });
  const db = new DatabaseSync(':memory:');
  db.exec(sql);
  assert.equal((db.prepare('SELECT count(*) c FROM r').get() as { c: number }).c, 2);
});

test('single-item export keeps only what the item needs', () => {
  const q = { ...emptyQuery('q1', 'orders by person'), base: 'orders', manualSql: 'SELECT o.id FROM orders o JOIN people p ON p.id=o.pid' };
  const dash = { id: 'd1', name: 'Dash', filters: [], widgets: [{ id: 'w1', type: 'table' as const, title: 't', queryId: 'q1', x: '', y: [], agg: 'sum' as const, stacked: false, sort: 'none' as const, limit: 0, rect: { x: 0, y: 0, w: 4, h: 3 } }] };
  const pres = { id: 'p1', name: 'Deck', slides: [{ id: 's1', theme: 'plain', notes: '', elements: [{ id: 'e', kind: 'chart' as const, rect: { x: 0, y: 0, w: 1, h: 1 }, dashboardId: 'd1', widgetId: 'w1' }] }] };
  const snap: ProjectSnapshot = { name: 'P', tables: [people, orders, lonely], relations: [], queries: [q, emptyQuery('q2', 'other')], layout: {}, dashboards: [dash], presentations: [pres], reports: [], forms: [], apps: [], themes: [], sheets: [] };
  const d = subsetProject(snap, 'dashboard', 'd1')!;
  assert.deepEqual(d.tables.map((t) => t.name).sort(), ['orders', 'people']);
  assert.equal(d.queries.length, 1);
  assert.deepEqual(d.open, { view: 'dashboard', id: 'd1' });
  const p = subsetProject(snap, 'present', 'p1')!;
  assert.equal(p.dashboards.length, 1);
  assert.equal(p.presentations.length, 1);
  assert.ok(!p.tables.some((t) => t.name === 'lonely'));
  assert.equal(subsetProject(snap, 'apps', 'nope'), null);
});
