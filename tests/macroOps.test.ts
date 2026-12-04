import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planMacroOps } from '../src/core/macroOps';
import { inlineRunner, runMacroRaw, setCustomFunctions, setUdfData, setUdfRunner } from '../src/core/udf';
import { newSheet } from '../src/core/sheet';
import type { Table } from '../src/core/types';

const T: Table = { name: 'Orders', columns: [{ name: 'id', type: 'integer' }, { name: 'Amount', type: 'real' }, { name: 'note', type: 'text' }], rows: [[1, 10.5, 'a']] };
const sh = () => newSheet('s1', 'S1');

test('add rows by object (case-insensitive) and by array, types coerced', () => {
  const p = planMacroOps([{ op: 'add', table: 'orders', rows: [{ ID: '2', amount: 5, note: 'x' }, [3, '7.5', null]] }], [T], [], null);
  assert.deepEqual(p.tables[0].rows, [[1, 10.5, 'a'], [2, 5, 'x'], [3, 7.5, null]]);
  assert.equal(T.rows.length, 1); // input untouched
  assert.equal(p.stats.rowsAdded, 2);
});
test('unknown column / table fail loudly', () => {
  assert.throws(() => planMacroOps([{ op: 'add', table: 'Orders', rows: [{ nope: 1 }] }], [T], [], null), /no column "nope"/);
  assert.throws(() => planMacroOps([{ op: 'add', table: 'Zzz', rows: [] }], [T], [], null), /no table/);
});
test('set creates a table with guessed types and replaces an existing one', () => {
  const p = planMacroOps([{ op: 'set', table: 'New', rows: [{ a: 1, b: 'x', c: 1.5 }, { a: 2, b: 'y', c: 2 }] }, { op: 'set', table: 'Orders', rows: [] }], [T], [], null);
  const n = p.tables.find((t) => t.name === 'New')!;
  assert.deepEqual(n.columns.map((c) => c.type), ['integer', 'text', 'real']);
  assert.equal(p.tables.find((t) => t.name === 'Orders')!.rows.length, 0);
});
test('cells: writes into a sheet, grows it, formulas stay text', () => {
  const p = planMacroOps([{ op: 'cells', addr: 'S1!B2', values: [[1, '=A1+1'], [true, null]] }], [], [sh()], null);
  const d = p.sheets[0].data;
  assert.deepEqual([d[1][1], d[1][2], d[2][1], d[2][2]], ['1', '=A1+1', 'TRUE', '']);
  assert.throws(() => planMacroOps([{ op: 'cells', addr: 'Nope!A1', values: [[1]] }], [], [sh()], null), /no sheet/);
  assert.throws(() => planMacroOps([{ op: 'cells', addr: 'S1!@@', values: [[1]] }], [], [sh()], null), /bad cell/);
});
test('toasts are collected; huge writes are refused', () => {
  const p = planMacroOps([{ op: 'toast', msg: 'done', kind: 'success' }], [], [], null);
  assert.deepEqual(p.toasts, [{ msg: 'done', kind: 'success' }]);
  assert.throws(() => planMacroOps([{ op: 'set', table: 'Big', rows: Array.from({ length: 5000 }, () => Object.fromEntries(Array.from({ length: 100 }, (_, i) => ['c' + i, 1]))) }], [], [], null), /too much/);
});
test('end to end: macro reads, library helper, writes planned; failing macro returns line', async () => {
  setUdfRunner(inlineRunner);
  setUdfData({ tables: () => ['Orders'], table: () => ({ columns: ['id', 'Amount', 'note'], rows: T.rows }), query: async () => ({ columns: [], rows: [] }), sheets: () => [], sheet: () => null, epoch: () => '1' });
  setCustomFunctions([{ id: 'l', name: 'LIB', code: 'const VAT = 0.1;', kind: 'lib' }]);
  const r = await runMacroRaw('const rows = await DD.table("Orders");\nDD.addRows("Orders", rows.map((x) => ({ id: x.id + 1, Amount: x.Amount * (1 + VAT) })));', {});
  if (r === 'timeout' || !r.ok) return assert.fail('macro did not run: ' + JSON.stringify(r));
  const p = planMacroOps(r.ops, [T], [], null);
  assert.equal(p.tables[0].rows[1][1], 11.55);
  const bad = await runMacroRaw('\nnope();', {});
  assert.ok(bad !== 'timeout' && !bad.ok && bad.line === 2 && /nope/.test(bad.e ?? ''));
});

test('a macro that returns something not serializable still succeeds; bad op payloads are errors, not crashes', async () => {
  setUdfRunner(inlineRunner);
  setCustomFunctions([]);
  const circ = await runMacroRaw('const a = {}; a.a = a; return a;', {});
  assert.ok(circ !== 'timeout' && circ.ok && circ.value === undefined);
  const fn = await runMacroRaw('return () => 1;', {});
  assert.ok(fn !== 'timeout' && fn.ok);
  assert.throws(() => planMacroOps([{ op: 'add', table: 'Orders', rows: 'nope' as unknown as unknown[] }], [T], [], null), /array of rows/);
  assert.throws(() => planMacroOps([{ op: 'cells', addr: 'A1', values: [[1]] }], [], [], null), /no sheet/);
  assert.throws(() => planMacroOps([{ op: 'zap' } as never], [], [], null), /unknown operation/);
  assert.throws(() => planMacroOps([{ op: 'add', table: 'Orders', rows: [42] }], [T], [], null), /object or an array/);
});
test('library syntax error is reported, not silent', async () => {
  setUdfRunner(inlineRunner);
  setCustomFunctions([{ id: 'l', name: 'LIB', code: 'const = ;', kind: 'lib' }]);
  const r = await runMacroRaw('return 1;', {});
  assert.ok(r !== 'timeout' && !r.ok && typeof r.e === 'string' && r.e.length > 0);
  setCustomFunctions([]);
});

test('DD.at addresses relative to the active cell; a recorded relative macro replays elsewhere', async () => {
  const { compileRecording } = await import('../src/core/macroRecorder');
  setUdfRunner(inlineRunner);
  setCustomFunctions([]);
  const active = { sheet: 'My sheet', row: 3, col: 27, ref: "'My sheet'!AA3" };
  const r = await runMacroRaw('DD.setCell(DD.at(0, 1), 5);\nDD.setRange(DD.at(1, 0, 1, 2), [[1, 2, 3]]);', { active });
  if (r === 'timeout' || !r.ok) return assert.fail('macro did not run: ' + JSON.stringify(r));
  assert.deepEqual(r.ops.map((o) => (o as unknown as { addr: string }).addr), ["'My sheet'!AB3", "'My sheet'!AA4:AC4"]);
  const none = await runMacroRaw('DD.at(0, 0)', {});
  assert.ok(none !== 'timeout' && !none.ok && /active cell/.test(none.e ?? ''));
  const off = await runMacroRaw('DD.at(-9, 0)', { active });
  assert.ok(off !== 'timeout' && !off.ok && /outside the sheet/.test(off.e ?? ''));
  // recorded from B2: value in B2, formula in C2, another sheet stays absolute
  const code = compileRecording([[{ sheet: 'S', r: 1, c: 1, raw: '5' }, { sheet: 'S', r: 1, c: 2, raw: '=B2*2' }, { sheet: 'T', r: 0, c: 0, raw: 'x' }]], 'Rec', { sheet: 'S', r: 1, c: 1 });
  assert.ok(code.includes('DD.setRange(DD.at(0, 0, 0, 1), [5, "=B2*2"]') || code.includes('DD.setRange(DD.at(0, 0, 0, 1), [[5, "=B2*2"]]);'));
  assert.ok(code.includes('DD.setCell("T!A1", "x");'));
});
