/** Right-angled link routing around shapes: shortest path on the grid of obstacle edges, with a penalty for every bend. */
export interface Rect { x: number; y: number; w: number; h: number }
type P = [number, number];

const inside = (r: Rect, x: number, y: number) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h;
const grow = (r: Rect, m: number): Rect => ({ x: r.x - m, y: r.y - m, w: r.w + 2 * m, h: r.h + 2 * m });

class Heap {
  private a: [number, number][] = [];
  get size() { return this.a.length; }
  push(k: number, v: number) {
    const a = this.a; a.push([k, v]);
    let i = a.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; }
  }
  pop(): [number, number] {
    const a = this.a, top = a[0], last = a.pop()!;
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1; let m = i;
        if (l < a.length && a[l][0] < a[m][0]) m = l;
        if (r < a.length && a[r][0] < a[m][0]) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]]; i = m;
      }
    }
    return top;
  }
}

/**
 * A right-angled path from `a` to `b` that keeps `margin` away from every obstacle.
 * `dir0` is the direction the path must leave `a` in, if any (0 = right, 1 = down, 2 = left, 3 = up).
 * Returns null when no path exists (the caller then keeps its own route).
 */
export function routeAround(a: P, b: P, obstacles: Rect[], margin = 12, bendCost = 30, dir0?: number): P[] | null {
  const pad = 160;
  const lox = Math.min(a[0], b[0]) - pad, hix = Math.max(a[0], b[0]) + pad, loy = Math.min(a[1], b[1]) - pad, hiy = Math.max(a[1], b[1]) + pad;
  const obs = obstacles.map((r) => grow(r, margin)).filter((r) => r.x < hix && r.x + r.w > lox && r.y < hiy && r.y + r.h > loy);
  if (obs.some((r) => inside(r, a[0], a[1]) || inside(r, b[0], b[1]))) return null;
  const xs = new Set<number>([a[0], b[0]]), ys = new Set<number>([a[1], b[1]]);
  for (const r of obs) { xs.add(r.x); xs.add(r.x + r.w); ys.add(r.y); ys.add(r.y + r.h); }
  const X = [...xs].sort((p, q) => p - q), Y = [...ys].sort((p, q) => p - q);
  const nx = X.length, ny = Y.length;
  const blocked = (i: number, j: number) => obs.some((r) => inside(r, X[i], Y[j]));
  // a unit step is allowed when its midpoint is free (obstacle edges are grid lines, so that is exact)
  const stepOk = (i: number, j: number, di: number, dj: number) => { const mx = (X[i] + X[i + di]) / 2, my = (Y[j] + Y[j + dj]) / 2; return !obs.some((r) => inside(r, mx, my)); };
  const sI = X.indexOf(a[0]), sJ = Y.indexOf(a[1]), tI = X.indexOf(b[0]), tJ = Y.indexOf(b[1]);
  const DIR: [number, number][] = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  const id = (i: number, j: number, d: number) => (j * nx + i) * 4 + d;
  const dist = new Map<number, number>(), prev = new Map<number, number>();
  const h = new Heap();
  const hf = (i: number, j: number) => Math.abs(X[i] - X[tI]) + Math.abs(Y[j] - Y[tJ]);
  for (let d = 0; d < 4; d++) {
    if (dir0 !== undefined && d !== dir0) continue;
    const k = id(sI, sJ, d); dist.set(k, 0); h.push(hf(sI, sJ), k);
  }
  let goal = -1;
  while (h.size) {
    const [, k] = h.pop();
    const d = k & 3, cell = k >> 2, i = cell % nx, j = (cell - i) / nx;
    if (i === tI && j === tJ) { goal = k; break; }
    const g = dist.get(k)!;
    for (let nd = 0; nd < 4; nd++) {
      if (nd === ((d + 2) & 3)) continue; // no U-turn
      if (dir0 !== undefined && i === sI && j === sJ && g === 0 && nd !== dir0) continue; // the first step goes the required way
      const ni = i + DIR[nd][0], nj = j + DIR[nd][1];
      if (ni < 0 || nj < 0 || ni >= nx || nj >= ny || blocked(ni, nj) || !stepOk(i, j, DIR[nd][0], DIR[nd][1])) continue;
      const cost = g + Math.abs(X[ni] - X[i]) + Math.abs(Y[nj] - Y[j]) + (nd === d ? 0 : bendCost);
      const nk = id(ni, nj, nd);
      if (cost < (dist.get(nk) ?? Infinity)) { dist.set(nk, cost); prev.set(nk, k); h.push(cost + hf(ni, nj), nk); }
    }
  }
  if (goal < 0) return null;
  const path: P[] = [];
  for (let k: number | undefined = goal; k !== undefined; k = prev.get(k)) { const cell = k >> 2, i = cell % nx; path.push([X[i], Y[(cell - i) / nx]]); }
  path.reverse();
  return simplify(path);
}

/** Drops points that lie on a straight run. */
export function simplify(p: P[]): P[] {
  const out: P[] = [];
  for (const q of p) {
    if (out.length && out[out.length - 1][0] === q[0] && out[out.length - 1][1] === q[1]) continue;
    out.push(q);
    while (out.length >= 3) {
      const [u, v, w] = out.slice(-3);
      if ((u[0] === v[0] && v[0] === w[0]) || (u[1] === v[1] && v[1] === w[1])) out.splice(out.length - 2, 1); else break;
    }
  }
  return out;
}

/** Does a polyline cross the (grown) rectangle? Used by tests and by "does this link need rerouting". */
export function crosses(pts: P[], r: Rect): boolean {
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
    const minx = Math.min(x0, x1), maxx = Math.max(x0, x1), miny = Math.min(y0, y1), maxy = Math.max(y0, y1);
    if (maxx > r.x && minx < r.x + r.w && maxy > r.y && miny < r.y + r.h) return true;
  }
  return false;
}
