// Cell change history for Sheets: who/when/what, kept inside the sheet so it travels with the project.
// Pure functions (no DOM / store). Only raw cell text is logged; formula recalculation is not a change.
import type { Sheet } from './sheet';

export interface SheetChange {
  /** time, ms since epoch */
  t: number;
  r: number;
  c: number;
  /** raw text before / after ('' = empty) */
  a: string;
  b: string;
  /** several edits recorded as one summary entry instead of cell by cell */
  bulk?: number;
  /** why (set for summary entries): 'structure' = rows/columns inserted or deleted */
  why?: 'many' | 'structure';
}

export const HISTORY_MAX = 3000;
export const HISTORY_CELLS_MAX = 400;
const CLIP = 500;
const clip = (s: string) => (s.length > CLIP ? s.slice(0, CLIP) : s);

/** Cells whose raw text differs between two versions of a sheet, or null when the layout changed. */
export function diffCells(a: Sheet, b: Sheet, limit = HISTORY_CELLS_MAX): { r: number; c: number; a: string; b: string }[] | 'many' | 'structure' | null {
  if (a.data === b.data) return null;
  if (a.rows !== b.rows || a.cols !== b.cols) return 'structure';
  const out: { r: number; c: number; a: string; b: string }[] = [];
  const n = Math.max(a.data.length, b.data.length);
  for (let r = 0; r < n; r++) {
    const x = a.data[r];
    const y = b.data[r];
    if (x === y) continue;
    const w = Math.max(x?.length ?? 0, y?.length ?? 0);
    for (let c = 0; c < w; c++) {
      const p = x?.[c] ?? '';
      const q = y?.[c] ?? '';
      if (p !== q) {
        if (out.length >= limit) return 'many';
        out.push({ r, c, a: p, b: q });
      }
    }
  }
  return out.length ? out : null;
}

/** `after` with the changes since `before` appended to its history (same object when nothing changed in the cells). */
export function recordChanges(before: Sheet, after: Sheet, now: number = Date.now()): Sheet {
  if (after.history !== before.history) return after; // the operation already logged itself (e.g. insert / delete rows)
  const d = diffCells(before, after);
  if (d === null) return after.history === before.history ? after : { ...after, history: before.history };
  const log = before.history ?? [];
  let add: SheetChange[];
  if (d === 'many' || d === 'structure') add = [{ t: now, r: 0, c: 0, a: '', b: '', bulk: 0, why: d }];
  else add = d.map((x) => ({ t: now, r: x.r, c: x.c, a: clip(x.a), b: clip(x.b) }));
  let next = log.concat(add);
  if (next.length > HISTORY_MAX) next = next.slice(next.length - HISTORY_MAX);
  return { ...after, history: next };
}

/** Entries of one cell, newest first. */
export function cellHistory(sh: Sheet, r: number, c: number): SheetChange[] {
  return (sh.history ?? []).filter((x) => !x.why && x.r === r && x.c === c).reverse();
}

/** Entries inside a rectangle (or all), newest first. */
export function recentChanges(sh: Sheet, limit = 200, rect?: { r1: number; c1: number; r2: number; c2: number }): SheetChange[] {
  const out: SheetChange[] = [];
  const h = sh.history ?? [];
  for (let i = h.length - 1; i >= 0 && out.length < limit; i--) {
    const x = h[i];
    if (rect && !x.why && (x.r < rect.r1 || x.r > rect.r2 || x.c < rect.c1 || x.c > rect.c2)) continue;
    out.push(x);
  }
  return out;
}

/**
 * Raw value a cell had at a moment: the `a` of the first later edit, else its current value.
 * Edits recorded after a structural change (rows moved) are unreliable for older times; the caller can check `structureSince`.
 */
export function valueAt(sh: Sheet, r: number, c: number, t: number): string {
  for (const x of sh.history ?? []) {
    if (!x.why && x.r === r && x.c === c && x.t > t) return x.a;
  }
  return sh.data[r]?.[c] ?? '';
}

/** True when rows/columns were inserted or deleted after time t (older cell addresses no longer match). */
export function structureSince(sh: Sheet, t: number): boolean {
  return (sh.history ?? []).some((x) => x.why === 'structure' && x.t > t);
}

/** Edits that put every cell back to its value at time t (only cells that differ now). */
export function restoreEdits(sh: Sheet, t: number, rect?: { r1: number; c1: number; r2: number; c2: number }): { r: number; c: number; raw: string }[] {
  const seen = new Set<string>();
  const edits: { r: number; c: number; raw: string }[] = [];
  for (const x of sh.history ?? []) {
    if (x.why || x.t <= t) continue;
    if (rect && (x.r < rect.r1 || x.r > rect.r2 || x.c < rect.c1 || x.c > rect.c2)) continue;
    const k = `${x.r},${x.c}`;
    if (seen.has(k)) continue;
    seen.add(k);
    const v = valueAt(sh, x.r, x.c, t);
    if (v !== (sh.data[x.r]?.[x.c] ?? '')) edits.push({ r: x.r, c: x.c, raw: v });
  }
  return edits;
}

/** History with a "rows / columns moved" marker appended (used by insert / delete). */
export function structureMark(h: SheetChange[] | undefined, now: number = Date.now()): SheetChange[] {
  const next = (h ?? []).concat([{ t: now, r: 0, c: 0, a: '', b: '', bulk: 0, why: 'structure' }]);
  return next.length > HISTORY_MAX ? next.slice(next.length - HISTORY_MAX) : next;
}
