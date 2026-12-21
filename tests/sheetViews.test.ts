import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newSheet, saveView, applyView, deleteView, restructure } from '../src/core/sheet';

test('a view keeps hidden rows/columns, filter, freeze and switches; showing it restores them without touching data', () => {
  let sh = newSheet('a', 'A');
  sh.data = [['h', 'v'], ['x', '1'], ['y', '2']];
  sh = { ...sh, hiddenRows: [2], hiddenCols: [1], freeze: { rows: 1, cols: 0 }, showGrid: false, filter: { row: 0, c1: 0, c2: 1, hidden: { 0: ['y'] } } };
  sh = saveView(sh, 'Only x', 'v1');
  const changed = { ...sh, hiddenRows: [], hiddenCols: [], freeze: { rows: 0, cols: 0 }, showGrid: true, filter: undefined, data: [['h', 'v'], ['x', '9'], ['y', '2']] };
  const back = applyView(changed, 'v1');
  assert.deepEqual(back.hiddenRows, [2]);
  assert.deepEqual(back.hiddenCols, [1]);
  assert.deepEqual(back.freeze, { rows: 1, cols: 0 });
  assert.equal(back.showGrid, false);
  assert.deepEqual(back.filter?.hidden, { 0: ['y'] });
  assert.equal(back.data[1][1], '9', 'cell contents are never part of a view');
  // later edits of the live sheet do not leak into the saved view
  back.hiddenRows.push(5);
  assert.deepEqual(applyView(changed, 'v1').hiddenRows, [2]);
});

test('same name replaces (keeps id), empty name is ignored, delete removes', () => {
  let sh = newSheet('a', 'A');
  sh = saveView(sh, 'One', 'v1');
  sh = { ...sh, hiddenRows: [3] };
  sh = saveView(sh, ' one ', 'v2');
  assert.equal(sh.views!.length, 1);
  assert.equal(sh.views![0].id, 'v1');
  assert.deepEqual(sh.views![0].hiddenRows, [3]);
  assert.equal(saveView(sh, '  ', 'v3'), sh);
  assert.equal(deleteView(sh, 'v1').views, undefined);
  assert.equal(applyView(sh, 'nope'), sh);
});

test('inserting a row moves the hidden rows saved in a view', () => {
  let sh = newSheet('a', 'A');
  sh = saveView({ ...sh, hiddenRows: [4] }, 'V', 'v1');
  const out = restructure([sh], 'a', 'row', 2, 1)[0];
  assert.deepEqual(out.views![0].hiddenRows, [5]);
});
