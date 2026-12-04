// A small QR Code encoder + grid decoder (versions 1–5, error-correction level M, byte mode). Used by the printable
// scan-readable survey forms: the printed code names the form, and after the page has been straightened the code is
// read back by sampling the module grid (no finder-pattern search is needed because the position is known).
// Pure functions, no dependencies.

// ------------------------------------------------------------------ GF(256) + Reed-Solomon
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d; }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();
const gmul = (a: number, b: number) => (a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]]);
const gdiv = (a: number, b: number) => (a === 0 ? 0 : EXP[(LOG[a] + 255 - LOG[b]) % 255]);

function rsGenerator(n: number): number[] {
  let g = [1];
  for (let i = 0; i < n; i++) {
    const next = new Array(g.length + 1).fill(0);
    for (let j = 0; j < g.length; j++) { next[j] ^= g[j]; next[j + 1] ^= gmul(g[j], EXP[i]); }
    g = next;
  }
  return g; // high-degree first, monic
}

function rsEncode(data: number[], nEc: number): number[] {
  const g = rsGenerator(nEc);
  const rem = new Array(nEc).fill(0);
  for (const d of data) {
    const f = d ^ rem[0];
    rem.shift(); rem.push(0);
    if (f !== 0) for (let i = 0; i < nEc; i++) rem[i] ^= gmul(g[i + 1], f);
  }
  return rem;
}

/** Corrects a received block (data + EC codewords, high degree first). Returns the corrected block or null when it is beyond repair. */
export function rsCorrect(block: number[], nEc: number): number[] | null {
  const n = block.length;
  const S: number[] = [];
  let bad = false;
  for (let j = 0; j < nEc; j++) {
    let y = 0;
    for (let k = 0; k < n; k++) y = gmul(y, EXP[j]) ^ block[k];
    S.push(y);
    if (y) bad = true;
  }
  if (!bad) return block.slice();
  // Berlekamp–Massey (polynomials low-degree first)
  let C = [1], B = [1], L = 0, m = 1, b = 1;
  for (let i = 0; i < nEc; i++) {
    let d = S[i];
    for (let j = 1; j <= L; j++) d ^= gmul(C[j] ?? 0, S[i - j]);
    if (d === 0) { m++; continue; }
    const T = C.slice();
    const coef = gdiv(d, b);
    while (C.length < B.length + m) C.push(0);
    for (let j = 0; j < B.length; j++) C[j + m] ^= gmul(coef, B[j]);
    if (2 * L <= i) { L = i + 1 - L; B = T; b = d; m = 1; } else m++;
  }
  while (C.length > 1 && C[C.length - 1] === 0) C.pop();
  if (L * 2 > nEc || C.length - 1 !== L) return null;
  // Chien search: error at degree p when Λ(α^-p) = 0
  const evalLow = (p: number[], x: number) => { let y = 0; for (let i = p.length - 1; i >= 0; i--) y = gmul(y, x) ^ p[i]; return y; };
  const positions: number[] = [];
  for (let p = 0; p < n; p++) if (evalLow(C, EXP[(255 - (p % 255)) % 255]) === 0) positions.push(p);
  if (positions.length !== L) return null;
  // Ω = S·Λ mod x^nEc
  const omega = new Array(nEc).fill(0);
  for (let i = 0; i < nEc; i++) for (let j = 0; j < C.length && i + j < nEc; j++) omega[i + j] ^= gmul(S[i], C[j]);
  const dC = C.map((c, i) => (i % 2 === 1 ? c : 0)).slice(1); // Λ'(x) (characteristic 2)
  const out = block.slice();
  for (const p of positions) {
    const xinv = EXP[(255 - (p % 255)) % 255];
    const den = evalLow(dC, xinv);
    if (den === 0) return null;
    const e = gmul(EXP[p % 255], gdiv(evalLow(omega, xinv), den));
    out[n - 1 - p] ^= e;
  }
  // verify
  for (let j = 0; j < nEc; j++) { let y = 0; for (let k = 0; k < n; k++) y = gmul(y, EXP[j]) ^ out[k]; if (y) return null; }
  return out;
}

// ------------------------------------------------------------------ tables (level M)
interface VerInfo { total: number; ec: number; blocks: number; data: number }
/** Per version: total codewords, EC codewords per block, number of blocks, data codewords per block (all blocks equal for these versions). */
const M_TABLE: Record<number, VerInfo> = {
  1: { total: 26, ec: 10, blocks: 1, data: 16 },
  2: { total: 44, ec: 16, blocks: 1, data: 28 },
  3: { total: 70, ec: 26, blocks: 1, data: 44 },
  4: { total: 100, ec: 18, blocks: 2, data: 32 },
  5: { total: 134, ec: 24, blocks: 2, data: 43 },
};
export const QR_MAX_VERSION = 5;
export const qrSize = (v: number) => 17 + 4 * v;
/** Most bytes a version can hold (byte mode, level M). */
export const qrCapacity = (v: number) => M_TABLE[v].blocks * M_TABLE[v].data - 2;

type Grid = boolean[][];

/** Which modules are fixed patterns (finders, timing, alignment, format bits) and carry no data. */
export function qrFunctionMask(v: number): Grid {
  const size = qrSize(v);
  const f: Grid = Array.from({ length: size }, () => new Array(size).fill(false));
  const rect = (x0: number, y0: number, w: number, h: number) => { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) if (y >= 0 && y < size && x >= 0 && x < size) f[y][x] = true; };
  rect(0, 0, 9, 9); rect(size - 8, 0, 8, 9); rect(0, size - 8, 9, 8); // finders + separators + format areas
  rect(6, 0, 1, size); rect(0, 6, size, 1); // timing
  if (v >= 2) rect(size - 9, size - 9, 5, 5); // alignment pattern
  return f;
}

function drawFunctions(v: number, g: Grid): void {
  const size = qrSize(v);
  const set = (x: number, y: number, d: boolean) => { if (x >= 0 && x < size && y >= 0 && y < size) g[y][x] = d; };
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const d = Math.max(Math.abs(dx), Math.abs(dy));
      set(cx + dx, cy + dy, d !== 2 && d !== 4);
    }
  }
  if (v >= 2) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(size - 7 + dx, size - 7 + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
}

/** The 15 format bits for level M and a mask number. */
export function qrFormatBits(mask: number): number {
  const data = (0 << 3) | mask; // level M = 00
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  return ((data << 10) | rem) ^ 0x5412;
}

function drawFormat(size: number, g: Grid, mask: number): void {
  const bits = qrFormatBits(mask);
  const bit = (i: number) => ((bits >>> i) & 1) === 1;
  for (let i = 0; i <= 5; i++) g[i][8] = bit(i);
  g[7][8] = bit(6); g[8][8] = bit(7); g[8][7] = bit(8);
  for (let i = 9; i < 15; i++) g[8][14 - i] = bit(i);
  for (let i = 0; i < 8; i++) g[8][size - 1 - i] = bit(i);
  for (let i = 8; i < 15; i++) g[size - 15 + i][8] = bit(i);
  g[size - 8][8] = true;
}

const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

function penalty(g: Grid): number {
  const n = g.length;
  let p = 0;
  const run = (line: boolean[]) => {
    let s = 0, i = 0;
    while (i < n) { let j = i; while (j < n && line[j] === line[i]) j++; if (j - i >= 5) s += 3 + (j - i - 5); i = j; }
    return s;
  };
  for (let i = 0; i < n; i++) { p += run(g[i]); p += run(g.map((r) => r[i])); }
  for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) if (g[y][x] === g[y][x + 1] && g[y][x] === g[y + 1][x] && g[y][x] === g[y + 1][x + 1]) p += 3;
  const pat = [true, false, true, true, true, false, true, false, false, false, false];
  const hit = (get: (k: number) => boolean) => pat.every((v, k) => get(k) === v) || pat.every((v, k) => get(10 - k) === v);
  for (let y = 0; y < n; y++) for (let x = 0; x + 11 <= n; x++) { if (hit((k) => g[y][x + k])) p += 40; if (hit((k) => g[x + k][y])) p += 40; }
  let dark = 0; for (const r of g) for (const c of r) if (c) dark++;
  p += Math.floor(Math.abs((dark * 100) / (n * n) - 50) / 5) * 10;
  return p;
}

export interface QrCode { version: number; size: number; modules: Grid }

/** Encodes text (UTF-8, byte mode, level M). `version` fixes the symbol size; by default the smallest that fits is used. */
export function qrEncode(text: string, version?: number): QrCode {
  const bytes = [...new TextEncoder().encode(text)];
  let v = version ?? 1;
  if (!version) while (v <= QR_MAX_VERSION && bytes.length > qrCapacity(v)) v++;
  if (v > QR_MAX_VERSION || bytes.length > qrCapacity(v)) throw new Error('QR text too long');
  const info = M_TABLE[v];
  const cap = info.blocks * info.data;
  const bits: number[] = [];
  const put = (val: number, len: number) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  put(4, 4); put(bytes.length, 8); bytes.forEach((b) => put(b, 8));
  put(0, Math.min(4, cap * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const cw: number[] = [];
  for (let i = 0; i < bits.length; i += 8) cw.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
  for (let pad = 0xec; cw.length < cap; pad ^= 0xec ^ 0x11) cw.push(pad);
  const dataBlocks: number[][] = [];
  for (let b = 0; b < info.blocks; b++) dataBlocks.push(cw.slice(b * info.data, (b + 1) * info.data));
  const ecBlocks = dataBlocks.map((d) => rsEncode(d, info.ec));
  const all: number[] = [];
  for (let i = 0; i < info.data; i++) for (const d of dataBlocks) all.push(d[i]);
  for (let i = 0; i < info.ec; i++) for (const e of ecBlocks) all.push(e[i]);

  const size = qrSize(v);
  const func = qrFunctionMask(v);
  let best: Grid | null = null, bestP = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const g: Grid = Array.from({ length: size }, () => new Array(size).fill(false));
    drawFunctions(v, g);
    let i = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) {
        const x = right - j;
        const y = ((right + 1) & 2) === 0 ? size - 1 - vert : vert;
        if (!func[y][x] && i < all.length * 8) { g[y][x] = ((all[i >>> 3] >>> (7 - (i & 7))) & 1) === 1; i++; }
      }
    }
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!func[y][x] && MASKS[mask](x, y)) g[y][x] = !g[y][x];
    drawFormat(size, g, mask);
    const p = penalty(g);
    if (p < bestP) { bestP = p; best = g; }
  }
  return { version: v, size, modules: best as Grid };
}

// ------------------------------------------------------------------ decoding a sampled grid
export interface QrDecoded { text: string; version: number; corrected: number }

function readFormatMask(g: Grid): number | null {
  const size = g.length;
  const read1 = () => { let b = 0; const bit = (i: number, d: boolean) => { if (d) b |= 1 << i; };
    for (let i = 0; i <= 5; i++) bit(i, g[i][8]);
    bit(6, g[7][8]); bit(7, g[8][8]); bit(8, g[8][7]);
    for (let i = 9; i < 15; i++) bit(i, g[8][14 - i]);
    return b; };
  const read2 = () => { let b = 0;
    for (let i = 0; i < 8; i++) if (g[8][size - 1 - i]) b |= 1 << i;
    for (let i = 8; i < 15; i++) if (g[size - 15 + i][8]) b |= 1 << i;
    return b; };
  const pop = (x: number) => { let c = 0; while (x) { c += x & 1; x >>>= 1; } return c; };
  let best = -1, bestD = 99;
  for (const raw of [read1(), read2()]) for (let mask = 0; mask < 8; mask++) { const d = pop(raw ^ qrFormatBits(mask)); if (d < bestD) { bestD = d; best = mask; } }
  return bestD <= 3 ? best : null;
}

/** Decodes a square grid of modules (true = dark). Returns null if the grid cannot be read. */
export function qrDecodeGrid(g: Grid): QrDecoded | null {
  const size = g.length;
  const v = (size - 17) / 4;
  if (!Number.isInteger(v) || v < 1 || v > QR_MAX_VERSION) return null;
  const info = M_TABLE[v];
  const mask = readFormatMask(g);
  if (mask === null) return null;
  const func = qrFunctionMask(v);
  const bits: number[] = [];
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) {
      const x = right - j;
      const y = ((right + 1) & 2) === 0 ? size - 1 - vert : vert;
      if (!func[y][x]) bits.push(g[y][x] !== MASKS[mask](x, y) ? 1 : 0);
    }
  }
  const words: number[] = [];
  for (let i = 0; i + 8 <= info.total * 8 && i + 8 <= bits.length; i += 8) words.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
  if (words.length < info.total) return null;
  const dataBlocks: number[][] = [], blocks: number[][] = [];
  for (let b = 0; b < info.blocks; b++) { dataBlocks.push([]); blocks.push([]); }
  let k = 0;
  for (let i = 0; i < info.data; i++) for (let b = 0; b < info.blocks; b++) blocks[b].push(words[k++]);
  const ecs: number[][] = blocks.map(() => []);
  for (let i = 0; i < info.ec; i++) for (let b = 0; b < info.blocks; b++) ecs[b].push(words[k++]);
  const data: number[] = [];
  let corrected = 0;
  for (let b = 0; b < info.blocks; b++) {
    const recv = [...blocks[b], ...ecs[b]];
    const fixed = rsCorrect(recv, info.ec);
    if (!fixed) return null;
    corrected += recv.reduce((a, x, i) => a + (x !== fixed[i] ? 1 : 0), 0);
    data.push(...fixed.slice(0, info.data));
  }
  const dbits: number[] = [];
  for (const w of data) for (let i = 7; i >= 0; i--) dbits.push((w >>> i) & 1);
  const take = (n: number, at: number) => dbits.slice(at, at + n).reduce((a, b) => (a << 1) | b, 0);
  if (take(4, 0) !== 4) return null;
  const len = take(8, 4);
  if (12 + len * 8 > dbits.length) return null;
  const out: number[] = [];
  for (let i = 0; i < len; i++) out.push(take(8, 12 + i * 8));
  return { text: new TextDecoder().decode(new Uint8Array(out)), version: v, corrected };
}
