import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planMerge, mergeProjects } from '../src/core/mergeProject';
import type { ProjectSnapshot } from '../src/core/storage';
import type { Table } from '../src/core/types';

const snap = (o: Partial<ProjectSnapshot> = {}): ProjectSnapshot => ({
  name: 'p', tables: [], relations: [], queries: [], layout: {}, dashboards: [], presentations: [], reports: [], forms: [], apps: [], themes: [], sheets: [], ...o,
});
const T = (name: string, rows: (string | number | null)[][], pk?: string[]): Table => ({ name, columns: [{ name: 'id', type: 'integer' }, { name: 'v', type: 'text' }], rows, ...(pk ? { pk } : {}) });

test('plan classifies new / same / conflict', () => {
  const a = snap({ tables: [T('a', [[1, 'x']]), T('same', [[1, 'q']])] });
  const b = snap({ tables: [T('a', [[1, 'x'], [2, 'y']]), T('same', [[1, 'q']]), T('n', [[1, 'z']])] });
  const p = planMerge(a, b);
  assert.deepEqual(p.tables.map((t) => [t.name, t.status]), [['a', 'conflict'], ['same', 'same'], ['n', 'new']]);
  assert.equal(p.tables[0].newRows, 1);
  assert.equal(p.tables[0].suggested, 'rows');
});

test('rows are added by primary key, not duplicated', () => {
  const a = snap({ tables: [T('a', [[1, 'mine'], [2, 'b']], ['id'])] });
  const b = snap({ tables: [T('a', [[1, 'theirs'], [3, 'c']], ['id'])] });
  const r = mergeProjects(a, b);
  assert.deepEqual(r.snapshot.tables[0].rows, [[1, 'mine'], [2, 'b'], [3, 'c']]);
  assert.equal(r.rowsAdded, 1);
});

test('without a key, identical rows are not duplicated; column order may differ', () => {
  const a = snap({ tables: [T('a', [[1, 'x']])] });
  const other: Table = { name: 'a', columns: [{ name: 'v', type: 'text' }, { name: 'id', type: 'integer' }], rows: [['x', 1], ['y', 2]] };
  const r = mergeProjects(a, snap({ tables: [other] }));
  assert.deepEqual(r.snapshot.tables[0].rows, [[1, 'x'], [2, 'y']]);
});

test('choices: copy, replace, skip; incompatible columns fall back to copy', () => {
  const a = snap({ tables: [T('a', [[1, 'x']])] });
  const b = snap({ tables: [T('a', [[9, 'z']])] });
  assert.deepEqual(mergeProjects(a, b, { a: 'copy' }).snapshot.tables.map((t) => t.name), ['a', 'a (2)']);
  assert.deepEqual(mergeProjects(a, b, { a: 'replace' }).snapshot.tables[0].rows, [[9, 'z']]);
  assert.deepEqual(mergeProjects(a, b, { a: 'skip' }).snapshot.tables[0].rows, [[1, 'x']]);
  const odd: Table = { name: 'a', columns: [{ name: 'other', type: 'text' }], rows: [['q']] };
  const p = planMerge(a, snap({ tables: [odd] }));
  assert.equal(p.tables[0].suggested, 'copy');
  const w = mergeProjects(a, snap({ tables: [odd] }), { a: 'rows' });
  assert.equal(w.warnings.length, 1);
  assert.equal(w.snapshot.tables[0].rows.length, 1);
});

test('other items: new ones added, identical skipped, same id with different content kept as a copy', () => {
  const d1 = { id: 'd1', name: 'Sales', widgets: [], filters: [] };
  const d1b = { id: 'd1', name: 'Sales', widgets: [{} as never], filters: [] };
  const d2 = { id: 'd2', name: 'Other', widgets: [], filters: [] };
  const a = snap({ dashboards: [d1] });
  const b = snap({ dashboards: [d1b, d2, d1] });
  const r = mergeProjects(a, b);
  assert.equal(r.snapshot.dashboards.length, 3);
  assert.equal(r.added.dashboards, 2);
  assert.ok(r.snapshot.dashboards.some((d) => d.name === 'Sales (other)' && d.id !== 'd1'));
  assert.equal(mergeProjects(r.snapshot, b).added.dashboards, 1 /* the 'other' version, again as a copy */);
});

test('functions: same name keeps yours with a warning; new ones flag trust', () => {
  const f = (name: string, code: string) => ({ id: name, name, code });
  const a = snap({ functions: [f('TAX', '(x)=>x*1.1')] });
  const b = snap({ functions: [f('TAX', '(x)=>x*2'), f('NEWF', '(x)=>x')] });
  const r = mergeProjects(a, b);
  assert.equal(r.snapshot.functions?.length, 2);
  assert.equal(r.snapshot.functions?.[0].code, '(x)=>x*1.1');
  assert.equal(r.addedFunctions, true);
  assert.equal(r.warnings.length, 1);
});

test('attachments from the other file are brought in, colliding names renamed', () => {
  const mk = (data: string, name: string): Table => ({
    name: 'docs', columns: [{ name: 'id', type: 'integer' }, { name: 'f', type: 'file' }], rows: [[name === 'a.pdf' && data === 'X' ? 1 : 2, 'a.pdf']], files: { 'a.pdf': { type: 't', data } },
  });
  const r = mergeProjects(snap({ tables: [mk('X', 'a.pdf')] }), snap({ tables: [mk('Y', 'a.pdf')] }));
  const t = r.snapshot.tables[0];
  assert.deepEqual(t.rows.map((x) => x[1]), ['a.pdf', 'a (2).pdf']);
  assert.equal(t.files?.['a.pdf'].data, 'X');
  assert.equal(t.files?.['a (2).pdf'].data, 'Y');
});

test('merging a file with itself changes nothing', () => {
  const a = snap({ tables: [T('a', [[1, 'x']])], dashboards: [{ id: 'd', name: 'D', widgets: [], filters: [] }] });
  const r = mergeProjects(a, a);
  assert.deepEqual(r.snapshot, a);
  assert.equal(r.rowsAdded, 0);
});
