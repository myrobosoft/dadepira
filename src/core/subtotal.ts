// Data ▸ Subtotal (like Excel): inserts a SUBTOTAL row after every run of equal values in one column,
// a grand total at the bottom and an outline group for each block of detail rows.
import { colName } from './a1';
import type { Rect } from './a1';
import { groupOp, patchFmt, restructure, setCells } from './sheet';
import type { Sheet } from './sheet';

export interface SubtotalFn { code: number; en: string; fa: string }
/** The functions of Excel's Subtotal dialog (code = first argument of SUBTOTAL). */
export const SUBTOTAL_FNS: SubtotalFn[] = [
  { code: 9, en: 'Sum', fa: 'جمع' },
  { code: 3, en: 'Count', fa: 'تعداد' },
  { code: 1, en: 'Average', fa: 'میانگین' },
  { code: 4, en: 'Max', fa: 'بیشینه' },
  { code: 5, en: 'Min', fa: 'کمینه' },
  { code: 6, en: 'Product', fa: 'ضرب' },
  { code: 2, en: 'Count numbers', fa: 'تعداد اعداد' },
  { code: 7, en: 'StdDev', fa: 'انحراف معیار' },
  { code: 8, en: 'StdDevp', fa: 'انحراف معیار جامعه' },
  { code: 10, en: 'Var', fa: 'واریانس' },
  { code: 11, en: 'Varp', fa: 'واریانس جامعه' },
];

export interface SubtotalOpts {
  /** absolute column that is grouped by */
  by: number;
  /** SUBTOTAL function code */
  fn: number;
  /** absolute columns that receive a subtotal */
  cols: number[];
  /** replace existing subtotals first */
  replace: boolean;
  /** add the grand total row */
  grand: boolean;
  /** has a header row */
  header: boolean;
  /** text shown for a group: "<value> Total" */
  label: (value: string, fn: SubtotalFn) => string;
  grandLabel: (fn: SubtotalFn) => string;
}

const isSubRow = (sh: Sheet, r: number, rect: Rect): boolean => {
  const row = sh.data[r];
  if (!row) return false;
  for (let c = rect.c1; c <= rect.c2; c++) if (/^=\s*SUBTOTAL\s*\(/i.test(row[c] ?? '')) return true;
  return false;
};

/** Deletes all rows of the rect that hold SUBTOTAL formulas and the outline groups inside it. */
export function removeSubtotals(all: Sheet[], id: string, rect: Rect): { all: Sheet[]; rect: Rect } {
  const sh = all.find((s) => s.id === id)!;
  const rows: number[] = [];
  for (let r = rect.r1; r <= rect.r2; r++) if (isSubRow(sh, r, rect)) rows.push(r);
  let out = all;
  for (let i = rows.length - 1; i >= 0; i--) out = restructure(out, id, 'row', rows[i], -1);
  out = out.map((s) => {
    if (s.id !== id || !s.groups) return s;
    const rest = s.groups.filter((g) => !(g.axis === 'row' && g.rect.r1 >= rect.r1 && g.rect.r2 <= rect.r2 - rows.length));
    return { ...s, groups: rest.length ? rest : undefined };
  });
  return { all: out, rect: { ...rect, r2: rect.r2 - rows.length } };
}

/** Number of subtotal rows currently inside the rect (to enable "Remove all"). */
export function hasSubtotals(sh: Sheet, rect: Rect): boolean {
  for (let r = rect.r1; r <= rect.r2; r++) if (isSubRow(sh, r, rect)) return true;
  return false;
}

/**
 * Applies subtotals to `rect` (the data incl. its header). `text(r, c)` gives the displayed text of a cell of the
 * ORIGINAL sheet (values are grouped by what the user sees). Returns the new sheets and the new extent of the data.
 */
export function applySubtotal(all: Sheet[], id: string, rect: Rect, text: (r: number, c: number) => string, o: SubtotalOpts): { all: Sheet[]; rect: Rect } {
  const fn = SUBTOTAL_FNS.find((f) => f.code === o.fn) ?? SUBTOTAL_FNS[0];
  let cur = rect;
  let sheets = all;
  let txt = text;
  if (o.replace) {
    const before = all.find((s) => s.id === id)!;
    if (hasSubtotals(before, rect)) {
      const rm = removeSubtotals(all, id, rect);
      // rows shift after the deleted ones: map the text lookup back to the original rows
      const gone: number[] = [];
      for (let r = rect.r1; r <= rect.r2; r++) if (isSubRow(before, r, rect)) gone.push(r);
      const orig = (r: number) => { let x = r; for (const g of gone) if (g <= x) x++; return x; };
      txt = (r, c) => text(orig(r), c);
      sheets = rm.all;
      cur = rm.rect;
    }
  }
  const first = cur.r1 + (o.header ? 1 : 0);
  const last = cur.r2;
  if (last < first || !o.cols.length) return { all: sheets, rect: cur };
  // runs of equal values
  const runs: { s: number; e: number; v: string }[] = [];
  for (let r = first; r <= last; r++) {
    const v = txt(r, o.by);
    const t = runs[runs.length - 1];
    if (t && t.v === v) t.e = r; else runs.push({ s: r, e: r, v });
  }
  const cols = [...o.cols].sort((a, b) => a - b);
  const lo = cur.c1;
  const hi = cur.c2;
  const put = (at: number, label: string, s: number, e: number) => {
    sheets = sheets.map((sh) => {
      if (sh.id !== id) return sh;
      const edits = [{ r: at, c: o.by, raw: label }, ...cols.map((c) => ({ r: at, c, raw: `=SUBTOTAL(${fn.code},${colName(c)}${s + 1}:${colName(c)}${e + 1})` }))];
      return patchFmt(setCells(sh, edits), { r1: at, r2: at, c1: lo, c2: hi }, { b: true });
    });
  };
  let added = 0;
  if (o.grand) {
    sheets = restructure(sheets, id, 'row', last + 1, 1);
    put(last + 1, o.grandLabel(fn), first, last);
    added++;
  }
  for (let i = runs.length - 1; i >= 0; i--) {
    const g = runs[i];
    sheets = restructure(sheets, id, 'row', g.e + 1, 1);
    put(g.e + 1, o.label(g.v, fn), g.s, g.e);
    added++;
    sheets = sheets.map((sh) => (sh.id === id && g.e > g.s - 1 ? groupOp(sh, 'group', 'row', g.s, g.e) : sh));
  }
  return { all: sheets, rect: { ...cur, r2: cur.r2 + added } };
}
