import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newSheet, setCells } from '../src/core/sheet';
import { buildGraph, chain, roles, sheetLinks } from '../src/core/depmap';

const mk = () => {
  let a = setCells(newSheet('a', 'Data'), [{ r: 0, c: 0, raw: '5' }, { r: 1, c: 0, raw: '7' }]);
  a = { ...a, names: { Total: '=Data!$A$1:$A$2' } };
  let b = setCells(newSheet('b', 'Calc'), [
    { r: 0, c: 0, raw: '=SUM(Data!A1:A2)' }, { r: 1, c: 0, raw: '=A1*2' }, { r: 2, c: 0, raw: '=A2+1' }, { r: 3, c: 0, raw: '=SUM(Total)' },
  ]);
  return [a, b];
};

test('upstream and downstream levels across sheets', () => {
  const g = buildGraph(mk());
  const up = chain(g, { s: 1, r: 2, c: 0 }, 'up');
  assert.deepEqual(up.levels.map((l) => l.cells.map((x) => `${x.s}${x.r}${x.c}`)), [['110'], ['100'], ['000', '010']]);
  const dn = chain(g, { s: 0, r: 0, c: 0 }, 'down');
  
  assert.deepEqual(dn.levels.map((l) => l.cells.map((x) => x.r)), [[0, 3], [1], [2]]);
  assert.equal(dn.cycle, false);
});

test('defined names are followed', () => {
  const g = buildGraph(mk());
  const up = chain(g, { s: 1, r: 3, c: 0 }, 'up');
  assert.equal(up.levels[0].cells.length, 2);
});

test('cycles are detected and terminate', () => {
  const sh = setCells(newSheet('a', 'S'), [{ r: 0, c: 0, raw: '=B1' }, { r: 0, c: 1, raw: '=A1' }]);
  const g = buildGraph([sh]);
  const up = chain(g, { s: 0, r: 0, c: 0 }, 'up');
  assert.equal(up.cycle, true);
});

test('roles and sheet links', () => {
  const g = buildGraph(mk());
  const { perSheet, role } = roles(g);
  assert.equal(role({ s: 0, r: 0, c: 0 }), 'input');
  assert.equal(role({ s: 1, r: 0, c: 0 }), 'calc');
  assert.equal(role({ s: 1, r: 2, c: 0 }), 'output');
  assert.equal(perSheet[1].outputs, 2);
  const links = sheetLinks(g);
  assert.deepEqual(links.map((l) => [l.from, l.to, l.formulas]), [[1, 0, 2]]);
});
