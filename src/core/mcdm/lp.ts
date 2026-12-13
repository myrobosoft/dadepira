// Small dense two-phase simplex (Bland's rule): minimise c·x subject to rows (a·x ≤ b | a·x = b | a·x ≥ b), x ≥ 0. Enough for BWM (≤ ~15 criteria).
export interface LpRow { a: number[]; op: '<=' | '=' | '>='; b: number }
export interface LpResult { ok: boolean; x: number[]; value: number; /** why it failed (only when ok is false) */ why?: 'infeasible' | 'unbounded' | 'limit' }

export function simplex(c: number[], rows: LpRow[]): LpResult {
  const n = c.length, m = rows.length;
  // normalise to b ≥ 0
  const R = rows.map((r) => (r.b < 0 ? { a: r.a.map((v) => -v), op: r.op === '<=' ? '>=' as const : r.op === '>=' ? '<=' as const : '=' as const, b: -r.b } : { ...r }));
  const nSlack = R.filter((r) => r.op !== '=').length;
  const nArt = R.filter((r) => r.op !== '<=').length;
  const W = n + nSlack + nArt + 1;
  const T: number[][] = R.map(() => new Array(W).fill(0));
  const basis: number[] = new Array(m).fill(-1);
  let s = n, a = n + nSlack;
  const artCols: number[] = [];
  R.forEach((r, i) => {
    for (let j = 0; j < n; j++) T[i][j] = r.a[j] ?? 0;
    T[i][W - 1] = r.b;
    if (r.op === '<=') { T[i][s] = 1; basis[i] = s++; }
    else if (r.op === '>=') { T[i][s++] = -1; T[i][a] = 1; basis[i] = a; artCols.push(a++); }
    else { T[i][a] = 1; basis[i] = a; artCols.push(a++); }
  });
  let unbounded = false;
  const run = (cost: number[], allowed: number): boolean => {
    for (let iter = 0; iter < 5000; iter++) {
      // reduced costs
      let enter = -1;
      for (let j = 0; j < allowed; j++) {
        let z = cost[j];
        for (let i = 0; i < m; i++) z -= cost[basis[i]] * T[i][j];
        if (z < -1e-10) { enter = j; break; } // Bland: first improving column
      }
      if (enter < 0) return true;
      let leave = -1, best = Infinity;
      for (let i = 0; i < m; i++) {
        if (T[i][enter] > 1e-10) {
          const ratio = T[i][W - 1] / T[i][enter];
          if (ratio < best - 1e-12 || (Math.abs(ratio - best) <= 1e-12 && basis[i] < basis[leave])) { best = ratio; leave = i; }
        }
      }
      if (leave < 0) { unbounded = true; return false; } // unbounded
      const p = T[leave][enter];
      for (let j = 0; j < W; j++) T[leave][j] /= p;
      for (let i = 0; i < m; i++) if (i !== leave) { const f = T[i][enter]; if (f !== 0) for (let j = 0; j < W; j++) T[i][j] -= f * T[leave][j]; }
      basis[leave] = enter;
    }
    return false;
  };
  // phase 1
  if (nArt) {
    const c1 = new Array(W - 1).fill(0);
    for (const j of artCols) c1[j] = 1;
    if (!run(c1, W - 1)) return { ok: false, x: [], value: NaN, why: 'limit' };
    let infeas = 0;
    for (let i = 0; i < m; i++) if (c1[basis[i]] === 1) infeas += T[i][W - 1];
    if (infeas > 1e-7) return { ok: false, x: [], value: NaN, why: 'infeasible' };
    // drive artificials out of the basis where possible
    for (let i = 0; i < m; i++) {
      if (c1[basis[i]] === 1) {
        const j = [...Array(n + nSlack).keys()].find((k) => Math.abs(T[i][k]) > 1e-9);
        if (j !== undefined) {
          const p = T[i][j];
          for (let k = 0; k < W; k++) T[i][k] /= p;
          for (let r = 0; r < m; r++) if (r !== i) { const f = T[r][j]; if (f !== 0) for (let k = 0; k < W; k++) T[r][k] -= f * T[i][k]; }
          basis[i] = j;
        }
      }
    }
  }
  const c2 = new Array(W - 1).fill(0);
  for (let j = 0; j < n; j++) c2[j] = c[j];
  if (!run(c2, n + nSlack)) return { ok: false, x: [], value: NaN, why: unbounded ? 'unbounded' : 'limit' };
  const x = new Array(n).fill(0);
  for (let i = 0; i < m; i++) if (basis[i] < n) x[basis[i]] = T[i][W - 1];
  return { ok: true, x, value: c.reduce((s2, cj, j) => s2 + cj * x[j], 0) };
}
