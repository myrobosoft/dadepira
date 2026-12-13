// "Compare ranges" for sheets: two ranges (maybe on different sheets) → a list of differences.
// by position: cell by cell, A1 of one against A1 of the other.
// by key: rows are matched on a key column (first column by default); with a header row, columns are matched by header text.
import type { Rect } from './a1';
import { Workbook, parseLinkRange, patchFmt } from './sheet';
import type { Sheet } from './sheet';

export interface CompareSpec {
  a: string;
  b: string;
  mode: 'position' | 'key';
  /** both ranges start with a header row */
  header: boolean;
  /** key column inside the range, 0-based (key mode) */
  keyCol: number;
  ignoreCase: boolean;
  trim: boolean;
  /** numbers closer than this count as equal */
  tol: number;
}
export const emptyCompareSpec = (a = '', b = ''): CompareSpec => ({ a, b, mode: 'position', header: false, keyCol: 0, ignoreCase: false, trim: true, tol: 0 });

export interface Loc { si: number; r: number; c: number }
export type Diff =
  | { kind: 'changed'; a: Loc; b: Loc; va: string; vb: string; key?: string; col?: string }
  | { kind: 'onlyA'; a: Loc; va: string; key?: string; col?: string; row?: boolean }
  | { kind: 'onlyB'; b: Loc; vb: string; key?: string; col?: string; row?: boolean };

export interface Msg { en: string; fa: string }
export type CompareRun =
  | { ok: false; error: Msg }
  | { ok: true; diffs: Diff[]; compared: number; same: number; truncated: boolean; rectA: { si: number; rect: Rect }; rectB: { si: number; rect: Rect } };

export const MAX_DIFFS = 5000;
const err = (en: string, fa: string): CompareRun => ({ ok: false, error: { en, fa } });
type V = string | number | boolean | null | { code: string };

const show = (v: V): string => (v === null ? '' : typeof v === 'object' ? v.code : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : String(v));

function same(x: V, y: V, o: CompareSpec): boolean {
  const ex = x === null || x === '', ey = y === null || y === '';
  if (ex || ey) return ex && ey;
  if (typeof x === 'number' && typeof y === 'number') return Math.abs(x - y) <= o.tol;
  let a = show(x), b = show(y);
  if (o.trim) { a = a.trim(); b = b.trim(); }
  if (o.ignoreCase) { a = a.toLowerCase(); b = b.toLowerCase(); }
  return a === b;
}

export function compareRanges(sheets: Sheet[], si: number, o: CompareSpec): CompareRun {
  const wb = new Workbook(sheets);
  const A = parseLinkRange(wb, si, o.a);
  const B = parseLinkRange(wb, si, o.b);
  if (!A) return err(`"${o.a}" is not a range.`, `«${o.a}» محدوده نیست.`);
  if (!B) return err(`"${o.b}" is not a range.`, `«${o.b}» محدوده نیست.`);
  const ha = A.rect.r2 - A.rect.r1 + 1, wa = A.rect.c2 - A.rect.c1 + 1;
  const hb = B.rect.r2 - B.rect.r1 + 1, wbd = B.rect.c2 - B.rect.c1 + 1;
  if (ha * wa > 400_000 || hb * wbd > 400_000) return err('Ranges are too large (limit 400,000 cells each).', 'محدوده‌ها بزرگ‌اند (حداکثر ۴۰۰٬۰۰۰ سلول هرکدام).');
  if (A.si === B.si && !(A.rect.r2 < B.rect.r1 || B.rect.r2 < A.rect.r1 || A.rect.c2 < B.rect.c1 || B.rect.c2 < A.rect.c1) && o.a.trim() === o.b.trim()) return err('Choose two different ranges.', 'دو محدودهٔ متفاوت انتخاب کن.');
  const get = (rg: { si: number; rect: Rect }, r: number, c: number): V => wb.get(rg.si, rg.rect.r1 + r, rg.rect.c1 + c) as V;
  const diffs: Diff[] = [];
  let compared = 0, sameN = 0, truncated = false;
  const push = (d: Diff) => { if (diffs.length >= MAX_DIFFS) { truncated = true; return; } diffs.push(d); };
  const loc = (rg: { si: number; rect: Rect }, r: number, c: number): Loc => ({ si: rg.si, r: rg.rect.r1 + r, c: rg.rect.c1 + c });

  if (o.mode === 'position') {
    const H = Math.max(ha, hb), W = Math.max(wa, wbd);
    for (let r = 0; r < H; r++)
      for (let c = 0; c < W; c++) {
        const inA = r < ha && c < wa, inB = r < hb && c < wbd;
        const va = inA ? get(A, r, c) : null, vb = inB ? get(B, r, c) : null;
        if (inA && inB) {
          if (va === null && vb === null) continue;
          compared++;
          if (same(va, vb, o)) sameN++;
          else push({ kind: 'changed', a: loc(A, r, c), b: loc(B, r, c), va: show(va), vb: show(vb) });
        } else if (inA && va !== null && va !== '') { compared++; push({ kind: 'onlyA', a: loc(A, r, c), va: show(va) }); }
        else if (inB && vb !== null && vb !== '') { compared++; push({ kind: 'onlyB', b: loc(B, r, c), vb: show(vb) }); }
      }
    return { ok: true, diffs, compared, same: sameN, truncated, rectA: A, rectB: B };
  }

  // by key
  if (o.keyCol < 0 || o.keyCol >= wa || o.keyCol >= wbd) return err('The key column is outside the ranges.', 'ستون کلید بیرون از محدوده‌هاست.');
  const r0 = o.header ? 1 : 0;
  // column pairing: with a header, by header text; otherwise by position
  const colsA: number[] = [], colsB: number[] = [];
  if (o.header) {
    const hdrB = new Map<string, number>();
    for (let c = 0; c < wbd; c++) { const t = show(get(B, 0, c)).trim().toLowerCase(); if (t && !hdrB.has(t)) hdrB.set(t, c); }
    for (let c = 0; c < wa; c++) { const j = hdrB.get(show(get(A, 0, c)).trim().toLowerCase()); if (j !== undefined) { colsA.push(c); colsB.push(j); } }
    const kA = show(get(A, 0, o.keyCol)).trim().toLowerCase();
    const jB = hdrB.get(kA);
    if (jB === undefined) return err('The key column header was not found in the second range.', 'عنوان ستون کلید در محدودهٔ دوم پیدا نشد.');
    // key column of B is the one with the same header
    return keyCompare(o, A, B, ha, hb, r0, o.keyCol, jB, colsA, colsB, get, loc, push, () => ({ diffs, compared, sameN, truncated }), (n) => { compared += n.c; sameN += n.s; });
  }
  const n = Math.min(wa, wbd);
  for (let c = 0; c < n; c++) { colsA.push(c); colsB.push(c); }
  return keyCompare(o, A, B, ha, hb, r0, o.keyCol, o.keyCol, colsA, colsB, get, loc, push, () => ({ diffs, compared, sameN, truncated }), (n2) => { compared += n2.c; sameN += n2.s; });
}

function keyCompare(
  o: CompareSpec, A: { si: number; rect: Rect }, B: { si: number; rect: Rect }, ha: number, hb: number, r0: number, kA: number, kB: number,
  colsA: number[], colsB: number[], get: (rg: { si: number; rect: Rect }, r: number, c: number) => V, loc: (rg: { si: number; rect: Rect }, r: number, c: number) => Loc,
  push: (d: Diff) => void, state: () => { diffs: Diff[]; compared: number; sameN: number; truncated: boolean }, add: (n: { c: number; s: number }) => void,
): CompareRun {
  const norm = (v: V): string => { let t = show(v); if (o.trim) t = t.trim(); if (o.ignoreCase) t = t.toLowerCase(); return t; };
  const idx = new Map<string, number[]>();
  for (let r = r0; r < hb; r++) { const k = norm(get(B, r, kB)); if (k === '') continue; (idx.get(k) ?? idx.set(k, []).get(k)!).push(r); }
  const used = new Map<string, number>();
  const hdr = (rg: { si: number; rect: Rect }, c: number) => (o.header ? show(get(rg, 0, c)) : undefined);
  let c = 0, s = 0;
  const seenB = new Set<number>();
  for (let r = r0; r < ha; r++) {
    const key = norm(get(A, r, kA));
    if (key === '') continue;
    const list = idx.get(key);
    const nth = used.get(key) ?? 0;
    used.set(key, nth + 1);
    const rb = list?.[nth];
    if (rb === undefined) {
      c++;
      push({ kind: 'onlyA', a: loc(A, r, 0), va: show(get(A, r, kA)), key: show(get(A, r, kA)), row: true });
      continue;
    }
    seenB.add(rb);
    for (let i = 0; i < colsA.length; i++) {
      const va = get(A, r, colsA[i]), vb = get(B, rb, colsB[i]);
      if (colsA[i] === kA) continue;
      if (va === null && vb === null) continue;
      c++;
      if (same(va, vb, o)) s++;
      else push({ kind: 'changed', a: loc(A, r, colsA[i]), b: loc(B, rb, colsB[i]), va: show(va), vb: show(vb), key: show(get(A, r, kA)), col: hdr(A, colsA[i]) });
    }
  }
  for (let r = r0; r < hb; r++) {
    if (seenB.has(r)) continue;
    const k = get(B, r, kB);
    if (norm(k) === '') continue;
    c++;
    push({ kind: 'onlyB', b: loc(B, r, 0), vb: show(k), key: show(k), row: true });
  }
  add({ c, s });
  const st = state();
  return { ok: true, diffs: st.diffs, compared: st.compared, same: st.sameN, truncated: st.truncated, rectA: A, rectB: B };
}

// ------------------------------------------------------------------ outputs
export const CMP_COLORS = { changed: '#fde68a', onlyA: '#fecaca', onlyB: '#bbf7d0' } as const;

/** Colours the differing cells (changed → yellow on both sides, only in A → red, only in B → green). Whole rows for "only" rows in key mode. */
export function highlightDiffs(sheets: Sheet[], run: Extract<CompareRun, { ok: true }>): Sheet[] {
  const out = sheets.slice();
  const paint = (si: number, rc: Rect, color: string) => { out[si] = patchFmt(out[si], rc, { bg: color }); };
  for (const d of run.diffs) {
    if (d.kind === 'changed') { paint(d.a.si, { r1: d.a.r, c1: d.a.c, r2: d.a.r, c2: d.a.c }, CMP_COLORS.changed); paint(d.b.si, { r1: d.b.r, c1: d.b.c, r2: d.b.r, c2: d.b.c }, CMP_COLORS.changed); }
    else if (d.kind === 'onlyA') { const rg = run.rectA.rect; paint(d.a.si, d.row ? { r1: d.a.r, c1: rg.c1, r2: d.a.r, c2: rg.c2 } : { r1: d.a.r, c1: d.a.c, r2: d.a.r, c2: d.a.c }, CMP_COLORS.onlyA); }
    else { const rg = run.rectB.rect; paint(d.b.si, d.row ? { r1: d.b.r, c1: rg.c1, r2: d.b.r, c2: rg.c2 } : { r1: d.b.r, c1: d.b.c, r2: d.b.r, c2: d.b.c }, CMP_COLORS.onlyB); }
  }
  return out;
}

/** The difference list as a table of strings (header + rows) for a report sheet. */
export function reportMatrix(run: Extract<CompareRun, { ok: true }>, sheets: Sheet[], fa: boolean): string[][] {
  const L = (en: string, f: string) => (fa ? f : en);
  const cell = (l: Loc) => `${sheets[l.si]?.name ?? ''}!${colLetters(l.c)}${l.r + 1}`;
  const head = [L('Kind', 'نوع'), L('Key', 'کلید'), L('Column', 'ستون'), L('Cell A', 'سلول A'), L('Value A', 'مقدار A'), L('Cell B', 'سلول B'), L('Value B', 'مقدار B')];
  const kindName = { changed: L('Changed', 'تغییر‌کرده'), onlyA: L('Only in A', 'فقط در A'), onlyB: L('Only in B', 'فقط در B') };
  const rows = run.diffs.map((d) => [
    kindName[d.kind], 'key' in d && d.key ? d.key : '', 'col' in d && d.col ? d.col : '',
    d.kind !== 'onlyB' ? cell(d.a) : '', d.kind !== 'onlyB' ? d.va : '',
    d.kind !== 'onlyA' ? cell(d.b) : '', d.kind !== 'onlyA' ? d.vb : '',
  ]);
  return [head, ...rows];
}
function colLetters(c: number): string { let s = ''; for (let n = c; n >= 0; n = Math.floor(n / 26) - 1) s = String.fromCharCode(65 + (n % 26)) + s; return s; }
