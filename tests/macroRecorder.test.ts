import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newSheet, setCells } from '../src/core/sheet';
import { compileRecording, editsBetween, valueLiteral } from '../src/core/macroRecorder';
import { planMacroOps } from '../src/core/macroOps';
import type { MacroOp } from '../src/core/udf';

test('edits between versions, structure changes are skipped', () => {
  const a = newSheet('s', 'Data');
  const b = setCells(a, [{ r: 1, c: 2, raw: '7' }, { r: 1, c: 3, raw: 'x' }]);
  assert.deepEqual(editsBetween(a, b), [{ sheet: 'Data', r: 1, c: 2, raw: '7' }, { sheet: 'Data', r: 1, c: 3, raw: 'x' }]);
  assert.equal(editsBetween(a, a), null);
  assert.equal(editsBetween(a, { ...b, rows: b.rows + 1 }), 'skipped');
});

test('literals: numbers stay numbers, text and formulas are strings', () => {
  assert.equal(valueLiteral('12.5'), '12.5');
  assert.equal(valueLiteral('-3'), '-3');
  assert.equal(valueLiteral('=SUM(A1:A3)'), '"=SUM(A1:A3)"');
  assert.equal(valueLiteral('007x'), '"007x"');
  assert.equal(valueLiteral('say "hi"'), '"say \\"hi\\""');
});

test('compile: later edit wins, neighbours become one setRange, sheet names with spaces are quoted', () => {
  const steps = [
    [{ sheet: 'My Sheet', r: 0, c: 0, raw: '1' }],
    [{ sheet: 'My Sheet', r: 0, c: 1, raw: 'two' }],
    [{ sheet: 'My Sheet', r: 0, c: 0, raw: '9' }],
    [{ sheet: 'Data', r: 4, c: 4, raw: '=A1+1' }],
  ];
  const code = compileRecording(steps);
  assert.match(code, /DD\.setCell\("Data!E5", "=A1\+1"\);/);
  assert.ok(code.includes('DD.setRange("\'My Sheet\'!A1:B1", [[9, "two"]]);'), code);
});

test('the compiled macro really writes those cells when run through planMacroOps', () => {
  const steps = [[{ sheet: 'Data', r: 0, c: 0, raw: '5' }, { sheet: 'Data', r: 0, c: 1, raw: 'hello' }], [{ sheet: 'Data', r: 2, c: 0, raw: '=A1*2' }]];
  const code = compileRecording(steps);
  // evaluate the DD calls the code makes, the same way the sandbox does
  const ops: MacroOp[] = [];
  const DD = { setCell: (addr: string, v: unknown) => ops.push({ op: 'cells', addr, values: [[v]] }), setRange: (addr: string, v: unknown) => ops.push({ op: 'cells', addr, values: v }) };
  new Function('DD', code)(DD);
  const plan = planMacroOps(ops, [], [newSheet('s', 'Data')], 's');
  assert.deepEqual([plan.sheets[0].data[0][0], plan.sheets[0].data[0][1], plan.sheets[0].data[2][0]], ['5', 'hello', '=A1*2']);
});

import { sheetUndo } from '../src/store/sheetUndo';
import { recordChanges, cellHistory } from '../src/core/sheetHistory';

test('a macro write is one undo step and shows in the cell history', () => {
  sheetUndo.clear();
  const s0 = [newSheet('s', 'Data')];
  sheetUndo.mark(s0);
  const plan = planMacroOps([{ op: 'cells', addr: 'Data!B2', values: [[42]] }], [], s0, 's');
  const logged = plan.sheets.map((n, i) => (n !== s0[i] ? recordChanges(s0[i], n, 1000) : n));
  sheetUndo.push(s0);
  sheetUndo.mark(logged);
  assert.equal(cellHistory(logged[0], 1, 1)[0].b, '42');
  assert.equal(sheetUndo.canUndo(), true);
  assert.equal(sheetUndo.popUndo(), s0);
  sheetUndo.resetIfForeign([newSheet('x', 'Other')]);
  assert.equal(sheetUndo.canUndo(), false);
});

test('formatting changes are recorded, merged into blocks and replayed', async () => {
  const { patchFmt } = await import('../src/core/sheet');
  const a = newSheet('s', 'Data');
  const b = patchFmt(patchFmt(a, { r1: 0, c1: 0, r2: 1, c2: 2 }, { b: true }), { r1: 0, c1: 0, r2: 0, c2: 0 }, { bg: '#ffee00' });
  const e = editsBetween(a, b) as { sheet: string; fmt?: unknown }[];
  assert.equal(e.length, 6);
  const code = compileRecording([e as never]);
  assert.match(code, /DD\.setFormat\("Data!A1", \{"b":true,"bg":"#ffee00"\}\);/);
  assert.ok(code.includes('DD.setFormat("Data!B1:C2"') === false);
  // replay on a fresh sheet gives the same formatting
  const ops = [...code.matchAll(/DD\.setFormat\("([^"]+)", (\{.*\})\);/g)].map((m) => ({ op: 'format', addr: m[1], fmt: JSON.parse(m[2]) })) as MacroOp[];
  const plan = planMacroOps(ops, [], [a], a.id);
  assert.deepEqual(plan.sheets[0].fmt, b.fmt);
});

test('format op: unknown property and bad value are errors, null removes', () => {
  const a = newSheet('s', 'Data');
  assert.throws(() => planMacroOps([{ op: 'format', addr: 'A1', fmt: { zzz: 1 } }], [], [a], a.id), /unknown format property/);
  assert.throws(() => planMacroOps([{ op: 'format', addr: 'A1', fmt: { b: { x: 1 } } }], [], [a], a.id), /bad format value/);
  const on = planMacroOps([{ op: 'format', addr: 'A1', fmt: { b: true } }], [], [a], a.id).sheets[0];
  const off = planMacroOps([{ op: 'format', addr: 'A1', fmt: { b: null } }], [], [on], on.id).sheets[0];
  assert.deepEqual(off.fmt, {});
});

test('row/column operations are recorded in order and replay on a fresh sheet', async () => {
  const { restructure } = await import('../src/core/sheet');
  const a = setCells(newSheet('s', 'Data'), [{ r: 0, c: 0, raw: '1' }, { r: 1, c: 0, raw: '=A1+1' }]);
  const steps = [
    [{ sheet: 'Data', r: 0, c: 3, raw: 'x' }],
    [{ struct: { sheet: 'Data', axis: 'row' as const, index: 0, count: 2 } }],
    [{ sheet: 'Data', r: 0, c: 3, raw: 'y' }],
    [{ struct: { sheet: 'Data', axis: 'col' as const, index: 1, count: -1 } }],
  ];
  const code = compileRecording(steps as never);
  const lines = code.split('\n').filter((l) => l.startsWith('DD.'));
  assert.deepEqual(lines, ['DD.setCell("Data!D1", "x");', 'DD.insertRows("Data", 1, 2);', 'DD.setCell("Data!D1", "y");', 'DD.deleteCols("Data", "B", 1);']);
  const ops = [{ op: 'struct', sheet: 'Data', axis: 'row', at: 1, n: 2 }, { op: 'struct', sheet: 'Data', axis: 'col', at: 'B', n: -1 }] as MacroOp[];
  const out = planMacroOps(ops, [], [a], a.id).sheets[0];
  const want = restructure(restructure([a], a.id, 'row', 0, 2), a.id, 'col', 1, -1)[0];
  assert.deepEqual(out.data, want.data);
  assert.equal(out.data[2][0], '1');
  assert.equal(out.data[3][0], '=A3+1');
  assert.throws(() => planMacroOps([{ op: 'struct', sheet: 'Nope', axis: 'row', at: 1, n: 1 }] as MacroOp[], [], [a], a.id), /no sheet/);
});
