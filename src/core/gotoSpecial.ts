// Go To Special: finds all cells of a kind inside a range (Excel's F5 ▸ Special).
import { isErr } from './a1';
import type { Workbook } from './sheet';

export type SpecialKind = 'blanks' | 'constants' | 'formulas' | 'errors' | 'numbers' | 'text' | 'notes' | 'lastCell';
export interface Pt { r: number; c: number }
export interface SpecRect { r1: number; c1: number; r2: number; c2: number }

/** Cells of `kind` within `rc`. Blank search is limited to the used area. */
export function findSpecial(wb: Workbook, si: number, kind: SpecialKind, rc: SpecRect, cap = 20000): Pt[] {
  const sh = wb.sheets[si];
  const out: Pt[] = [];
  let maxC = 0;
  for (const row of sh.data) maxC = Math.max(maxC, row.length);
  const lastR = Math.min(rc.r2, sh.data.length - 1);
  const lastC = Math.min(rc.c2, maxC - 1);
  if (kind === 'lastCell') {
    let lr = -1, lc = -1;
    sh.data.forEach((row, r) => row.forEach((v, c) => { if (v !== '') { lr = Math.max(lr, r); lc = Math.max(lc, c); } }));
    return lr < 0 ? [] : [{ r: lr, c: lc }];
  }
  for (let r = rc.r1; r <= lastR && out.length < cap; r++) {
    for (let c = rc.c1; c <= lastC && out.length < cap; c++) {
      const raw = sh.data[r]?.[c] ?? '';
      const f = raw.length > 1 && raw[0] === '=';
      let hit = false;
      switch (kind) {
        case 'blanks': hit = raw === ''; break;
        case 'constants': hit = raw !== '' && !f; break;
        case 'formulas': hit = f; break;
        case 'errors': hit = f && isErr(wb.get(si, r, c)); break;
        case 'numbers': { if (raw === '') break; const v = wb.get(si, r, c); hit = typeof v === 'number'; break; }
        case 'text': { if (raw === '') break; const v = wb.get(si, r, c); hit = typeof v === 'string' && !isErr(v); break; }
        case 'notes': hit = !!sh.notes?.[`${r},${c}`]; break;
      }
      if (hit) out.push({ r, c });
    }
  }
  if (kind === 'notes') {
    out.length = 0;
    for (const k of Object.keys(sh.notes ?? {})) {
      const [r, c] = k.split(',').map(Number);
      if (r >= rc.r1 && r <= rc.r2 && c >= rc.c1 && c <= rc.c2 && sh.notes![k]) out.push({ r, c });
    }
  }
  return out;
}

/** Compact outline rectangles: horizontal runs in a row become one rect. */
export function pointsToRects(pts: Pt[]): SpecRect[] {
  const sorted = [...pts].sort((a, b) => a.r - b.r || a.c - b.c);
  const out: SpecRect[] = [];
  for (const p of sorted) {
    const last = out[out.length - 1];
    if (last && last.r1 === p.r && last.r2 === p.r && last.c2 + 1 === p.c) last.c2 = p.c;
    else out.push({ r1: p.r, c1: p.c, r2: p.r, c2: p.c });
  }
  return out;
}
