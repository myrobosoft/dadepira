import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classifyAction, planAction } from '../src/core/actionQuery';
import { createNodeDriver } from './nodeDriver';
import type { Table } from '../src/core/types';

const people = (): Table => ({ name: 'People', columns: [{ name: 'id', type: 'integer' }, { name: 'name', type: 'text' }, { name: 'age', type: 'integer' }], rows: [[1, 'Ali', 30], [2, 'Sara', 25], [3, 'Reza', 41]] });
const plan = (sql: string, ts: Table[] = [people()]) => planAction(sql, ts, createNodeDriver);

test('classify', () => {
  assert.deepEqual(classifyAction('  -- c\nUPDATE "People" SET age=1'), { kind: 'update', table: 'People' });
  assert.deepEqual(classifyAction('insert into [My T] values (1)'), { kind: 'insert', table: 'My T' });
  assert.deepEqual(classifyAction('DELETE FROM People;'), { kind: 'delete', table: 'People' });
  assert.deepEqual(classifyAction('CREATE TABLE Old AS SELECT * FROM People'), { kind: 'make', table: 'Old' });
  assert.equal(classifyAction('SELECT 1'), null);
  assert.equal(classifyAction('DROP TABLE People'), null);
});

test('update counts only changed rows and leaves the original untouched', async () => {
  const ts = [people()];
  const p = await plan('UPDATE People SET age = age + 1 WHERE age > 28', ts);
  assert.equal(p.updated, 2); assert.equal(p.deleted, 0); assert.equal(p.inserted, 0);
  assert.deepEqual(p.after.rows, [[1, 'Ali', 31], [2, 'Sara', 25], [3, 'Reza', 42]]);
  assert.deepEqual(ts[0].rows[0], [1, 'Ali', 30]);
  const none = await plan("UPDATE People SET name = name WHERE id = 1");
  assert.equal(none.updated, 0);
});

test('delete and insert', async () => {
  const d = await plan('DELETE FROM People WHERE age < 40');
  assert.equal(d.deleted, 2); assert.deepEqual(d.after.rows, [[3, 'Reza', 41]]);
  const i = await plan("INSERT INTO People VALUES (4,'Mina',22),(5,'Omid',50)");
  assert.equal(i.inserted, 2); assert.equal(i.after.rows.length, 5);
  const s = await plan('INSERT INTO People SELECT id+10, name, age FROM People WHERE age>28');
  assert.equal(s.inserted, 2);
});

test('make table; existing name and bad statements are refused', async () => {
  const m = await plan('CREATE TABLE Old AS SELECT name, age FROM People WHERE age > 28');
  assert.equal(m.kind, 'make'); assert.equal(m.after.rows.length, 2); assert.deepEqual(m.after.columns.map((c) => c.name), ['name', 'age']);
  await assert.rejects(plan('CREATE TABLE People AS SELECT 1'), /already exists/);
  await assert.rejects(plan('UPDATE Nope SET a=1'), /does not exist/);
  await assert.rejects(plan('UPDATE People SET age=1; DELETE FROM People'), (e: Error & { code?: string }) => e.code === 'multiple');
  await assert.rejects(plan('DROP TABLE People'), (e: Error & { code?: string }) => e.code === 'readonly');
  await assert.rejects(plan('UPDATE People SET nope = 1'), (e: Error & { code?: string }) => e.code === 'engine');
});

test('table design decides: defaults, autonumber, unique, pk', async () => {
  const t = people();
  t.pk = ['id'];
  t.columns[0].spec = { auto: true };
  t.columns[2].spec = { default: '18', max: 120 };
  const ok = await plan("INSERT INTO People (name) VALUES ('Nima')", [t]);
  assert.equal(ok.violations.length, 0);
  assert.deepEqual(ok.after.rows[3], [4, 'Nima', 18]);
  const bad = await plan('UPDATE People SET age = 200 WHERE id = 1', [t]);
  assert.ok(bad.violations.length >= 1);
  const auto = await plan('UPDATE People SET id = 9 WHERE id = 1', [t]);
  assert.ok(auto.violations.length >= 1);
  const dup = await plan("INSERT INTO People VALUES (2,'X',20)", [t]);
  assert.ok(dup.violations.length >= 1);
});

test('relations: orphans refused; parent delete cascades or is refused; key update cascades', async () => {
  const kids: Table = { name: 'Kids', columns: [{ name: 'kid', type: 'integer' }, { name: 'pid', type: 'integer' }], rows: [[1, 1], [2, 1], [3, 2]] };
  const mk = (d: 'restrict' | 'cascade', u: 'restrict' | 'cascade') => [{ id: 'r', fromTable: 'Kids', fromColumn: 'pid', toTable: 'People', toColumn: 'id', integrity: { enforce: true, onDelete: d, onUpdate: u } }];
  const ts = () => [people(), { ...kids, rows: kids.rows.map((r) => [...r]) }];
  const run = (sql: string, rel: ReturnType<typeof mk>) => planAction(sql, ts(), createNodeDriver, false, new Date(), rel);
  assert.ok((await run('INSERT INTO Kids VALUES (9, 77)', mk('cascade', 'cascade'))).violations.length >= 1);
  assert.ok((await run('DELETE FROM People WHERE id = 1', mk('restrict', 'restrict'))).violations.length >= 1);
  const c = await run('DELETE FROM People WHERE id = 1', mk('cascade', 'restrict'));
  assert.equal(c.violations.length, 0);
  assert.deepEqual(c.cascade!.counts, { Kids: 2 });
  assert.deepEqual(c.cascade!.tables[1].rows, [[3, 2]]);
  assert.equal(c.cascade!.tables[0].rows.length, 2);
  const u = await run('UPDATE People SET id = 10 WHERE id = 1', mk('restrict', 'cascade'));
  assert.equal(u.violations.length, 0);
  assert.deepEqual(u.cascade!.tables[1].rows.map((r) => r[1]), [10, 10, 2]);
  assert.ok((await run('UPDATE People SET id = 10 WHERE id = 1', mk('restrict', 'restrict'))).violations.length >= 1);
  assert.equal((await run('DELETE FROM People WHERE id = 3', mk('restrict', 'restrict'))).violations.length, 0);
});
