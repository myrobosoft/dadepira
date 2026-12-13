import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Engine } from '../src/core/engine';
import { dateToSerial, ddStat, expandSqlStats } from '../src/core/sqlExtra';
import { createNodeDriver } from './nodeDriver';

const T = [{ name: 's', columns: [{ name: 'g', type: 'text' as const }, { name: 'x', type: 'real' as const }, { name: 'd', type: 'text' as const }], rows: [['a', 1, '2026-03-21'], ['a', 2, '2026-03-20'], ['a', 4, '2025-12-31'], ['a', 9, '1405/01/01'], ['b', 10, '2026-04-01'], ['b', null, null]] }];
const run = (sql: string) => new Engine(() => createNodeDriver()).run(sql, T as never, 1).then((r) => r.rows);

test('statistics match hand calculation', () => {
  assert.equal(ddStat('median', '1;2;4;9'), 3);
  assert.equal(ddStat('median', '5'), 5);
  assert.ok(Math.abs((ddStat('sd', '1;2;4;9') as number) - Math.sqrt(38 / 3)) < 1e-6);
  assert.ok(Math.abs((ddStat('sdp', '1;2;4;9') as number) - Math.sqrt(9.5)) < 1e-6);
  assert.equal(ddStat('var', '2;4;4;4;5;5;7;9'), 32 / 7);
  assert.equal(ddStat('varp', '2;4;4;4;5;5;7;9'), 4);
  assert.equal(ddStat('pct', '1;2;3;4;5', 0.9), 4.6);
  assert.equal(ddStat('pct', '1;2;3;4;5', 2), null);
  assert.equal(ddStat('sd', '3'), null);
  assert.equal(ddStat('median', ''), null);
  assert.equal(ddStat('median', '1;abc;3'), 2);
});
test('rewrite leaves strings, comments and OVER alone', () => {
  assert.equal(expandSqlStats("SELECT 'MEDIAN(x)' FROM t"), "SELECT 'MEDIAN(x)' FROM t");
  assert.equal(expandSqlStats('SELECT MEDIAN(x) OVER (PARTITION BY g) FROM t'), 'SELECT MEDIAN(x) OVER (PARTITION BY g) FROM t');
  assert.match(expandSqlStats('SELECT MEDIAN(x) FROM t'), /DD_STAT\('median', GROUP_CONCAT\(x, ';'\)\)/);
});
test('in queries: whole table, GROUP BY, and nulls ignored', async () => {
  assert.deepEqual(await run('SELECT MEDIAN(x), PERCENTILE(x, 0.5) FROM s'), [[4, 4]]);
  const g = await run('SELECT g, MEDIAN(x), ROUND(STDDEV(x), 4), VAR_POP(x) FROM s GROUP BY g ORDER BY g');
  assert.deepEqual(g[0].slice(0, 2), ['a', 3]);
  assert.equal(g[0][2], 3.559);
  assert.deepEqual(g[1], ['b', 10, null, 0]);
});
test('Jalali / Gregorian conversion in SQL, both directions, bad input gives NULL', async () => {
  assert.equal(dateToSerial('abc'), null);
  assert.deepEqual(await run("SELECT JALALI('2026-03-21'), JALALI('2026-03-20'), GREGORIAN('1405/01/01'), GREGORIAN('۱۴۰۵/۱/۱')"), [['1405/01/01', '1404/12/29', '2026-03-21', '2026-03-21']]);
  assert.deepEqual(await run("SELECT JYEAR('2026-03-21'), JMONTH('2026-04-01'), JDAY('2026-04-01'), JYEAR('1405/05/05'), JALALI('2026-13-40'), JALALI(NULL)"), [[1405, 1, 12, 1405, null, null]]);
  const r = await run("SELECT JYEAR(d) AS y, JMONTH(d) AS m, COUNT(*) FROM s WHERE d IS NOT NULL GROUP BY y, m ORDER BY y, m");
  assert.deepEqual(r, [[1404, 10, 1], [1404, 12, 1], [1405, 1, 3]]);
});
