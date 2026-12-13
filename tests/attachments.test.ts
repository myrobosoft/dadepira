import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addFiles, removeFile, gcFiles, parseNames, cleanName, uniqueName, ATTACH_MAX_BYTES, ATTACH_MAX_FILES, referencedNames } from '../src/core/attachments';
import { toCsv } from '../src/core/exporters';
import { tableToSql } from '../src/core/sqlExport';
import type { Table } from '../src/core/types';

const base = (): Table => ({
  name: 'docs',
  columns: [{ name: 'id', type: 'integer' }, { name: 'att', type: 'file' }],
  rows: [[1, null], [2, null]],
});
const f = (name: string, size = 10) => ({ name, type: 'application/pdf', data: 'data:application/pdf;base64,QUJD', size });

test('names are cleaned and made unique', () => {
  assert.equal(cleanName('C:\\x\\a;b.pdf'), 'a_b.pdf');
  assert.equal(cleanName('  '), 'file');
  assert.equal(uniqueName('a.pdf', ['a.pdf', 'a (2).pdf']), 'a (3).pdf');
  assert.deepEqual(parseNames('a; b ;; c'), ['a', 'b', 'c']);
});

test('adding files writes names into the cell and bytes into table.files', () => {
  const r = addFiles(base(), 0, 1, [f('a.pdf'), f('a.pdf')]);
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.table.rows[0][1], 'a.pdf; a (2).pdf');
  assert.deepEqual(Object.keys(r.table.files ?? {}).sort(), ['a (2).pdf', 'a.pdf']);
  const r2 = addFiles(r.table, 1, 1, [f('a.pdf')]);
  assert.ok(r2.ok);
  if (r2.ok) assert.equal(r2.table.rows[1][1], 'a (3).pdf');
});

test('limits are enforced and nothing changes on refusal', () => {
  const t = base();
  const big = addFiles(t, 0, 1, [f('x.bin', ATTACH_MAX_BYTES + 1)]);
  assert.deepEqual(big, { ok: false, error: 'too_big', name: 'x.bin' });
  const many = addFiles(t, 0, 1, Array.from({ length: ATTACH_MAX_FILES + 1 }, (_, i) => f(`f${i}.txt`)));
  assert.equal(many.ok, false);
  assert.equal(addFiles(t, 0, 0, [f('a')]).ok, false);
  assert.equal(t.files, undefined);
});

test('removing and garbage collection', () => {
  const r = addFiles(base(), 0, 1, [f('a.pdf'), f('b.pdf')]);
  if (!r.ok) throw new Error('x');
  const t2 = removeFile(r.table, 0, 1, 'a.pdf');
  assert.equal(t2.rows[0][1], 'b.pdf');
  assert.deepEqual(Object.keys(t2.files ?? {}), ['b.pdf']);
  const t3 = removeFile(t2, 0, 1, 'b.pdf');
  assert.equal(t3.rows[0][1], null);
  assert.equal(t3.files, undefined);
  // deleting the row orphans the bytes → gc drops them
  const t4 = gcFiles({ ...r.table, rows: [r.table.rows[1]] });
  assert.equal(t4.files, undefined);
  assert.equal(referencedNames(r.table).size, 2);
});

test('shared names (duplicated row) keep bytes until the last reference goes', () => {
  const r = addFiles(base(), 0, 1, [f('a.pdf')]);
  if (!r.ok) throw new Error('x');
  const dup: Table = { ...r.table, rows: [r.table.rows[0], [2, 'a.pdf']] };
  const t = removeFile(dup, 0, 1, 'a.pdf');
  assert.ok(t.files?.['a.pdf']);
});

test('JSON round trip and exports show names only', () => {
  const r = addFiles(base(), 0, 1, [f('a.pdf')]);
  if (!r.ok) throw new Error('x');
  const back = JSON.parse(JSON.stringify(r.table)) as Table;
  assert.deepEqual(back, r.table);
  const csv = toCsv(back.columns.map((c) => c.name), back.rows, false);
  assert.match(csv, /a\.pdf/);
  assert.doesNotMatch(csv, /base64/);
  const sql = tableToSql(back, { dialect: 'sqlite', data: true, batch: 100 });
  assert.match(sql, /"att" TEXT|att.*TEXT/);
  assert.doesNotMatch(sql, /base64/);
});

test('fileBytes counts the decoded payload', async () => {
  const { fileBytes } = await import('../src/core/attachments');
  assert.equal(fileBytes({ type: 't', data: 'data:text/plain;base64,aGVsbG8=' }), 5);
});
