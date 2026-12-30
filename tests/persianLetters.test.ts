import { test } from 'node:test';
import assert from 'node:assert/strict';
import { faLetters, foldLetters, fixLetters } from '../src/core/persianLetters';
import { coerce } from '../src/core/typeDetect';
import { projectHealth } from '../src/core/projectHealth';

test('Arabic ي / ك are written as Persian ی / ک; folding also ignores case and ى', () => {
  assert.equal(faLetters('علي كرجي'), 'علی کرجی');
  assert.equal(faLetters('مصطفى'), 'مصطفى', 'ى is a letter of its own when stored');
  assert.equal(foldLetters('ALI يك'), 'ali یک');
  assert.equal(foldLetters('مصطفى'), foldLetters('مصطفی'));
});

test('typed, pasted and imported text is stored with Persian letters', () => {
  assert.equal(coerce('كرج', 'text'), 'کرج');
});

const project = () => ({
  tables: [{ name: 'people', columns: [{ name: 'city', type: 'text' as const, spec: { list: ['كرج', 'تهران'] } }, { name: 'n', type: 'integer' as const }], rows: [['كرج', 1], ['کرج', 2], ['تهران', 3]] }],
  sheets: [{ id: 's', name: 'S', data: [['علي', '=A1&"ي"']] }],
  queries: [{ id: 'q', name: 'q', filters: [{ id: 'f', table: 'people', column: 'city', op: 'eq', value: 'كرج', value2: '', conj: 'AND' }] }],
}) as any;

test('the repair changes cells, allowed lists, sheet text and query filters, but not formulas', () => {
  const p = project();
  const r = fixLetters(p);
  assert.equal(r.cells, 2);
  assert.deepEqual(r.tables[0].rows.map((x) => x[0]), ['کرج', 'کرج', 'تهران']);
  assert.deepEqual(r.tables[0].columns[0].spec?.list, ['کرج', 'تهران']);
  assert.equal(r.tables[0].rows[2], p.tables[0].rows[2], 'untouched rows are the same object');
  assert.deepEqual(r.sheets[0].data[0], ['علی', '=A1&"ي"']);
  assert.equal(r.queries[0].filters[0].value, 'کرج');
  assert.equal(fixLetters(r).cells, 0);
});

test('project check reports cells with Arabic letters', () => {
  const p = project();
  const items = projectHealth({ ...p, sheets: [], queries: [], relations: [], dashboards: [] }).filter((i) => i.kind === 'arabicLetters');
  assert.deepEqual(items.map((i) => [i.where, i.count]), [['people', 1]]);
});
