import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyTaskUpdates, findProjectTables, isIsoDate, openTasks, setAsOf } from '../src/core/projectTasks';
import { buildProjectTables } from '../scripts/samples/projectSample';
import { buildOkrTables } from '../scripts/samples/okrSample';
import { findOkrTables } from '../src/core/okr';

test('finds the project tables and not OKR ones', () => {
  const { tables } = buildProjectTables('en');
  const f = findProjectTables(tables);
  assert.deepEqual([f.tasks.length, f.info.length], [1, 1]);
  const o = buildOkrTables('en').tables;
  assert.equal(findProjectTables(o).tasks.length, 0);
  assert.equal(findOkrTables(tables).krs.length, 0);
});
test('open tasks exclude finished ones', () => {
  const { tables } = buildProjectTables('fa');
  const o = openTasks(tables[0]);
  assert.equal(o.length, 8);
  assert.ok(o.every((x) => x.progress < 100));
});
test('updates change progress / blocked and leave the rest', () => {
  const { tables } = buildProjectTables('en');
  const r = applyTaskUpdates(tables[0], { 4: { progress: 85 }, 6: { blocked: 0 }, 7: { progress: 0 } });
  assert.ok('rows' in r);
  if ('rows' in r) {
    assert.equal(r.changed, 2); // row 7 unchanged (already 0)
    assert.equal(r.rows[4][5], 85); assert.equal(r.rows[6][7], 0); assert.equal(r.rows[5][5], tables[0].rows[5][5]);
  }
  assert.equal(tables[0].rows[4][5], 70); // original untouched
  assert.deepEqual(applyTaskUpdates(tables[0], { 4: { progress: 101 } }), { error: 'range', rowIndex: 4 });
  assert.deepEqual(applyTaskUpdates(tables[0], { 4: { progress: -1 } }), { error: 'range', rowIndex: 4 });
});
test('as-of date validation', () => {
  assert.ok(isIsoDate('2026-02-28')); assert.ok(!isIsoDate('2026-02-30')); assert.ok(!isIsoDate('26-1-1'));
  const { tables } = buildProjectTables('en');
  assert.equal(setAsOf(tables[1], 'x'), null);
  assert.equal(setAsOf(tables[1], ' 2026-12-01 ')!.rows[0][1], '2026-12-01');
});
