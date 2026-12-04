// Trace precedents / dependents: which cells does a formula read, and which formulas read a cell.
import { parseCellRef } from './a1';
import type { Rect } from './a1';
import type { Sheet } from './sheet';

export interface RefHit { sheet: string | null; rect: Rect }

const RE = /(?:('(?:[^']|'')+'|[A-Za-z_؀-ۿ][\w.؀-ۿ]*)!)?(\$?[A-Za-z]{1,3}\$?\d+)(?::(\$?[A-Za-z]{1,3}\$?\d+))?(?![\w(])/g;

/** Every A1 reference / range written in a formula (string literals are ignored). */
export function formulaRefs(raw: string): RefHit[] {
  if (raw[0] !== '=') return [];
  const src = raw.replace(/"(?:[^"]|"")*"/g, '""');
  const out: RefHit[] = [];
  for (const m of src.matchAll(RE)) {
    if (m.index! > 0 && /[\w.]/.test(src[m.index! - 1]) && !m[1]) continue;
    const a = parseCellRef(m[2]);
    const b = m[3] ? parseCellRef(m[3]) : a;
    if (!a || !b) continue;
    const sheet = m[1] ? (m[1][0] === "'" ? m[1].slice(1, -1).replace(/''/g, "'") : m[1]) : null;
    out.push({ sheet, rect: { r1: Math.min(a.r, b.r), c1: Math.min(a.c, b.c), r2: Math.max(a.r, b.r), c2: Math.max(a.c, b.c) } });
  }
  return out;
}

const here = (h: RefHit, sh: Sheet) => h.sheet === null || h.sheet.toLowerCase() === sh.name.toLowerCase();

/** Rects (on this sheet) that the formula in (r, c) reads. */
export function precedents(sh: Sheet, r: number, c: number): Rect[] {
  return formulaRefs(sh.data[r]?.[c] ?? '').filter((h) => here(h, sh)).map((h) => h.rect);
}

/** Cells of this sheet whose formulas read (r, c) directly. */
export function dependents(sh: Sheet, r: number, c: number, cap = 200): Rect[] {
  const out: Rect[] = [];
  for (let rr = 0; rr < sh.data.length && out.length < cap; rr++) {
    const row = sh.data[rr];
    for (let cc = 0; cc < row.length; cc++) {
      if (row[cc][0] !== '=') continue;
      if (formulaRefs(row[cc]).some((h) => here(h, sh) && r >= h.rect.r1 && r <= h.rect.r2 && c >= h.rect.c1 && c <= h.rect.c2)) out.push({ r1: rr, c1: cc, r2: rr, c2: cc });
    }
  }
  return out;
}
