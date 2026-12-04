import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matches, ruleComplete, toneFor } from '../src/core/condFormat';
import type { CondRule } from '../src/core/condFormat';
import { higherBetter, lowerBetter, statusRules } from '../scripts/samples/cfRules';

const R = (op: CondRule['op'], v: string, tone: CondRule['tone'] = 'bad', v2?: string): CondRule => ({ col: 'c', op, v, v2, tone });

test('numeric operators', () => {
  assert.ok(matches(R('gt', '5'), 6)); assert.ok(!matches(R('gt', '5'), 5));
  assert.ok(matches(R('ge', '5'), 5)); assert.ok(matches(R('lt', '5'), -1)); assert.ok(matches(R('le', '5'), 5));
  assert.ok(matches(R('between', '1', 'bad', '3'), 2)); assert.ok(matches(R('between', '3', 'bad', '1'), 1)); assert.ok(!matches(R('between', '1', 'bad', '3'), 4));
  assert.ok(matches(R('eq', '0'), 0)); assert.ok(matches(R('ne', '0'), 1));
});
test('numbers typed as text and Persian digits compare as numbers', () => {
  assert.ok(matches(R('gt', '۵'), '6')); assert.ok(matches(R('lt', '10'), '9'));
  assert.ok(matches(R('gt', '1,000'), 1500));
});
test('text operators ignore case; empty and null', () => {
  assert.ok(matches(R('contains', 'ok'), 'Is OK now')); assert.ok(!matches(R('contains', ''), 'x'));
  assert.ok(matches(R('eq', 'Done'), 'done')); assert.ok(matches(R('ne', 'Done'), 'open'));
  assert.ok(matches(R('empty', ''), null)); assert.ok(matches(R('empty', ''), '')); assert.ok(!matches(R('empty', ''), 0));
  assert.ok(!matches(R('gt', '1'), null)); assert.ok(!matches(R('gt', '1'), 'abc'));
  assert.ok(!matches(R('gt', ''), 5)); // incomplete rule never matches
});
test('first matching rule wins and only for its column', () => {
  const rules: CondRule[] = [{ col: 'a', op: 'lt', v: '40', tone: 'bad' }, { col: 'a', op: 'lt', v: '70', tone: 'warn' }, { col: 'b', op: 'gt', v: '0', tone: 'info' }];
  assert.equal(toneFor(rules, 'a', 30), 'bad'); assert.equal(toneFor(rules, 'a', 50), 'warn'); assert.equal(toneFor(rules, 'a', 90), null);
  assert.equal(toneFor(rules, 'b', 1), 'info'); assert.equal(toneFor(rules, 'c', 1), null);
  assert.equal(toneFor(rules, undefined, 30), 'bad'); // a single value (card/gauge) uses every rule
  assert.equal(toneFor(undefined, 'a', 1), null);
});
test('ruleComplete', () => {
  assert.ok(ruleComplete(R('empty', ''))); assert.ok(!ruleComplete(R('gt', ''))); assert.ok(!ruleComplete(R('between', '1')));
  assert.ok(ruleComplete(R('between', '1', 'bad', '2'))); assert.ok(!ruleComplete(R('contains', ''))); assert.ok(ruleComplete(R('eq', 'x')));
});
test('template helper rules', () => {
  const hb = higherBetter('c', 40, 70);
  assert.deepEqual([30, 50, 70, 100].map((v) => toneFor(hb, 'c', v)), ['bad', 'warn', 'good', 'good']);
  const lb = lowerBetter('c', 100, 110);
  assert.deepEqual([90, 100, 105, 120].map((v) => toneFor(lb, 'c', v)), ['good', 'good', 'warn', 'bad']);
  const st = statusRules('c');
  assert.deepEqual(['🟢 On track', '✔ Done', '🟡 x', '🔴 x', '⛔ Blocked', '⚪ none'].map((v) => toneFor(st, 'c', v)), ['good', 'good', 'warn', 'bad', 'bad', null]);
});

import { loadCf, saveCf, scaleColor, scaleRanges } from '../src/core/condFormat';
test('colour scales: ends, middle, flat range, non-numbers', () => {
  assert.equal(scaleColor('gr', 0, 0, 10), 'hsla(0, 70%, 48%, 0.28)');
  assert.equal(scaleColor('gr', 10, 0, 10), 'hsla(130, 70%, 48%, 0.28)');
  assert.equal(scaleColor('rg', 10, 0, 10), 'hsla(0, 70%, 48%, 0.28)');
  assert.equal(scaleColor('gr', 5, 0, 10), 'hsla(65, 70%, 48%, 0.28)');
  assert.equal(scaleColor('gr', 7, 7, 7), 'hsla(65, 70%, 48%, 0.28)');
  assert.equal(scaleColor('gr', 99, 0, 10), 'hsla(130, 70%, 48%, 0.28)'); // clamped
  assert.equal(scaleColor('gr', 'x', 0, 10), null); assert.equal(scaleColor('gr', null, 0, 10), null);
  assert.notEqual(scaleColor('blue', 0, 0, 10), scaleColor('blue', 10, 0, 10));
});
test('scale ranges ignore text and nulls; unknown columns are skipped', () => {
  const m = scaleRanges({ rules: [], scales: [{ col: 'a', kind: 'gr' }, { col: 'zz', kind: 'gr' }, { col: 'b', kind: 'blue' }] }, ['a', 'b'], [[1, 'x'], [5, null], [null, 'y'], ['t', 'z']]);
  assert.deepEqual(m.get('a'), { kind: 'gr', min: 1, max: 5 });
  assert.equal(m.has('zz'), false); assert.equal(m.has('b'), false);
});
test('colour settings are kept per table and removed when empty', () => {
  const store: Record<string, string> = {};
  (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
  assert.deepEqual(loadCf('T'), { rules: [], scales: [] });
  saveCf('T', { rules: [{ col: 'a', op: 'gt', v: '1', tone: 'good' }], scales: [{ col: 'a', kind: 'rg' }] });
  assert.equal(loadCf('T').rules.length, 1); assert.equal(loadCf('T').scales[0].kind, 'rg'); assert.deepEqual(loadCf('Other'), { rules: [], scales: [] });
  saveCf('T', { rules: [], scales: [] });
  assert.equal(Object.keys(store).length, 0);
  store['dadepira.cf.Bad'] = '{not json'; assert.deepEqual(loadCf('Bad'), { rules: [], scales: [] });
});
