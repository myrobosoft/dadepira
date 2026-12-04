import test from 'node:test';
import assert from 'node:assert/strict';
import { newSheet, setCells, Workbook } from '../src/core/sheet';
import { evalSteps, findIssues, fixIssue } from '../src/core/audit';

test('error checking finds errors, text numbers and fixes them', () => {
  let sh = setCells(newSheet('s', 'S'), [{ r: 0, c: 0, raw: '=1/0' }, { r: 1, c: 0, raw: "'42" }, { r: 2, c: 0, raw: "'hello" }, { r: 3, c: 0, raw: '=1+1' }]);
  const issues = findIssues(new Workbook([sh]), 0);
  assert.deepEqual(issues.map((i) => [i.r, i.kind]), [[0, 'error'], [1, 'textnum']]);
  sh = fixIssue(sh, issues[1]);
  assert.equal(sh.data[1][0], '42');
});
test('evaluate formula steps', () => {
  const sh = setCells(newSheet('s', 'S'), [{ r: 0, c: 0, raw: '2' }, { r: 1, c: 0, raw: '3' }, { r: 2, c: 0, raw: '=IF(SUM(A1:A2)>4,"big","small")&"!"' }]);
  assert.deepEqual(evalSteps([sh], 0, 2, 0), ['=IF(SUM(A1:A2)>4,"big","small")&"!"', '=IF(5>4,"big","small")&"!"', '="big"&"!"', '="big!"']);
});
test('cell references are replaced first', () => {
  const sh = setCells(newSheet('s', 'S'), [{ r: 0, c: 0, raw: '2' }, { r: 1, c: 0, raw: '=A1*3+SUM(A1:A1)' }]);
  assert.deepEqual(evalSteps([sh], 0, 1, 0), ['=A1*3+SUM(A1:A1)', '=2*3+SUM(A1:A1)', '=2*3+2', '=8']);
});
