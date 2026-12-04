import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getState } from '../src/store/store';
import { addTables, updateCell, deleteRows, renameColumn } from '../src/store/actions';
import { clearUndo, redoData, undoData } from '../src/store/undo';

test('undo and redo of table edits', () => {
  addTables([{ name: 'u', columns: [{ name: 'a', type: 'integer' }, { name: 'b', type: 'text' }], rows: [[1, 'x'], [2, 'y'], [3, 'z']] }]);
  clearUndo();
  const tb = () => getState().tables.find((t) => t.name === 'u')!;
  updateCell('u', 0, 0, '9');
  deleteRows('u', [1, 2]);
  assert.equal(tb().rows.length, 1);
  assert.ok(renameColumn('u', 1, 'bee'));
  assert.equal(tb().columns[1].name, 'bee');
  assert.ok(undoData());
  assert.equal(tb().columns[1].name, 'b');
  assert.ok(undoData());
  assert.equal(tb().rows.length, 3);
  assert.ok(undoData());
  assert.equal(tb().rows[0][0], 1);
  assert.equal(undoData(), false);
  assert.ok(redoData());
  assert.equal(tb().rows[0][0], 9);
  updateCell('u', 0, 0, '5'); // a new edit drops the redo history
  assert.equal(redoData(), false);
});
