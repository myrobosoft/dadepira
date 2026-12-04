import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Replica } from '../src/core/collab/merge';
import { makeAuthorize } from '../src/core/collab/permissions';
import type { Perm } from '../src/core/collab/permissions';

const mk = (id: string) => new Replica(id, makeAuthorize('ADM'));
const sync = (...rs: Replica[]) => { const all = rs.flatMap((r) => r.all()); for (const r of rs) r.receive(all); };

test('only the admin can change permissions', () => {
  const adm = mk('ADM'), bob = mk('BOB');
  const perm: Perm = { sheets: { s1: { lock: true } } };
  bob.begin().set('perm', perm as never).commit();
  adm.begin().set('perm', perm as never).commit();
  sync(adm, bob);
  assert.equal(adm.view().rejected.length, 1);
  assert.equal(adm.view().rejected[0].txn.client, 'BOB');
  assert.deepEqual(adm.get('perm'), perm);
});
test('locked sheet, sheet editors and range editors', () => {
  const adm = mk('ADM'), bob = mk('BOB'), eve = mk('EVE');
  adm.begin().set('perm', { sheets: { s1: { lock: true }, s2: { editors: ['BOB'] }, s3: { ranges: [{ r1: 0, c1: 0, r2: 1, c2: 1, editors: ['EVE'] }] } } } as never).commit();
  sync(adm, bob, eve);
  bob.begin().set('cell:s1:0:0', 'x').commit();           // locked: rejected
  bob.begin().set('cell:s2:0:0', 'ok').commit();          // bob is an editor of s2: ok
  eve.begin().set('cell:s2:0:1', 'no').commit();          // eve is not: rejected
  bob.begin().set('cell:s3:0:0', 'no').commit();          // inside the range, bob not listed: rejected
  bob.begin().set('cell:s3:5:5', 'ok').commit();          // outside the range: ok
  eve.begin().set('cell:s3:1:1', 'ok').commit();          // listed: ok
  adm.begin().set('cell:s1:0:0', 'admin').commit();       // admin always
  sync(adm, bob, eve);
  const st = adm.view().state;
  assert.equal(st.get('cell:s1:0:0'), 'admin');
  assert.equal(st.get('cell:s2:0:0'), 'ok');
  assert.equal(st.has('cell:s2:0:1'), false);
  assert.equal(st.has('cell:s3:0:0'), false);
  assert.equal(st.get('cell:s3:5:5'), 'ok');
  assert.equal(st.get('cell:s3:1:1'), 'ok');
  assert.equal(adm.view().rejected.length, 3);
  assert.equal(JSON.stringify([...bob.view().state]), JSON.stringify([...adm.view().state]));
});
test('changes made before the lock stay; later ones are refused', () => {
  const adm = mk('ADM'), bob = mk('BOB');
  bob.begin().set('cell:s1:0:0', 'before').commit();
  sync(adm, bob);
  adm.begin().set('perm', { sheets: { s1: { lock: true } } } as never).commit();
  sync(adm, bob);
  bob.begin().set('cell:s1:0:0', 'after').commit();
  sync(adm, bob);
  assert.equal(adm.get('cell:s1:0:0'), 'before');
});

test('tables and object collections can be locked or limited too', () => {
  const adm = mk('ADM'), bob = mk('BOB');
  adm.begin().set('perm', { sheets: {}, tables: { 'T 1': { lock: true } }, collections: { dashboards: { editors: ['ADM'] }, reports: { editors: ['BOB'] } } } as never).commit();
  sync(adm, bob);
  bob.begin().set('row:' + encodeURIComponent('T 1') + ':r1', ['x']).commit();   // locked table
  bob.begin().set('row:other:r1', ['y']).commit();                                // another table: fine
  bob.begin().set('obj:dashboards:d1', { id: 'd1' } as never).commit();          // not in editors
  bob.begin().set('obj:reports:p1', { id: 'p1' } as never).commit();             // bob listed
  sync(adm, bob);
  const st = adm.view().state;
  assert.equal(st.has('row:T%201:r1'), false);
  assert.equal(st.has('row:other:r1'), true);
  assert.equal(st.has('obj:dashboards:d1'), false);
  assert.equal(st.has('obj:reports:p1'), true);
});

test('own-rows rule: members add rows and edit only their own; the admin edits any', () => {
  const adm = new Replica('ADMIN1-x', makeAuthorize('ADMIN1-x')), bob = new Replica('BOBBOB-y', makeAuthorize('ADMIN1-x')), eve = new Replica('EVEEVE-z', makeAuthorize('ADMIN1-x'));
  adm.begin().set('perm', { sheets: {}, tables: { T: { ownRows: true } } } as never).commit();
  sync(adm, bob, eve);
  adm.begin().set('row:T:ADMIN1a', ['admin row']).commit();
  bob.begin().set('row:T:BOBBOBa', ['bob row']).set('tbl:T', { ids: ['ADMIN1a', 'BOBBOBa'] } as never).commit();   // adds own row + order: ok
  sync(adm, bob, eve);
  eve.begin().set('row:T:BOBBOBa', ['hijacked']).commit();     // someone else's row: refused
  bob.begin().set('row:T:ADMIN1a', ['edited admin row']).commit(); // admin's row: refused
  bob.begin().set('row:T:BOBBOBa', ['bob edited']).commit();   // own: ok
  adm.begin().set('row:T:BOBBOBa', ['admin edit']).commit();   // admin: ok
  sync(adm, bob, eve);
  const st = adm.view().state;
  assert.deepEqual(st.get('row:T:ADMIN1a'), ['admin row']);
  assert.deepEqual(st.get('row:T:BOBBOBa'), ['admin edit']);
  assert.equal(adm.view().rejected.filter((r) => r.keys.includes('(permission)')).length, 2); // the third rejection is an ordinary conflict (admin and bob edited the same row at once)
});
