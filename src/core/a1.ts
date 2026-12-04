// A1-style cell addressing shared by the formula engine and the sheet UI.

export interface Rect {
  r1: number;
  c1: number;
  r2: number;
  c2: number;
}

export interface CellRef {
  r: number;
  c: number;
  absR: boolean;
  absC: boolean;
}

export const MAX_ROWS = 100_000;
export const MAX_COLS = 702; // A..ZZ

/** 0 -> A, 25 -> Z, 26 -> AA */
export function colName(c: number): string {
  let s = '';
  let n = c + 1;
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/** A -> 0, AA -> 26. Returns -1 when the text is not a column name. */
export function colIndex(s: string): number {
  if (!/^[A-Za-z]{1,3}$/.test(s)) return -1;
  let n = 0;
  for (const ch of s.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

export function cellName(r: number, c: number, absR = false, absC = false): string {
  return `${absC ? '$' : ''}${colName(c)}${absR ? '$' : ''}${r + 1}`;
}

const CELL_RE = /^(\$?)([A-Za-z]{1,3})(\$?)(\d{1,7})$/;

export function parseCellRef(s: string): CellRef | null {
  const m = CELL_RE.exec(s.trim());
  if (!m) return null;
  const c = colIndex(m[2]);
  const r = parseInt(m[4], 10) - 1;
  if (c < 0 || r < 0) return null;
  return { r, c, absR: m[3] === '$', absC: m[1] === '$' };
}

export function normRect(a: { r: number; c: number }, b: { r: number; c: number }): Rect {
  return { r1: Math.min(a.r, b.r), c1: Math.min(a.c, b.c), r2: Math.max(a.r, b.r), c2: Math.max(a.c, b.c) };
}

export function rectName(rc: Rect): string {
  const a = cellName(rc.r1, rc.c1);
  return rc.r1 === rc.r2 && rc.c1 === rc.c2 ? a : `${a}:${cellName(rc.r2, rc.c2)}`;
}

/** Parses "B3" or "B3:D9" (also "B:B" / "3:5"). Whole rows/columns need the sheet size. */
export function parseRangeText(s: string, maxR = MAX_ROWS, maxC = MAX_COLS): Rect | null {
  const t = s.trim().toUpperCase().replace(/\$/g, '');
  const one = parseCellRef(t);
  if (one) return { r1: one.r, c1: one.c, r2: one.r, c2: one.c };
  const parts = t.split(':');
  if (parts.length !== 2) return null;
  const a = parseCellRef(parts[0]);
  const b = parseCellRef(parts[1]);
  if (a && b) return normRect(a, b);
  const ca = colIndex(parts[0]);
  const cb = colIndex(parts[1]);
  if (ca >= 0 && cb >= 0) return { r1: 0, c1: Math.min(ca, cb), r2: maxR - 1, c2: Math.max(ca, cb) };
  if (/^\d+$/.test(parts[0]) && /^\d+$/.test(parts[1])) {
    const ra = parseInt(parts[0], 10) - 1;
    const rb = parseInt(parts[1], 10) - 1;
    if (ra >= 0 && rb >= 0) return { r1: Math.min(ra, rb), c1: 0, r2: Math.max(ra, rb), c2: maxC - 1 };
  }
  return null;
}

export const rectsEqual = (a: Rect, b: Rect) => a.r1 === b.r1 && a.c1 === b.c1 && a.r2 === b.r2 && a.c2 === b.c2;
export const rectContains = (rc: Rect, r: number, c: number) => r >= rc.r1 && r <= rc.r2 && c >= rc.c1 && c <= rc.c2;

/** A spreadsheet error value such as #DIV/0!. It propagates through formulas like Excel's. */
export class XlError {
  constructor(public code: string) {}
  toString(): string {
    return this.code;
  }
}
export const isErr = (v: unknown): v is XlError => v instanceof XlError;

/**
 * F4 in the formula editor: cycles the reference that touches the caret through A1 -> $A$1 -> A$1 -> $A1 -> A1.
 * Returns the new text and caret, or null when the caret is not on a reference.
 */
export function cycleRef(text: string, caret: number): { text: string; caret: number } | null {
  if (!text.startsWith('=')) return null;
  const re = /(\$?)([A-Za-z]{1,3})(\$?)(\d{1,6})(?![A-Za-z0-9_(])/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const start = m.index;
    const end = start + m[0].length;
    const prev = start > 0 ? text[start - 1] : '';
    if (/[A-Za-z0-9_.!"]/.test(prev) && prev !== '!') continue;
    if (caret < start || caret > end) continue;
    const absC = m[1] === '$';
    const absR = m[3] === '$';
    const next = !absC && !absR ? [true, true] : absC && absR ? [false, true] : !absC && absR ? [true, false] : [false, false];
    const ref = `${next[0] ? '$' : ''}${m[2].toUpperCase()}${next[1] ? '$' : ''}${m[4]}`;
    return { text: text.slice(0, start) + ref + text.slice(end), caret: start + ref.length };
  }
  return null;
}
