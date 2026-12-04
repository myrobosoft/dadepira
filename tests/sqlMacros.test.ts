import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Engine } from '../src/core/engine';
import { expandSqlMacros } from '../src/core/sqlMacros';
import { createNodeDriver } from './nodeDriver';

const T = [{ name: 's', columns: [{ name: 'city', type: 'text' as const }, { name: 'amt', type: 'real' as const }, { name: 'note', type: 'text' as const }], rows: [['A', 10, null], ['A', 50, 'x'], ['B', 30, ''], ['B', 5, 'y']] }];
const run = (sql: string) => new Engine(() => createNodeDriver()).run(sql, T as never, 1).then((r) => r.rows);

test('rewrites and leaves strings alone', () => {
  assert.equal(expandSqlMacros("SELECT IF(a > 1, 'IF(x)', 0) FROM t"), "SELECT (CASE WHEN DD_NUM(a) > 1 THEN 'IF(x)' ELSE 0 END) FROM t");
  assert.equal(expandSqlMacros('SELECT IF(a) FROM t'), 'SELECT IF(a) FROM t'); // malformed: untouched
  assert.equal(expandSqlMacros('SELECT t.if(1)'), 'SELECT t.if(1)');
});
test('IF / IFS / SWITCH', async () => {
  assert.deepEqual(await run("SELECT IF(amt >= 30, 'big', 'small') FROM s ORDER BY amt"), [['small'], ['small'], ['big'], ['big']]);
  assert.deepEqual(await run("SELECT IFS(amt > 40, 'H', amt > 8, 'M', 'L') FROM s ORDER BY amt"), [['L'], ['M'], ['M'], ['H']]);
  assert.deepEqual(await run("SELECT SWITCH(city, 'A', 1, 'B', 2, 0) FROM s ORDER BY amt LIMIT 1"), [[2]]);
  assert.deepEqual(await run("SELECT IF(amt > 8, IF(amt > 40, 2, 1)) FROM s ORDER BY amt"), [[null], [1], [1], [2]]);
});
test('conditional aggregates', async () => {
  assert.deepEqual(await run("SELECT city, SUMIF(amt > 8, amt), COUNTIF(amt > 8), AVGIF(amt > 8, amt), MAXIF(amt < 40, amt) FROM s GROUP BY city ORDER BY city"), [['A', 60, 2, 30, 10], ['B', 30, 1, 30, 30]]);
  assert.deepEqual(await run('SELECT COUNTIF(amt > 0, note) FROM s'), [[3]]);
});
test('ISBLANK / ISNUMBER / IFBLANK', async () => {
  assert.deepEqual(await run('SELECT COUNTIF(ISBLANK(note)) FROM s'), [[2]]);
  assert.deepEqual(await run("SELECT IFBLANK(note, '-') FROM s ORDER BY amt"), [['y'], ['-'], ['-'], ['x']]);
  assert.deepEqual(await run('SELECT COUNTIF(ISNUMBER(amt)) FROM s'), [[4]]);
});

test('columns holding numbers as text are compared as numbers', async () => {
  const TT = [{ name: 'p', columns: [{ name: 'a', type: 'text' as const }, { name: 'b', type: 'integer' as const }], rows: [['5', 1], ['12', 2], [' 7 ', 3], ['۱۲', 4], ['1,234', 5], ['abc', 6], ['3.5', 7], ['50%', 8]] }];
  const r = (sql: string) => new Engine(() => createNodeDriver()).run(sql, TT as never, 1).then((x) => x.rows);
  assert.deepEqual(await r("SELECT IF(a > 10, 'big', 'small') FROM p ORDER BY b"), [['small'], ['big'], ['small'], ['big'], ['big'], ['big'], ['small'], ['small']]);
  assert.deepEqual(await r('SELECT SUMIF(b < 6, a) FROM p'), [[5 + 12 + 7 + 12 + 1234]]);
  assert.deepEqual(await r('SELECT COUNTIF(3 < a) FROM p'), [[7]]); // everything but the 50% (0.5); "abc" sorts after numbers
  assert.deepEqual(await r("SELECT IF(a = 5, 'yes', 'no') FROM p WHERE b = 1"), [['yes']]);
});
