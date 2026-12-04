import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Workbook, newSheet, setCells } from '../src/core/sheet';
import { condToExcel, describeCf, makeCf } from '../src/core/sheetRules';
import type { CfRule } from '../src/core/sheetRules';

function setup(vals: (string | number)[][]) {
  let sh = newSheet('s', 'Data');
  const edits: { r: number; c: number; raw: string }[] = [];
  vals.forEach((row, r) => row.forEach((v, c) => edits.push({ r, c, raw: String(v) })));
  sh = setCells(sh, edits);
  const wb = new Workbook([sh]);
  return { get: (r: number, c: number) => wb.get(0, r, c), evalAt: (f: string, r: number, c: number) => wb.evalAt(0, f, r, c) };
}
const rect = (r1: number, c1: number, r2: number, c2: number) => ({ r1, c1, r2, c2 });

test('nested conditions: (>10 AND NOT =15) OR empty', () => {
  const host = setup([[5], [12], [15], [20], ['']]);
  const rule: CfRule = {
    id: 'a', rect: rect(0, 0, 4, 0), kind: 'cond', bg: '#f00',
    cond: { any: [{ all: [{ op: 'gt', a: '10' }, { not: { op: 'eq', a: '15' } }] }, { op: 'empty' }] },
  };
  const f = makeCf([rule], host, 5, 1)!;
  assert.deepEqual([0, 1, 2, 3, 4].map((r) => !!f(r, 0)), [false, true, false, true, true]);
});

test('empty group never matches; NOT of leaf', () => {
  const host = setup([[1], [2]]);
  const f = makeCf([{ id: 'a', rect: rect(0, 0, 1, 0), kind: 'cond', bg: '#f00', cond: { all: [] } }], host, 2, 1);
  assert.ok(!f || !f(0, 0));
  const g = makeCf([{ id: 'b', rect: rect(0, 0, 1, 0), kind: 'cond', bg: '#0f0', cond: { not: { op: 'eq', a: '1' } } }], host, 2, 1)!;
  assert.deepEqual([!!g(0, 0), !!g(1, 0)], [false, true]);
});

test('tree leaves with statistics (above average) inside AND', () => {
  const host = setup([[1], [2], [9], [10]]);
  const f = makeCf([{ id: 'a', rect: rect(0, 0, 3, 0), kind: 'cond', bg: '#f00', cond: { all: [{ op: 'above' }, { op: 'lt', a: '10' }] } }], host, 4, 1)!;
  assert.deepEqual([0, 1, 2, 3].map((r) => !!f(r, 0)), [false, false, true, false]);
});

test('switch: first matching case wins; default; switch on another column', () => {
  const host = setup([['A', 1], ['B', 2], ['C', 3], ['A', 4]]);
  const rule: CfRule = {
    id: 's', rect: rect(0, 1, 3, 1), kind: 'switch', on: '=$A1',
    cases: [{ when: { op: 'eq', a: 'A' }, bg: '#111' }, { when: { op: 'text', a: 'A' }, bg: '#222' }, { when: { op: 'eq', a: 'B' }, bg: '#333' }],
    dflt: { bg: '#999' },
  };
  const f = makeCf([rule], host, 4, 2)!;
  assert.deepEqual([0, 1, 2, 3].map((r) => f(r, 1)?.bg), ['#111', '#333', '#999', '#111']);
});

test('switch on the cell itself, no default → unmatched unformatted', () => {
  const host = setup([[1], [5], [50]]);
  const f = makeCf([{ id: 's', rect: rect(0, 0, 2, 0), kind: 'switch', cases: [{ when: { op: 'lt', a: '3' }, bg: '#a' }, { when: { op: 'between', a: '3', b: '10' }, bg: '#b' }] }], host, 3, 1)!;
  assert.deepEqual([0, 1, 2].map((r) => f(r, 0)?.bg), ['#a', '#b', undefined]);
});

test('earlier simple rule still wins property-by-property over a later switch', () => {
  const host = setup([[1], [5]]);
  const f = makeCf([
    { id: '1', rect: rect(0, 0, 1, 0), kind: 'cell', op: 'eq', a: '1', bg: '#first' },
    { id: '2', rect: rect(0, 0, 1, 0), kind: 'switch', cases: [{ when: { op: 'gt', a: '0' }, bg: '#second', bold: true }] },
  ], host, 2, 1)!;
  assert.equal(f(0, 0)?.bg, '#first');
  assert.equal(f(0, 0)?.b, true);
  assert.equal(f(1, 0)?.bg, '#second');
});

test('Excel expressions and descriptions', () => {
  const e = condToExcel({ any: [{ all: [{ op: 'gt', a: '10' }, { not: { op: 'eq', a: 'x"y' } }] }, { op: 'empty' }] }, 'B2', '$B$2:$B$9');
  assert.equal(e, 'OR(AND(B2>10,NOT(B2="x""y")),LEN(TRIM(B2))=0)');
  assert.equal(condToExcel({ op: 'dup' }, 'B2', '$B$2:$B$9'), 'COUNTIF($B$2:$B$9,B2)>1');
  assert.equal(condToExcel({ all: [] }, 'B2', 'R'), 'FALSE');
  const d = describeCf({ id: '', rect: rect(0, 0, 0, 0), kind: 'cond', cond: { all: [{ op: 'gt', a: '1' }, { not: { op: 'empty' } }] } }, false);
  assert.match(d, /AND/);
  assert.match(describeCf({ id: '', rect: rect(0, 0, 0, 0), kind: 'switch', cases: [{ when: { op: 'empty' } }], dflt: { bg: '#fff' } }, false), /1 case/);
});

import { unzip, workbookToXlsx } from '../src/core/xlsx';
test('xlsx export: cond → one expression rule; switch → ordered rules with stopIfTrue', async () => {
  let sh = newSheet('s', 'Data');
  sh = setCells(sh, [{ r: 1, c: 1, raw: '5' }]);
  sh = { ...sh, cf: [
    { id: 'a', rect: rect(1, 1, 9, 1), kind: 'cond', bg: '#ff0000', cond: { all: [{ op: 'gt', a: '1' }, { not: { op: 'eq', a: '3' } }] } },
    { id: 'b', rect: rect(1, 2, 9, 2), kind: 'switch', on: '=$B2', cases: [{ when: { op: 'lt', a: '3' }, bg: '#00ff00' }, { when: { op: 'ge', a: '3' }, bg: '#0000ff' }], dflt: { bg: '#999999' } },
  ] };
  const b = workbookToXlsx([sh]);
  const f = await unzip(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
  const xml = new TextDecoder().decode(f.get('xl/worksheets/sheet1.xml')!);
  assert.match(xml, /<formula>AND\(B2&gt;1,NOT\(B2=3\)\)<\/formula>/);
  assert.equal((xml.match(/stopIfTrue="1"/g) ?? []).length, 3);
  assert.match(xml, /<formula>\(\$B2\)&lt;3<\/formula>/);
  assert.match(xml, /<formula>TRUE<\/formula>/);
  const pr = [...xml.matchAll(/priority="(\d+)"/g)].map((m) => m[1]);
  assert.equal(new Set(pr).size, pr.length);
});
