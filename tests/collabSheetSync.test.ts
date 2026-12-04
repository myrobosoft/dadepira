import assert from 'node:assert/strict';
import { test } from 'node:test';
import { flatten, diff, commitDiff, build, reapply } from '../src/core/collab/sheetSync';
import { Replica } from '../src/core/collab/merge';
import type { Sheet } from '../src/core/sheet';

const mk = (id: string, data: string[][]): Sheet => ({ id, name: 'S' + id, data, fmt: {}, colW: {}, rowH: {}, hiddenRows: [], hiddenCols: [], rows: 5, cols: 4, freeze: { rows: 0, cols: 0 }, rtl: false, showGrid: true, showFormulas: false, faDigits: false });
const pad = (d: string[][]) => d;

test('round-trips a workbook', () => {
    const s = mk('a', [['1', '=A1*2'], ['', 'x']]);
    s.fmt['0,1'] = { b: true } as never;
    const back = build(flatten([s]));
    assert.equal(back[0].name, 'Sa');
    assert.deepEqual(back[0].data[0].slice(0, 2), ['1', '=A1*2']);
    assert.equal(back[0].data[1][1], 'x');
    assert.deepEqual(back[0].fmt['0,1'], { b: true });
  });
test('diff has only the changed cells', () => {
    const a = mk('a', [['1', '2']]);
    const b = mk('a', [['1', '3']]);
    assert.deepEqual(diff(flatten([a]), flatten([b])), [{ key: 'cell:a:0:1', value: '3' }]);
    const c = mk('a', [['1', '']]);
    assert.deepEqual(diff(flatten([a]), flatten([c])), [{ key: 'cell:a:0:1', value: undefined }]);
  });
test('two people edit different cells: both survive', () => {
    const base = [mk('a', [['1', '2']])];
    const A = new Replica('A'), B = new Replica('B');
    const t0 = commitDiff(A, new Map(), flatten(base))!;
    B.receive([t0]);
    const ta = commitDiff(A, flatten(base), flatten([mk('a', [['9', '2']])]))!;
    const tb = commitDiff(B, flatten(base), flatten([mk('a', [['1', '8']])]))!;
    A.receive([tb]); B.receive([ta]);
    for (const r of [A, B]) assert.deepEqual(build(r.view().state)[0].data[0].slice(0, 2), ['9', '8']);
  });
test('same cell: first wins, loser is rejected and can be re-applied', () => {
    const base = [mk('a', [['1']])];
    const A = new Replica('A'), B = new Replica('B');
    const t0 = commitDiff(A, new Map(), flatten(base))!;
    B.receive([t0]);
    const ta = commitDiff(A, flatten(base), flatten([mk('a', [['A']])]))!;
    const tb = commitDiff(B, flatten(base), flatten([mk('a', [['B']])]))!;
    A.receive([tb]); B.receive([ta]);
    const winner = (A.view().committed.find((t) => t.id === ta.id) ? 'A' : 'B');
    const loser = winner === 'A' ? B : A;
    assert.equal(loser.myRejected().length, 1);
    const rej = loser.myRejected()[0];
    const t2 = reapply(loser, rej.txn.writes, 're-apply')!;
    const other = winner === 'A' ? A : B;
    other.receive([t2]);
    assert.equal(build(other.view().state)[0].data[0][0], winner === 'A' ? 'B' : 'A');
  });
test('keeps local history on rebuild', () => {
    const s = mk('a', [['1']]);
    const prev = { ...s, history: [{ r: 0, c: 0 } as never] };
    assert.equal(build(flatten([s]), [prev])[0]?.history?.length, 1);
  });
void pad;
