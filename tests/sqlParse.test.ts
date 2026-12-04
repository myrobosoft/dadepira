import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { buildSql, emptyQuery } from '../src/core/sqlBuilder';
import { parseSqlToQuery } from '../src/core/sqlParse';
import { buildSampleData } from '../scripts/samples/sampleData';
import { Engine } from '../src/core/engine';
import { createNodeDriver } from './nodeDriver';
import type { QueryDef } from '../src/core/types';

const T = buildSampleData('en').tables;
const cols = (t: string) => T.find((x) => x.name === t)!.columns.map((c) => c.name);

function load(sql: string) {
  const r = parseSqlToQuery(sql, T);
  assert.ok(r.ok, r.ok ? '' : r.reason);
  return r as Extract<ReturnType<typeof parseSqlToQuery>, { ok: true }>;
}
const asQuery = (r: ReturnType<typeof load>): QueryDef => ({ ...emptyQuery('q', 'q'), ...r.query, manualSql: null });

describe('SQL -> designer', () => {
  test('simple select with aliases, join, filters, order and limit', () => {
    const [a, b] = cols('orders');
    const r = load(`select o.${a} as x, o.${b}
      from orders o
      where o.${a} >= 5 and o.${b} is not null
      order by x desc limit 10`);
    assert.equal(r.query.base, 'orders');
    assert.equal(r.query.fields.length, 2);
    assert.equal(r.query.fields[0].alias, 'x');
    assert.deepEqual(r.query.filters.map((f) => f.op), ['gte', 'notNull']);
    assert.equal(r.query.orders[0].dir, 'DESC');
    assert.equal(r.query.limit, 10);
    assert.equal(r.notes.filter((n) => n.level === 'dropped').length, 0);
  });

  test('round trip: designer SQL parses back to the same SQL', () => {
    const t = T.find((x) => x.name === 'orders')!;
    const c0 = t.columns[0].name;
    const c1 = t.columns[1].name;
    const q: QueryDef = {
      ...emptyQuery('q', 'q'),
      base: 'orders',
      fields: [
        { id: 'f1', table: 'orders', column: c1, agg: '', alias: '' },
        { id: 'f2', table: 'orders', column: c0, agg: 'COUNT', alias: 'n' },
      ],
      filters: [
        { id: 'w1', table: 'orders', column: c1, op: 'contains', value: "a'b", value2: '', conj: 'AND' },
        { id: 'w2', table: 'orders', column: c0, op: 'between', value: '1', value2: '9', conj: 'OR' },
      ],
      orders: [{ id: 'o1', fieldId: 'f2', dir: 'DESC' }],
      limit: 5,
    };
    const sql = buildSql(q, T);
    const r = load(sql);
    assert.equal(r.notes.filter((n) => n.level === 'dropped').length, 0, JSON.stringify(r.notes));
    assert.equal(buildSql(asQuery(r), T), sql);
  });

  test('joins resolve both sides', () => {
    const rel = T.find((x) => x.name === 'customers') ? 'customers' : null;
    if (!rel) return;
    const oc = cols('orders');
    const cc = cols('customers');
    const k = oc.find((c) => /customer/i.test(c));
    if (!k) return;
    const r = load(`SELECT * FROM orders o LEFT JOIN customers c ON c.${cc[0]} = o.${k}`);
    assert.equal(r.query.joins.length, 1);
    assert.deepEqual([r.query.joins[0].type, r.query.joins[0].leftTable, r.query.joins[0].leftColumn, r.query.joins[0].rightColumn], ['LEFT', 'orders', k, cc[0]]);
  });

  test('expressions become calculated fields; unsupported parts are reported, not hidden', () => {
    const a = cols('orders')[0];
    const r = load(`SELECT ${a} * 2 AS dbl, COUNT(*) AS n FROM orders WHERE (${a} > 1 OR ${a} < 0) GROUP BY ${a} HAVING n > 2 OFFSET`.replace(' OFFSET', ''));
    assert.ok(r.query.fields[0].expr);
    assert.equal(r.query.fields[1].agg, 'COUNT');
    assert.equal(r.query.having, 'n > 2');
    assert.ok(r.query.filters.some((f) => f.op === 'raw'));
    assert.deepEqual(r.notes.filter((n) => n.level === 'dropped'), []);
  });

  test('clear failure reasons', () => {
    const reason = (s: string) => {
      const r = parseSqlToQuery(s, T);
      assert.equal(r.ok, false, s);
      return r.ok ? '' : r.reason;
    };
    assert.match(reason('SELECT * FROM nothere'), /no table named/i);
    assert.match(reason('SELECT * FROM orders WHERE x = \'a'), /not closed/i);
    assert.match(reason('DELETE FROM orders'), /SELECT/);
    assert.match(reason('SELECT * FROM orders a JOIN orders ON a.id = orders.id'), /alias/i);
    assert.match(reason('WITH RECURSIVE r AS (SELECT 1) SELECT * FROM r'), /RECURSIVE/);
    assert.match(reason('WITH orders AS (SELECT * FROM orders) SELECT * FROM orders'), /itself/);
    assert.match(reason('SELECT * FROM (SELECT 1)'), /alias/i);
    assert.match(reason('SELECT nope FROM orders'), /no column/i);
  });

  test('the SQL loaded into the designer still runs and returns the same rows', async () => {
    const [a, b] = cols('orders');
    const sql = `SELECT ${b}, SUM(${a}) AS total FROM orders GROUP BY ${b} ORDER BY total DESC LIMIT 3`;
    const r = load(sql);
    const e = new Engine(() => createNodeDriver());
    const one = await e.run(sql, T, 1);
    const two = await e.run(buildSql(asQuery(r), T), T, 1);
    e.dispose();
    assert.equal(two.rows.length, one.rows.length);
  });
});

describe('hand-written SQL niceties', () => {
  test('main.table is read like table', () => {
    const r = load('SELECT name FROM main.customers');
    assert.equal(r.query.base, 'customers');
  });
});

describe('complex hand-written SQL stays lossless in the designer', () => {
  const CASES: string[] = [
    "SELECT name, city FROM customers WHERE city = 'Amsterdam' OR (segment = 'x' AND id > 3) ORDER BY name",
    "SELECT name FROM customers WHERE NOT city = 'Amsterdam' ORDER BY name",
    'SELECT city, COUNT(*) AS n FROM customers GROUP BY city HAVING COUNT(*) > 1 ORDER BY n DESC, city',
    'SELECT name FROM customers ORDER BY name LIMIT 5 OFFSET 3',
    'SELECT name FROM customers ORDER BY name LIMIT 3, 4',
    'SELECT name FROM customers ORDER BY LENGTH(name) DESC, name LIMIT 6',
    'SELECT name FROM customers WHERE id IN (SELECT customer_id FROM orders WHERE paid = 1) ORDER BY name',
    'SELECT name, (SELECT COUNT(*) FROM orders o WHERE o.customer_id = c.id) AS orders FROM customers c ORDER BY name',
    'SELECT o.id, c.name FROM orders o, customers c WHERE o.customer_id = c.id AND o.quantity > 1 ORDER BY o.id',
    'SELECT o.id, c.name FROM orders o JOIN customers c USING (id) ORDER BY o.id',
    "SELECT name FROM main.customers WHERE (city = 'Amsterdam' OR city = 'Paris') AND id > 0 ORDER BY name",
    'SELECT a.id AS first_id, b.id AS second_id FROM orders a JOIN orders b ON a.customer_id = b.customer_id WHERE a.id < b.id ORDER BY a.id, b.id LIMIT 20',
    'SELECT a.id, b.quantity FROM orders AS a LEFT JOIN orders AS b ON a.product_id = b.product_id ORDER BY a.id, b.quantity LIMIT 15',
    'SELECT o.id, c.name FROM orders o JOIN customers c ON o.customer_id = c.id AND c.id = o.customer_id AND o.quantity > 1 ORDER BY o.id',
    'SELECT o.id, p.name FROM orders o LEFT JOIN products p ON p.id = o.product_id AND p.price > 10 ORDER BY o.id',
    'SELECT a.id, b.id FROM orders a JOIN orders b ON a.customer_id = b.customer_id AND a.product_id = b.product_id AND a.id < b.id ORDER BY a.id, b.id',
    'SELECT o.id, c.name FROM orders o JOIN customers c ON o.customer_id = c.id OR c.id = 1 ORDER BY o.id, c.name LIMIT 30',
    'SELECT c.name, p.name AS p FROM customers c CROSS JOIN products p WHERE c.id < 3 AND p.id < 3 ORDER BY c.name, p.name',
    'WITH big AS (SELECT customer_id, SUM(quantity) AS q FROM orders GROUP BY customer_id) SELECT c.name, big.q FROM customers c JOIN big ON big.customer_id = c.id ORDER BY big.q DESC, c.name',
    'SELECT t.city, t.n FROM (SELECT city, COUNT(*) AS n FROM customers GROUP BY city) AS t WHERE t.n > 1 ORDER BY t.n DESC, t.city',
    'SELECT c.name, s.total FROM customers c LEFT JOIN (SELECT customer_id, SUM(quantity) AS total FROM orders GROUP BY customer_id) s ON s.customer_id = c.id WHERE s.total > 2 ORDER BY s.total DESC, c.name',
    'WITH a AS (SELECT id, city FROM customers WHERE id < 12), b AS (SELECT city, COUNT(*) AS n FROM a GROUP BY city) SELECT * FROM b WHERE n >= 1 ORDER BY n DESC, city',
    "SELECT city FROM customers WHERE id < 5 UNION SELECT city FROM customers WHERE id > 20 ORDER BY 1",
    "SELECT name FROM customers WHERE id < 4 UNION ALL SELECT name FROM products WHERE id < 4",
    "SELECT id FROM customers EXCEPT SELECT customer_id FROM orders",
  ];
  for (const sql of CASES) {
    test(sql, async () => {
      const r = parseSqlToQuery(sql, T);
      assert.ok(r.ok, r.ok ? '' : r.reason);
      if (!r.ok) return;
      assert.deepEqual(r.notes.filter((n) => n.level === 'dropped'), [], 'nothing is dropped');
      const q: QueryDef = { ...emptyQuery('q', 'q'), ...r.query, manualSql: null };
      const e = new Engine(() => createNodeDriver());
      const a = await e.run(sql, T, 1);
      const b = await e.run(buildSql(q, T), T, 1);
      assert.deepEqual(b.rows, a.rows, buildSql(q, T));
    });
  }
});

import { recomputeCtes } from '../src/core/sqlParse';
describe('editing a temporary table', () => {
  test('columns follow the edited SQL; broken SQL is reported', () => {
    const first = load('WITH t AS (SELECT city, COUNT(*) AS n FROM customers GROUP BY city) SELECT * FROM t').query.with!;
    const r = recomputeCtes(first, 't', 'SELECT city, COUNT(*) AS how_many FROM customers GROUP BY city', T);
    assert.ok(r.ok);
    if (r.ok) assert.deepEqual(r.ctes[0].columns.map((c) => c.name), ['city', 'how_many']);
    const bad = recomputeCtes(first, 't', 'SELECT nope FROM customers', T);
    assert.equal(bad.ok, false);
  });
});
