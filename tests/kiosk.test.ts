import assert from 'node:assert/strict';
import { test } from 'node:test';
import { subsetProject } from '../src/core/exportSubset';
import { parseProjectData, serializeProject } from '../src/core/storage';
import { emptyQuery } from '../src/core/sqlBuilder';
import type { ProjectSnapshot } from '../src/core/storage';

const base = (): ProjectSnapshot => ({
  name: 'P', tables: [{ name: 'orders', columns: [{ name: 'id', type: 'integer' }], rows: [[1]] }, { name: 'other', columns: [{ name: 'x', type: 'integer' }], rows: [[2]] }],
  relations: [], queries: [{ ...emptyQuery('q1', 'Orders'), manualSql: 'SELECT * FROM orders;' }], layout: {}, dashboards: [], presentations: [], reports: [],
  forms: [{ id: 'f1', name: 'Card', html: '<p>{{id}}</p>', queryId: 'q1' }], apps: [], themes: [], sheets: [],
});

test('kiosk flag and forms start survive save → load', () => {
  const s = { ...base(), open: { view: 'forms' as const, id: 'f1', kiosk: true } };
  const back = parseProjectData(JSON.parse(serializeProject(s)));
  assert.deepEqual(back.open, { view: 'forms', id: 'f1', kiosk: true });
  const plain = parseProjectData(JSON.parse(serializeProject({ ...base(), open: { view: 'apps', id: 'a' } })));
  assert.deepEqual(plain.open, { view: 'apps', id: 'a' });
});

test('a form export keeps only the form and the data it needs', () => {
  const sub = subsetProject(base(), 'forms', 'f1')!;
  assert.equal(sub.forms.length, 1);
  assert.deepEqual(sub.tables.map((t) => t.name), ['orders']);
  assert.deepEqual(sub.open, { view: 'forms', id: 'f1' });
});
