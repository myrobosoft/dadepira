import assert from 'node:assert/strict';
import { test } from 'node:test';
import { homeGroups } from '../src/core/home';
import type { HomeInput } from '../src/core/home';

const empty: HomeInput = { tables: [], sheets: [], queries: [], forms: [], apps: [], dashboards: [], reports: [], presentations: [], surveys: [], decisions: [] };

test('an empty project has no groups', () => {
  assert.deepEqual(homeGroups(empty), []);
});

test('only groups with items are listed, in working order, tables with their row counts', () => {
  const g = homeGroups({ ...empty, tables: [{ name: 'customers', rows: [[1], [2]] }, { name: 'orders', rows: [] }], dashboards: [{ id: 'd1', name: 'Sales' }], queries: [{ id: 'q1', name: 'Top' }], forms: [{ id: 'f1', name: 'Entry' }] });
  assert.deepEqual(g.map((x) => x.kind), ['table', 'form', 'query', 'dashboard']);
  assert.deepEqual(g[0].items.map((i) => [i.id, i.note?.n]), [['customers', 2], ['orders', 0]]);
  assert.equal(g[1].view, 'forms');
  assert.equal(g[3].items[0].name, 'Sales');
});
