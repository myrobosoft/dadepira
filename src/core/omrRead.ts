// Reads a scanned or photographed OMR form: finds the four corner marks, straightens the page (projective transform),
// decodes the QR code and measures how much each tick box is filled. Pure functions over a raster, no DOM.
import { omrQuestions, BOX_INNER, BOX_SIZE, CORNER_MARKS, FIDUCIALS, PAGE_H, PAGE_W, QR_BOX, parsePayload, surveyKey } from './omrLayout';
import type { OmrLayout, OmrPayload } from './omrLayout';
import { qrDecodeGrid, qrSize } from './qr';
import type { Survey } from './survey';

export interface Raster { width: number; height: number; /** RGBA */ data: Uint8ClampedArray | Uint8Array }

export type OmrError = 'no-markers' | 'no-qr' | 'wrong-survey' | 'not-a-form';
export type BoxState = 'marked' | 'unsure' | 'empty';
export interface OmrBoxRead { q: string; code: number; page: number; fill: number; /** share of the ring just outside the printed frame that is inked: a circle drawn around the box */ around?: number; /** longest span of ink as a share of the box side */ extent: number; /** share of the arc around the printed number that is inked (scales only): a circled number */ circled?: number; state: BoxState }
/** A write-in area cut out of the page: 8 pixels per millimetre, grey 0–255 (255 = paper). */
export interface OmrCrop { q: string; w: number; h: number; gray: Uint8Array }
export interface OmrPageRead {
  ok: boolean;
  error?: OmrError;
  payload?: OmrPayload;
  /** The questionnaire was changed after this form was printed. */
  layoutMismatch?: boolean;
  boxes: OmrBoxRead[];
  /** Image scale factor used (analysis resolution / original). */
  scale: number;
  /** Resolution of the page in the picture, pixels per millimetre (about 4 or more reads reliably). */
  pxPerMm?: number;
  /** Handwriting areas of number / text questions on this page. */
  crops?: OmrCrop[];
}

/** A box counts as ticked when enough of its inside is inked (any kind of mark: tick, cross, fill, dot, slash, scribble) … */
/** Pictures of the page below this resolution (about 80 dpi) are read less reliably: the form is sent to review. */
export const LOWRES_PX_PER_MM = 3.2;
export const FILL_MARKED = 0.10;
/** … or when a smaller mark is still clearly a stroke (spans at least EXTENT_MIN of the box). Below FILL_UNSURE it is empty. */
export const FILL_SMALL = 0.05;
export const EXTENT_MIN = 0.3;
export const FILL_UNSURE = 0.04;
const MAX_SIDE = 2400;

// ------------------------------------------------------------------ image preparation

function toGray(r: Raster): { w: number; h: number; g: Float32Array; scale: number } {
  const k = Math.max(1, Math.max(r.width, r.height) / MAX_SIDE);
  const w = Math.max(1, Math.floor(r.width / k)), h = Math.max(1, Math.floor(r.height / k));
  const g = new Float32Array(w * h);
  const d = r.data;
  if (k === 1) {
    for (let i = 0; i < w * h; i++) g[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
  } else {
    // box average
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * k), x1 = Math.min(r.width, Math.max(x0 + 1, Math.floor((x + 1) * k)));
      const y0 = Math.floor(y * k), y1 = Math.min(r.height, Math.max(y0 + 1, Math.floor((y + 1) * k)));
      let s = 0, c = 0;
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) { const i = (yy * r.width + xx) * 4; s += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; c++; }
      g[y * w + x] = s / c;
    }
  }
  return { w, h, g, scale: 1 / k };
}

/** Adaptive threshold: a pixel is "ink" when clearly darker than its neighbourhood (copes with shadows and uneven light). */
function binarize(g: Float32Array, w: number, h: number): Uint8Array {
  const win = Math.max(15, Math.round(Math.max(w, h) / 14) | 1);
  const half = win >> 1;
  const I = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += g[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + row; } }
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - half), y1 = Math.min(h, y + half + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - half), x1 = Math.min(w, x + half + 1);
      const sum = I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0];
      const mean = sum / ((x1 - x0) * (y1 - y0));
      out[y * w + x] = g[y * w + x] < mean * 0.78 && g[y * w + x] < 200 ? 1 : 0;
    }
  }
  return out;
}

// ------------------------------------------------------------------ blobs

interface Blob { area: number; x0: number; y0: number; x1: number; y1: number; cx: number; cy: number; sxx: number; syy: number; sxy: number }

function blobs(bin: Uint8Array, w: number, h: number): Blob[] {
  const lab = new Int32Array(w * h);
  const parent: number[] = [0];
  const find = (a: number): number => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
  let next = 1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (!bin[i]) continue;
    const a = x > 0 ? lab[i - 1] : 0, b = y > 0 ? lab[i - w] : 0;
    if (!a && !b) { lab[i] = next; parent.push(next); next++; }
    else if (a && b) { lab[i] = a; const ra = find(a), rb = find(b); if (ra !== rb) parent[Math.max(ra, rb)] = Math.min(ra, rb); }
    else lab[i] = a || b;
  }
  const map = new Map<number, Blob>();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const l = lab[y * w + x];
    if (!l) continue;
    const r = find(l);
    let b = map.get(r);
    if (!b) { b = { area: 0, x0: x, y0: y, x1: x, y1: y, cx: 0, cy: 0, sxx: 0, syy: 0, sxy: 0 }; map.set(r, b); }
    b.area++; b.cx += x; b.cy += y; b.sxx += x * x; b.syy += y * y; b.sxy += x * y;
    if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x; if (y < b.y0) b.y0 = y; if (y > b.y1) b.y1 = y;
  }
  return [...map.values()].map((b) => {
    const mx = b.cx / b.area, my = b.cy / b.area;
    return { ...b, cx: mx + 0.5, cy: my + 0.5, sxx: b.sxx / b.area - mx * mx, syy: b.syy / b.area - my * my, sxy: b.sxy / b.area - mx * my };
  });
}

interface Pt { x: number; y: number }

/** Solid squares surrounded by white paper: the corner mark candidates. */
function squareCandidates(bin: Uint8Array, w: number, h: number): (Blob & { side: number })[] {
  const out: (Blob & { side: number })[] = [];
  const maxSide = Math.max(w, h) * 0.15;
  for (const b of blobs(bin, w, h)) {
    const bw = b.x1 - b.x0 + 1, bh = b.y1 - b.y0 + 1;
    if (bw < 9 || bh < 9 || bw > maxSide || bh > maxSide) continue;
    // A solid square (at any rotation) has equal spread in every direction and (λ1+λ2)/area ≈ 1/6.
    const tr = b.sxx + b.syy, det = b.sxx * b.syy - b.sxy * b.sxy;
    const disc = Math.sqrt(Math.max(0, (tr * tr) / 4 - det));
    const l1 = tr / 2 + disc, l2 = tr / 2 - disc;
    if (l2 <= 0 || l1 / l2 > 3.2) continue;
    const comp = (l1 + l2) / (b.area + 1 / 6);
    if (comp < 0.14 || comp > 0.2) continue;
    if (bw > 2.2 * bh || bh > 2.2 * bw) continue;
    // quiet ring: nothing dark around the square
    const pad = Math.round(Math.max(bw, bh) * 0.7);
    let dark = 0, tot = 0;
    for (let y = b.y0 - pad; y <= b.y1 + pad; y += 2) for (let x = b.x0 - pad; x <= b.x1 + pad; x += 2) {
      if (x >= b.x0 - 1 && x <= b.x1 + 1 && y >= b.y0 - 1 && y <= b.y1 + 1) continue;
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      tot++; if (bin[y * w + x]) dark++;
    }
    if (tot > 0 && dark / tot > 0.06) continue;
    out.push({ ...b, side: Math.sqrt(b.area) });
  }
  return out;
}


/** A guess of which marks were found where: canonical positions of the marks and where they are in the picture. */
export interface CornerFit { canon: Pt[]; img: Pt[]; err: number; /** some marks missing: the fit is only a first guess */ partial?: boolean }

/**
 * Likely placements of the page, best first: all four corner marks (projective fit) and, as a fallback when one mark is
 * hidden or cut off, three of them (affine fit). The QR code decides which guess is right.
 */
export function cornerFits(bin: Uint8Array, w: number, h: number): CornerFit[] {
  const c = squareCandidates(bin, w, h).sort((a, b) => b.side - a.side).slice(0, 14);
  const fits: CornerFit[] = [];
  if (c.length < 3) return fits;
  const cr = (a: Pt, b: Pt, c2: Pt) => (b.x - a.x) * (c2.y - b.y) - (b.y - a.y) * (c2.x - b.x);
  const centers = CORNER_MARKS.map((f) => ({ x: f.x, y: f.y }));
  const allCenters = FIDUCIALS.map((f) => ({ x: f.x, y: f.y }));
  for (let i = 0; i < c.length; i++) for (let j = i + 1; j < c.length; j++) for (let k = j + 1; k < c.length; k++) for (let m = k + 1; m < c.length; m++) {
    const four = [c[i], c[j], c[k], c[m]];
    const mx = four.reduce((a, p) => a + p.cx, 0) / 4, my = four.reduce((a, p) => a + p.cy, 0) / 4;
    // clockwise on screen (y down) = increasing angle
    const ord = four.slice().sort((p, q) => Math.atan2(p.cy - my, p.cx - mx) - Math.atan2(q.cy - my, q.cx - mx));
    const pts = ord.map((p) => ({ x: p.cx, y: p.cy }));
    if (!pts.every((_, n) => cr(pts[n], pts[(n + 1) % 4], pts[(n + 2) % 4]) > 0)) continue; // not convex
    for (let rot = 0; rot < 4; rot++) {
      const q = [0, 1, 2, 3].map((n) => pts[(n + rot) % 4]);
      const sides = [0, 1, 2, 3].map((n) => ord[(n + rot) % 4].side);
      const H = solveHomography(centers, q);
      if (!H) continue;
      // How big each mark should look under this transform versus how big it is: the big mark pins down the orientation.
      let err = 0;
      for (let n = 0; n < 4; n++) {
        const f = CORNER_MARKS[n];
        const p0 = applyH(H, f.x, f.y), px = applyH(H, f.x + 1, f.y), py = applyH(H, f.x, f.y + 1);
        const det = Math.abs((px.x - p0.x) * (py.y - p0.y) - (px.y - p0.y) * (py.x - p0.x));
        const pred = f.s * Math.sqrt(det);
        if (!(pred > 0)) { err = 99; break; }
        err += Math.abs(Math.log(sides[n] / pred));
      }
      if (err < 1.0) fits.push({ canon: centers, img: q, err });
    }
  }
  fits.sort((a, b) => a.err - b.err);
  const four = fits.slice(0, 4);
  // three marks only (the fourth hidden): try every way of naming them, judged by how well the sizes fit a similarity-like map
  const three: CornerFit[] = [];
  const top = c.slice(0, 9);
  const nm = FIDUCIALS.length;
  const perms: number[][] = [];
  for (let a1 = 0; a1 < nm; a1++) for (let b1 = 0; b1 < nm; b1++) for (let c1 = 0; c1 < nm; c1++) if (a1 !== b1 && b1 !== c1 && a1 !== c1) perms.push([a1, b1, c1]);
  for (let i = 0; i < top.length; i++) for (let j = i + 1; j < top.length; j++) for (let k = j + 1; k < top.length; k++) {
    const tri = [top[i], top[j], top[k]];
    const img0 = tri.map((p) => ({ x: p.cx, y: p.cy }));
    // three marks on one straight line say nothing about the page
    if (Math.abs(cr(img0[0], img0[1], img0[2])) < 0.02 * Math.hypot(img0[1].x - img0[0].x, img0[1].y - img0[0].y) * Math.hypot(img0[2].x - img0[1].x, img0[2].y - img0[1].y)) continue;
    for (const perm of perms) {
      const canon = perm.map((n) => allCenters[n]);
      const A = solveAffine(canon, img0);
      if (!A) continue;
      const det = Math.abs(A[0] * A[4] - A[1] * A[3]);
      if (!(det > 0)) continue;
      const scale = Math.sqrt(det);
      let err = 0;
      for (let n = 0; n < 3; n++) err += Math.abs(Math.log(tri[n].side / (FIDUCIALS[perm[n]].s * scale)));
      // a photographed page is a nearly similar copy of the sheet: strongly stretched fits are not credible
      const sx = Math.hypot(A[0], A[3]), sy = Math.hypot(A[1], A[4]);
      err += Math.abs(Math.log(sx / sy)) * 1.5;
      if (err >= 0.9) continue;
      // the other marks of the sheet, where this guess expects them: each one found makes the fit better
      const cn = canon.slice(), im = img0.slice();
      const used = new Set([i, j, k]);
      let bonus = 0;
      for (let n = 0; n < nm; n++) {
        if (perm.includes(n)) continue;
        const e = applyH(A, allCenters[n].x, allCenters[n].y);
        const pred = FIDUCIALS[n].s * scale;
        let bi = -1, bd = 14 * scale;
        for (let m = 0; m < c.length; m++) if (!used.has(m) && Math.hypot(c[m].cx - e.x, c[m].cy - e.y) < bd && Math.abs(Math.log(c[m].side / pred)) < 0.35) { bd = Math.hypot(c[m].cx - e.x, c[m].cy - e.y); bi = m; }
        if (bi >= 0) { used.add(bi); cn.push(allCenters[n]); im.push({ x: c[bi].cx, y: c[bi].cy }); bonus += 0.15; }
      }
      three.push({ canon: cn, img: im, err: err + 0.3 - bonus, partial: true });
    }
  }
  three.sort((a, b) => a.err - b.err);
  return [...four, ...three.slice(0, 30)];
}

// ------------------------------------------------------------------ homography

/** Projective transform mapping the canonical page (mm) onto image pixels. */
export type Homography = number[];

export function solveHomography(src: Pt[], dst: Pt[]): Homography | null {
  const A: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = src[i], { x: u, y: v } = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  const n = 8;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    if (Math.abs(A[p][c]) < 1e-12) return null;
    [A[c], A[p]] = [A[p], A[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = A[r][c] / A[c][c];
      for (let k = c; k <= n; k++) A[r][k] -= f * A[c][k];
    }
  }
  const h = A.map((row, i) => row[n] / row[i]);
  return [...h, 1];
}

/** Affine map (as a projective matrix) through three point pairs. */
export function solveAffine(src: Pt[], dst: Pt[]): Homography | null {
  const [p, q, r] = src;
  const det = (q.x - p.x) * (r.y - p.y) - (r.x - p.x) * (q.y - p.y);
  if (Math.abs(det) < 1e-9) return null;
  const solve = (a: number, b: number, c: number) => {
    // x' = A*x + B*y + C through three points
    const A = ((b - a) * (r.y - p.y) - (c - a) * (q.y - p.y)) / det;
    const B = ((c - a) * (q.x - p.x) - (b - a) * (r.x - p.x)) / det;
    return [A, B, a - A * p.x - B * p.y];
  };
  const [a0, a1, a2] = solve(dst[0].x, dst[1].x, dst[2].x);
  const [b0, b1, b2] = solve(dst[0].y, dst[1].y, dst[2].y);
  return [a0, a1, a2, b0, b1, b2, 0, 0, 1];
}

export const applyH = (H: Homography, x: number, y: number): Pt => {
  const d = H[6] * x + H[7] * y + H[8];
  return { x: (H[0] * x + H[1] * y + H[2]) / d, y: (H[3] * x + H[4] * y + H[5]) / d };
};

// ------------------------------------------------------------------ QR and boxes

function readQr(bin: Uint8Array, w: number, h: number, H: Homography): string | null {
  const size = qrSize(QR_BOX.version);
  const mod = QR_BOX.side / size;
  const at = (x: number, y: number) => { const p = applyH(H, x, y); const ix = Math.round(p.x - 0.5), iy = Math.round(p.y - 0.5); return ix < 0 || iy < 0 || ix >= w || iy >= h ? 0 : bin[iy * w + ix]; };
  const shifts: [number, number][] = [[0, 0], [0.12, 0], [-0.12, 0], [0, 0.12], [0, -0.12], [0.2, 0.2], [-0.2, -0.2]];
  for (const [sx, sy] of shifts) {
    const grid: boolean[][] = [];
    for (let r = 0; r < size; r++) {
      const row: boolean[] = [];
      for (let c = 0; c < size; c++) {
        const cx = QR_BOX.x + (c + 0.5 + sx) * mod, cy = QR_BOX.y + (r + 0.5 + sy) * mod;
        const votes = at(cx, cy) * 2 + at(cx - mod * 0.22, cy) + at(cx + mod * 0.22, cy) + at(cx, cy - mod * 0.22) + at(cx, cy + mod * 0.22);
        row.push(votes >= 4);
      }
      grid.push(row);
    }
    const d = qrDecodeGrid(grid);
    if (d) return d.text;
  }
  return null;
}

function boxFill(bin: Uint8Array, w: number, h: number, H: Homography, cx: number, cy: number): { fill: number; extent: number } {
  const at = (x: number, y: number) => { const p = applyH(H, x, y); const ix = Math.floor(p.x), iy = Math.floor(p.y); return ix < 0 || iy < 0 || ix >= w || iy >= h ? 0 : bin[iy * w + ix]; };
  // Re-centre on the printed frame: the offset where the box outline is darkest.
  const r = BOX_SIZE / 2 - 0.22;
  let bestOff = { dx: 0, dy: 0 }, bestScore = -1;
  for (let dy = -0.9; dy <= 0.91; dy += 0.15) for (let dx = -0.9; dx <= 0.91; dx += 0.15) {
    let s = 0;
    for (let k = 0; k < 8; k++) { const t = -r + (2 * r * (k + 0.5)) / 8; s += at(cx + dx + t, cy + dy - r) + at(cx + dx + t, cy + dy + r) + at(cx + dx - r, cy + dy + t) + at(cx + dx + r, cy + dy + t); }
    if (s > bestScore) { bestScore = s; bestOff = { dx, dy }; }
  }
  const off = bestScore >= 20 ? bestOff : { dx: 0, dy: 0 }; // frame not found → trust the transform
  let dark = 0, tot = 0, x0 = 99, x1 = -1, y0 = 99, y1 = -1;
  const n = 17;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    tot++;
    if (at(cx + off.dx - BOX_INNER / 2 + (BOX_INNER * (i + 0.5)) / n, cy + off.dy - BOX_INNER / 2 + (BOX_INNER * (j + 0.5)) / n)) { dark++; if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j; }
  }
  const extent = dark ? Math.max(x1 - x0 + 1, y1 - y0 + 1) / n : 0;
  return { fill: dark / tot, extent };
}

/** A box may also be circled from the outside: how much of the ring just outside its printed frame is inked. */
export function aroundCover(bin: Uint8Array, w: number, h: number, H: Homography, cx: number, cy: number): number {
  const at = (px: number, py: number) => { const p = applyH(H, px, py); const ix = Math.floor(p.x), iy = Math.floor(p.y); return ix < 0 || iy < 0 || ix >= w || iy >= h ? 0 : bin[iy * w + ix]; };
  let hit = 0, tot = 0;
  for (let a = 0; a < 360; a += 10) {
    const sn = Math.sin((a * Math.PI) / 180), cs = Math.cos((a * Math.PI) / 180);
    tot++;
    if (AROUND_R.some((r) => at(cx + r * cs, cy - r * sn))) hit++;
  }
  return hit / tot;
}
export const AROUND_R = [3.3, 3.6, 3.9];
/** Compared with the page's usual level (neighbouring print also touches the ring): a circle round the box covers most of it. */
export const AROUND_MARKED = 0.45;
export const AROUND_UNSURE = 0.28;
export const RING_MARKED = 0.55;
export const RING_UNSURE = 0.35;
/** Scale numbers may be circled instead of ticking the box: how much of the arc around the printed number is inked. */
function ringCover(bin: Uint8Array, w: number, h: number, H: Homography, x: number, y: number): number {
  const at = (px: number, py: number) => { const p = applyH(H, px, py); const ix = Math.floor(p.x), iy = Math.floor(p.y); return ix < 0 || iy < 0 || ix >= w || iy >= h ? 0 : bin[iy * w + ix]; };
  let hit = 0, tot = 0;
  for (let a = -110; a <= 110; a += 10) {
    const sn = Math.sin((a * Math.PI) / 180), cs = Math.cos((a * Math.PI) / 180);
    tot++;
    if ([2.1, 2.5, 2.9, 3.2].some((r) => at(x + r * sn, y - r * cs))) hit++;
  }
  return hit / tot;
}

/** Any kind of mark counts — tick, cross, fill, dot, slash, scribble — as long as it leaves enough ink inside the box. */
export const stateOf = (fill: number, extent: number): BoxState =>
  fill >= FILL_MARKED || (fill >= FILL_SMALL && extent >= EXTENT_MIN) ? 'marked' : fill >= FILL_UNSURE ? 'unsure' : 'empty';


function solveLeastSquares(rows: number[][], rhs: number[]): number[] | null {
  const n = rows[0].length;
  const M: number[][] = Array.from({ length: n }, () => new Array(n + 1).fill(0));
  rows.forEach((r, k) => { for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) M[i][j] += r[i] * r[j]; M[i][n] += r[i] * rhs[k]; } });
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) { if (r === c) continue; const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((row, i) => row[n] / row[i]);
}

function fitProjective(pairs: { x: number; y: number; X: number; Y: number }[]): Homography | null {
  if (pairs.length < 4) return null;
  const rows: number[][] = [], rhs: number[] = [];
  for (const p of pairs) { rows.push([p.x, p.y, 1, 0, 0, 0, -p.X * p.x, -p.X * p.y]); rhs.push(p.X); rows.push([0, 0, 0, p.x, p.y, 1, -p.Y * p.x, -p.Y * p.y]); rhs.push(p.Y); }
  const sol = solveLeastSquares(rows, rhs);
  return sol ? [...sol, 1] : null;
}

/**
 * With one corner mark missing the page fit is only rough, and the QR code is the part of the sheet that suffers most.
 * The three finder squares of the QR code are big, high-contrast and at known places: find each of them near where the
 * rough fit expects it, then fit again with them as extra measured points.
 */
function refineWithFinders(bin: Uint8Array, w: number, h: number, A0: Homography, marks: { x: number; y: number; X: number; Y: number }[]): Homography | null {
  const size = qrSize(QR_BOX.version);
  const mod = QR_BOX.side / size;
  const at = (x: number, y: number) => { const p = applyH(A0, x, y); const ix = Math.floor(p.x), iy = Math.floor(p.y); return ix < 0 || iy < 0 || ix >= w || iy >= h ? 0 : bin[iy * w + ix]; };
  const expect = (m: number) => (m < 1.5 ? 1 : m < 2.5 ? 0 : m < 3.5 ? 1 : m < 4.5 ? 0 : -1);
  const score = (cx: number, cy: number, step: number) => {
    let sc = 0, n = 0;
    for (let v = -4.25; v <= 4.26; v += step) for (let u = -4.25; u <= 4.26; u += step) {
      const e = expect(Math.max(Math.abs(u), Math.abs(v)));
      if (e < 0) continue;
      n++;
      if (at(cx + u * mod, cy + v * mod) === e) sc++;
    }
    return sc / n;
  };
  const centres = [[3.5, 3.5], [size - 3.5, 3.5], [3.5, size - 3.5]].map(([a, b]) => ({ x: QR_BOX.x + a * mod, y: QR_BOX.y + b * mod }));
  const pairs = marks.slice();
  let found = 0;
  for (const c of centres) {
    // several finder squares look alike: of the places that match nearly as well as the best, take the closest to the expectation
    const hits: { dx: number; dy: number; sc: number }[] = [];
    let best = 0;
    for (let dy = -18; dy <= 18; dy += 0.6) for (let dx = -18; dx <= 18; dx += 0.6) {
      const sc = score(c.x + dx, c.y + dy, 0.75);
      if (sc > 0.7) hits.push({ dx, dy, sc });
      if (sc > best) best = sc;
    }
    let bx = 0, by = 0, bd = Infinity;
    for (const k of hits) if (k.sc >= best - 0.05 && Math.hypot(k.dx, k.dy) < bd) { bd = Math.hypot(k.dx, k.dy); bx = k.dx; by = k.dy; }
    let b2 = 0, fx = bx, fy = by;
    for (let dy = by - 0.7; dy <= by + 0.71; dy += 0.1) for (let dx = bx - 0.7; dx <= bx + 0.71; dx += 0.1) {
      const sc = score(c.x + dx, c.y + dy, 0.25);
      if (sc > b2) { b2 = sc; fx = dx; fy = dy; }
    }
    if (b2 < 0.8) continue;
    const q = applyH(A0, c.x + fx, c.y + fy);
    pairs.push({ x: c.x, y: c.y, X: q.x, Y: q.y });
    found++;
  }
  return found >= 2 ? fitProjective(pairs) : null;
}

/**
 * Sharpens a rough page fit (one corner mark missing) with the printed tick-box frames. Starting next to what is already
 * measured, every frame found near its expected place becomes a measured point and the fit is redone, so the fit grows
 * outward into the part of the sheet where the hidden mark would have been.
 */
function refineWithFrames(bin: Uint8Array, w: number, h: number, H0: Homography, boxes: { cx: number; cy: number }[], seeds: { x: number; y: number; X: number; Y: number }[]): Homography {
  const at = (x: number, y: number, H: Homography) => { const p = applyH(H, x, y); const ix = Math.floor(p.x), iy = Math.floor(p.y); return ix < 0 || iy < 0 || ix >= w || iy >= h ? 0 : bin[iy * w + ix]; };
  const r = BOX_SIZE / 2 - 0.22;
  const near = (b: { cx: number; cy: number }) => Math.min(...seeds.map((p) => Math.hypot(p.x - b.cx, p.y - b.cy)), 1e9);
  const order = boxes.slice().sort((p, q) => near(p) - near(q));
  const pairs = seeds.slice();
  let H = H0;
  const mmPx = (M: Homography) => 1 / Math.max(1e-6, Math.sqrt(Math.abs(M[0] * M[4] - M[1] * M[3])));
  for (let n = 0; n < order.length; n++) {
    const b = order[n];
    let best = -1, bd = { dx: 0, dy: 0 };
    for (let dy = -2.8; dy <= 2.81; dy += 0.4) for (let dx = -2.8; dx <= 2.81; dx += 0.4) {
      let sc = 0;
      for (let k = 0; k < 8; k++) { const t = -r + (2 * r * (k + 0.5)) / 8; sc += at(b.cx + dx + t, b.cy + dy - r, H) + at(b.cx + dx + t, b.cy + dy + r, H) + at(b.cx + dx - r, b.cy + dy + t, H) + at(b.cx + dx + r, b.cy + dy + t, H); }
      if (sc > best) { best = sc; bd = { dx, dy }; }
    }
    if (best < 28) continue;
    const q = applyH(H, b.cx + bd.dx, b.cy + bd.dy);
    pairs.push({ x: b.cx, y: b.cy, X: q.x, Y: q.y });
    if (pairs.length >= 8 && (n % 4 === 3 || n === order.length - 1)) {
      const M = fitProjective(pairs);
      if (M) {
        // drop measurements that do not agree with the fit, then keep it
        const res = pairs.map((p) => { const t = applyH(M, p.x, p.y); return Math.hypot(t.x - p.X, t.y - p.Y) * mmPx(M); });
        if (res.every((e) => e < 1.2)) H = M;
        else { const keep = pairs.filter((_, i) => res[i] < 1.2 || i < seeds.length); const M2 = keep.length >= 8 ? fitProjective(keep) : null; if (M2) { H = M2; pairs.length = 0; pairs.push(...keep); } }
      }
    }
  }
  return H;
}

/** Cuts a rectangle of the page (mm) out of the grey picture, straightened, with the paper stretched to white. */
function cropArea(g: Float32Array, w: number, h: number, H: Homography, paper: number, a: { q: string; x: number; y: number; w: number; h: number }): OmrCrop {
  const PPM = 8;
  const cw = Math.max(1, Math.round(a.w * PPM)), ch = Math.max(1, Math.round(a.h * PPM));
  const px = (ix: number, iy: number) => g[Math.min(h - 1, Math.max(0, iy)) * w + Math.min(w - 1, Math.max(0, ix))];
  const raw = new Float32Array(cw * ch);
  for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
    const p = applyH(H, a.x + (i + 0.5) / PPM, a.y + (j + 0.5) / PPM);
    const x0 = Math.floor(p.x - 0.5), y0 = Math.floor(p.y - 0.5), fx = p.x - 0.5 - x0, fy = p.y - 0.5 - y0;
    raw[j * cw + i] = (px(x0, y0) * (1 - fx) + px(x0 + 1, y0) * fx) * (1 - fy) + (px(x0, y0 + 1) * (1 - fx) + px(x0 + 1, y0 + 1) * fx) * fy;
  }
  // white = the paper level of the whole page (an empty area must not be stretched into noise); black = the darkest ink, at least 80 levels below
  const sorted = Float32Array.from(raw).sort();
  const hi = paper, lo = Math.min(sorted[Math.floor(sorted.length * 0.005)], hi - 80);
  const gray = new Uint8Array(cw * ch);
  for (let k = 0; k < gray.length; k++) gray[k] = Math.max(0, Math.min(255, Math.round(((raw[k] - lo) / (hi - lo)) * 255)));
  return { q: a.q, w: cw, h: ch, gray };
}

// ------------------------------------------------------------------ one page

export function readOmrPage(img: Raster, sv: Survey, layouts: (lang: 'fa' | 'en') => OmrLayout): OmrPageRead {
  const { w, h, g, scale } = toGray(img);
  const bin = binarize(g, w, h);
  const fail = (error: OmrError): OmrPageRead => ({ ok: false, error, boxes: [], scale });
  const fits = cornerFits(bin, w, h);
  if (!fits.length) return fail('no-markers');
  let H: Homography | null = null, text: string | null = null, rough = false, tried = 0, seedPairs: { x: number; y: number; X: number; Y: number }[] = [];
  for (const f of fits) {
    const pts = f.canon.map((c, n) => ({ x: c.x, y: c.y, X: f.img[n].x, Y: f.img[n].y }));
    let cand = !f.partial ? solveHomography(f.canon, f.img) : f.canon.length >= 4 ? fitProjective(pts) : solveAffine(f.canon, f.img);
    if (f.partial && cand && f.canon.length >= 4) {
      // marks on one straight line (e.g. a whole page edge) cannot fix a projective map: fall back to the affine one
      const aff = solveAffine(f.canon.slice(0, 3), f.img.slice(0, 3));
      const mm = aff ? 1 / Math.sqrt(Math.abs(aff[0] * aff[4] - aff[1] * aff[3])) : 1;
      const bad = pts.some((p) => { const q = applyH(cand!, p.x, p.y); return !Number.isFinite(q.x) || Math.hypot(q.x - p.X, q.y - p.Y) * mm > 1 || Math.abs(cand![6] * 210 + cand![7] * 297) > 0.2; });
      if (bad) cand = aff;
    }
    if (!cand) continue;
    let t = readQr(bin, w, h, cand);
    let used = cand;
    const marks = pts;
    if (!t && f.partial && tried++ < 4) {
      const better = refineWithFinders(bin, w, h, cand, marks);
      if (better) { t = readQr(bin, w, h, better); used = better; }
    }
    if (t) { H = used; text = t; rough = !!f.partial; seedPairs = marks; break; }
  }
  if (!H || !text) return fail('no-qr');
  const payload = parsePayload(text);
  if (!payload) return fail('not-a-form');
  if (payload.sv !== surveyKey(sv)) return { ...fail('wrong-survey'), payload };
  // The printed language is not in the code; the layout hash tells which of the two layouts the form was printed with.
  const lay = [layouts('fa'), layouts('en')].find((l) => l.hash === payload.layout);
  const cur = lay ?? layouts('fa');
  if (rough) H = refineWithFrames(bin, w, h, H, cur.boxes.filter((b) => b.page === payload.page), seedPairs);
  const samp: number[] = [];
  for (let k = 0; k < g.length; k += 7) samp.push(g[k]);
  samp.sort((x, y) => x - y);
  const paper = samp[Math.floor(samp.length * 0.85)] || 255;
  const crops = cur.areas.filter((a) => a.page === payload.page).map((a) => cropArea(g, w, h, H!, paper, a));
  const raw: { b: (typeof cur.boxes)[number]; fill: number; extent: number; circled?: number; around: number }[] = [];
  for (const b of cur.boxes) {
    if (b.page !== payload.page) continue;
    const { fill, extent } = boxFill(bin, w, h, H, b.cx, b.cy);
    raw.push({ b, fill, extent, circled: b.ring ? ringCover(bin, w, h, H, b.ring.x, b.ring.y) : undefined, around: aroundCover(bin, w, h, H, b.cx, b.cy) });
  }
  // Blur, low resolution or a skewed lens thicken the printed frame so every box looks a little inked: most boxes on a
  // page are empty, so the lower quartile of the fills is that "empty box" level and is taken off.
  const sorted = raw.map((r) => r.fill).sort((a, b) => a - b);
  const base = sorted.length >= 4 ? Math.min(0.16, sorted[Math.floor(sorted.length * 0.25)]) : 0;
  const aroundSorted = raw.map((r) => r.around).sort((a, b) => a - b);
  const aroundBase = aroundSorted.length >= 4 ? aroundSorted[Math.floor(aroundSorted.length / 2)] : 0;
  const boxes: OmrBoxRead[] = raw.map(({ b, fill: f0, extent, circled, around }) => {
    const fill = Math.max(0, f0 - base);
    let state = stateOf(fill, base > 0.02 ? 0 : extent);
    if (around - aroundBase >= AROUND_MARKED) state = 'marked';
    else if (around - aroundBase >= AROUND_UNSURE && state === 'empty') state = 'unsure';
    if (circled !== undefined) {
      if (circled >= RING_MARKED) state = 'marked';
      else if (circled >= RING_UNSURE && state === 'empty') state = 'unsure';
    }
    return { q: b.q, code: b.code, page: b.page, fill, extent, circled, around, state };
  });
  const o = applyH(H, PAGE_W / 2, PAGE_H / 2), ox = applyH(H, PAGE_W / 2 + 10, PAGE_H / 2), oy = applyH(H, PAGE_W / 2, PAGE_H / 2 + 10);
  const pxPerMm = Math.sqrt(Math.abs((ox.x - o.x) * (oy.y - o.y) - (ox.y - o.y) * (oy.x - o.x))) / 10;
  return { ok: true, payload, layoutMismatch: !lay, boxes, scale, pxPerMm, crops };
}

// ------------------------------------------------------------------ one form (all its pages)

export type FlagKind = 'multiple' | 'unsure' | 'none' | 'manual' | 'page' | 'changed' | 'lowres';
export interface OmrFlag { q?: string; kind: FlagKind; /** needs a human look (otherwise just informational) */ review: boolean }
export interface OmrForm {
  /** Cut-outs of the handwritten answers (number and text questions), by question. */
  crops?: Record<string, OmrCrop>;
  serial: number;
  /** Typed-code text per question, as the entry form expects it (option number, scale value, "1 3" for several). */
  vals: Record<string, string>;
  flags: OmrFlag[];
  pagesSeen: number[];
  pagesNeeded: number;
  fills: Record<string, OmrBoxRead[]>;
}

export function buildForm(sv: Survey, layout: OmrLayout, serial: number, allReads: OmrPageRead[]): OmrForm {
  let reads = allReads;
  const flags: OmrFlag[] = [];
  const vals: Record<string, string> = {};
  const fills: Record<string, OmrBoxRead[]> = {};
  // One picture per page: if a page was photographed twice, the later picture wins (a double count would look like double ticks).
  const byPage = new Map<number, OmrPageRead>();
  for (const r of reads) if (r.ok && r.payload) byPage.set(r.payload.page, r);
  reads = [...byPage.values()];
  const pagesSeen = [...byPage.keys()].sort((a, b) => a - b);
  for (let p = 1; p <= layout.pages; p++) if (!pagesSeen.includes(p)) flags.push({ kind: 'page', review: true });
  if (reads.some((r) => r.layoutMismatch)) flags.push({ kind: 'changed', review: true });
  if (reads.some((r) => r.ok && (r.pxPerMm ?? 99) < LOWRES_PX_PER_MM)) flags.push({ kind: 'lowres', review: true });
  const all = reads.flatMap((r) => (r.ok ? r.boxes : []));
  const crops: Record<string, OmrCrop> = {};
  for (const r of reads) for (const c of r.crops ?? []) crops[c.q] = c;
  for (const q of omrQuestions(sv)) {
    if (!layout.readable.includes(q.id)) { if (q.type !== 'skip') flags.push({ q: q.id, kind: 'manual', review: false }); continue; }
    if (!pagesSeen.includes(layout.pageOf[q.id])) continue;
    const bs = all.filter((b) => b.q === q.id).sort((a, b) => a.code - b.code);
    fills[q.id] = bs;
    const marked = bs.filter((b) => b.state === 'marked'), unsure = bs.filter((b) => b.state === 'unsure');
    if (q.type === 'multi') {
      vals[q.id] = marked.map((b) => b.code).join(' ');
      if (unsure.length) flags.push({ q: q.id, kind: 'unsure', review: true });
      else if (!marked.length) flags.push({ q: q.id, kind: 'none', review: false });
    } else if (marked.length === 1) {
      vals[q.id] = String(marked[0].code);
      if (unsure.length) flags.push({ q: q.id, kind: 'unsure', review: true });
    } else if (marked.length > 1) {
      vals[q.id] = '';
      flags.push({ q: q.id, kind: 'multiple', review: true });
    } else if (unsure.length === 1) {
      vals[q.id] = String(unsure[0].code);
      flags.push({ q: q.id, kind: 'unsure', review: true });
    } else if (unsure.length > 1) {
      vals[q.id] = '';
      flags.push({ q: q.id, kind: 'unsure', review: true });
    } else flags.push({ q: q.id, kind: 'none', review: false });
  }
  return { serial, vals, flags, pagesSeen, pagesNeeded: layout.pages, fills, crops };
}

/** A form is clean when nothing in it needs a human look. */
export const formIsClean = (f: OmrForm) => !f.flags.some((x) => x.review);
