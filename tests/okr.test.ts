import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addCheckin, currentState, findOkrTables, nextCheckinNo, nextLabel, parseValue } from '../src/core/okr';
import { buildOkrTables } from '../scripts/samples/okrSample';
import { findPlanTables } from '../src/core/planItem';

test('finds the OKR tables and not the plan ones', () => {
  const { tables } = buildOkrTables('en');
  const f = findOkrTables(tables);
  assert.deepEqual([f.krs.length, f.checkins.length], [1, 1]);
  assert.equal(findPlanTables(tables).plan.length, 0);
});
test('label counts up, numbers continue', () => {
  const { tables } = buildOkrTables('en');
  assert.equal(nextCheckinNo(tables[2]), 9);
  assert.equal(nextLabel(tables[2]), 'W09');
  assert.equal(nextLabel(buildOkrTables('fa').tables[2]), 'هفته 09');
  assert.equal(nextLabel({ ...tables[2], rows: [] }), '1');
});
test('parseValue accepts Persian digits, negatives, empty', () => {
  assert.equal(parseValue('۱۲٫۵'), 12.5); assert.equal(parseValue('-3'), -3); assert.equal(parseValue(' '), null); assert.equal(parseValue('x'), 'bad');
});
test('addCheckin appends only filled results and keeps old rows', () => {
  const { tables } = buildOkrTables('en');
  const before = tables[2].rows.length;
  const r = addCheckin(tables[2], { 'Net promoter score': 55, 'Uptime': 99.5 }, 'W09', { 'Uptime': ' ok ' });
  assert.ok('table' in r);
  if ('table' in r) {
    assert.equal(r.added, 2);
    assert.equal(r.table.rows.length, before + 2);
    assert.deepEqual(r.table.rows[before], ['Net promoter score', 9, 'W09', 55, null]);
    assert.equal(r.table.rows[before + 1][4], 'ok');
    const cur = currentState(tables[1], r.table).find((x) => x.kr === 'Net promoter score')!;
    assert.equal(cur.current, 55); assert.equal(cur.progress, 75);
  }
  assert.deepEqual(addCheckin(tables[2], {}, 'W09'), { error: 'nothing' });
  assert.deepEqual(addCheckin(tables[2], { a: 1 }, ' '), { error: 'no_label' });
});
