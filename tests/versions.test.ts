import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ago, autoDue, pruneVersions, signature } from '../src/core/versions';
import type { VersionMeta } from '../src/core/versions';

const M = 60_000, H = 60 * M, D = 24 * H;
const NOW = 1_800_000_000_000;
const v = (id: string, ageMs: number, reason: VersionMeta['reason'] = 'auto', bytes = 1000): VersionMeta => ({ id, name: 'p', at: NOW - ageMs, reason, bytes, tables: 1, rows: 1, sig: id });

test('signature tells changed text from the same text', () => {
  assert.equal(signature('abc'), signature('abc'));
  assert.notEqual(signature('abc'), signature('abd'));
  assert.notEqual(signature(''), signature('a'));
});

test('autoDue: needs a change, the interval, and is off at 0', () => {
  assert.equal(autoDue({ now: NOW, lastAt: null, changed: true, intervalMin: 10 }), true);
  assert.equal(autoDue({ now: NOW, lastAt: NOW - 5 * M, changed: true, intervalMin: 10 }), false);
  assert.equal(autoDue({ now: NOW, lastAt: NOW - 10 * M, changed: true, intervalMin: 10 }), true);
  assert.equal(autoDue({ now: NOW, lastAt: NOW - 99 * M, changed: false, intervalMin: 10 }), false);
  assert.equal(autoDue({ now: NOW, lastAt: null, changed: true, intervalMin: 0 }), false);
});

test('prune: recent ones all kept (max 8), hourly after 2 h, daily after a day, old ones dropped', () => {
  const list = [
    ...Array.from({ length: 10 }, (_, i) => v(`r${i}`, (i + 1) * 5 * M)), // 5..50 min
    v('h1', 3 * H + 5 * M), v('h1b', 3 * H + 20 * M), // same hour slot
    v('h2', 5 * H),
    v('d1', 3 * D), v('d1b', 3 * D + H), // same day slot
    v('old', 20 * D),
  ];
  const del = new Set(pruneVersions(list, NOW));
  assert.deepEqual([...del].filter((x) => x.startsWith('r')).sort(), ['r8', 'r9']);
  assert.ok(del.has('old'));
  assert.equal([...del].filter((x) => x === 'h1' || x === 'h1b').length, 1);
  assert.equal([...del].filter((x) => x === 'd1' || x === 'd1b').length, 1);
  assert.ok(!del.has('h2'));
});

test('prune: manual versions survive age; only the newest 30 are kept', () => {
  const list = Array.from({ length: 35 }, (_, i) => v(`m${i}`, (i + 1) * 3 * D, 'manual'));
  const del = pruneVersions(list, NOW);
  assert.equal(del.length, 5);
  assert.ok(del.includes('m34') && !del.includes('m0'));
  assert.deepEqual(pruneVersions([v('b', 40 * D, 'before-restore')], NOW), []);
});

test('prune: total size cap drops the oldest automatic ones first, never manual', () => {
  const list = [v('a1', 10 * M, 'auto', 400), v('a2', 3 * H, 'auto', 400), v('m', 5 * D, 'manual', 400)];
  const del = pruneVersions(list, NOW, 900);
  assert.deepEqual(del, ['a2']);
});

test('ago in both languages', () => {
  assert.equal(ago(10_000, false), 'just now');
  assert.equal(ago(5 * M, false), '5 min ago');
  assert.equal(ago(3 * H, true), '3 ساعت پیش');
  assert.equal(ago(2 * D, false), '2 d ago');
});
