import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ruleFormula, ruleHolds, ruleProblem } from '../src/core/designRule';
import { checkRow, checkValue, hardErrors, describeError, normalizeDesign, renameColumnInDesign } from '../src/core/tableDesign';
import type { Table } from '../src/core/types';

const mk = (rules: Record<string, string | undefined>, soft = false): Table => ({
  name: 'trip',
  columns: [
    { name: 'Start', type: 'integer' },
    { name: 'End', type: 'integer', spec: rules.End ? { rule: rules.End, soft } : undefined },
    { name: 'Age', type: 'integer', spec: rules.Age ? { rule: rules.Age } : undefined },
    { name: 'سن بیمه', type: 'integer', spec: rules.fa ? { rule: rules.fa } : undefined },
  ],
  rows: [[1, 5, 30, 40]],
});

test('a rule can use the other columns of the row', () => {
  const t = mk({ End: '[End] >= [Start]' });
  assert.ok(ruleHolds(t, 1, t.columns[1].spec!.rule!, [3, 5, 0, 0]));
  assert.ok(ruleHolds(t, 1, '[End] >= [Start]', [5, 5, 0, 0]));
  assert.ok(!ruleHolds(t, 1, '[End] >= [Start]', [6, 5, 0, 0]));
  assert.ok(ruleHolds(t, 1, '=[end]*2 <= [Start]+100', [1, 5, 0, 0]), 'names are case-insensitive, a leading = is allowed');
});

test('a rule starting with an operator is about the column itself (Access style); AND() and Persian names work', () => {
  const t = mk({});
  assert.ok(ruleHolds(t, 2, '>=0', [0, 0, 7, 0]));
  assert.ok(!ruleHolds(t, 2, '>=0', [0, 0, -1, 0]));
  assert.ok(ruleHolds(t, 2, 'AND([Age]>=0,[Age]<=120)', [0, 0, 120, 0]));
  assert.ok(!ruleHolds(t, 2, 'AND([Age]>=0,[Age]<=120)', [0, 0, 121, 0]));
  assert.ok(ruleHolds(t, 3, '<[Age]', [0, 0, 50, 40]), 'operator form with another column');
  assert.ok(!ruleHolds(t, 3, '[سن بیمه] < [Age]', [0, 0, 30, 40]), 'Persian column names');
});

test('a broken rule is reported at design time but never blocks data', () => {
  const t = mk({});
  assert.match(ruleProblem(t, 1, '[Nope] > 1') ?? '', /unknown column \[Nope\]/);
  assert.ok(ruleProblem(t, 1, '[End] >') !== null);
  assert.equal(ruleProblem(t, 1, '[End] > [Start]'), null);
  assert.ok('error' in ruleFormula(t, 1, '  '));
  assert.ok(ruleHolds(t, 1, '[Nope] > 1', [0, 0, 0, 0]), 'unknown column: ignored');
  assert.ok(!ruleHolds(t, 1, '1/0', [0, 0, 0, 0]), 'an error value is a failure');
});

test('checkValue / checkRow apply the rule, soft rules only warn, empty cells are left to "required"', () => {
  const t = mk({ End: '[End] >= [Start]' });
  assert.equal(checkValue(t, 1, 3, 0, [], [[1, 5, 30, 40]]).length, 0, 'value 3 >= start 1');
  const bad = checkValue(t, 1, 0, 0, [], [[1, 5, 30, 40]]);
  assert.equal(bad[0].code, 'rule');
  assert.match(describeError(t, bad[0], false), /breaks the rule: \[End\] >= \[Start\]/);
  assert.equal(checkRow(t, [9, 4, 1, 1], null)[0].code, 'rule', 'a new row is checked as a whole');
  assert.equal(checkRow(t, [1, 4, 1, 1], null).length, 0);
  assert.equal(checkValue(t, 1, null, 0).length, 0, 'empty is not judged');
  const soft = mk({ End: '[End] >= [Start]' }, true);
  const r = checkRow(soft, [9, 4, 1, 1], null);
  assert.equal(r.length, 1);
  assert.equal(hardErrors(r).length, 0, 'marked "only warn"');
});

test('renaming a column rewrites [Name] in the rules; normalizeDesign keeps the rule and drops an empty one', () => {
  const t = mk({ End: '[End] >= [Start]' });
  const out = renameColumnInDesign([t], 'trip', 'Start', 'Begin')[0];
  assert.equal(out.columns[1].spec?.rule, '[End] >= [Begin]');
  assert.equal(renameColumnInDesign([t], 'other', 'Start', 'Begin')[0].columns[1].spec?.rule, '[End] >= [Start]');
  const n = normalizeDesign({ ...t, columns: [t.columns[0], { ...t.columns[1], spec: { rule: '' } }, t.columns[2], t.columns[3]] });
  assert.equal(n.columns[1].spec, undefined);
  assert.equal(normalizeDesign(t).columns[1].spec?.rule, '[End] >= [Start]');
});
