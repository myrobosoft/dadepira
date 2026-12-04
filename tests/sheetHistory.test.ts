import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newSheet, restructure, setCells } from '../src/core/sheet';
import { cellHistory, recordChanges, recentChanges, restoreEdits, valueAt } from '../src/core/sheetHistory';

const edit = (sh: ReturnType<typeof newSheet>, r: number, c: number, raw: string, t: number) => recordChanges(sh, setCells(sh, [{ r, c, raw }]), t);

test('records old/new per cell, newest first; no entry when nothing changed', () => {
  let sh = newSheet('s', 'A');
  sh = edit(sh, 0, 0, '1', 100);
  sh = edit(sh, 0, 0, '2', 200);
  sh = edit(sh, 1, 1, 'x', 300);
  const same = recordChanges(sh, setCells(sh, [{ r: 0, c: 0, raw: '2' }]), 400);
  assert.equal((same.history ?? []).length, 3);
  const h = cellHistory(sh, 0, 0);
  assert.deepEqual(h.map((x) => [x.a, x.b]), [['1', '2'], ['', '1']]);
  assert.equal(recentChanges(sh, 10)[0].t, 300);
});

test('valueAt and restoreEdits go back to a moment', () => {
  let sh = newSheet('s', 'A');
  sh = edit(sh, 0, 0, '1', 100);
  sh = edit(sh, 0, 0, '2', 200);
  sh = edit(sh, 0, 1, 'k', 250);
  sh = edit(sh, 0, 0, '3', 300);
  assert.equal(valueAt(sh, 0, 0, 150), '1');
  assert.equal(valueAt(sh, 0, 0, 50), '');
  assert.equal(valueAt(sh, 0, 0, 999), '3');
  const e = restoreEdits(sh, 199);
  assert.deepEqual(e.sort((p, q) => p.c - q.c), [{ r: 0, c: 0, raw: '1' }, { r: 0, c: 1, raw: '' }]);
  assert.deepEqual(restoreEdits(sh, 199, { r1: 0, c1: 1, r2: 0, c2: 1 }), [{ r: 0, c: 1, raw: '' }]);
});

test('large edits become one summary entry; log is capped', () => {
  let sh = newSheet('s', 'A');
  const many = Array.from({ length: 500 }, (_, i) => ({ r: i % 100, c: Math.floor(i / 100), raw: String(i + 1) }));
  sh = recordChanges(sh, setCells(sh, many), 1);
  assert.equal(sh.history?.length, 1);
  assert.equal(sh.history?.[0].why, 'many');
  for (let i = 0; i < 3100; i++) sh = edit(sh, 0, 0, String(i + 1000), 10 + i);
  assert.equal(sh.history?.length, 3000);
});

test('inserting a row writes one structure marker (not cell by cell)', () => {
  let sh = newSheet('s', 'A');
  sh = edit(sh, 0, 0, 'a', 1);
  sh = edit(sh, 1, 0, 'b', 2);
  const out = restructure([sh], sh.id, 'row', 0, 1)[0];
  const rec = recordChanges(sh, out, 5);
  assert.equal(rec.history?.length, 3);
  assert.equal(rec.history?.[2].why, 'structure');
});
