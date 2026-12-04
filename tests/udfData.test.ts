import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { inlineRunner, setCustomFunctions, setUdfData, setUdfRunner, setUdfTrusted, udfFlush, udfPeek, udfRunRaw } from '../src/core/udf';
import { resultToTable, safeTableName } from '../src/core/udfTable';

let rev = 1;
const data = {
  tables: () => ['orders'],
  table: (n: string) => (n === 'orders' ? { columns: ['id', 'total'], rows: [[1, 10], [2, 32.5]] } : null),
  query: async (sql: string) => ({ columns: ['n'], rows: [[sql.length]] }),
  sheets: () => ['S1'],
  sheet: (n: string) => (n === 'S1' ? [[1, 2], [3, 4]] : null),
  epoch: () => String(rev),
};
afterEach(() => {
  setCustomFunctions([]);
  setUdfTrusted(false);
  setUdfData(null);
});
const setup = (code: string) => {
  setUdfRunner(inlineRunner);
  setUdfData(data);
  setCustomFunctions([{ id: 'a', name: 'F', code }]);
  setUdfTrusted(true);
};

test('DD.table / DD.query / DD.range are available to functions', async () => {
  setUdfRunner(inlineRunner);
  setUdfData(data);
  const a = await udfRunRaw('async () => (await DD.table("orders")).reduce((s, r) => s + r.total, 0)', []);
  assert.deepEqual(a, { ok: true, v: 42.5 });
  assert.deepEqual(await udfRunRaw('async () => await DD.query("SELECT 1")', []), { ok: true, v: [{ n: 8 }] });
  assert.deepEqual(await udfRunRaw('async () => await DD.range("S1!A1:B2")', []), { ok: true, v: [[1, 2], [3, 4]] });
  const bad = await udfRunRaw('async () => await DD.table("nope")', []);
  assert.equal(bad.ok, false);
});

test('data functions are re-run when the data epoch changes', async () => {
  setup('async () => (await DD.table("orders")).length');
  assert.equal(udfPeek('F', []), undefined);
  await udfFlush();
  assert.equal(udfPeek('F', []), 2);
  rev++;
  assert.equal(udfPeek('F', []), undefined); // new epoch → queued again
  await udfFlush();
  assert.equal(udfPeek('F', []), 2);
});

test('resultToTable accepts objects, matrices, {columns,rows} and scalars', () => {
  const o = resultToTable('My result', [{ a: 1, b: 'x' }, { a: 2, c: true }])!;
  assert.equal(o.name, 'My_result');
  assert.deepEqual(o.columns.map((c) => c.name), ['a', 'b', 'c']);
  assert.equal(o.columns[0].type, 'integer');
  assert.equal(o.rows.length, 2);
  const m = resultToTable('t', [['name', 'qty'], ['x', 1], ['y', 2]])!;
  assert.deepEqual(m.columns.map((c) => c.name), ['name', 'qty']);
  assert.equal(m.rows.length, 2);
  const n = resultToTable('t', [[1, 2], [3, 4]])!;
  assert.deepEqual(n.columns.map((c) => c.name), ['col1', 'col2']);
  assert.equal(resultToTable('t', { columns: ['p'], rows: [[1]] })!.rows[0][0], 1);
  assert.equal(resultToTable('t', 5)!.rows[0][0], 5);
  assert.equal(resultToTable('t', [] as unknown[]), null);
  assert.equal(safeTableName('1 total!'), '_1_total');
});

test('DD.num reads text that is really a number', async () => {
  const r = await udfRunRaw('async () => ["5", " ۱۲ ", "1,234.5", "50%", "٣٫٥", "abc", "", null, 7].map((v) => DD.num(v))', []);
  assert.deepEqual(r, { ok: true, v: [5, 12, 1234.5, 0.5, 3.5, null, null, null, 7] });
});
