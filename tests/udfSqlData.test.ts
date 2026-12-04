import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { Engine } from '../src/core/engine';
import { inlineRunner, setCustomFunctions, setUdfData, setUdfRunner, setUdfTrusted } from '../src/core/udf';
import { createNodeDriver } from './nodeDriver';

const tables = [{ name: 't', columns: [{ name: 'city', type: 'text' as const }, { name: 'n', type: 'integer' as const }], rows: [['a', 1], ['b', 2], ['a', 3]] }];
const eng = new Engine(() => createNodeDriver());
afterEach(() => { setCustomFunctions([]); setUdfTrusted(false); setUdfData(null); });

const setup = (fns: { name: string; code: string }[]) => {
  setUdfRunner(inlineRunner);
  setUdfData({
    tables: () => ['t'],
    table: (n) => (n === 't' ? { columns: ['city', 'n'], rows: tables[0].rows } : null),
    // a data function querying the project from inside a running query
    query: async (sql) => { const r = await eng.run(sql, tables as never, 1, 1000); return { columns: r.columns, rows: r.rows }; },
    sheets: () => [],
    sheet: () => null,
    epoch: () => '1',
  });
  setCustomFunctions(fns.map((f, i) => ({ id: 'f' + i, ...f })));
  setUdfTrusted(true);
};

test('a data function that runs its own query works inside a SQL query', async () => {
  setup([{ name: 'CNT', code: 'async (c) => (await DD.query(`SELECT COUNT(*) AS n FROM t WHERE city = \'${c}\'`))[0].n' }]);
  const r = await Promise.race([
    eng.run('SELECT city, CNT(city) AS k FROM t ORDER BY n', tables as never, 1),
    new Promise<never>((_, rej) => setTimeout(() => rej(new Error('deadlock / hang')), 8000)),
  ]);
  assert.deepEqual(r.rows, [['a', 2], ['b', 1], ['a', 2]]);
});

test('a data function reading a whole table works inside a SQL query', async () => {
  setup([{ name: 'TOT', code: 'async () => (await DD.table("t")).reduce((s, r) => s + r.n, 0)' }]);
  const r = await eng.run('SELECT n, TOT() AS s FROM t ORDER BY n', tables as never, 1);
  assert.deepEqual(r.rows.map((x) => x[1]), [6, 6, 6]);
});

test('a failing data function reports a warning (NULL cells), not silence', async () => {
  setup([{ name: 'BAD', code: 'async () => (await DD.table("zzz")).length' }]);
  const r = await eng.run('SELECT BAD() AS b FROM t', tables as never, 1).catch((e) => e);
  assert.ok(!(r instanceof Error) && r.rows.every((x: unknown[]) => x[0] === null));
  assert.match(String((r as { warning?: string }).warning), /BAD.*zzz|BAD/);
});

import { Workbook, newSheet, setCells } from '../src/core/sheet';
import { udfFlush } from '../src/core/udf';

test('a custom function that returns a list or table spills into the cells next to it', async () => {
  setup([{ name: 'LST', code: '() => [[1, 2], [3, 4]]' }, { name: 'ONE', code: '() => [7, 8, 9]' }]);
  const sh = setCells(newSheet('s', 'S'), [{ r: 0, c: 0, raw: '=LST()' }, { r: 0, c: 2, raw: '=ONE()' }]);
  let wb = new Workbook([sh]);
  wb.get(0, 0, 0);
  wb.get(0, 0, 2);
  await udfFlush();
  wb = new Workbook([sh]);
  assert.deepEqual([wb.get(0, 0, 0), wb.get(0, 0, 1), wb.get(0, 1, 0), wb.get(0, 1, 1)], [1, 2, 3, 4]);
  assert.deepEqual([wb.get(0, 0, 2), wb.get(0, 0, 3), wb.get(0, 0, 4)], [7, 8, 9]);
});

import { evalFormula } from '../src/core/formula';
import { normalizeFormulaSource } from '../src/core/formula';
test('formulas typed with Persian digits and punctuation', () => {
  assert.equal(normalizeFormulaSource('=A1*۲'), '=A1*2');
  assert.equal(normalizeFormulaSource('IF(A1>۵؛"۵۰";"x")'), 'IF(A1>5;"۵۰";"x")');
  assert.equal(normalizeFormulaSource('۱٫۵+۲'), '1.5+2');
  assert.equal(normalizeFormulaSource("'برگه۱'!A1+نام۱"), "'برگه۱'!A1+نام۱");
  assert.equal(evalFormula('۲*۳+۱٫۵', { get: () => null } as never), 7.5);
});
