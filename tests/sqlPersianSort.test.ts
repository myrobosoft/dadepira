import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Engine } from '../src/core/engine';
import { persianOrderBy } from '../src/core/persianSort';
import { buildSql, emptyQuery, realDivision } from '../src/core/sqlBuilder';
import { parseSqlToQuery } from '../src/core/sqlParse';
import type { QueryDef, Table } from '../src/core/types';
import { createNodeDriver } from './nodeDriver';

const NAMES = ['تهران', 'پارس', 'بم', 'ثابت', 'یزد', 'وحید', 'ژاله', 'زنجان', 'کرج', 'گرگان', 'نیما', 'چابهار', 'جم', 'آبادان', 'اهواز', 'هما'];
const T: Table[] = [{ name: 't', columns: [{ name: 'n', type: 'text' }, { name: 'k', type: 'integer' }], rows: NAMES.map((n, i) => [n, i === 0 ? 25 : i]) }];
const run = async (sql: string) => (await new Engine(() => createNodeDriver()).run(sql, T, 1)).rows.map((r) => r[0]);
const persian = [...NAMES].sort(new Intl.Collator('fa').compare);

test('ORDER BY follows the Persian alphabet, numbers stay numeric', async () => {
  assert.deepEqual(await run('SELECT n FROM t ORDER BY n'), persian);
  assert.deepEqual(await run('SELECT n AS "نام" FROM t ORDER BY "نام" DESC LIMIT 3'), [...persian].reverse().slice(0, 3));
  assert.deepEqual(await run('SELECT DISTINCT t.n FROM t ORDER BY t.n ASC, k'), persian);
  assert.deepEqual(await run('SELECT n FROM t ORDER BY 1'), await run('SELECT n FROM t ORDER BY 1')); // ordinals are left alone
  assert.equal(persianOrderBy('SELECT n FROM t ORDER BY 1'), null);
  assert.deepEqual(await run('SELECT k FROM t ORDER BY k DESC LIMIT 2'), [25, 15]);
  assert.equal((await run('SELECT n FROM t UNION SELECT n FROM t ORDER BY n')).length, NAMES.length);
});

test('calculated fields divide with decimals and survive the SQL round trip', async () => {
  const q: QueryDef = { ...emptyQuery('q', 'q'), base: 't', fields: [{ id: 'a', table: '', column: '', agg: '', alias: 'x', expr: 'k/4' }], filters: [{ id: 'f', table: 't', column: 'n', op: 'eq', value: 'تهران', value2: '', conj: 'AND' }] };
  const sql = buildSql(q, T);
  assert.deepEqual(await run(sql), [6.25]);
  const back = parseSqlToQuery(sql, T);
  assert.ok(back.ok);
  assert.equal(buildSql({ ...q, ...back.query }, T), sql);
  assert.equal(realDivision("a || '/' || b"), "a || '/' || b");
});
