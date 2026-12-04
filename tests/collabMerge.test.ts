import assert from 'node:assert/strict';
import { test } from 'node:test';
import { merge, Replica } from '../src/core/collab/merge';
import type { Txn } from '../src/core/collab/merge';

const sync = (...rs: Replica[]) => { const all = rs.flatMap((r) => r.all()); for (const r of rs) r.receive(all); };
const ser = (r: Replica) => JSON.stringify([...r.view().state].sort());

test('sequential edits from two people both apply', () => {
  const a = new Replica('a'), b = new Replica('b');
  a.begin().set('cell:S:0:0', 1).commit();
  sync(a, b);
  b.begin().set('cell:S:0:0', 2).commit();
  sync(a, b);
  assert.equal(a.get('cell:S:0:0'), 2);
  assert.equal(b.get('cell:S:0:0'), 2);
  assert.equal(a.view().rejected.length, 0);
});

test('concurrent edits of different cells both survive', () => {
  const a = new Replica('a'), b = new Replica('b');
  a.begin().set('c1', 'x').commit();
  b.begin().set('c2', 'y').commit();
  sync(a, b);
  assert.equal(ser(a), ser(b));
  assert.equal(a.get('c1'), 'x');
  assert.equal(a.get('c2'), 'y');
  assert.equal(a.view().rejected.length, 0);
});

test('concurrent edit of the same cell: first committer wins, the other is aborted but kept', () => {
  const a = new Replica('a'), b = new Replica('b');
  a.begin().set('c', 'old').commit();
  sync(a, b);
  const ta = a.begin('A edits').set('c', 'from A').commit()!;
  const tb = b.begin('B edits').set('c', 'from B').commit()!;
  sync(a, b);
  assert.equal(ser(a), ser(b));
  const winner = ta.lamport === tb.lamport ? (ta.client < tb.client ? ta : tb) : ta.lamport < tb.lamport ? ta : tb;
  const loser = winner === ta ? tb : ta;
  assert.equal(a.get('c'), (winner.writes[0].value as string));
  const rej = a.view().rejected;
  assert.equal(rej.length, 1);
  assert.equal(rej[0].txn.id, loser.id);
  assert.equal(rej[0].txn.writes[0].value, loser.writes[0].value); // nothing is lost
  assert.deepEqual(rej[0].keys, ['c']);
  assert.equal((loser === ta ? a : b).myRejected().length, 1);
});

test('a transaction is all-or-nothing: one conflicting key aborts the whole thing', () => {
  const a = new Replica('a'), b = new Replica('b');
  a.begin().set('row:1', 'r').set('total', 10).commit();
  sync(a, b);
  const ta = a.begin().set('total', 11).commit()!;
  const tb = b.begin().set('row:2', 'new row').set('total', 12).commit()!; // also touches total
  sync(a, b);
  const first = [ta, tb].sort((x, y) => x.lamport - y.lamport || (x.client < y.client ? -1 : 1))[0];
  if (first === ta) { assert.equal(a.get('row:2'), undefined); assert.equal(a.get('total'), 11); }
  else { assert.equal(a.get('row:2'), 'new row'); assert.equal(a.get('total'), 12); }
  assert.equal(a.view().rejected.length, 1);
});

test('every delivery order gives the same state (convergence), duplicates are harmless', () => {
  const a = new Replica('a'), b = new Replica('b'), c = new Replica('c');
  const all: Txn[] = [];
  for (let i = 0; i < 30; i++) {
    const r = [a, b, c][i % 3];
    const t = r.begin().set(`k${i % 5}`, `${r.client}${i}`).commit()!;
    all.push(t);
    if (i % 4 === 3) sync(a, b, c);
  }
  const ref = JSON.stringify([...merge(all).state].sort());
  let seed = 7;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let k = 0; k < 20; k++) {
    const sh = [...all, ...all.slice(0, 5)].sort(() => rnd() - 0.5);
    assert.equal(JSON.stringify([...merge(sh).state].sort()), ref);
  }
});

test('deleting is a write; a later insert of the same key sees the tombstone', () => {
  const a = new Replica('a'), b = new Replica('b');
  a.begin().set('k', 1).commit();
  sync(a, b);
  a.begin().delete('k').commit();
  sync(a, b);
  assert.equal(b.get('k'), undefined);
  b.begin().set('k', 2).commit();
  sync(a, b);
  assert.equal(a.get('k'), 2);
  assert.equal(a.view().rejected.length, 0);
});

test('the Lamport clock moves past what was received, so later edits sort later', () => {
  const a = new Replica('a'), b = new Replica('b');
  for (let i = 0; i < 5; i++) a.begin().set('x', i).commit();
  sync(a, b);
  const t = b.begin().set('x', 'b').commit()!;
  assert.ok(t.lamport > 5);
  sync(a, b);
  assert.equal(a.get('x'), 'b');
});
