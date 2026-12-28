import { test } from 'node:test';
import assert from 'node:assert/strict';
import { behindPlan, hasBehindTables } from '../src/core/behindPlan';
import type { Table } from '../src/core/types';

const plan = (rows: (string | number | null)[][]): Table => ({ name: 'Plan and actual', pk: [], columns: [
  { name: 'Item', type: 'text' }, { name: 'Month no', type: 'integer' }, { name: 'Month', type: 'text' }, { name: 'Plan', type: 'real' }, { name: 'Actual', type: 'real' }], rows });
const tasks = (rows: (string | number | null)[][]): Table => ({ name: 'Tasks', pk: [], columns: [
  { name: 'Task', type: 'text' }, { name: 'Phase', type: 'text' }, { name: 'Owner', type: 'text' }, { name: 'Start', type: 'text' }, { name: 'Due', type: 'text' }, { name: 'Progress %', type: 'real' }, { name: 'Effort', type: 'real' }, { name: 'Blocked', type: 'integer' }], rows });
const info = (d: string): Table => ({ name: 'Info', pk: [], columns: [{ name: 'Setting', type: 'text' }, { name: 'Value', type: 'text' }], rows: [['As-of date', d]] });

test('plan: items below 95 % of the plan to date are listed, red below 80 %', () => {
  const t = plan([
    ['A', 1, 'Jan', 10, 10], ['A', 2, 'Feb', 10, 9.6],      // 98 % -> fine
    ['B', 1, 'Jan', 10, 9], ['B', 2, 'Feb', 10, 8],         // 85 % -> yellow
    ['C', 1, 'Jan', 10, 5], ['C', 2, 'Feb', 10, 6],         // 55 % -> red
    ['C', 3, 'Mar', 10, null],
  ]);
  const r = behindPlan([t]);
  assert.deepEqual(r.map((x) => [x.name, x.kind, x.level, x.pct]), [['C', 'behind', 'red', 55], ['B', 'behind', 'yellow', 85]]);
});

test('plan: an earlier month without a result is reported; a later month without one is just not due yet', () => {
  const t = plan([['A', 1, 'Jan', 10, 10], ['A', 2, 'Feb', 10, null], ['A', 3, 'Mar', 10, 10], ['A', 4, 'Apr', 10, null]]);
  const r = behindPlan([t]);
  assert.equal(r.length, 1);
  assert.deepEqual([r[0].kind, r[0].months], ['missing', ['Feb']]);
});

test('plan: a zero result counts as reported unless the setting says otherwise', () => {
  const t = plan([['A', 1, 'Jan', 10, 0]]);
  assert.equal(behindPlan([t])[0].pct, 0);
  const settings: Table = { name: 'Plan settings', pk: [], columns: [{ name: 'Setting', type: 'text' }, { name: 'Value', type: 'integer' }], rows: [['zero counts', 0]] };
  assert.equal(behindPlan([t, settings]).length, 0, 'zero is "not reported" then, and there is no later month');
});

test('tasks: overdue is red, blocked is yellow, far behind the dates is yellow, finished and on time are not listed', () => {
  const t = tasks([
    ['Done', 'P', 'Sara', '2026-10-01', '2026-10-10', 100, 8, 0],
    ['Overdue', 'P', 'Ali', '2026-10-01', '2026-11-10', 40, 8, 0],
    ['Blocked', 'P', 'Ali', '2026-11-01', '2026-12-30', 20, 8, 1],
    ['Late', 'P', 'Sara', '2026-11-01', '2026-12-01', 10, 8, 0],   // 19 of 30 days gone, 63 % expected, 10 % done
    ['Fine', 'P', 'Sara', '2026-11-01', '2026-12-01', 60, 8, 0],
  ]);
  const r = behindPlan([t, info('2026-11-20')]);
  assert.deepEqual(r.map((x) => [x.name, x.kind, x.level]), [['Overdue', 'overdue', 'red'], ['Blocked', 'blocked', 'yellow'], ['Late', 'late', 'yellow']]);
  assert.equal(r[0].days, 10);
  assert.equal(r[2].expected, 63);
});

test('tasks: without an as-of date the given day is used; a bad date gives no result instead of an error', () => {
  const t = tasks([['T', 'P', 'Sara', '2026-01-01', '2026-02-01', 0, 8, 0]]);
  assert.equal(behindPlan([t], '2026-03-01')[0].kind, 'overdue');
  assert.deepEqual(behindPlan([t], 'garbage'), []);
});

test('okr: a key result without a check-in, or moving away from its target, is listed', () => {
  const krs: Table = { name: 'Key results', pk: [], columns: [{ name: 'Objective', type: 'text' }, { name: 'Key result', type: 'text' }, { name: 'Unit', type: 'text' }, { name: 'Start', type: 'real' }, { name: 'Target', type: 'real' }, { name: 'Weight', type: 'real' }, { name: 'Owner', type: 'text' }], rows: [['O', 'NPS', 'pts', 40, 60, 1, 'Sara'], ['O', 'Response', 'h', 24, 4, 1, 'Ali'], ['O', 'Churn', '%', 8, 5, 1, 'Ali']] };
  const ci: Table = { name: 'Check-ins', pk: [], columns: [{ name: 'Key result', type: 'text' }, { name: 'No', type: 'integer' }, { name: 'Label', type: 'text' }, { name: 'Value', type: 'real' }, { name: 'Note', type: 'text' }], rows: [['NPS', 1, 'W1', 38, ''], ['Response', 1, 'W1', 20, '']] };
  const r = behindPlan([krs, ci]);
  assert.deepEqual(r.map((x) => [x.name, x.kind, x.level]), [['NPS', 'wrongWay', 'red'], ['Churn', 'noCheckin', 'yellow']]);
});

test('budget: a month before the last reported one with lines still empty is listed', () => {
  const b: Table = { name: 'Budget lines', pk: [], columns: [{ name: 'Category', type: 'text' }, { name: 'Line', type: 'text' }, { name: 'Month no', type: 'integer' }, { name: 'Month', type: 'text' }, { name: 'Budget', type: 'real' }, { name: 'Actual', type: 'real' }], rows: [['P', 'S', 1, 'Jan', 10, 10], ['P', 'T', 1, 'Jan', 5, null], ['P', 'S', 2, 'Feb', 10, 10], ['P', 'S', 3, 'Mar', 10, null]] };
  const r = behindPlan([b]);
  assert.deepEqual(r.map((x) => [x.name, x.count]), [['Jan', 1]]);
});

test('tables that are not work-management tables give an empty list', () => {
  const other: Table = { name: 'X', pk: [], columns: [{ name: 'a', type: 'text' }], rows: [['1']] };
  assert.deepEqual(behindPlan([other]), []);
  assert.equal(hasBehindTables([other]), false);
  assert.equal(hasBehindTables([plan([])]), true);
});

const money = (rows: (string | number | null)[][]): Table => ({ name: 'Plan and actual', pk: [], columns: [
  { name: 'Item', type: 'text' }, { name: 'Month no', type: 'integer' }, { name: 'Month', type: 'text' }, { name: 'Plan', type: 'real' }, { name: 'Actual', type: 'real' }, { name: 'Weight', type: 'real' }, { name: 'Budget', type: 'real' }, { name: 'Cost', type: 'real' }], rows });

test('plan money: spending to date above the budget is listed; months without a cost are left out', () => {
  const r = behindPlan([money([
    ['Fine', 1, 'Jan', 10, 10, 1, 100, 105], ['Fine', 2, 'Feb', 10, null, 1, 100, null],
    ['Over', 1, 'Jan', 10, 10, 1, 100, 110],
    ['Far', 1, 'Jan', 10, 10, 1, 100, 130],
    ['Free', 1, 'Jan', 10, 10, 1, 0, 5],
  ])]);
  assert.deepEqual(r.map((x) => [x.name, x.kind, x.level, x.pct]), [['Far', 'overBudget', 'red', 130], ['Over', 'overBudget', 'yellow', 110], ['Free', 'noBudget', 'yellow', undefined]]);
});

test('budget lines over budget are listed; the same numbers in an income table are not', () => {
  const lines = (target: string): Table => ({ name: 'Lines', pk: [], columns: [{ name: 'Category', type: 'text' }, { name: 'Line', type: 'text' }, { name: 'Month no', type: 'integer' }, { name: 'Month', type: 'text' }, { name: target, type: 'real' }, { name: 'Actual', type: 'real' }],
    rows: [['P', 'S', 1, 'Jan', 100, 120], ['P', 'T', 1, 'Jan', 100, 105], ['P', 'U', 1, 'Jan', 100, 100]] });
  assert.deepEqual(behindPlan([lines('Budget')]).map((x) => [x.name, x.level]), [['S', 'red'], ['T', 'yellow']]);
  assert.deepEqual(behindPlan([lines('بودجه')]).length, 2);
  assert.deepEqual(behindPlan([lines('Target')]), []);
});
