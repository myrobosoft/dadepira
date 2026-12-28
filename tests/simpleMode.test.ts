import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SIMPLE_VIEWS, inMenu } from '../src/core/simpleMode';
import type { View } from '../src/store/store';

const ALL: View[] = ['data', 'relations', 'query', 'dashboard', 'present', 'report', 'forms', 'apps', 'sheets', 'surveys', 'analysis', 'decision'];

test('with simple mode off every page is in the menu', () => {
  assert.deepEqual(ALL.filter((v) => inMenu(v, false, 'data')), ALL);
});

test('simple mode lists only data, dashboard, presentation and report', () => {
  assert.deepEqual(ALL.filter((v) => inMenu(v, true, 'data')), ['data', 'dashboard', 'present', 'report']);
  assert.deepEqual([...SIMPLE_VIEWS], ['data', 'dashboard', 'present', 'report']);
});

test('the open page stays in the menu even if simple mode hides it', () => {
  assert.deepEqual(ALL.filter((v) => inMenu(v, true, 'apps')), ['data', 'dashboard', 'present', 'report', 'apps']);
});
