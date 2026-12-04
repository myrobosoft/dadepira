import test from 'node:test';
import assert from 'node:assert/strict';
import { parseProject, ProjectFormatError } from '../src/core/storage';

const file = (tables: unknown) => JSON.stringify({ format: 'dadepira-project', version: 1, name: 'x', tables });
test('rows are fitted to the column count and odd cells become empty', () => {
  const p = parseProject(file([{ name: 't', columns: [{ name: 'a', type: 'text' }, { name: 'b', type: 'real' }], rows: [['x', 1, 'extra'], ['y'], ['z', { bad: 1 }]] }]));
  assert.deepEqual(p.tables[0].rows, [['x', 1], ['y', null], ['z', null]]);
});
test('a row that is not a list is refused', () => {
  assert.throws(() => parseProject(file([{ name: 't', columns: [{ name: 'a', type: 'text' }], rows: ['oops'] }])), ProjectFormatError);
});
test('broken files give a clear error', () => {
  assert.throws(() => parseProject('{not json'), /not json/);
  assert.throws(() => parseProject(JSON.stringify({ format: 'dadepira-project', version: 2, tables: [] })), /unsupported/);
  assert.throws(() => parseProject(JSON.stringify({ format: 'dadepira-project', version: 1, tables: [{ name: 't', columns: 'oops', rows: [] }] })), /bad table/);
});
