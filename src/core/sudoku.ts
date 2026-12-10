// Sudoku puzzle generator and solver for the SUDOKU() / SUDOKU_SOLVE() sheet functions.
// Pure functions: a grid is 81 numbers (row by row), 0 = empty.

/** Small seeded random generator (mulberry32) so the same seed always gives the same puzzle. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const BOX = (i: number) => Math.floor(i / 27) * 3 + Math.floor((i % 9) / 3);

/** false when two equal digits already share a row, column or box. */
export function consistent(g: number[]): boolean {
  const seen = new Set<string>();
  for (let i = 0; i < 81; i++) {
    const v = g[i];
    if (!v) continue;
    for (const k of [`r${Math.floor(i / 9)}:${v}`, `c${i % 9}:${v}`, `b${BOX(i)}:${v}`]) {
      if (seen.has(k)) return false;
      seen.add(k);
    }
  }
  return true;
}

/** Counts solutions (stops at `limit`) and returns the first one found. `order` shuffles the digit order. */
export function solve(g: number[], limit = 1, rand?: () => number): { count: number; solution: number[] | null } {
  const rows = new Array(9).fill(0), cols = new Array(9).fill(0), boxes = new Array(9).fill(0);
  const a = g.slice();
  for (let i = 0; i < 81; i++) if (a[i]) { const b = 1 << a[i]; rows[Math.floor(i / 9)] |= b; cols[i % 9] |= b; boxes[BOX(i)] |= b; }
  let count = 0; let first: number[] | null = null;
  const digits = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  const go = (): void => {
    // most constrained empty cell first
    let best = -1, bestMask = 0, bestN = 10;
    for (let i = 0; i < 81; i++) {
      if (a[i]) continue;
      const used = rows[Math.floor(i / 9)] | cols[i % 9] | boxes[BOX(i)];
      const free = ~used & 0x3fe;
      let n = 0; for (let d = 1; d <= 9; d++) if (free & (1 << d)) n++;
      if (n < bestN) { best = i; bestMask = free; bestN = n; if (n <= 1) break; }
    }
    if (best < 0) { count++; if (!first) first = a.slice(); return; }
    if (bestN === 0) return;
    const ds = rand ? shuffle(digits.slice(), rand) : digits;
    for (const d of ds) {
      if (!(bestMask & (1 << d))) continue;
      const b = 1 << d, r = Math.floor(best / 9), c = best % 9, x = BOX(best);
      a[best] = d; rows[r] |= b; cols[c] |= b; boxes[x] |= b;
      go();
      a[best] = 0; rows[r] &= ~b; cols[c] &= ~b; boxes[x] &= ~b;
      if (count >= limit) return;
    }
  };
  go();
  return { count, solution: first };
}

function shuffle<T>(a: T[], rand: () => number): T[] {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** Number of given digits left in the puzzle for each level 1 (easy) … 4 (expert). */
export const SUDOKU_GIVENS = [0, 40, 34, 30, 26];

/** A puzzle with exactly one solution. The same seed and level always give the same puzzle. */
export function makeSudoku(seed: number, level: number): { puzzle: number[]; solution: number[] } {
  const rand = rng(seed);
  const solution = solve(new Array(81).fill(0), 1, rand).solution!;
  const puzzle = solution.slice();
  const target = SUDOKU_GIVENS[Math.min(4, Math.max(1, Math.round(level)))];
  let givens = 81;
  for (const i of shuffle([...Array(81).keys()], rand)) {
    if (givens <= target) break;
    const keep = puzzle[i];
    puzzle[i] = 0;
    if (solve(puzzle, 2).count !== 1) puzzle[i] = keep; else givens--;
  }
  return { puzzle, solution };
}
