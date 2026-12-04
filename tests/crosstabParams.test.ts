import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Engine } from '../src/core/engine';
import { parseTransform } from '../src/core/crosstab';
import { bindParams, paramNames } from '../src/core/queryParams';
import { createNodeDriver } from './nodeDriver';
import type { Table } from '../src/core/types';

const sales: Table = { name: 'sales', columns: [{ name: 'region', type: 'text' }, { name: 'year', type: 'integer' }, { name: 'amount', type: 'real' }],
  rows: [['N', 2023, 10], ['N', 2023, 5], ['N', 2024, 20], ['S', 2024, 7], ['S', 2022, 1]] };

test('crosstab: TRANSFORM … PIVOT', async () => {
  const e = new Engine(createNodeDriver);
  const r = await e.run('TRANSFORM Sum(amount) SELECT region FROM sales GROUP BY region PIVOT year', [sales], 1);
  assert.deepEqual(r.columns, ['region', '2022', '2023', '2024']);
  assert.deepEqual(r.rows, [['N', null, 15, 20], ['S', 1, null, 7]]);
  const r2 = await e.run("TRANSFORM Count(*) SELECT region FROM sales WHERE amount > 4 GROUP BY region ORDER BY region PIVOT year IN (2024, 2023)", [sales], 1);
  assert.deepEqual(r2.columns, ['region', '2024', '2023']);
  assert.deepEqual(r2.rows, [['N', 1, 2], ['S', 1, null]]);
  await assert.rejects(e.run('TRANSFORM Sum(amount) SELECT region FROM sales GROUP BY region', [sales], 1), /PIVOT/);
  assert.match(parseTransform('TRANSFORM Sum(a) SELECT x FROM t GROUP BY x HAVING Sum(a)>1 PIVOT y').inner, /GROUP BY x, \(y\) HAVING/);
});

test('crosstab: WITH TOTAL adds the real row total (an average is not summed)', async () => {
  const e = new Engine(createNodeDriver);
  const r = await e.run('TRANSFORM Avg(amount) SELECT region FROM sales GROUP BY region PIVOT year WITH TOTAL', [sales], 1);
  assert.deepEqual(r.columns, ['region', '2022', '2023', '2024', 'Total']);
  assert.deepEqual(r.rows[0], ['N', null, 7.5, 20, 35 / 3]);
  assert.deepEqual(r.rows[1], ['S', 1, null, 7, 4]);
  const s = await e.run('TRANSFORM Sum(amount) SELECT region FROM sales GROUP BY region PIVOT year WITH TOTAL IN (2024)', [sales], 1);
  assert.deepEqual(s.columns, ['region', '2024', 'Total']);
  assert.deepEqual(s.rows, [['N', 20, 35], ['S', 7, 8]]);
});

test('crosstab: WITH TOTALS adds a bottom row and a grand total', async () => {
  const e = new Engine(createNodeDriver);
  const r = await e.run('TRANSFORM Sum(amount) SELECT region FROM sales WHERE amount > 0 GROUP BY region PIVOT year WITH TOTALS', [sales], 1);
  assert.deepEqual(r.columns, ['region', '2022', '2023', '2024', 'Total']);
  assert.deepEqual(r.rows, [['N', null, 15, 20, 35], ['S', 1, null, 7, 8], ['Total', 1, 15, 27, 43]]);
  const a = await e.run('TRANSFORM Avg(amount) SELECT region FROM sales GROUP BY region PIVOT year WITH TOTALS', [sales], 1);
  assert.equal(a.rows[2][4], 43 / 5);
});

test('parameters: found, bound, strings/comments/::casts untouched', async () => {
  const sql = "SELECT * FROM sales WHERE region = :reg AND year >= :from AND note = ':fake' -- :c\n AND x::int = :reg";
  assert.deepEqual(paramNames(sql), ['reg', 'from']);
  const b = bindParams('SELECT * FROM sales WHERE region = :reg AND year >= :from', { reg: "O'Neil", from: '2023' });
  assert.equal(b, "SELECT * FROM sales WHERE region = 'O''Neil' AND year >= 2023");
  assert.equal(bindParams('SELECT :a', { a: '' }), 'SELECT NULL');
  assert.throws(() => bindParams('SELECT :a', {}), /Missing value/);
  const e = new Engine(createNodeDriver);
  const r = await e.run(bindParams('SELECT SUM(amount) FROM sales WHERE region = :r AND year = :y', { r: 'N', y: '2023' }), [sales], 1);
  assert.deepEqual(r.rows, [[15]]);
});

const geo: Table = { name: 'geo', columns: [{ name: 'region', type: 'text' }, { name: 'city', type: 'text' }, { name: 'year', type: 'integer' }, { name: 'amount', type: 'real' }],
  rows: [['N', 'a', 2023, 10], ['N', 'a', 2024, 5], ['N', 'b', 2023, 3], ['S', 'c', 2024, 7], ['S', 'd', 2023, 1], ['S', 'd', 2024, 9]] };

test('crosstab: WITH SUBTOTALS adds a subtotal row per first heading (and WITH TOTAL a row total)', async () => {
  const e = new Engine(createNodeDriver);
  const r = await e.run('TRANSFORM Sum(amount) SELECT region, city FROM geo GROUP BY region, city ORDER BY region, city PIVOT year WITH SUBTOTALS', [geo], 1);
  assert.deepEqual(r.columns, ['region', 'city', '2023', '2024']);
  assert.deepEqual(r.rows, [['N', 'a', 10, 5], ['N', 'b', 3, null], ['N Total', null, 13, 5], ['S', 'c', null, 7], ['S', 'd', 1, 9], ['S Total', null, 1, 16]]);
  const t = await e.run('TRANSFORM Avg(amount) SELECT region, city FROM geo GROUP BY region, city ORDER BY region, city PIVOT year WITH TOTALS, SUBTOTALS', [geo], 1);
  assert.deepEqual(t.columns, ['region', 'city', '2023', '2024', 'Total']);
  assert.deepEqual(t.rows[2], ['N Total', null, 6.5, 5, 18 / 3]); // an average of the raw rows, not of the averages
  assert.deepEqual(t.rows[6], ['Total', null, 14 / 3, 21 / 3, 35 / 6]);
  await assert.rejects(e.run('TRANSFORM Sum(amount) SELECT region, city FROM geo GROUP BY region PIVOT year WITH SUBTOTALS', [geo], 1), /one to one/);
});
