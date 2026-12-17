// Test helper: draws an OMR page into a raster (as a printer would), then warps / blurs / adds noise like a scan or photo.
import { BOX_SIZE, FIDUCIALS, PAGE_H, PAGE_W, QR_BOX, payloadText } from '../src/core/omrLayout';
import type { OmrLayout } from '../src/core/omrLayout';
import { qrEncode } from '../src/core/qr';
import type { Survey } from '../src/core/survey';
import { applyH, solveHomography } from '../src/core/omrRead';
import type { Raster } from '../src/core/omrRead';

const PPM = 10;
export type MarkStyle = 'ringnum' | 'tick' | 'cross' | 'fill' | 'dot' | 'slash' | 'scribble' | 'bar' | 'circle' | 'bigtick' | 'bigcross' | 'ringbox' | 'sloppytick' | 'tinytick' | 'checkbox' | 'strike';
export function drawPage(sv: Survey, lay: OmrLayout, page: number, serial: number, ticks: Record<string, number[]> = {}, light = false, styleArg: MarkStyle | ((q: string) => MarkStyle) = 'tick'): { w: number; h: number; px: Uint8Array } {
  const w = PAGE_W * PPM, h = PAGE_H * PPM;
  const px = new Uint8Array(w * h).fill(255);
  const rect = (x: number, y: number, ww: number, hh: number, v = 0) => { for (let j = Math.max(0, Math.floor(y * PPM)); j < Math.min(h, Math.ceil((y + hh) * PPM)); j++) for (let i = Math.max(0, Math.floor(x * PPM)); i < Math.min(w, Math.ceil((x + ww) * PPM)); i++) px[j * w + i] = v; };
  for (const f of FIDUCIALS) rect(f.x - f.s / 2, f.y - f.s / 2, f.s, f.s);
  const qr = qrEncode(payloadText(sv, lay, page, serial), QR_BOX.version);
  const mod = QR_BOX.side / qr.size;
  for (let r = 0; r < qr.size; r++) for (let c = 0; c < qr.size; c++) if (qr.modules[r][c]) rect(QR_BOX.x + c * mod, QR_BOX.y + r * mod, mod, mod);
  const bw = 0.45;
  for (const b of lay.boxes) {
    if (b.page !== page) continue;
    const x0 = b.cx - BOX_SIZE / 2, y0 = b.cy - BOX_SIZE / 2;
    rect(x0, y0, BOX_SIZE, bw); rect(x0, y0 + BOX_SIZE - bw, BOX_SIZE, bw); rect(x0, y0, bw, BOX_SIZE); rect(x0 + BOX_SIZE - bw, y0, bw, BOX_SIZE);
    if ((ticks[b.q] ?? []).includes(b.code)) {
      const seg = (ax: number, ay: number, bx: number, by: number, t: number) => { const n = 40; for (let k = 0; k <= n; k++) rect(b.cx + ax + ((bx - ax) * k) / n - t / 2, b.cy + ay + ((by - ay) * k) / n - t / 2, t, t, light ? 90 : 20); };
      const t = light ? 0.35 : 0.5;
      const style = typeof styleArg === 'function' ? styleArg(b.q) : styleArg;
      if (style === 'ringnum' && b.ring) { const m = 28; const ry = b.ring.y - b.cy; for (let k = 0; k < m; k++) { const a1 = (k / m) * 2 * Math.PI * 1.02, a2 = ((k + 1) / m) * 2 * Math.PI * 1.02; const w1 = 2.7 + 0.25 * Math.sin(a1 * 3), w2 = 2.7 + 0.25 * Math.sin(a2 * 3); seg(w1 * Math.cos(a1), ry + w1 * Math.sin(a1), w2 * Math.cos(a2), ry + w2 * Math.sin(a2), t); } }
      else      if (style === 'tick') { seg(-1.3, 0.1, -0.4, 1.3, t); seg(-0.4, 1.3, 1.6, -1.5, t); }
      else if (style === 'bigtick') { seg(-1.5, 0.3, -0.5, 2.2, t); seg(-0.5, 2.2, 3.2, -3.4, t); }
      else if (style === 'bigcross') { seg(-3, -3, 3, 3, t); seg(-3, 3, 3, -3, t); }
      else if (style === 'ringbox') { const m = 32; for (let k = 0; k < m; k++) { const a1 = (k / m) * 2 * Math.PI * 1.04, a2 = ((k + 1) / m) * 2 * Math.PI * 1.04; const r1 = 3.5 + 0.3 * Math.sin(a1 * 2), r2 = 3.5 + 0.3 * Math.sin(a2 * 2); seg(r1 * Math.cos(a1), r1 * Math.sin(a1), r2 * Math.cos(a2), r2 * Math.sin(a2), t); } }
      else if (style === 'sloppytick') { seg(0.4, -0.2, 1.3, 1.1, t); seg(1.3, 1.1, 3.4, -2.2, t); }
      else if (style === 'tinytick') { seg(-0.7, 0.1, -0.2, 0.8, t); seg(-0.2, 0.8, 0.9, -0.8, t); }
      else if (style === 'checkbox') { seg(-1.4, -0.2, -0.4, 1.0, t); seg(-0.4, 1.0, 2.2, -2.6, t); }
      else if (style === 'strike') { seg(-3.2, 0, 3.2, 0, t); }
      else if (style === 'cross') { seg(-1.5, -1.5, 1.5, 1.5, t); seg(-1.5, 1.5, 1.5, -1.5, t); }
      else if (style === 'fill') rect(b.cx - 1.8, b.cy - 1.8, 3.6, 3.6, 30);
      else if (style === 'dot') seg(-0.2, -0.2, 0.2, 0.2, 1.3);
      else if (style === 'slash') seg(-1.6, 1.6, 1.6, -1.6, t);
      else if (style === 'bar') seg(-1.6, 0, 1.6, 0, t);
      else if (style === 'circle') { const m = 24; for (let k = 0; k < m; k++) { const a1 = (k / m) * 2 * Math.PI, a2 = ((k + 1) / m) * 2 * Math.PI; seg(1.5 * Math.cos(a1), 1.5 * Math.sin(a1), 1.5 * Math.cos(a2), 1.5 * Math.sin(a2), t); } }
      else { seg(-1.5, -1.2, 1.5, -0.8, t); seg(1.5, -0.8, -1.5, -0.2, t); seg(-1.5, -0.2, 1.5, 0.4, t); seg(1.5, 0.4, -1.5, 1.0, t); }
    }
  }
  return { w, h, px };
}

export interface WarpOpts { outW: number; outH: number; /** canonical mm → output pixel: 4 target positions of the 4 page corners (0,0),(210,0),(210,297),(0,297) */ corners: { x: number; y: number }[]; blur?: number; noise?: number; shade?: number; seed?: number }

export function warp(src: { w: number; h: number; px: Uint8Array }, o: WarpOpts): Raster {
  const mm = [{ x: 0, y: 0 }, { x: PAGE_W, y: 0 }, { x: PAGE_W, y: PAGE_H }, { x: 0, y: PAGE_H }];
  const inv = solveHomography(o.corners, mm)!; // pixel → mm
  let seed = o.seed ?? 1; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const g = new Float32Array(o.outW * o.outH);
  for (let y = 0; y < o.outH; y++) for (let x = 0; x < o.outW; x++) {
    const p = applyH(inv, x + 0.5, y + 0.5);
    let v = 215; // scanner bed / table
    if (p.x >= 0 && p.y >= 0 && p.x < PAGE_W && p.y < PAGE_H) {
      const sx = p.x * PPM - 0.5, sy = p.y * PPM - 0.5;
      const x0 = Math.floor(sx), y0 = Math.floor(sy), fx = sx - x0, fy = sy - y0;
      const at = (xx: number, yy: number) => src.px[Math.min(src.h - 1, Math.max(0, yy)) * src.w + Math.min(src.w - 1, Math.max(0, xx))];
      v = at(x0, y0) * (1 - fx) * (1 - fy) + at(x0 + 1, y0) * fx * (1 - fy) + at(x0, y0 + 1) * (1 - fx) * fy + at(x0 + 1, y0 + 1) * fx * fy;
      v = v * 0.93 + 8;
    }
    g[y * o.outW + x] = v;
  }
  // blur (box, radius r) then shading + noise
  const r = o.blur ?? 0;
  let cur = g;
  if (r > 0) {
    const tmp = new Float32Array(g.length), out = new Float32Array(g.length);
    for (let y = 0; y < o.outH; y++) for (let x = 0; x < o.outW; x++) { let s = 0, c = 0; for (let k = -r; k <= r; k++) { const xx = x + k; if (xx >= 0 && xx < o.outW) { s += cur[y * o.outW + xx]; c++; } } tmp[y * o.outW + x] = s / c; }
    for (let y = 0; y < o.outH; y++) for (let x = 0; x < o.outW; x++) { let s = 0, c = 0; for (let k = -r; k <= r; k++) { const yy = y + k; if (yy >= 0 && yy < o.outH) { s += tmp[yy * o.outW + x]; c++; } } out[y * o.outW + x] = s / c; }
    cur = out;
  }
  const data = new Uint8ClampedArray(o.outW * o.outH * 4);
  for (let y = 0; y < o.outH; y++) for (let x = 0; x < o.outW; x++) {
    const shade = 1 - (o.shade ?? 0) * (x / o.outW) * 0.8 - (o.shade ?? 0) * 0.2 * (y / o.outH);
    const v = cur[y * o.outW + x] * shade + (rnd() - 0.5) * (o.noise ?? 0);
    const i = (y * o.outW + x) * 4;
    data[i] = v; data[i + 1] = v; data[i + 2] = v; data[i + 3] = 255;
  }
  return { width: o.outW, height: o.outH, data };
}
