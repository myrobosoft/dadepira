import test from 'node:test';
import assert from 'node:assert/strict';
import { makeSudoku, solve, consistent, SUDOKU_GIVENS } from '../src/core/sudoku';

test('puzzle has exactly one solution, equal to the stored solution, for every level', () => {
  for (let lv = 1; lv <= 4; lv++) {
    const { puzzle, solution } = makeSudoku(1234 + lv, lv);
    assert.equal(consistent(solution), true);
    assert.ok(solution.every((v) => v >= 1 && v <= 9));
    const r = solve(puzzle, 2);
    assert.equal(r.count, 1);
    assert.deepEqual(r.solution, solution);
    const givens = puzzle.filter(Boolean).length;
    assert.ok(givens >= SUDOKU_GIVENS[lv] && givens <= SUDOKU_GIVENS[lv] + 6, `level ${lv}: ${givens} givens`);
    puzzle.forEach((v, i) => { if (v) assert.equal(v, solution[i]); });
  }
});
test('same seed gives the same puzzle, other seeds differ', () => {
  assert.deepEqual(makeSudoku(7, 2).puzzle, makeSudoku(7, 2).puzzle);
  assert.notDeepEqual(makeSudoku(7, 2).puzzle, makeSudoku(8, 2).puzzle);
});
test('solver detects contradictions and unsolvable grids', () => {
  const g = new Array(81).fill(0); g[0] = 5; g[1] = 5;
  assert.equal(consistent(g), false);
  const h = new Array(81).fill(0); h[0] = 1; h[1] = 2; h[2] = 3; h[3] = 4; h[4] = 5; h[5] = 6; h[6] = 7; h[7] = 8; h[9] = 9; // cell 8 would need 9 but column has 9 via r1c0? no: r0c8 sees r1c0=9 in its box? make it explicit below
  h[17] = 9; // r1c8 = 9 → r0c8 has no candidate
  assert.equal(solve(h, 1).count, 0);
});
