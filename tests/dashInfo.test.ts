import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dashboardSources, queryTables, widgetFacts } from '../src/core/dashInfo';

const q = (o: object) => ({ id: 'q', name: 'Sales by city', base: null, joins: [], fields: [], filters: [], orders: [], limit: null, distinct: false, manualSql: null, ...o }) as never;
const tables = [{ name: 'orders', columns: [], rows: [], link: { source: 'o.csv', steps: [], at: 2000 } }, { name: 'cities', columns: [], rows: [], link: { source: 'c.csv', steps: [], at: 1000 } }, { name: 'plain', columns: [], rows: [] }] as never[];

test('tables of a designer query and of manual SQL', () => {
  assert.deepEqual(queryTables(q({ base: 'orders', joins: [{ table: 'cities' }] }), tables), ['orders', 'cities']);
  assert.deepEqual(queryTables(q({ manualSql: 'SELECT * FROM "orders" o JOIN Cities c ON 1=1 WHERE x IN (SELECT 1 FROM nothing)' }), tables), ['orders', 'cities']);
});

test('dashboard sources: tables in order of use and the oldest import time', () => {
  const qs = [q({ id: 'a', base: 'orders' }), q({ id: 'b', base: 'cities' }), q({ id: 'c', base: 'plain' })];
  const w = (queryId: string | null) => ({ queryId }) as never;
  const s = dashboardSources({ widgets: [w('a'), w('b'), w('a'), w(null)] }, qs, tables);
  assert.deepEqual(s.tables, ['orders', 'cities']);
  assert.equal(s.importedAt, 1000);
  const p = dashboardSources({ widgets: [w('c')] }, qs, tables);
  assert.deepEqual(p.tables, ['plain']);
  assert.equal(p.importedAt, null);
});

test('widget facts: none for notes, query name and measure for charts', () => {
  assert.equal(widgetFacts({ type: 'note' } as never, []), null);
  const f = widgetFacts({ type: 'column', queryId: 'q', agg: 'sum', y: ['sales'], x: 'city' } as never, [q({})]);
  assert.deepEqual(f, { query: 'Sales by city', agg: 'sum', measure: 'sales', by: 'city', weight: '' });
  assert.equal(widgetFacts({ type: 'kpi', queryId: null, agg: 'avg', y: ['p'], x: '' } as never, [])!.by, '');
});
