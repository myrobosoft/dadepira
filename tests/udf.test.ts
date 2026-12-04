import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { Engine } from '../src/core/engine';
import { Workbook, newSheet, setCells } from '../src/core/sheet';
import { inlineRunner, setCustomFunctions, setUdfRunner, setUdfTrusted, udfFlush, udfTest } from '../src/core/udf';
import { createNodeDriver } from './nodeDriver';

const fns = [
  { id: '1', name: 'TAX', code: '(x, rate = 0.1) => x * (1 + rate)' },
  { id: '2', name: 'BAD', code: 'function (x) { throw new Error("boom"); }' },
  { id: '3', name: 'SUMARR', code: '(m) => m.flat().reduce((a, b) => a + b, 0)' },
];
const setup = (trusted = true) => {
  setUdfRunner(inlineRunner);
  setCustomFunctions(fns);
  setUdfTrusted(trusted);
};
afterEach(() => {
  setCustomFunctions([]);
  setUdfTrusted(false);
});

const sheet = () => [setCells(newSheet('s', 'S'), [{ r: 0, c: 0, raw: '100' }, { r: 0, c: 1, raw: '=TAX(A1)' }, { r: 0, c: 2, raw: '=tax(A1,1)' }, { r: 0, c: 3, raw: '=BAD(1)' }, { r: 0, c: 4, raw: '=SUMARR(A1:A1)' }, { r: 1, c: 0, raw: '=NOPE(1)' }])];

test('formula UDF: busy first, value after flush', async () => {
  setup();
  const wb = new Workbook(sheet());
  assert.equal(String(wb.get(0, 0, 1)), '#BUSY!');
  for (let c = 2; c < 5; c++) wb.get(0, 0, c);
  await udfFlush();
  const wb2 = new Workbook(sheet());
  assert.equal(wb2.get(0, 0, 1), 110.00000000000001);
  assert.equal(wb2.get(0, 0, 2), 200);
  assert.equal(String(wb2.get(0, 0, 3)), '#ERROR!');
  assert.equal(wb2.get(0, 0, 4), 100);
  assert.equal(String(wb2.get(0, 1, 0)), '#NAME?');
});

test('untrusted functions are blocked', () => {
  setup(false);
  assert.equal(String(new Workbook(sheet()).get(0, 0, 1)), '#BLOCKED!');
});

test('SQL scalar UDF runs in two passes', async () => {
  setup();
  const eng = new Engine(() => createNodeDriver());
  const t = [{ name: 't', columns: [{ name: 'p', type: 'real' as const }], rows: [[10], [20]] }];
  const r = await eng.run('SELECT p, TAX(p, 0.5) AS g FROM t ORDER BY p', t as never, 1);
  assert.deepEqual(r.rows, [[10, 15], [20, 30]]);
});

test('SQL blocked when untrusted', async () => {
  setup(false);
  const eng = new Engine(() => createNodeDriver());
  const t = [{ name: 't', columns: [{ name: 'p', type: 'real' as const }], rows: [[10]] }];
  await assert.rejects(eng.run('SELECT TAX(p) FROM t', t as never, 1), /blocked/i);
});

test('udfTest reports results and errors', async () => {
  setup();
  assert.deepEqual(await udfTest('(a,b)=>a+b', [2, 3]), { ok: true, text: '5' });
  const bad = await udfTest('(a)=>{throw new Error("no")}', [1]);
  assert.equal(bad.ok, false);
});

import { rewriteUdfCalls } from '../src/core/udf';
test('rewriteUdfCalls keys on arity and skips strings', () => {
  const r = rewriteUdfCalls("SELECT tax(a, b), TAX(nested(1,2)), 'TAX(x)' AS s, \"TAX(y)\" FROM t -- TAX(1)", ['TAX']);
  assert.equal(r.sql, "SELECT TAX__2(a, b), TAX__1(nested(1,2)), 'TAX(x)' AS s, \"TAX(y)\" FROM t -- TAX(1)");
  assert.deepEqual([...r.aliases.keys()].sort(), ['TAX__1', 'TAX__2']);
});

import { fillTemplate, unknownFields } from '../src/core/forms';
test('form template calls a custom function', async () => {
  setup();
  const ctx = { index: 0, total: 1, date: 'd' };
  assert.equal(fillTemplate('<p>{{TAX(price, 1)}}</p>', ['price'], [10], ctx), '<p>…</p>');
  await udfFlush();
  assert.equal(fillTemplate('<p>{{TAX(price, 1)}}|{{tax(price)}}</p>', ['price'], [10], ctx), '<p>20|…</p>');
  await udfFlush();
  assert.equal(fillTemplate('<p>{{tax(price)}}</p>', ['price'], [10], ctx), '<p>11</p>');
  assert.deepEqual(unknownFields('{{TAX(price)}} {{TAX(nope)}}', ['price']), ['nope']);
});
