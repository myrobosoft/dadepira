import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getState, setState } from '../src/store/store';
import { clearHistories, redoSection, undoSection } from '../src/store/history';
import type { Dashboard } from '../src/core/types';

const dash = (id: string, name: string) => ({ id, name, widgets: [], filters: [] }) as unknown as Dashboard;

test('dashboards and apps keep separate histories', async () => {
  setState({ hydrated: true });
  clearHistories();
  setState({ dashboards: [dash('d1', 'one')], activeDashboardId: 'd1' });
  await new Promise((r) => setTimeout(r, 750));
  setState({ dashboards: [dash('d1', 'renamed')] });
  await new Promise((r) => setTimeout(r, 750));
  setState({ dashboards: [dash('d1', 'renamed'), dash('d2', 'two')], activeDashboardId: 'd2' });
  assert.equal(undoSection('apps'), false); // apps have nothing to undo
  assert.ok(undoSection('dashboards'));
  assert.equal(getState().dashboards.length, 1);
  assert.equal(getState().activeDashboardId, 'd1'); // the open dashboard vanished, so the first one is open
  assert.ok(undoSection('dashboards'));
  assert.equal(getState().dashboards[0].name, 'one');
  assert.ok(redoSection('dashboards'));
  assert.equal(getState().dashboards[0].name, 'renamed');
});

test('quick successive edits merge into one step', async () => {
  clearHistories();
  setState({ dashboards: [dash('d1', 'a')] });
  await new Promise((r) => setTimeout(r, 750));
  for (const n of ['ab', 'abc', 'abcd']) setState({ dashboards: [dash('d1', n)] });
  assert.ok(undoSection('dashboards'));
  assert.equal(getState().dashboards[0].name, 'a');
});
