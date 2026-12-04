import test from 'node:test';
import assert from 'node:assert/strict';
import { complete, quoteIdent, tablesInQuery } from '../src/core/sqlComplete';
import type { CompleteSchema } from '../src/core/sqlComplete';

const schema: CompleteSchema = {
  tables: [
    { name: 'customers', columns: [{ name: 'id', type: 'integer' }, { name: 'full name', type: 'text' }, { name: 'city', type: 'text' }] },
    { name: 'orders', columns: [{ name: 'id', type: 'integer' }, { name: 'customer_id', type: 'integer' }, { name: 'total', type: 'real' }] },
  ],
  fns: [{ name: 'round', sig: 'round(x, n)' }, { name: 'sum', sig: 'sum(x)' }],
};
const at = (sql: string, explicit = false) => complete(sql, sql.length, schema, explicit);
const labels = (r: ReturnType<typeof at>) => r?.items.map((i) => i.label) ?? [];

test('tables after FROM / JOIN', () => {
  assert.deepEqual(labels(at('SELECT * FROM ')), []); // nothing typed yet
  assert.deepEqual(labels(at('SELECT * FROM ', true)), ['customers', 'orders']);
  assert.deepEqual(labels(at('SELECT * FROM cu')), ['customers']);
  assert.deepEqual(labels(at('select * from customers c join or')), ['orders']);
});
test('columns through alias and table name, quoting odd names', () => {
  const sql = 'SELECT c.ci FROM customers c';
  const r = complete(sql, 'SELECT c.ci'.length, schema)!;
  assert.deepEqual(r.items.map((i) => i.label), ['city']);
  assert.equal(sql.slice(r.from, r.to), 'ci');
  const r2 = complete('SELECT customers.f FROM customers', 'SELECT customers.f'.length, schema)!;
  assert.equal(r2.items[0].insert, '"full name"');
  assert.equal(quoteIdent('نام'), '"نام"');
});
test('functions, keywords and columns of the used tables, ranked by prefix', () => {
  const r = complete('SELECT ro FROM orders', 'SELECT ro'.length, schema)!;
  assert.equal(r.items[0].label, 'round');
  const r3 = complete('SELECT * FROM orders WHERE to', 'SELECT * FROM orders WHERE to'.length, schema)!;
  assert.equal(r3.items[0].label, 'total');
  assert.equal(tablesInQuery('SELECT * FROM orders o JOIN customers AS c ON 1', schema).get('c'), 'customers');
});
test('no suggestions inside strings or comments', () => {
  assert.equal(at("SELECT 'ab"), null);
  assert.equal(at('SELECT 1 -- ro'), null);
});
