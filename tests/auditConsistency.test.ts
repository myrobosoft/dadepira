import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Workbook, newSheet, setCells } from '../src/core/sheet';
import { canonical, explainError, findIssues, fixIssue } from '../src/core/audit';

const mk = (cells: Record<string, string>) => {
  let sh = newSheet('s', 'S');
  const edits = Object.entries(cells).map(([k, raw]) => ({ r: Number(k.split(',')[0]), c: Number(k.split(',')[1]), raw }));
  sh = setCells(sh, edits);
  return sh;
};

test('canonical form is equal for formulas copied down', () => {
  assert.equal(canonical('=A1*2', 0, 1), canonical('=A5*2', 4, 1));
  assert.notEqual(canonical('=A1*2', 0, 1), canonical('=A5*3', 4, 1));
});

test('inconsistent formula between two agreeing neighbours', () => {
  const sh = mk({ '0,0': '1', '1,0': '2', '2,0': '3', '3,0': '4', '0,1': '=A1*2', '1,1': '=A2*2', '2,1': '=A3*3', '3,1': '=A4*2' });
  const wb = new Workbook([sh]);
  const i = findIssues(wb, 0).filter((x) => x.kind === 'inconsistent');
  assert.equal(i.length, 1);
  assert.deepEqual([i[0].r, i[0].c], [2, 1]);
  assert.equal(i[0].fix, '=A3*2');
  const fixed = fixIssue(sh, i[0]);
  assert.equal(findIssues(new Workbook([fixed]), 0).length, 0);
});

test('typed number inside a formula column is flagged; clean columns and edges are not', () => {
  const sh = mk({ '0,1': '=A1*2', '1,1': '7', '2,1': '=A3*2' });
  const i = findIssues(new Workbook([sh]), 0);
  assert.equal(i.length, 1);
  assert.equal(i[0].kind, 'hardcoded');
  assert.equal(i[0].fix, '=A2*2');
  const ok = mk({ '0,1': '=A1*2', '1,1': '=A2*2', '2,1': '=A3*2', '3,1': '5' });
  assert.equal(findIssues(new Workbook([ok]), 0).length, 0);
});

test('works across a row too, and plain-language explanations exist in both languages', () => {
  const sh = mk({ '0,0': '=A2+1', '0,1': '=B2+1', '0,2': '=C2+9', '0,3': '=D2+1' });
  assert.ok(findIssues(new Workbook([sh]), 0).some((x) => x.kind === 'inconsistent' && x.c === 2));
  for (const c of ['#DIV/0!', '#VALUE!', '#REF!', '#NAME?', '#N/A', '#NUM!', '#CALC!', '#ERROR!']) {
    assert.ok(explainError(c, false).what.length > 10 && explainError(c, false).fixes.length > 0, c);
    assert.match(explainError(c, true).what, /[؀-ۿ]/);
  }
});

test('broken references: #REF! inside a formula and a missing sheet', async () => {
  const { brokenRef } = await import('../src/core/audit');
  const names = new Set(['data', 'calc']);
  assert.equal(brokenRef('=SUM(#REF!)', names), '#REF!');
  assert.equal(brokenRef('=Gone!A1+1', names), 'Gone!');
  assert.equal(brokenRef('=Data!A1+Calc!B2', names), null);
  assert.equal(brokenRef('="#REF!"&A1', names), null);
});
