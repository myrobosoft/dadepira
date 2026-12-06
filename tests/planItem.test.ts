import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addPlanItem, findPlanTables, splitTarget } from '../src/core/planItem';
import { buildPlanTables } from '../scripts/samples/planSample';

test('target is split exactly, whole or with decimals', () => {
  assert.equal(splitTarget(100, null, true).reduce((a, b) => a + b, 0), 100);
  assert.equal(Math.round(splitTarget(10, null, false).reduce((a, b) => a + b, 0) * 100) / 100, 10);
  const s = splitTarget(120, [1, 1, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0], true);
  assert.deepEqual(s.slice(0, 4), [30, 30, 60, 0]);
  assert.equal(s.reduce((a, b) => a + b, 0), 120);
  assert.equal(splitTarget(7, [3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], true)[11], 0);
});
test('adds one item row and twelve monthly rows with the same month labels', () => {
  for (const lang of ['en', 'fa'] as const) {
    const { items, plan } = buildPlanTables(lang);
    const f = findPlanTables([items, plan]);
    assert.deepEqual([f.items.length, f.plan.length], [1, 1]);
    const r = addPlanItem(items, plan, { name: ' Visits ', unit: 'count', weight: 2, target: 60, season: null, whole: true });
    assert.ok('items' in r);
    if ('items' in r) {
      assert.equal(r.items.rows.length, items.rows.length + 1);
      assert.equal(r.plan.rows.length, plan.rows.length + 12);
      const added = r.plan.rows.slice(-12);
      assert.ok(added.every((x) => x[0] === 'Visits' && x[4] === null));
      assert.equal(added.reduce((a, x) => a + (x[3] as number), 0), 60);
      assert.equal(added[2][2], plan.rows[2][2]);
      assert.equal(items.rows.length, 5); // input untouched
    }
  }
});
test('refuses bad input', () => {
  const { items, plan } = buildPlanTables('en');
  const ok = { name: 'X', unit: 'u', weight: 1, target: 10, season: null, whole: true };
  assert.deepEqual(addPlanItem(items, plan, { ...ok, name: '  ' }), { error: 'no_name' });
  assert.deepEqual(addPlanItem(items, plan, { ...ok, name: 'items sold' }), { error: 'exists' });
  assert.deepEqual(addPlanItem(items, plan, { ...ok, target: 0 }), { error: 'bad_target' });
  assert.deepEqual(addPlanItem(items, plan, { ...ok, weight: -1 }), { error: 'bad_weight' });
  assert.deepEqual(addPlanItem(items, plan, { ...ok, season: [1, 2] }), { error: 'bad_season' });
  assert.deepEqual(addPlanItem(plan, items, ok), { error: 'bad_tables' });
});

test('budget column: sample has it, new items keep it, old 3-column tables still work', () => {
  const { items, plan } = buildPlanTables('en');
  assert.equal(items.columns.length, 4);
  assert.equal(items.columns[3].name, 'Budget');
  assert.ok(items.rows.every((r) => typeof r[3] === 'number'));
  const r = addPlanItem(items, plan, { name: 'Visits', unit: 'count', weight: 1, target: 60, season: null, whole: true, budget: 5000 });
  assert.ok('items' in r);
  if ('items' in r) assert.deepEqual(r.items.rows[r.items.rows.length - 1], ['Visits', 'count', 1, 5000]);
  const r2 = addPlanItem(items, plan, { name: 'V2', unit: 'count', weight: 1, target: 60, season: null, whole: true });
  if ('items' in r2) assert.equal(r2.items.rows[r2.items.rows.length - 1][3], null);
  assert.deepEqual(addPlanItem(items, plan, { name: 'V3', unit: 'u', weight: 1, target: 6, season: null, whole: true, budget: -1 }), { error: 'bad_budget' });
  const old = { ...items, columns: items.columns.slice(0, 3), rows: items.rows.map((x) => x.slice(0, 3)) };
  const r3 = addPlanItem(old, plan, { name: 'V4', unit: 'u', weight: 1, target: 6, season: null, whole: true, budget: 99 });
  assert.ok('items' in r3);
  if ('items' in r3) assert.equal(r3.items.rows[r3.items.rows.length - 1].length, 3);
});
