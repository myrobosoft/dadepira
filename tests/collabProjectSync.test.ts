import assert from 'node:assert/strict';
import { test } from 'node:test';
import { alignIds, assignPos, between, build, flatten, trackIds } from '../src/core/collab/projectSync';
import type { Pos, RowIds, Snap } from '../src/core/collab/projectSync';
import { commitDiff } from '../src/core/collab/sheetSync';
import { Replica } from '../src/core/collab/merge';
import type { Json } from '../src/core/collab/merge';
import type { Table } from '../src/core/types';

let n = 0;
const gen = () => 'n' + n++;
const T = (rows: (string | number | null)[][]): Table => ({ name: 'T:1', columns: [{ name: 'a', type: 'text' }, { name: 'b', type: 'integer' }], rows });
const snap = (t: Table, extra: Snap['colls'] = {}): Snap => ({ sheets: [], tables: [t], colls: extra });

/** one person's copy of the project, the way store/collab.ts keeps it */
class Actor {
  r: Replica; s: Snap; ids: RowIds = new Map(); pos: Pos = new Map(); mirror = new Map<string, Json>();
  constructor(id: string, s: Snap) { this.r = new Replica(id); this.s = s; }
  edit(next: Snap) {
    this.ids = trackIds(this.s.tables, this.ids, next.tables, gen);
    this.s = next;
    const flat = flatten(next, this.ids, this.pos);
    const t = commitDiff(this.r, this.mirror, flat);
    this.mirror = flat;
    return t;
  }
  sync(txns: ReturnType<Actor['edit']>[]) {
    this.r.receive(txns.filter(Boolean) as never);
    const b = build(this.r.view().state, this.s);
    this.s = b.snap; this.ids = b.ids; this.pos = b.pos; this.mirror = flatten(this.s, this.ids, this.pos);
  }
}
const pair = (base: Snap) => {
  const A = new Actor('A', snap(T([]))), B = new Actor('B', snap(T([])));
  const t0 = A.edit(base);
  A.sync([t0]); B.sync([t0]);
  return { A, B };
};

test('alignIds: edit in place keeps ids, insert gets a new one, delete drops one', () => {
  const p = [['a', 1], ['b', 2], ['c', 3]];
  assert.deepEqual(alignIds(p, ['1', '2', '3'], [['a', 1], ['B', 2], ['c', 3]], gen), ['1', '2', '3']);
  assert.deepEqual(alignIds(p, ['1', '2', '3'], [['a', 1], ['x', 9], ['b', 2], ['c', 3]], () => 'new'), ['1', 'new', '2', '3']);
  assert.deepEqual(alignIds(p, ['1', '2', '3'], [['a', 1], ['c', 3]], gen), ['1', '3']);
});
test('alignIds: sorting keeps every id', () => {
  const p = [['a', 1], ['b', 2], ['c', 3]];
  assert.deepEqual(alignIds(p, ['1', '2', '3'], [['c', 3], ['b', 2], ['a', 1]], gen), ['3', '2', '1']);
});
test('between: strictly between, never ends in 0, long runs stay short', () => {
  const pairs: [string, string | null][] = [['', null], ['', 'a'], ['a', 'b'], ['a', 'a1'], ['1', '2'], ['z', null], ['1111', '1112'], ['zz', null]];
  for (const [a, b] of pairs) { const m = between(a, b); assert.ok(m > a && (b === null || m < b), `${a}|${b}|${m}`); assert.ok(!m.endsWith('0')); }
  const order = Array.from({ length: 20000 }, (_, i) => 'r' + i);
  const p = assignPos(order, undefined);
  const vals = order.map((id) => p.get(id)!);
  assert.deepEqual([...vals].sort(), vals);
  assert.ok(Math.max(...vals.map((v) => v.length)) <= 6);
  // repeated insertion at the same spot
  let lo = 'a', hi = 'b';
  for (let i = 0; i < 200; i++) { const m = between(lo, hi); assert.ok(m > lo && m < hi); hi = m; }
});
test('assignPos keeps existing positions and slots new ones between neighbours', () => {
  const old = new Map([['a', 'b'], ['c', 'd']]);
  const p = assignPos(['a', 'x', 'c', 'y'], old);
  assert.equal(p.get('a'), 'b'); assert.equal(p.get('c'), 'd');
  assert.ok(p.get('x')! > 'b' && p.get('x')! < 'd');
  assert.ok(p.get('y')! > 'd');
});
test('flatten/build round trip with objects and odd table names', () => {
  const t = T([['x', 1], ['y', null]]);
  const ids = trackIds([], new Map(), [t], gen);
  const s = snap(t, { dashboards: [{ id: 'd1', title: 'D' } as never] });
  const { snap: b, ids: bi } = build(flatten(s, ids), snap(T([])));
  assert.deepEqual(b.tables[0].rows, t.rows);
  assert.equal(b.tables[0].name, 'T:1');
  assert.deepEqual(bi.get('T:1'), ids.get('T:1'));
  assert.equal((b.colls.dashboards[0] as { title?: string }).title, 'D');
});
test('two people edit different rows and one adds a row: all survive', () => {
  const { A, B } = pair(snap(T([['a', 1], ['b', 2]])));
  const ta = A.edit(snap(T([['a', 1], ['b', 20]])));
  const tb = B.edit(snap(T([['a', 1], ['b', 2], ['c', 3]])));
  A.sync([ta, tb]); B.sync([ta, tb]);
  for (const x of [A, B]) assert.deepEqual(x.s.tables[0].rows, [['a', 1], ['b', 20], ['c', 3]]);
});
test('two people add a row at the same spot at once: both rows stay, same order everywhere, no rejection', () => {
  const { A, B } = pair(snap(T([['a', 1], ['z', 9]])));
  const ta = A.edit(snap(T([['a', 1], ['A', 1], ['z', 9]])));
  const tb = B.edit(snap(T([['a', 1], ['B', 2], ['z', 9]])));
  A.sync([ta, tb]); B.sync([ta, tb]);
  assert.deepEqual(A.s.tables[0].rows, B.s.tables[0].rows);
  assert.equal(A.s.tables[0].rows.length, 4);
  assert.deepEqual(A.s.tables[0].rows.map((r) => r[0]).filter((x) => x !== 'a' && x !== 'z').sort(), ['A', 'B']);
  assert.equal(A.r.myRejected().length + B.r.myRejected().length, 0);
});
test('delete a row while another person adds one', () => {
  const { A, B } = pair(snap(T([['a', 1], ['b', 2]])));
  const ta = A.edit(snap(T([['b', 2]])));
  const tb = B.edit(snap(T([['a', 1], ['b', 2], ['c', 3]])));
  A.sync([ta, tb]); B.sync([ta, tb]);
  assert.deepEqual(A.s.tables[0].rows, [['b', 2], ['c', 3]]);
  assert.deepEqual(B.s.tables[0].rows, [['b', 2], ['c', 3]]);
});
test('sorting is one shared order change; rows keep their ids', () => {
  const { A, B } = pair(snap(T([['c', 3], ['a', 1], ['b', 2]])));
  const ta = A.edit(snap(T([['a', 1], ['b', 2], ['c', 3]])));
  A.sync([ta]); B.sync([ta]);
  assert.deepEqual(B.s.tables[0].rows, [['a', 1], ['b', 2], ['c', 3]]);
});
test('objects: items with ids are stored separately; round trip is exact; edits to different widgets both survive', () => {
  const d = { id: 'd1', title: 'D', widgets: [{ id: 'w1', title: 'A', opts: { x: [1, 2] } }, { id: 'w2', title: 'B' }], filters: [] };
  const base = snap(T([]), { dashboards: [d as never] });
  const f0 = flatten(base, new Map());
  assert.ok(f0.has('obj:dashboards:d1/widgets/w1'));
  assert.deepEqual(build(f0, base).snap.colls.dashboards[0], d);
  const { A, B } = pair(base);
  const dA = { ...d, widgets: [{ ...d.widgets[0], title: 'A2' }, d.widgets[1]] };
  const dB = { ...d, widgets: [d.widgets[0], { ...d.widgets[1], title: 'B2' }] };
  const ta = A.edit(snap(T([]), { dashboards: [dA as never] }));
  const tb = B.edit(snap(T([]), { dashboards: [dB as never] }));
  assert.equal(ta!.writes.length, 1);
  A.sync([ta, tb]); B.sync([ta, tb]);
  for (const x of [A, B]) assert.deepEqual((x.s.colls.dashboards[0] as unknown as typeof d).widgets.map((w) => w.title), ['A2', 'B2']);
});
test('objects: two people add a widget at once: both stay', () => {
  const d = { id: 'd1', widgets: [{ id: 'w1' }] };
  const { A, B } = pair(snap(T([]), { dashboards: [d as never] }));
  const ta = A.edit(snap(T([]), { dashboards: [{ id: 'd1', widgets: [{ id: 'w1' }, { id: 'wA' }] } as never] }));
  const tb = B.edit(snap(T([]), { dashboards: [{ id: 'd1', widgets: [{ id: 'w1' }, { id: 'wB' }] } as never] }));
  A.sync([ta, tb]); B.sync([ta, tb]);
  const idsOf = (x: Actor) => (x.s.colls.dashboards[0] as unknown as typeof d).widgets.map((w) => w.id);
  assert.deepEqual(idsOf(A), idsOf(B));
  assert.deepEqual([...idsOf(A)].sort(), ['w1', 'wA', 'wB']);
});
test('objects: nested items (slides with elements) and removed items', () => {
  const p = { id: 'p1', slides: [{ id: 's1', elements: [{ id: 'e1', t: 1 }, { id: 'e2', t: 2 }] }, { id: 's2', elements: [] }] };
  const base = snap(T([]), { presentations: [p as never] });
  const f = flatten(base, new Map());
  assert.deepEqual(build(f, base).snap.colls.presentations[0], p);
  const p2 = { ...p, slides: [p.slides[0]] };
  const pos: Pos = new Map();
  flatten(base, new Map(), pos);
  const f2 = flatten(snap(T([]), { presentations: [p2 as never] }), new Map(), pos);
  assert.deepEqual(build(f2, base).snap.colls.presentations[0], p2);
});

test('two people add a sheet at once: both stay, same order', () => {
  const sh = (id: string) => ({ id, name: id, data: [['']], fmt: {}, rows: 1, cols: 1 }) as never;
  const A = new Actor('A', { sheets: [sh('s1')], tables: [], colls: {} }), B = new Actor('B', { sheets: [], tables: [], colls: {} });
  const t0 = A.edit(A.s); A.sync([t0]); B.sync([t0]);
  const ta = A.edit({ ...A.s, sheets: [...A.s.sheets, sh('sA')] });
  const tb = B.edit({ ...B.s, sheets: [...B.s.sheets, sh('sB')] });
  A.sync([ta, tb]); B.sync([ta, tb]);
  assert.deepEqual(A.s.sheets.map((x) => x.id), B.s.sheets.map((x) => x.id));
  assert.deepEqual(A.s.sheets.map((x) => x.id).sort(), ['s1', 'sA', 'sB']);
  assert.equal(A.r.myRejected().length + B.r.myRejected().length, 0);
});
