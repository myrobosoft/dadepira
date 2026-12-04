import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { Engine, SqlError, assertReadOnlySingle } from '../src/core/engine';
import { buildSql, emptyQuery, fieldAliases, safeExpr, sqlLiteral } from '../src/core/sqlBuilder';
import { suggestJoin, suggestRelations, relatedTables } from '../src/core/relations';
import { buildSampleData } from '../scripts/samples/sampleData';
import { parseProject, serializeProject, ProjectFormatError } from '../src/core/storage';
import type { QueryDef, Table } from '../src/core/types';
import { createNodeDriver } from './nodeDriver';

const en = buildSampleData('en');
const fa = buildSampleData('fa');
const T = en.tables;

function engine() {
  return new Engine(() => createNodeDriver());
}

async function runDef(q: QueryDef, tables: Table[] = T) {
  const sql = buildSql(q, tables);
  const e = engine();
  const res = await e.run(sql, tables, 1);
  e.dispose();
  return { sql, res };
}

function base(): QueryDef {
  return { ...emptyQuery('q1', 'Test'), base: 'orders' };
}

let n = 0;
const id = () => `x${++n}`;

describe('literals', () => {
  test('numbers, strings with quotes, booleans, injection attempt', () => {
    assert.equal(sqlLiteral('42', 'integer'), '42');
    assert.equal(sqlLiteral('۴۲', 'integer'), '42');
    assert.equal(sqlLiteral('abc', 'integer'), "'abc'");
    assert.equal(sqlLiteral("O'Brien", 'text'), "'O''Brien'");
    assert.equal(sqlLiteral("1; DROP TABLE orders; --", 'integer'), "'1; DROP TABLE orders; --'");
    assert.equal(sqlLiteral('yes', 'boolean'), '1');
  });
});

describe('sql builder + real SQLite', () => {
  test('no base -> empty string; base only -> SELECT *', () => {
    assert.equal(buildSql(emptyQuery('a', 'a'), T), '');
    assert.equal(buildSql(base(), T), 'SELECT *\nFROM "orders"');
  });

  test('LEFT JOIN with selected fields, filter, sort, limit', async () => {
    const q: QueryDef = {
      ...base(),
      joins: [{ id: id(), type: 'LEFT', table: 'customers', leftTable: 'orders', leftColumn: 'customer_id', rightColumn: 'id' }],
      fields: [
        { id: 'f1', table: 'orders', column: 'id', agg: '', alias: '' },
        { id: 'f2', table: 'customers', column: 'name', agg: '', alias: 'customer' },
        { id: 'f3', table: 'orders', column: 'quantity', agg: '', alias: '' },
      ],
      filters: [{ id: id(), table: 'orders', column: 'quantity', op: 'gte', value: '4', value2: '', conj: 'AND' }],
      orders: [{ id: id(), fieldId: 'f1', dir: 'DESC' }],
      limit: 10,
    };
    const { sql, res } = await runDef(q);
    assert.match(sql, /LEFT JOIN "customers" ON "orders"\."customer_id" = "customers"\."id"/);
    assert.deepEqual(res.columns, ['id', 'customer', 'quantity']);
    assert.equal(res.rows.length, 10);
    assert.ok(res.rows.every((r) => (r[2] as number) >= 4));
    const ids = res.rows.map((r) => r[0] as number);
    assert.deepEqual(ids, [...ids].sort((a, b) => b - a));
    assert.ok(res.rows.every((r) => typeof r[1] === 'string' && (r[1] as string).length > 0));
  });

  test('aggregation groups by the plain fields and matches a manual count', async () => {
    const q: QueryDef = {
      ...base(),
      joins: [{ id: id(), type: 'INNER', table: 'products', leftTable: 'orders', leftColumn: 'product_id', rightColumn: 'id' }],
      fields: [
        { id: 'g', table: 'products', column: 'category', agg: '', alias: '' },
        { id: 'c', table: 'orders', column: 'id', agg: 'COUNT', alias: '' },
        { id: 's', table: 'orders', column: 'quantity', agg: 'SUM', alias: 'units' },
      ],
      orders: [{ id: id(), fieldId: 's', dir: 'DESC' }],
    };
    const { sql, res } = await runDef(q);
    assert.match(sql, /GROUP BY\n {2}"products"\."category"/);
    assert.deepEqual(res.columns, ['category', 'count_id', 'units']);
    const total = res.rows.reduce((a, r) => a + (r[1] as number), 0);
    assert.equal(total, 400);
    const orders = T.find((t) => t.name === 'orders')!;
    const units = orders.rows.reduce((a, r) => a + (r[3] as number), 0);
    assert.equal(res.rows.reduce((a, r) => a + (r[2] as number), 0), units);
    const u = res.rows.map((r) => r[2] as number);
    assert.deepEqual(u, [...u].sort((a, b) => b - a));
  });

  test('OR / AND, IN, BETWEEN, contains with LIKE wildcards, null checks', async () => {
    const q: QueryDef = {
      ...base(),
      fields: [{ id: 'f', table: 'orders', column: 'id', agg: 'COUNT', alias: 'n' }],
      filters: [
        { id: id(), table: 'orders', column: 'status', op: 'in', value: 'Delivered, Shipped', value2: '', conj: 'AND' },
        { id: id(), table: 'orders', column: 'quantity', op: 'between', value: '2', value2: '3', conj: 'AND' },
      ],
    };
    const { res } = await runDef(q);
    const orders = T.find((t) => t.name === 'orders')!;
    const expected = orders.rows.filter(
      (r) => ['Delivered', 'Shipped'].includes(r[5] as string) && (r[3] as number) >= 2 && (r[3] as number) <= 3,
    ).length;
    assert.equal(res.rows[0][0], expected);

    // '%' typed by the user must be literal, not a wildcard
    const q2: QueryDef = {
      ...base(),
      base: 'customers',
      fields: [{ id: 'f', table: 'customers', column: 'id', agg: 'COUNT', alias: 'n' }],
      filters: [{ id: id(), table: 'customers', column: 'name', op: 'contains', value: '%', value2: '', conj: 'AND' }],
    };
    assert.equal((await runDef(q2)).res.rows[0][0], 0);

    // numeric column + contains uses CAST
    const q3: QueryDef = {
      ...base(),
      fields: [{ id: 'f', table: 'orders', column: 'id', agg: 'COUNT', alias: 'n' }],
      filters: [{ id: id(), table: 'orders', column: 'id', op: 'startsWith', value: '39', value2: '', conj: 'AND' }],
    };
    const startsWith39 = orders.rows.filter((r) => String(r[0]).startsWith('39')).length;
    assert.equal((await runDef(q3)).res.rows[0][0], startsWith39);

    const q4: QueryDef = {
      ...base(),
      fields: [{ id: 'f', table: 'orders', column: 'id', agg: 'COUNT', alias: 'n' }],
      filters: [
        { id: id(), table: 'orders', column: 'status', op: 'eq', value: 'Cancelled', value2: '', conj: 'AND' },
        { id: id(), table: 'orders', column: 'status', op: 'eq', value: 'Shipped', value2: '', conj: 'OR' },
        { id: id(), table: 'orders', column: 'status', op: 'notNull', value: '', value2: '', conj: 'AND' },
      ],
    };
    const { sql } = await runDef(q4);
    assert.match(sql, /\n {2}OR "orders"\."status" = 'Shipped'/);
  });

  test('incomplete parts are skipped, not emitted as broken SQL', async () => {
    const q: QueryDef = {
      ...base(),
      joins: [{ id: id(), type: 'INNER', table: 'customers', leftTable: 'orders', leftColumn: '', rightColumn: '' }],
      fields: [
        { id: 'a', table: 'orders', column: 'id', agg: '', alias: '' },
        { id: 'b', table: 'customers', column: 'name', agg: '', alias: '' }, // table not joined (join incomplete)
      ],
      filters: [{ id: id(), table: 'orders', column: 'quantity', op: 'eq', value: '', value2: '', conj: 'AND' }],
      orders: [{ id: id(), fieldId: 'b', dir: 'ASC' }],
    };
    const { sql, res } = await runDef(q);
    assert.doesNotMatch(sql, /JOIN/);
    assert.doesNotMatch(sql, /WHERE/);
    assert.doesNotMatch(sql, /ORDER BY/);
    assert.deepEqual(res.columns, ['id']);
  });

  test('chained joins and duplicate column names get unique aliases', async () => {
    const q: QueryDef = {
      ...base(),
      joins: [
        { id: id(), type: 'INNER', table: 'customers', leftTable: 'orders', leftColumn: 'customer_id', rightColumn: 'id' },
        { id: id(), type: 'INNER', table: 'products', leftTable: 'orders', leftColumn: 'product_id', rightColumn: 'id' },
      ],
      fields: [
        { id: '1', table: 'customers', column: 'name', agg: '', alias: '' },
        { id: '2', table: 'products', column: 'name', agg: '', alias: '' },
      ],
      limit: 3,
    };
    const { res } = await runDef(q);
    assert.deepEqual(res.columns, ['name', 'name_2']);
    assert.equal(res.rows.length, 3);
    assert.deepEqual([...fieldAliases(q.fields).values()], ['name', 'name_2']);
  });

  test('RIGHT and FULL joins run on the engine', async () => {
    for (const type of ['RIGHT', 'FULL'] as const) {
      const q: QueryDef = {
        ...base(),
        base: 'customers',
        joins: [{ id: id(), type, table: 'orders', leftTable: 'customers', leftColumn: 'id', rightColumn: 'customer_id' }],
        fields: [{ id: 'f', table: 'orders', column: 'id', agg: 'COUNT', alias: 'n' }],
      };
      const { res } = await runDef(q);
      assert.equal(res.rows[0][0], 400);
    }
  });

  test('Persian sample: Persian table/column names work end to end', async () => {
    const F = fa.tables;
    const q: QueryDef = {
      ...emptyQuery('p', 'p'),
      base: 'سفارش‌ها',
      joins: [{ id: id(), type: 'INNER', table: 'مشتریان', leftTable: 'سفارش‌ها', leftColumn: 'شناسه_مشتری', rightColumn: 'شناسه' }],
      fields: [
        { id: '1', table: 'مشتریان', column: 'شهر', agg: '', alias: '' },
        { id: '2', table: 'سفارش‌ها', column: 'شناسه', agg: 'COUNT', alias: 'تعداد' },
      ],
      filters: [{ id: id(), table: 'سفارش‌ها', column: 'پرداخت_شده', op: 'eq', value: 'true', value2: '', conj: 'AND' }],
      orders: [{ id: id(), fieldId: '2', dir: 'DESC' }],
    };
    const { res } = await runDef(q, F);
    assert.deepEqual(res.columns, ['شهر', 'تعداد']);
    const paid = F.find((t) => t.name === 'سفارش‌ها')!.rows.filter((r) => r[6] === 1).length;
    assert.equal(res.rows.reduce((a, r) => a + (r[1] as number), 0), paid);
  });
});

describe('engine safety', () => {
  const ok = (s: string) => assert.doesNotThrow(() => assertReadOnlySingle(s));
  const bad = (s: string, code: string) =>
    assert.throws(() => assertReadOnlySingle(s), (e) => e instanceof SqlError && e.code === code);

  test('allows select/with/values, comments and trailing semicolon', () => {
    ok('SELECT 1');
    ok('  -- hi\n select 1;');
    ok('/* c */ WITH x AS (SELECT 1) SELECT * FROM x');
    ok("SELECT ';' AS semi");
    ok('(SELECT 1)');
    ok('VALUES (1)');
  });
  test('rejects writes, DDL, pragma and multiple statements', () => {
    bad('DROP TABLE orders', 'readonly');
    bad('delete from orders', 'readonly');
    bad('PRAGMA table_info(orders)', 'readonly');
    bad('SELECT 1; DROP TABLE orders', 'multiple');
    bad('', 'empty');
    bad('-- only a comment', 'empty');
  });
  test('engine reports SQL errors as SqlError and respects the row cap', async () => {
    const e = engine();
    await assert.rejects(() => e.run('SELECT * FROM nope', T, 1), (x) => x instanceof SqlError && x.code === 'engine');
    const r = await e.run('SELECT * FROM orders', T, 1, 50);
    assert.equal(r.rows.length, 50);
    assert.equal(r.truncated, true);
    e.dispose();
  });
  test('engine rebuilds when the data version changes', async () => {
    const e = engine();
    const copy: Table[] = T.map((t) => ({ ...t, rows: t.rows.slice(0, 5) }));
    assert.equal((await e.run('SELECT COUNT(*) FROM orders', T, 1)).rows[0][0], 400);
    assert.equal((await e.run('SELECT COUNT(*) FROM orders', copy, 2)).rows[0][0], 5);
    e.dispose();
  });
});

describe('relations', () => {
  test('suggests orders->customers and orders->products on the English sample', () => {
    const found = suggestRelations(T, []);
    const keys = found.map((r) => `${r.fromTable}.${r.fromColumn}>${r.toTable}.${r.toColumn}`).sort();
    assert.deepEqual(keys, ['orders.customer_id>customers.id', 'orders.product_id>products.id']);
  });
  test('does not re-suggest existing relations (either direction)', () => {
    const found = suggestRelations(T, en.relations);
    assert.equal(found.length, 0);
  });
  test('does not link id to id or unrelated numeric columns', () => {
    const a: Table = { name: 'a', columns: [{ name: 'id', type: 'integer' }, { name: 'qty', type: 'integer' }], rows: [[1, 5], [2, 6]] };
    const b: Table = { name: 'b', columns: [{ name: 'id', type: 'integer' }, { name: 'qty', type: 'integer' }], rows: [[1, 5], [2, 6]] };
    assert.equal(suggestRelations([a, b], []).length, 0);
  });
  test('suggestJoin and relatedTables', () => {
    const j = suggestJoin(en.relations, ['orders'], 'customers')!;
    assert.deepEqual(j, { leftTable: 'orders', leftColumn: 'customer_id', rightColumn: 'id' });
    const k = suggestJoin(en.relations, ['customers'], 'orders')!;
    assert.deepEqual(k, { leftTable: 'customers', leftColumn: 'id', rightColumn: 'customer_id' });
    assert.equal(suggestJoin(en.relations, ['customers'], 'products'), null);
    assert.deepEqual(relatedTables(en.relations, ['orders']).sort(), ['customers', 'products']);
  });
});

describe('project file', () => {
  test('round trip', () => {
    const text = serializeProject({ name: 'P', tables: T, relations: en.relations, queries: [base()], layout: { orders: { x: 1, y: 2 } }, dashboards: [], presentations: [], reports: [], forms: [], apps: [], themes: [], sheets: [] });
    const back = parseProject(text);
    assert.equal(back.name, 'P');
    assert.equal(back.tables.length, 3);
    assert.deepEqual(back.layout.orders, { x: 1, y: 2 });
    assert.equal(back.queries[0].base, 'orders');
  });
  test('rejects foreign or corrupt files', () => {
    assert.throws(() => parseProject('{"a":1}'), ProjectFormatError);
    assert.throws(() => parseProject('nope'), ProjectFormatError);
    assert.throws(
      () => parseProject(JSON.stringify({ format: 'dadepira-project', version: 1, tables: [{ name: 'x', columns: [{ name: 'a', type: 'weird' }], rows: [] }] })),
      ProjectFormatError,
    );
  });
});

import { includedTables, moveField, removeField, removeJoinCascade, setBase } from '../src/core/queryOps';
import { tokenize } from '../src/core/sqlHighlight';

describe('query operations', () => {
  const mk = (): QueryDef => ({
    ...emptyQuery('q', 'q'),
    base: 'orders',
    joins: [
      { id: 'j1', type: 'INNER', table: 'customers', leftTable: 'orders', leftColumn: 'customer_id', rightColumn: 'id' },
      { id: 'j2', type: 'LEFT', table: 'regions', leftTable: 'customers', leftColumn: 'region', rightColumn: 'id' },
      { id: 'j3', type: 'LEFT', table: 'products', leftTable: 'orders', leftColumn: 'product_id', rightColumn: 'id' },
    ],
    fields: [
      { id: 'a', table: 'orders', column: 'id', agg: '', alias: '' },
      { id: 'b', table: 'customers', column: 'name', agg: '', alias: '' },
      { id: 'c', table: 'regions', column: 'name', agg: '', alias: '' },
    ],
    filters: [{ id: 'f', table: 'regions', column: 'name', op: 'eq', value: 'x', value2: '', conj: 'AND' }],
    orders: [{ id: 'o1', fieldId: 'b', dir: 'ASC' }, { id: 'o2', fieldId: 'a', dir: 'ASC' }],
  });
  test('removing a join drops dependants, their fields, filters and sorts', () => {
    const q = removeJoinCascade(mk(), 'customers');
    assert.deepEqual(q.joins.map((j) => j.table), ['products']);
    assert.deepEqual(q.fields.map((f) => f.id), ['a']);
    assert.equal(q.filters.length, 0);
    assert.deepEqual(q.orders.map((o) => o.id), ['o2']);
  });
  test('setBase resets, includedTables, removeField, moveField', () => {
    const q = setBase(mk(), 'customers');
    assert.equal(q.base, 'customers');
    assert.equal(q.joins.length + q.fields.length + q.filters.length + q.orders.length, 0);
    assert.deepEqual(includedTables(mk()), ['orders', 'customers', 'regions', 'products']);
    assert.deepEqual(removeField(mk(), 'b').orders.map((o) => o.id), ['o2']);
    assert.deepEqual(moveField(mk(), 'c', -1).fields.map((f) => f.id), ['a', 'c', 'b']);
    assert.equal(moveField(mk(), 'a', -1).fields[0].id, 'a');
  });
});

describe('sql highlighter', () => {
  test('tokens re-join to the exact input (including broken input)', () => {
    for (const sql of [
      'SELECT "a b", \'it\'\'s\' AS x -- note\nFROM t WHERE n >= 1.5e3',
      'select * from "unterminated',
      "select 'open",
      '/* open comment',
      'سلام "نام" 12 ۱۲',
    ]) {
      assert.equal(tokenize(sql).map((t) => t.text).join(''), sql);
    }
  });
  test('classifies keywords, strings, numbers, identifiers, comments', () => {
    const kinds = Object.fromEntries(tokenize('SELECT "c", \'s\', 42 -- z').filter((t) => t.kind !== 'txt').map((t) => [t.text, t.kind]));
    assert.deepEqual(kinds, { SELECT: 'kw', '"c"': 'id', "'s'": 'str', '42': 'num', '-- z': 'com' });
    assert.equal(tokenize('countries')[0].kind, 'txt');
  });
});

describe('formula fields', () => {
  const f = (expr: string, alias = '', agg: '' | 'SUM' = '') => ({ id: id(), table: '', column: '', agg, alias, expr });

  test('a formula is computed per row', async () => {
    const q = { ...base(), fields: [{ id: id(), table: 'orders', column: 'id', agg: '' as const, alias: '' }, f('"orders"."quantity" * 2', 'double')], limit: 3 };
    const { sql, res } = await runDef(q);
    assert.match(sql, /\("orders"\."quantity" \* 2\) AS "double"/);
    assert.equal(res.columns.join(), 'id,double');
    assert.equal(res.rows.length, 3);
  });

  test('a formula can be aggregated and grouped', async () => {
    const q = { ...base(), fields: [f('"orders"."quantity" % 2', 'odd'), f('"orders"."quantity"', 'units', 'SUM')] };
    const { sql, res } = await runDef(q);
    assert.match(sql, /GROUP BY\n\s+\("orders"\."quantity" % 2\)/);
    assert.ok(res.rows.length <= 2);
  });

  test('unsafe or broken formulas are ignored, not injected', () => {
    for (const bad of ['1; DROP TABLE orders', 'a -- x', '1 /* x', '(1 + 2', '1 + 2)', '']) assert.equal(safeExpr(bad), null, bad);
    assert.equal(safeExpr(" ( 'a)b' || \"c)\" ) "), "( 'a)b' || \"c)\" )");
    const q = { ...base(), fields: [f('1; DROP TABLE orders')] };
    assert.equal(buildSql(q, T), 'SELECT *\nFROM "orders"');
  });

  test('formulas survive a project round trip', () => {
    const q = { ...base(), fields: [f('1 + 1', 'two')] };
    const back = parseProject(serializeProject({ name: 'P', tables: T, relations: [], queries: [q], layout: {}, dashboards: [], presentations: [], reports: [], forms: [], apps: [], themes: [], sheets: [] }));
    assert.equal(back.queries[0].fields[0].expr, '1 + 1');
  });
});
