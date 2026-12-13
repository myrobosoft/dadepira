import { test } from 'node:test';
import assert from 'node:assert/strict';
import { guardPatch, makeConfig, normalizeAccess, sameStructure, unlock } from '../src/core/access';
import type { AccessConfig } from '../src/core/access';

const T = (cols: string[], rows: number[][] = [[1]]) => ({ name: 't', columns: cols.map((n) => ({ name: n, type: 'integer' })), rows });
const st = { tables: [T(['a'])], queries: [] as unknown[], dashboards: [] as unknown[], selectedTable: 't' as string | null, tablesVersion: 1, projectName: 'p' };

test('PINs: admin, entry, wrong; short and equal PINs refused', async () => {
  const c = (await makeConfig('admin1', 'entry1')) as AccessConfig;
  assert.equal(await unlock(c, 'admin1'), 'admin');
  assert.equal(await unlock(c, 'entry1'), 'entry');
  assert.equal(await unlock(c, 'nope'), null);
  assert.deepEqual(await makeConfig('abc'), { error: 'short' });
  assert.deepEqual(await makeConfig('same12', 'same12'), { error: 'same' });
  assert.ok(!JSON.stringify(c).includes('admin1'));
  assert.deepEqual(normalizeAccess(JSON.parse(JSON.stringify(c))), c);
  assert.equal(normalizeAccess({ admin: { salt: 'zz', hash: 'x' } }), undefined);
});

test('viewer cannot change project data but can change UI state', () => {
  const r = guardPatch('viewer', st, { tables: [T(['a'], [[1], [2]])], tablesVersion: 2, selectedTable: 'x' });
  assert.equal(r.blocked, true);
  assert.deepEqual(Object.keys(r.patch), ['selectedTable']);
  const ok = guardPatch('viewer', st, { selectedTable: 'y' });
  assert.equal(ok.blocked, false);
  // writing the very same reference is not a change
  assert.equal(guardPatch('viewer', st, { tables: st.tables }).blocked, false);
});

test('entry may change rows but not structure', () => {
  const rows = guardPatch('entry', st, { tables: [T(['a'], [[1], [2]])], tablesVersion: 2 });
  assert.equal(rows.blocked, false);
  assert.ok('tables' in rows.patch);
  const addCol = guardPatch('entry', st, { tables: [T(['a', 'b'])], tablesVersion: 2 });
  assert.equal(addCol.blocked, true);
  assert.ok(!('tables' in addCol.patch) && !('tablesVersion' in addCol.patch));
  const dropTable = guardPatch('entry', st, { tables: [] });
  assert.equal(dropTable.blocked, true);
  assert.equal(guardPatch('entry', st, { queries: [{}] }).blocked, true);
  assert.equal(guardPatch('entry', st, { projectName: 'x' }).blocked, true);
});

test('admin is never blocked; sameStructure sees pk changes', () => {
  assert.equal(guardPatch('admin', st, { tables: [] }).blocked, false);
  assert.equal(sameStructure([{ name: 't', columns: [], pk: ['a'] }], [{ name: 't', columns: [] }]), false);
});
