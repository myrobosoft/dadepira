import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getState } from '../src/store/store';
import { addTables, duplicateTable, renameTable, setTableCf, updateCell, addRow } from '../src/store/actions';
import { clearUndo, redoData, undoData } from '../src/store/undo';
import type { DataCf } from '../src/core/condFormat';

const CF: DataCf = { rules: [{ col: 'a', op: 'gt', v: '1', tone: 'good' }], scales: [{ col: 'a', kind: 'gr' }] };
const tb = (n: string) => getState().tables.find((t) => t.name === n)!;

test('cell colours live in the table: survive edits, rename, copy, JSON round trip and undo', () => {
  addTables([{ name: 'cfT', columns: [{ name: 'a', type: 'integer' }], rows: [[1], [2]] }]);
  clearUndo();
  assert.equal(tb('cfT').cf, undefined);
  setTableCf('cfT', CF);
  assert.deepEqual(tb('cfT').cf, CF);
  updateCell('cfT', 0, 0, '5');
  addRow('cfT');
  assert.deepEqual(tb('cfT').cf, CF);
  assert.ok(renameTable('cfT', 'cfU'));
  assert.deepEqual(tb('cfU').cf, CF);
  const copy = duplicateTable('cfU')!;
  assert.deepEqual(tb(copy).cf, CF);
  // what a project file stores and reads back
  const back = JSON.parse(JSON.stringify(getState().tables)).find((t: { name: string }) => t.name === 'cfU');
  assert.deepEqual(back.cf, CF);
  // emptying the colours removes the field instead of keeping an empty one
  setTableCf('cfU', { rules: [], scales: [] });
  assert.equal('cf' in tb('cfU'), false);
  assert.ok(undoData());
  assert.deepEqual(tb('cfU').cf, CF);
  assert.ok(redoData());
  assert.equal(tb('cfU').cf, undefined);
});

import { deleteColumnIn, renameColumnIn } from '../src/core/dataTools';
test('colour rules follow a column rename and go away with a deleted column', () => {
  const t = { name: 'x', columns: [{ name: 'a', type: 'integer' as const }, { name: 'b', type: 'integer' as const }], rows: [[1, 2]], cf: { rules: [{ col: 'a', op: 'gt' as const, v: '1', tone: 'good' as const }, { col: 'b', op: 'lt' as const, v: '5', tone: 'bad' as const }], scales: [{ col: 'a', kind: 'gr' as const }] } };
  const r = renameColumnIn(t, 0, 'alpha')!;
  assert.deepEqual(r.cf!.rules.map((x) => x.col), ['alpha', 'b']);
  assert.equal(r.cf!.scales[0].col, 'alpha');
  assert.equal(t.cf.rules[0].col, 'a'); // original untouched
  const d = deleteColumnIn(r, 0)!;
  assert.deepEqual(d.cf!.rules.map((x) => x.col), ['b']);
  assert.equal(d.cf!.scales.length, 0);
  const only = deleteColumnIn({ ...t, cf: { rules: [{ col: 'a', op: 'gt', v: '1', tone: 'good' }], scales: [] } }, 0)!;
  assert.equal('cf' in only, false);
  assert.equal(renameColumnIn({ ...t, cf: undefined }, 0, 'z')!.cf, undefined);
});
