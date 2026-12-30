import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Engine, latinPunctuation } from '../src/core/engine';
import { buildSql, emptyQuery } from '../src/core/sqlBuilder';
import type { FilterOp, QueryDef, Table } from '../src/core/types';
import { createNodeDriver } from './nodeDriver';

const T: Table[] = [{ name: 'جدول۱', columns: [{ name: 'name', type: 'text' }, { name: 'amount', type: 'integer' }, { name: 'd', type: 'date' }],
  rows: [['کرج', 1500, '2026-01-05'], ['يزد', 900, '2026-03-01'], ['یاسر', 2000, '2026-04-01']] }];
const query = (column: string, op: FilterOp, value: string): QueryDef => ({ ...emptyQuery('q', 'q'), base: 'جدول۱', fields: [{ id: 'a', table: 'جدول۱', column: 'name', agg: '', alias: '' }], filters: [{ id: 'f', table: 'جدول۱', column, op, value, value2: '', conj: 'AND' }] });
const names = async (sql: string) => (await new Engine(() => createNodeDriver()).run(sql, T, 1)).rows.map((r) => r[0]);

test('filters: thousands separators, Persian digits and Arabic ي / ك find their rows', async () => {
  for (const [column, op, value, expected] of [
    ['amount', 'gt', '1,000', ['کرج', 'یاسر']],
    ['amount', 'gt', '۱،۰۰۰', ['کرج', 'یاسر']],
    ['amount', 'contains', '۵۰', ['کرج']],
    ['d', 'gte', '۲۰۲۶-۰۳-۰۱', ['يزد', 'یاسر']],
    ['name', 'eq', 'كرج', ['کرج']],
    ['name', 'neq', 'كرج', ['يزد', 'یاسر']],
    ['name', 'contains', 'ياس', ['یاسر']],
    ['name', 'startsWith', 'ي', ['يزد', 'یاسر']],
    ['name', 'in', 'كرج، يزد', ['کرج', 'يزد']],
  ] as const) assert.deepEqual(await names(buildSql(query(column, op, value), T)), expected, `${column} ${op} ${value}`);
});

test('hand-written SQL: Persian comma, semicolon and digits work outside quotes only', async () => {
  assert.equal(latinPunctuation("SELECT a، b FROM جدول۱ WHERE x > ۱۰٫۵ AND y = '۱۲،۳' LIMIT ۲؛ -- ۳،"), "SELECT a, b FROM جدول۱ WHERE x > 10.5 AND y = '۱۲،۳' LIMIT 2; -- ۳،");
  assert.equal(latinPunctuation('SELECT "ستون ۱"، [۲] FROM t'), 'SELECT "ستون ۱", [۲] FROM t');
  assert.deepEqual(await names('SELECT name، amount FROM جدول۱ WHERE amount > ۱۰۰۰ ORDER BY amount LIMIT ۱؛'), ['کرج']);
});
