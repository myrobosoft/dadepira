type P = [number, number];

/**
 * SVG path data for every polyline, where a horizontal run that crosses a vertical run of an EARLIER line
 * hops over it with a small arch (the "line jump" of Visio). Lines are right-angled polylines; curves are not given here.
 */
export function jumpPaths(lines: P[][], r = 5): string[] {
  return lines.map((pts, li) => {
    if (pts.length < 2) return '';
    let d = `M${pts[0][0]} ${pts[0][1]}`;
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
      if (y0 === y1 && x0 !== x1) {
        const dir = Math.sign(x1 - x0);
        const lo = Math.min(x0, x1), hi = Math.max(x0, x1);
        const xs: number[] = [];
        for (let o = 0; o < li; o++) {
          const q = lines[o];
          for (let k = 1; k < q.length; k++) {
            const [a, b] = q[k - 1], [c, e] = q[k];
            if (a !== c) continue; // only vertical runs
            const ymin = Math.min(b, e), ymax = Math.max(b, e);
            // a real crossing: strictly inside both runs, clear of corners so arches never touch bends
            if (a > lo + r + 1 && a < hi - r - 1 && y0 > ymin + 1 && y0 < ymax - 1) xs.push(a);
          }
        }
        xs.sort((p, q) => (p - q) * dir);
        const uniq = xs.filter((x, k) => k === 0 || Math.abs(x - xs[k - 1]) > 2 * r + 2);
        for (const x of uniq) d += `L${x - dir * r} ${y0}A${r} ${r} 0 0 ${dir > 0 ? 1 : 0} ${x + dir * r} ${y0}`;
      }
      d += `L${x1} ${y1}`;
    }
    return d;
  });
}
