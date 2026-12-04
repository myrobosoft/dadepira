import test from 'node:test';
import assert from 'node:assert/strict';
import { newSheet, groupOp, groupCollapsed, restructure } from '../src/core/sheet';

test('group, collapse, expand, ungroup rows and columns', () => {
  let sh = newSheet('a', 'S');
  sh = groupOp(sh, 'group', 'row', 1, 3);
  sh = groupOp(sh, 'group', 'col', 2, 4);
  assert.equal(sh.groups?.length, 2);
  sh = groupOp(sh, 'collapse', 'row', 2, 2);
  assert.deepEqual(sh.hiddenRows, [1, 2, 3]);
  assert.equal(groupCollapsed(sh, sh.groups![0]), true);
  sh = groupOp(sh, 'collapseAll', 'row', 0, 0);
  assert.deepEqual(sh.hiddenCols, [2, 3, 4]);
  sh = groupOp(sh, 'expandAll', 'row', 0, 0);
  assert.deepEqual([sh.hiddenRows, sh.hiddenCols], [[], []]);
  sh = groupOp(sh, 'ungroup', 'row', 2, 2);
  assert.equal(sh.groups?.length, 1);
});
test('groups move with inserted rows', () => {
  let sh = groupOp(newSheet('a', 'S'), 'group', 'row', 5, 7);
  sh = restructure([sh], 'a', 'row', 0, 2)[0];
  assert.deepEqual([sh.groups![0].rect.r1, sh.groups![0].rect.r2], [7, 9]);
});
