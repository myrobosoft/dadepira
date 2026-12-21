// Spreadsheet model: sheets, calculation (Workbook), editing operations, CSV / table conversion.
import { structureMark } from './sheetHistory';
import type { SheetChange } from './sheetHistory';
import { MAX_COLS, MAX_ROWS, XlError, isErr, parseRangeText } from './a1';
import type { Rect } from './a1';
import { expandStructured, tableMap } from './tables';
import type { SheetTable } from './tables';
import { adjustFormula, moveRefsInFormula, compareVals, makeCriterion, evalFormula, evalFormulaArr, renameSheetInFormula, shiftFormula } from './formula';
import type { Access, Val } from './formula';
import { SPILL_FNS } from './formulaExtra';
import { editText, formatValue, parseStoredNumber, parseTyped, formatDate } from './numfmt';
import type { FmtSpec } from './numfmt';
import { shiftRectList } from './sheetRules';
import type { CfRule, DvRule } from './sheetRules';
import type { SheetChart } from './sheetCharts';
import { tableFromResult } from './importers';
import { udfNames } from './udf';
import type { Cell, Table } from './types';

// -------------------------------------------------------------------- model

export interface SheetFmt extends FmtSpec {
  b?: boolean;
  i?: boolean;
  u?: boolean;
  al?: 'l' | 'c' | 'r';
  bg?: string;
  fg?: string;
  /** all four borders */
  bd?: boolean;
  wrap?: boolean;
  /** false = the cell stays editable while the sheet is protected (default: locked) */
  lock?: boolean;
  /** font size in px (default 13) */
  fs?: number;
  /** strikethrough */
  s?: boolean;
  /** vertical alignment: top / middle / bottom */
  va?: 't' | 'm' | 'b';
  /** indent level (steps of about one character) */
  ind?: number;
  /** font family */
  ff?: string;
  /** border sides that are drawn: any of "t" "r" "b" "l" ("bd" is the older all-sides flag) */
  bds?: string;
  /** border thickness in px (default 1) */
  bdw?: number;
  /** border colour (default grey) */
  bdc?: string;
}

/** Sides of a cell's border ("tblr" subset). */
export const borderSides = (f?: SheetFmt): string => (f ? (f.bds ?? (f.bd ? 'tblr' : '')) : '');

export type BorderMode = 'all' | 'none' | 'outside' | 'inside' | 'top' | 'bottom' | 'left' | 'right';

/** Excel's Borders menu: draw / remove borders on the edges of a range. */
export function setBorders(sh: Sheet, rc: Rect, mode: BorderMode, w = 1, color?: string): Sheet {
  const fmt = { ...sh.fmt };
  const used = usedBounds(sh);
  const r2 = rc.r2 >= sh.rows - 1 ? Math.min(rc.r2, Math.max(used.rows, 100) - 1) : rc.r2;
  const c2 = rc.c2 >= sh.cols - 1 ? Math.min(rc.c2, Math.max(used.cols, 26) - 1) : rc.c2;
  if ((r2 - rc.r1 + 1) * (c2 - rc.c1 + 1) > 100_000) return sh;
  for (let r = rc.r1; r <= r2; r++)
    for (let c = rc.c1; c <= c2; c++) {
      const top = r === rc.r1;
      const bot = r === r2;
      const lef = c === rc.c1;
      const rig = c === c2;
      let add = '';
      if (mode === 'all') add = 'tblr';
      else if (mode === 'outside') add = (top ? 't' : '') + (bot ? 'b' : '') + (lef ? 'l' : '') + (rig ? 'r' : '');
      else if (mode === 'inside') add = (!top ? 't' : '') + (!bot ? 'b' : '') + (!lef ? 'l' : '') + (!rig ? 'r' : '');
      else if (mode === 'top') add = top ? 't' : '';
      else if (mode === 'bottom') add = bot ? 'b' : '';
      else if (mode === 'left') add = lef ? 'l' : '';
      else if (mode === 'right') add = rig ? 'r' : '';
      const k = fmtKey(r, c);
      const cur = fmt[k];
      const have = borderSides(cur);
      const next: SheetFmt = { ...(cur ?? {}) };
      delete next.bd;
      let sides = have;
      if (mode === 'none') sides = '';
      else for (const ch of add) if (!sides.includes(ch)) sides += ch;
      if (sides) {
        next.bds = sides;
        if (w > 1) next.bdw = w; else delete next.bdw;
        if (color) next.bdc = color; else delete next.bdc;
      } else { delete next.bds; delete next.bdw; delete next.bdc; }
      if (Object.keys(next).length) fmt[k] = next;
      else delete fmt[k];
    }
  return { ...sh, fmt };
}

export interface SheetFilter {
  /** header row that carries the drop-downs */
  row: number;
  c1: number;
  c2: number;
  /** column -> values that are hidden (display text) */
  hidden: Record<number, string[]>;
  /** column -> cell the column is filtered by ("Sheet2!A1" or "A1"); the cell's content is a COUNTIF-style criterion (text, 5, ">5", "A*"); an empty cell shows everything */
  linked?: Record<number, string>;
  /** column -> show only the rows whose cell has this fill (`bg`) or font colour (`fg`); "" = cells without a colour */
  colors?: Record<number, { by: 'bg' | 'fg'; color: string }>;
}

/** a saved view of a sheet (View ▸ Custom views): which rows and columns are hidden, the filter, the freeze panes and the display switches */
export interface SheetView {
  id: string;
  name: string;
  hiddenRows: number[];
  hiddenCols: number[];
  filter?: SheetFilter;
  freeze: { rows: number; cols: number };
  showGrid: boolean;
  showFormulas: boolean;
}

export interface Sheet {
  id: string;
  name: string;
  /** raw cell text; formulas start with "=", a leading apostrophe forces text */
  data: string[][];
  fmt: Record<string, SheetFmt>;
  colW: Record<number, number>;
  rowH: Record<number, number>;
  hiddenRows: number[];
  hiddenCols: number[];
  rows: number;
  cols: number;
  freeze: { rows: number; cols: number };
  rtl: boolean;
  showGrid: boolean;
  showFormulas: boolean;
  faDigits: boolean;
  filter?: SheetFilter;
  /** saved custom views */
  views?: SheetView[];
  /** name of the table this sheet was opened from */
  source?: string;
  /** cell change log (see sheetHistory.ts) */
  history?: SheetChange[];
  /** conditional formatting rules */
  cf?: CfRule[];
  /** data validation rules */
  dv?: DvRule[];
  /** charts floating over the grid */
  charts?: SheetChart[];
  /** merged cell blocks (top-left cell holds the content) */
  merges?: Rect[];
  /** Excel-style tables */
  tables?: SheetTable[];
  /** print / page setup */
  page?: PageSetup;
  /** outline groups of rows / columns (the detail rows or columns; the summary line is the next one) */
  groups?: { axis: 'row' | 'col'; rect: Rect }[];
  /** colour of the sheet tab (#rrggbb) */
  tabColor?: string;
  /** the sheet is hidden from the tab bar (formulas still work) */
  hiddenSheet?: boolean;
  /** slicers driving the filter */
  slicers?: { id: string; col: number; title: string; x: number; y: number }[];
  /** saved settings of Data ▸ Compare sheets (kept in the project file; the whole list lives on one sheet) */
  compareSetups?: CompareSetup[];
  /** Scenario Manager scenarios */
  /** the last Solver model entered for this sheet (cell references as typed) */
  /** last settings of Compare ranges (core/rangeCompare.ts) */
  rangeCmp?: import('./rangeCompare').CompareSpec;
  solver?: import('./solverSheet').SolverSpec;
  scenarios?: { name: string; cells: { r: number; c: number; v: string }[] }[];
  /** sheet protection is on: locked cells and the layout cannot be changed */
  protect?: boolean;
  /** hash of the protection password (see sheetLock.ts); a deterrent only */
  protectPass?: string;
  /** write-once ranges: while protected, an empty cell here can be filled once and is then locked */
  writeOnce?: { r1: number; c1: number; r2: number; c2: number }[];
  /** cell notes, keyed "r,c" */
  notes?: Record<string, string>;
  /** defined names (workbook-wide); the value is a formula text like "=Sheet1!$A$1:$B$9" */
  names?: Record<string, string>;
}

export const NAME_RE = /^[\p{L}_][\p{L}\p{N}_.]*$/u;
export const isValidName = (n: string) => NAME_RE.test(n) && !/^[A-Za-z]{1,3}\d+$/.test(n) && !/^[RrCc]$/.test(n) && n.length <= 60;

export const DEFAULT_COL_W = 96;

export interface PageSetup {
  orient?: 'landscape';
  paper?: 'A3' | 'A5' | 'Letter' | 'Legal';
  margin?: 'narrow' | 'wide';
  /** zoom in percent (10-400); "fit" shrinks the sheet so that all columns fit one page wide */
  scale?: number;
  fit?: boolean;
  /** fit to N pages wide / tall (0 or missing = automatic); used instead of `scale`. `fit` alone means 1 wide, automatic tall. */
  fitW?: number;
  fitH?: number;
  /** print only this range */
  area?: Rect;
  /** repeat the first N rows on every page */
  titleRows?: number;
  /** rows repeated at the top of every printed page (Excel "Rows to repeat at top") */
  repRows?: { r1: number; r2: number };
  /** columns repeated at the left of every printed page */
  repCols?: { c1: number; c2: number };
  header?: string;
  footer?: string;
  center?: boolean;
  /** print row numbers and column letters */
  headings?: boolean;
  /** print the cell grid (default: follows the sheet's grid setting) */
  grid?: boolean;
  /** manual page breaks: a new page starts at these rows */
  breaks?: number[];
}
/** Rows to repeat on every printed page (new `repRows`, or the legacy "first N rows"). */
export const repRowsOf = (pg: PageSetup | undefined): { r1: number; r2: number } | null => (pg?.repRows ? pg.repRows : pg?.titleRows ? { r1: 0, r2: pg.titleRows - 1 } : null);

/** The effective "fit to pages" setting of a page setup: pages wide / tall (0 = automatic), or null for plain scaling. */
export function fitOf(pg: PageSetup | undefined): { w: number; h: number } | null {
  if (!pg) return null;
  if (pg.fitW || pg.fitH) return { w: pg.fitW ?? 0, h: pg.fitH ?? 0 };
  return pg.fit ? { w: 1, h: 0 } : null;
}
export const DEFAULT_ROW_H = 26;

export function newSheet(id: string, name: string, rtl = false): Sheet {
  return { id, name, data: [], fmt: {}, colW: {}, rowH: {}, hiddenRows: [], hiddenCols: [], rows: 100, cols: 26, freeze: { rows: 0, cols: 0 }, rtl, showGrid: true, showFormulas: false, faDigits: false };
}

/** A named “Compare sheets” setup (no sheet names: the user picks the new month's sheets each time). `offCols` = columns left unchecked, so a new column next month is checked by default. */
export interface CompareSetup { name: string; mode: 'cell' | 'key'; keyCols: string[]; offCols: string[]; header: boolean; ignoreCase: boolean; summary: boolean; highlight: boolean }

export const fmtKey = (r: number, c: number) => `${r},${c}`;

export function getRaw(sh: Sheet, r: number, c: number): string {
  return sh.data[r]?.[c] ?? '';
}

/** What the editor and the formula bar show for a cell: like the raw text, but dates and times in a typeable form. */
export function getEditRaw(sh: Sheet, r: number, c: number): string {
  return editText(getRaw(sh, r, c), sh.fmt[fmtKey(r, c)]);
}

export function usedBounds(sh: Sheet): { rows: number; cols: number } {
  let cols = 0;
  let rows = 0;
  for (let r = 0; r < sh.data.length; r++) {
    const row = sh.data[r];
    for (let c = row.length - 1; c >= 0; c--) {
      if (row[c] !== '') {
        rows = r + 1;
        if (c + 1 > cols) cols = c + 1;
        break;
      }
    }
  }
  return { rows, cols };
}

/** Grows the visible extent so that the cell exists. */
export function ensureExtent(sh: Sheet, r: number, c: number): Sheet {
  const rows = Math.max(sh.rows, Math.min(MAX_ROWS, r + 1));
  const cols = Math.max(sh.cols, Math.min(MAX_COLS, c + 1));
  return rows === sh.rows && cols === sh.cols ? sh : { ...sh, rows, cols };
}

interface Editor {
  row(r: number): string[];
  done(): string[][];
}
function editor(src: string[][]): Editor {
  const data = src.slice();
  const cloned = new Set<number>();
  return {
    row(r) {
      while (data.length <= r) {
        cloned.add(data.length);
        data.push([]);
      }
      if (!cloned.has(r)) {
        data[r] = data[r].slice();
        cloned.add(r);
      }
      return data[r];
    },
    done: () => data,
  };
}

function put(row: string[], c: number, v: string) {
  while (row.length < c) row.push('');
  row[c] = v;
}

export interface CellEdit {
  r: number;
  c: number;
  raw: string;
}

export function setCells(sh: Sheet, edits: CellEdit[]): Sheet {
  if (!edits.length) return sh;
  const ed = editor(sh.data);
  let maxR = 0;
  let maxC = 0;
  for (const e of edits) {
    if (e.r >= MAX_ROWS || e.c >= MAX_COLS) continue;
    if (e.raw === '' && (sh.data[e.r]?.[e.c] ?? '') === '') continue;
    put(ed.row(e.r), e.c, e.raw);
    maxR = Math.max(maxR, e.r);
    maxC = Math.max(maxC, e.c);
  }
  return ensureExtent({ ...sh, data: ed.done() }, maxR, maxC);
}

/** Applies a format patch to every cell of the rect. `undefined` values remove the property. */
export function patchFmt(sh: Sheet, rc: Rect, patch: Partial<SheetFmt>, maxCells = 300_000): Sheet {
  const fmt = { ...sh.fmt };
  const used = usedBounds(sh);
  // whole-column / whole-row selections only touch the used area (plus the first screen)
  const r2 = rc.r2 >= sh.rows - 1 ? Math.min(rc.r2, Math.max(used.rows, 100) - 1) : rc.r2;
  const c2 = rc.c2 >= sh.cols - 1 ? Math.min(rc.c2, Math.max(used.cols, 26) - 1) : rc.c2;
  if ((r2 - rc.r1 + 1) * (c2 - rc.c1 + 1) > maxCells) return sh;
  for (let r = rc.r1; r <= r2; r++)
    for (let c = rc.c1; c <= c2; c++) {
      const k = fmtKey(r, c);
      const next: Record<string, unknown> = { ...(fmt[k] ?? {}) };
      for (const [p, v] of Object.entries(patch)) {
        if (v === undefined || v === '' || (v === false && p !== 'lock')) delete next[p];
        else next[p] = v;
      }
      if (Object.keys(next).length) fmt[k] = next as SheetFmt;
      else delete fmt[k];
    }
  return { ...sh, fmt };
}

export function clearRange(sh: Sheet, rc: Rect, what: 'all' | 'contents' | 'formats' = 'contents'): Sheet {
  let out = sh;
  if (what !== 'formats') {
    const r2 = Math.min(rc.r2, sh.data.length - 1);
    if (rc.r1 <= r2) {
      const ed = editor(sh.data);
      for (let r = rc.r1; r <= r2; r++) {
        const row = sh.data[r];
        if (!row) continue;
        const c2 = Math.min(rc.c2, row.length - 1);
        let any = false;
        for (let c = rc.c1; c <= c2; c++) if (row[c] !== '') any = true;
        if (!any) continue;
        const rr = ed.row(r);
        for (let c = rc.c1; c <= c2; c++) rr[c] = '';
      }
      out = { ...out, data: ed.done() };
    }
  }
  if (what !== 'contents') {
    const fmt = { ...out.fmt };
    for (const k of Object.keys(fmt)) {
      const [r, c] = k.split(',').map(Number);
      if (r >= rc.r1 && r <= rc.r2 && c >= rc.c1 && c <= rc.c2) delete fmt[k];
    }
    out = { ...out, fmt };
    if (out.merges?.some((m) => rectsTouch(m, rc))) out = unmergeCells(out, rc);
  }
  if (what === 'all') out = dropRulesInside(out, rc);
  if (what === 'all' && out.notes) {
    const notes = { ...out.notes };
    for (const k of Object.keys(notes)) {
      const [r, c] = k.split(',').map(Number);
      if (r >= rc.r1 && r <= rc.r2 && c >= rc.c1 && c <= rc.c2) delete notes[k];
    }
    out = { ...out, notes: Object.keys(notes).length ? notes : undefined };
  }
  return out;
}

// ---------------------------------------------------------------- calculation

class Deferred {
  constructor(public si: number, public r: number, public c: number) {}
}

function literal(raw: string): Val {
  if (raw === '') return null;
  if (raw[0] === "'") return raw.slice(1);
  const n = parseStoredNumber(raw);
  if (n !== null) return n;
  if (raw === 'TRUE') return true;
  if (raw === 'FALSE') return false;
  return raw;
}

/** Calculates the cells of a set of sheets (cached; build a new one after any change). */
export class Workbook {
  private cache: Map<number, Val>[];
  private visiting = new Set<number>();
  private depth = 0;
  private colsUsed: (number | undefined)[];
  private spills: (Map<number, Val> | undefined)[];
  private building = false;
  private sparks = new Map<number, { type: string; vals: number[]; color?: string }>();
  private nameMap = new Map<string, string>();
  private tmap: ReturnType<typeof tableMap>;

  constructor(public sheets: Sheet[]) {
    this.cache = sheets.map(() => new Map());
    this.colsUsed = sheets.map(() => undefined);
    this.spills = sheets.map(() => undefined);
    this.tmap = tableMap(sheets);
    for (const sh of sheets) if (sh.names) for (const [k, v] of Object.entries(sh.names)) this.nameMap.set(k.toLowerCase(), v);
  }

  /** Sparkline drawn by a SPARKLINE() formula in this cell (call after get/text). */
  sparkAt(si: number, r: number, c: number) {
    return this.sparks.get(si * 1e9 + r * 1024 + c);
  }

  private static SPILLERS = new RegExp(`\\b(FILTER|SORT|SORTBY|UNIQUE|SEQUENCE|TRANSPOSE|FORECAST\\.ETS|FORECAST\\.ETS\\.CONFINT|MCDM|MCDM_RANK|ENTROPY_W|CRITIC_W|AHP_W|BWM_W|${SPILL_FNS.join('|')})\\s*\\(`, 'i');
  private static udfRe: { key: string; re: RegExp | null } = { key: '', re: null };
  /** Formulas that may return an array: the built-in spillers and every custom function (they can return lists / tables). */
  private static mayspill(raw: string): boolean {
    if (Workbook.SPILLERS.test(raw)) return true;
    const names = udfNames();
    if (!names.length) return false;
    const key = names.join('|');
    if (Workbook.udfRe.key !== key) Workbook.udfRe = { key, re: new RegExp(`\\b(${names.filter((n) => /^[A-Z_][A-Z0-9_.]*$/i.test(n)).map((n) => n.replace(/\./g, '\\.')).join('|')})\\s*\\(`, 'i') };
    return Workbook.udfRe.re!.test(raw);
  }

  private spillMap(si: number): Map<number, Val> | undefined {
    if (this.spills[si] !== undefined) return this.spills[si];
    if (this.building) return undefined;
    const map = new Map<number, Val>();
    this.spills[si] = map;
    this.building = true;
    try {
      const data = this.sheets[si].data;
      for (let r = 0; r < data.length; r++) {
        const row = data[r];
        for (let c = 0; c < row.length; c++) {
          const raw = row[c];
          if (raw === '' || raw[0] !== '=' || !Workbook.mayspill(raw)) continue;
          let res;
          try {
            res = evalFormulaArr(expandStructured(raw, this.sheets[si], r, this.tmap), this.access(si, r, c));
          } catch {
            continue;
          }
          if (!Array.isArray(res) || (res.length <= 1 && (res[0]?.length ?? 0) <= 1)) continue;
          const h = res.length;
          const w = res[0].length;
          let blocked = r + h > MAX_ROWS || c + w > MAX_COLS;
          for (let i = 0; i < h && !blocked; i++)
            for (let j = 0; j < w && !blocked; j++) {
              if ((i || j) && ((data[r + i]?.[c + j] ?? '') !== '' || map.has((r + i) * 1024 + c + j))) blocked = true;
            }
          if (blocked) {
            this.cache[si].set(r * 1024 + c, new XlError('#SPILL!'));
            continue;
          }
          for (let i = 0; i < h; i++) for (let j = 0; j < w; j++) if (i || j) map.set((r + i) * 1024 + c + j, res[i][j]);
        }
      }
    } finally {
      this.building = false;
    }
    return map;
  }

  /** Copy of the sheet where spilled array cells are filled in as plain values (for export). */
  materialized(si: number): Sheet {
    const sh = this.sheets[si];
    const sp = this.spillMap(si);
    if (!sp || sp.size === 0) return sh;
    const data = sh.data.map((r) => r.slice());
    for (const [k, v] of sp) {
      const r = Math.floor(k / 1024);
      const c = k % 1024;
      while (data.length <= r) data.push([]);
      while (data[r].length <= c) data[r].push('');
      data[r][c] = v === null || isErr(v) ? '' : typeof v === 'number' ? String(v) : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : /^[=']/.test(v) || parseStoredNumber(v) !== null ? "'" + v : v;
    }
    return { ...sh, data };
  }

  /** True when the (empty) cell currently holds part of a spilled array. */
  spilled(si: number, r: number, c: number): boolean {
    if ((this.sheets[si].data[r]?.[c] ?? '') !== '') return false;
    return this.spillMap(si)?.has(r * 1024 + c) ?? false;
  }

  private index(name: string | null, cur: number): number {
    if (name === null) return cur;
    const l = name.toLowerCase();
    return this.sheets.findIndex((s) => s.name.toLowerCase() === l);
  }

  private maxCols(si: number): number {
    let v = this.colsUsed[si];
    if (v === undefined) {
      v = 0;
      for (const row of this.sheets[si].data) if (row.length > v) v = row.length;
      this.colsUsed[si] = v;
    }
    return v;
  }

  private access(si: number, r: number, c: number): Access {
    return {
      getCell: (sheet, rr, cc) => {
        const i = this.index(sheet, si);
        return i < 0 ? new XlError('#REF!') : this.value(i, rr, cc);
      },
      getRange: (sheet, rc) => {
        const i = this.index(sheet, si);
        if (i < 0) return [[new XlError('#REF!')]];
        const out: Val[][] = [];
        for (let rr = rc.r1; rr <= rc.r2; rr++) {
          const row: Val[] = [];
          for (let cc = rc.c1; cc <= rc.c2; cc++) row.push(this.value(i, rr, cc));
          out.push(row);
        }
        return out;
      },
      usedRows: (sheet) => {
        const i = this.index(sheet, si);
        return i < 0 ? 0 : this.sheets[i].data.length;
      },
      usedCols: (sheet) => {
        const i = this.index(sheet, si);
        return i < 0 ? 0 : this.maxCols(i);
      },
      hasSheet: (name) => this.index(name, si) >= 0,
      getRaw: (sheet, rr, cc) => { const i = this.index(sheet, si); return i < 0 ? '' : (this.sheets[i].data[rr]?.[cc] ?? ''); },
      sheetNames: () => this.sheets.map((x) => x.name),
      selfSheet: si,
      rtl: this.sheets[si].rtl,
      skip: (sheet, rr, cc, hideManual) => {
        const i = this.index(sheet, si);
        if (i < 0) return false;
        const x = this.sheets[i];
        const raw = x.data[rr]?.[cc];
        if (typeof raw === 'string' && /^=\s*SUBTOTAL\s*\(/i.test(raw)) return true;
        if (hideManual && x.hiddenRows.includes(rr)) return true;
        return !!x.filter && rr > x.filter.row && isFilteredOut(x, this, i, rr);
      },
      self: { r, c },
      getName: (name) => this.nameMap.get(name.toLowerCase()),
      spark: (info) => this.sparks.set(si * 1e9 + r * 1024 + c, info),
    };
  }

  /** Raw lookup that may throw Deferred (used inside formulas). */
  private value(si: number, r: number, c: number): Val {
    if (r < 0 || c < 0 || r >= MAX_ROWS || c >= MAX_COLS) return new XlError('#REF!');
    const key = r * 1024 + c;
    const cache = this.cache[si];
    const hit = cache.get(key);
    if (hit !== undefined) return hit;
    const raw = this.sheets[si].data[r]?.[c] ?? '';
    if (raw === '') {
      const sp = this.spillMap(si);
      return sp ? (sp.get(key) ?? null) : null;
    }
    if (raw[0] !== '=') {
      const v = literal(raw);
      cache.set(key, v);
      return v;
    }
    if (!this.building && this.spills[si] === undefined && Workbook.mayspill(raw)) {
      this.spillMap(si);
      const again = cache.get(key);
      if (again !== undefined) return again;
    }
    const vk = si * 1e9 + key;
    if (this.visiting.has(vk)) return new XlError('#CIRC!');
    if (this.depth > 300) throw new Deferred(si, r, c);
    this.visiting.add(vk);
    this.depth++;
    let v: Val;
    try {
      v = evalFormula(expandStructured(raw, this.sheets[si], r, this.tmap), this.access(si, r, c));
    } finally {
      this.depth--;
      this.visiting.delete(vk);
    }
    cache.set(key, v);
    return v;
  }

  /** Evaluates a formula as if it were typed into cell (r, c) of sheet si (used by conditional formatting and validation). */
  evalAt(si: number, formula: string, r: number, c: number): Val {
    try {
      return evalFormula(expandStructured(formula.startsWith('=') ? formula : '=' + formula, this.sheets[si], r, this.tmap), this.access(si, r, c));
    } catch (e) {
      if (!(e instanceof Deferred)) throw e;
      return null;
    }
  }

  /** Calculated value of a cell. */
  get(si: number, r: number, c: number): Val {
    for (;;) {
      try {
        return this.value(si, r, c);
      } catch (e) {
        if (!(e instanceof Deferred)) throw e;
        const saved = this.depth;
        this.depth = 0;
        try {
          this.get(e.si, e.r, e.c);
        } finally {
          this.depth = saved;
        }
      }
    }
  }

  /** Display text of a cell under its format. */
  text(si: number, r: number, c: number): string {
    const sh = this.sheets[si];
    const raw = sh.data[r]?.[c] ?? '';
    if (raw === '' && !this.spilled(si, r, c)) return '';
    if (sh.showFormulas && raw[0] === '=') return raw;
    const v = this.get(si, r, c);
    let f = sh.fmt[fmtKey(r, c)];
    // Like Excel: a formula whose result is a date shows as a date even with no format chosen
    if ((!f || !f.nf || f.nf === 'general') && typeof v === 'number' && raw[0] === '=' && /^=\s*(TODAY|DATE|EDATE|EOMONTH|DATEVALUE)\s*\(/i.test(raw)) f = { ...(f ?? {}), nf: sh.rtl ? 'jdate' : 'date' };
    return formatValue(v, f, sh.faDigits);
  }
}

/** True if the raw text is a formula. */
export const isFormula = (raw: string) => raw.length > 1 && raw[0] === '=';

// -------------------------------------------------------- structural changes

function shiftKeys<T>(map: Record<string, T>, axis: 'row' | 'col', index: number, count: number): Record<string, T> {
  const out: Record<string, T> = {};
  for (const [k, v] of Object.entries(map)) {
    const [r, c] = k.split(',').map(Number);
    const x = axis === 'row' ? r : c;
    let nx = x;
    if (count > 0) nx = x >= index ? x + count : x;
    else if (x >= index && x < index - count) continue;
    else if (x >= index - count) nx = x + count;
    out[axis === 'row' ? fmtKey(nx, c) : fmtKey(r, nx)] = v;
  }
  return out;
}
function shiftNumMap(map: Record<number, number>, index: number, count: number): Record<number, number> {
  const out: Record<number, number> = {};
  for (const [k, v] of Object.entries(map)) {
    const x = +k;
    if (count > 0) out[x >= index ? x + count : x] = v;
    else if (x >= index && x < index - count) continue;
    else out[x >= index - count ? x + count : x] = v;
  }
  return out;
}
function shiftList(list: number[], index: number, count: number): number[] {
  const out: number[] = [];
  for (const x of list) {
    if (count > 0) out.push(x >= index ? x + count : x);
    else if (x >= index && x < index - count) continue;
    else out.push(x >= index - count ? x + count : x);
  }
  return out;
}

/** Inserts (count>0) or deletes (count<0) rows/columns on one sheet and fixes formulas on every sheet. */
export function restructure(sheets: Sheet[], sheetId: string, axis: 'row' | 'col', index: number, count: number): Sheet[] {
  const done = restructureCells(sheets, sheetId, axis, index, count);
  const target = sheets.find((x) => x.id === sheetId);
  if (!target || done === sheets) return done;
  // cells that filters are linked to follow inserted/deleted rows and columns
  return done.map((sh) => {
    const lk = sh.filter?.linked;
    if (!lk || !sh.filter) return sh;
    const linked = Object.fromEntries(Object.entries(lk).map(([c, ref]) => [c, adjustLinkRef(ref, sh.name, target.name, axis, index, count)]));
    return { ...sh, filter: { ...sh.filter, linked } };
  });
}

/** Moves a filter link ("Sheet2!A1:A5") like a formula reference when rows/columns are inserted or deleted; a deleted target becomes #REF! (the filter then shows everything). */
function adjustLinkRef(ref: string, ownSheet: string, targetSheet: string, axis: 'row' | 'col', index: number, count: number): string {
  return adjustFormula('=' + ref, ownSheet, targetSheet, axis, index, count).slice(1);
}

function restructureCells(sheets: Sheet[], sheetId: string, axis: 'row' | 'col', index: number, count: number): Sheet[] {
  const target = sheets.find((s) => s.id === sheetId);
  if (!target || count === 0) return sheets;
  return sheets.map((sh) => {
    // 1) formulas everywhere
    let data = sh.data;
    let changed = false;
    const fixed = sh.data.map((row) => {
      let rowOut = row;
      for (let c = 0; c < row.length; c++) {
        const v = row[c];
        if (v !== '' && v[0] === '=') {
          const nv = adjustFormula(v, sh.name, target.name, axis, index, count);
          if (nv !== v) {
            if (rowOut === row) rowOut = row.slice();
            rowOut[c] = nv;
            changed = true;
          }
        }
      }
      return rowOut;
    });
    if (changed) data = fixed;
    let names = sh.names;
    if (names) {
      names = Object.fromEntries(Object.entries(names).map(([k, v]) => [k, adjustFormula(v, sh.name, target.name, axis, index, count)]));
      if (sh.id !== sheetId) return { ...(changed ? { ...sh, data } : sh), names };
    }
    if (sh.id !== sheetId) return changed ? { ...sh, data } : sh;
    // 2) the cells themselves
    if (axis === 'row') {
      if (count > 0) data = [...data.slice(0, index), ...Array.from({ length: count }, () => [] as string[]), ...data.slice(index)];
      else data = [...data.slice(0, index), ...data.slice(index - count)];
    } else {
      data = data.map((row) => {
        if (row.length <= index) return row;
        if (count > 0) return [...row.slice(0, index), ...Array(count).fill(''), ...row.slice(index)];
        return [...row.slice(0, index), ...row.slice(index - count)];
      });
    }
    const out: Sheet = {
      ...sh,
      data,
      history: structureMark(sh.history),
      fmt: shiftKeys(sh.fmt, axis, index, count),
      ...(names ? { names } : {}),
      rows: axis === 'row' ? Math.max(20, sh.rows + count) : sh.rows,
      cols: axis === 'col' ? Math.max(8, sh.cols + count) : sh.cols,
    };
    if (sh.page?.breaks?.length && axis === 'row') {
      const nb = sh.page.breaks.map((r) => (count > 0 ? (r >= index ? r + count : r) : r < index ? r : r >= index - count ? r + count : -1)).filter((r) => r >= 0);
      out.page = { ...sh.page, breaks: nb.length ? nb : undefined };
    }
    {
      // repeated print rows / columns follow inserted and deleted rows / columns
      const span = (a: number, b: number): [number, number] | null => {
        if (count > 0) return [a >= index ? a + count : a, b >= index ? b + count : b];
        const del = -count;
        const f = (x: number) => (x < index ? x : x >= index + del ? x - del : index);
        const na = f(a);
        const nb = b < index ? b : b >= index + del ? b - del : index - 1;
        return nb >= na && !(a >= index && b < index + del) ? [na, nb] : null;
      };
      const pg0 = out.page ?? sh.page;
      if (pg0?.repRows && axis === 'row') { const n = span(pg0.repRows.r1, pg0.repRows.r2); out.page = { ...pg0, repRows: n ? { r1: n[0], r2: n[1] } : undefined }; }
      else if (pg0?.repCols && axis === 'col') { const n = span(pg0.repCols.c1, pg0.repCols.c2); out.page = { ...pg0, repCols: n ? { c1: n[0], c2: n[1] } : undefined }; }
    }
    if (sh.tables?.length) {
      const tb = shiftRectList(sh.tables, axis, index, count);
      out.tables = tb.length ? tb : undefined;
    }
    if (sh.groups?.length) {
      const g = shiftRectList(sh.groups, axis, index, count);
      out.groups = g.length ? g : undefined;
    }
    if (sh.cf?.length) out.cf = shiftRectList(sh.cf, axis, index, count);
    if (sh.dv?.length) out.dv = shiftRectList(sh.dv, axis, index, count);
    if (sh.charts?.length) out.charts = shiftRectList(sh.charts, axis, index, count);
    if (sh.merges?.length) {
      const mg = shiftMerges(sh.merges, axis, index, count);
      out.merges = mg.length ? mg : undefined;
    }
    if (axis === 'col' && sh.slicers?.length) {
      out.slicers = sh.slicers.flatMap((sl) => {
        let nx = sl.col;
        if (count > 0) nx = sl.col >= index ? sl.col + count : sl.col;
        else if (sl.col >= index && sl.col < index - count) return [];
        else if (sl.col >= index - count) nx = sl.col + count;
        return [{ ...sl, col: nx }];
      });
    }
    if (sh.writeOnce?.length) {
      const wo = shiftRectList(sh.writeOnce.map((rect) => ({ rect })), axis, index, count).map((x) => x.rect);
      out.writeOnce = wo.length ? wo : undefined;
    }
    if (sh.scenarios?.length) {
      out.scenarios = sh.scenarios.map((sc) => ({
        ...sc,
        cells: sc.cells.flatMap((cl) => {
          const x = axis === 'row' ? cl.r : cl.c;
          let nx = x;
          if (count > 0) nx = x >= index ? x + count : x;
          else if (x >= index && x < index - count) return [];
          else if (x >= index - count) nx = x + count;
          return [axis === 'row' ? { ...cl, r: nx } : { ...cl, c: nx }];
        }),
      }));
    }
    if (sh.notes) {
      const nn = shiftKeys(sh.notes, axis, index, count);
      out.notes = Object.keys(nn).length ? nn : undefined;
    }
    if (axis === 'row') {
      out.rowH = shiftNumMap(sh.rowH, index, count);
      out.hiddenRows = shiftList(sh.hiddenRows, index, count);
      if (sh.freeze.rows > index) out.freeze = { ...sh.freeze, rows: Math.max(0, sh.freeze.rows + (count > 0 ? count : Math.max(count, index - sh.freeze.rows))) };
      if (sh.filter) out.filter = sh.filter.row >= index ? (count < 0 && sh.filter.row < index - count ? undefined : { ...sh.filter, row: sh.filter.row + count }) : sh.filter;
    } else {
      out.colW = shiftNumMap(sh.colW, index, count);
      out.hiddenCols = shiftList(sh.hiddenCols, index, count);
      if (sh.freeze.cols > index) out.freeze = { ...sh.freeze, cols: Math.max(0, sh.freeze.cols + (count > 0 ? count : Math.max(count, index - sh.freeze.cols))) };
      if (sh.filter) out.filter = undefined;
    }
    if (sh.views?.length) {
      out.views = sh.views.map((v) => ({
        ...v,
        hiddenRows: axis === 'row' ? shiftList(v.hiddenRows, index, count) : v.hiddenRows,
        hiddenCols: axis === 'col' ? shiftList(v.hiddenCols, index, count) : v.hiddenCols,
        filter: !v.filter ? undefined : axis === 'col' ? undefined : v.filter.row >= index ? (count < 0 && v.filter.row < index - count ? undefined : { ...v.filter, row: v.filter.row + count }) : v.filter,
      }));
    }
    return out;
  });
}

/** Saves the current hidden rows/columns, filter, freeze panes and display switches as a view; a view with the same name is replaced. */
export function saveView(sh: Sheet, name: string, id: string): Sheet {
  const nm = name.trim();
  if (!nm) return sh;
  const view: SheetView = {
    id,
    name: nm,
    hiddenRows: [...sh.hiddenRows],
    hiddenCols: [...sh.hiddenCols],
    filter: sh.filter ? JSON.parse(JSON.stringify(sh.filter)) : undefined,
    freeze: { ...sh.freeze },
    showGrid: sh.showGrid,
    showFormulas: sh.showFormulas,
  };
  const rest = (sh.views ?? []).filter((v) => v.name.toLowerCase() !== nm.toLowerCase());
  return { ...sh, views: [...rest, { ...view, id: (sh.views ?? []).find((v) => v.name.toLowerCase() === nm.toLowerCase())?.id ?? id }] };
}

/** Switches the sheet to a saved view (cell contents are never touched). */
export function applyView(sh: Sheet, id: string): Sheet {
  const v = sh.views?.find((x) => x.id === id);
  if (!v) return sh;
  return {
    ...sh,
    hiddenRows: [...v.hiddenRows],
    hiddenCols: [...v.hiddenCols],
    filter: v.filter ? JSON.parse(JSON.stringify(v.filter)) : undefined,
    freeze: { ...v.freeze },
    showGrid: v.showGrid,
    showFormulas: v.showFormulas,
  };
}

export function deleteView(sh: Sheet, id: string): Sheet {
  const views = (sh.views ?? []).filter((v) => v.id !== id);
  return { ...sh, views: views.length ? views : undefined };
}

export function renameSheet(sheets: Sheet[], id: string, name: string): Sheet[] {
  const old = sheets.find((s) => s.id === id);
  if (!old || old.name === name) return sheets;
  return sheets.map((sh) => {
    const data = sh.data.map((row) => (row.some((v) => v !== '' && v[0] === '=') ? row.map((v) => (v !== '' && v[0] === '=' ? renameSheetInFormula(v, old.name, name) : v)) : row));
    const lk = sh.filter?.linked;
    const filter = lk && sh.filter
      ? { ...sh.filter, linked: Object.fromEntries(Object.entries(lk).map(([c, ref]) => [c, renameSheetInFormula('=' + ref, old.name, name).slice(1)])) }
      : sh.filter;
    return sh.id === id ? { ...sh, name, data, filter } : { ...sh, data, filter };
  });
}

// ------------------------------------------------------------ merged cells

export const mergeAt = (sh: Sheet, r: number, c: number): Rect | undefined => sh.merges?.find((m) => r >= m.r1 && r <= m.r2 && c >= m.c1 && c <= m.c2);

const rectsTouch = (a: Rect, b: Rect) => a.r1 <= b.r2 && b.r1 <= a.r2 && a.c1 <= b.c2 && b.c1 <= a.c2;

/** Grows a rectangle until it fully contains every merged block it touches. */
export function expandForMerges(sh: Sheet, rc: Rect): Rect {
  if (!sh.merges?.length) return rc;
  let cur = rc;
  for (let again = true; again; ) {
    again = false;
    for (const m of sh.merges) {
      if (rectsTouch(cur, m) && (m.r1 < cur.r1 || m.r2 > cur.r2 || m.c1 < cur.c1 || m.c2 > cur.c2)) {
        cur = { r1: Math.min(cur.r1, m.r1), r2: Math.max(cur.r2, m.r2), c1: Math.min(cur.c1, m.c1), c2: Math.max(cur.c2, m.c2) };
        again = true;
      }
    }
  }
  return cur;
}

/** Merges the range (keeps the top-left value, clears the rest). `across` merges each row separately. */
export function mergeCells(sh: Sheet, rc: Rect, mode: 'all' | 'across' = 'all'): Sheet {
  if (rc.r1 === rc.r2 && rc.c1 === rc.c2) return sh;
  const blocks: Rect[] = mode === 'across' ? Array.from({ length: rc.r2 - rc.r1 + 1 }, (_, i) => ({ r1: rc.r1 + i, r2: rc.r1 + i, c1: rc.c1, c2: rc.c2 })) : [rc];
  const keep = (sh.merges ?? []).filter((m) => !blocks.some((b) => rectsTouch(b, m)));
  const edits: CellEdit[] = [];
  const fmt = { ...sh.fmt };
  for (const b of blocks) {
    for (let r = b.r1; r <= b.r2; r++)
      for (let c = b.c1; c <= b.c2; c++) {
        if (r === b.r1 && c === b.c1) continue;
        if (getRaw(sh, r, c) !== '') edits.push({ r, c, raw: '' });
        if (sh.fmt[fmtKey(r, c)]) delete fmt[fmtKey(r, c)];
      }
  }
  const out = edits.length ? setCells({ ...sh, fmt }, edits) : { ...sh, fmt };
  return { ...out, merges: [...keep, ...blocks.filter((b) => b.r1 !== b.r2 || b.c1 !== b.c2)] };
}

export function unmergeCells(sh: Sheet, rc: Rect): Sheet {
  if (!sh.merges?.length) return sh;
  const merges = sh.merges.filter((m) => !rectsTouch(rc, m));
  return merges.length === sh.merges.length ? sh : { ...sh, merges: merges.length ? merges : undefined };
}

const rectInside = (m: Rect, o: Rect) => m.r1 >= o.r1 && m.r2 <= o.r2 && m.c1 >= o.c1 && m.c2 <= o.c2;
const moveRect = (m: Rect, dr: number, dc: number): Rect => ({ r1: m.r1 + dr, r2: m.r2 + dr, c1: m.c1 + dc, c2: m.c2 + dc });

/** Merged blocks that lie completely inside `rc`. */
export const mergesInside = (sh: Sheet, rc: Rect): Rect[] => (sh.merges ?? []).filter((m) => rectInside(m, rc));

/** Drag-fill / Ctrl+D / Ctrl+R: repeats the merged blocks of the source over the filled area (only blocks that fit entirely). */
export function fillMerges(sh: Sheet, src: Rect, dst: Rect, vertical: boolean): Sheet {
  const ms = mergesInside(sh, src);
  if (!ms.length) return sh;
  const step = vertical ? src.r2 - src.r1 + 1 : src.c2 - src.c1 + 1;
  const forward = vertical ? dst.r1 > src.r2 : dst.c1 > src.c2;
  let out = sh;
  for (let t = 1; t < 5000; t++) {
    const off = (forward ? 1 : -1) * step * t;
    const tile = vertical ? moveRect(src, off, 0) : moveRect(src, 0, off);
    if (vertical ? (forward ? tile.r1 > dst.r2 : tile.r2 < dst.r1) : (forward ? tile.c1 > dst.c2 : tile.c2 < dst.c1)) break;
    for (const m of ms) {
      const n = vertical ? moveRect(m, off, 0) : moveRect(m, 0, off);
      if (rectInside(n, dst)) out = mergeCells(out, n);
    }
  }
  return out;
}

/** Merged blocks copied from a source range onto a target (format painter, paste): `origin` is the target's top-left. */
export function stampMerges(sh: Sheet, blocks: Rect[], from: { r: number; c: number }, to: { r: number; c: number }): Sheet {
  let out = sh;
  for (const m of blocks) out = mergeCells(out, moveRect(m, to.r - from.r, to.c - from.c));
  return out;
}

/** Format painter: the target takes over the merge layout of the source (tiled when the target is larger; unmerged when the source has no merges). */
export function paintMerges(sh: Sheet, src: Rect, dst: Rect): Sheet {
  const ms = mergesInside(sh, src);
  const h = src.r2 - src.r1 + 1, w = src.c2 - src.c1 + 1;
  if (!ms.length) return sh.merges?.some((m) => rectsTouch(m, dst)) ? unmergeCells(sh, dst) : sh;
  let out = unmergeCells(sh, dst);
  for (let tr = 0; dst.r1 + tr * h <= dst.r2; tr++)
    for (let tc = 0; dst.c1 + tc * w <= dst.c2; tc++) {
      const tile: Rect = { r1: dst.r1 + tr * h, c1: dst.c1 + tc * w, r2: dst.r1 + tr * h + h - 1, c2: dst.c1 + tc * w + w - 1 };
      if ((tr > 0 || tc > 0) && !rectInside(tile, dst)) continue;
      out = stampMerges(out, ms, { r: src.r1, c: src.c1 }, { r: tile.r1, c: tile.c1 });
    }
  return out;
}

type RuleLists = { dv?: DvRule[]; cf?: CfRule[] };
const newRuleId = (id: string) => `${id.replace(/~.*$/, '')}~${Math.random().toString(36).slice(2, 7)}`;

const clipRect = (a: Rect, b: Rect): Rect | null => {
  const r: Rect = { r1: Math.max(a.r1, b.r1), c1: Math.max(a.c1, b.c1), r2: Math.min(a.r2, b.r2), c2: Math.min(a.c2, b.c2) };
  return r.r1 <= r.r2 && r.c1 <= r.c2 ? r : null;
};
/** Rules whose test does not depend on the position of their range, so a piece of them can be copied elsewhere on its own. */
const portableDv = (x: DvRule) => x.kind !== 'custom';
const portableCf = (x: CfRule) => x.kind === 'scale' || x.kind === 'bar' || x.kind === 'icons' || (x.kind === 'cell' && !(x.a ?? '').startsWith('=') && !(x.b ?? '').startsWith('='));

/**
 * Validation and conditional-format rules to copy together with `rc`: those completely inside it, and the part inside it
 * of a bigger rule (only when its test does not depend on position, e.g. a list or a colour scale).
 */
export function rulesInside(sh: Sheet, rc: Rect): RuleLists {
  const pick = <T extends { rect: Rect }>(list: T[] | undefined, portable: (x: T) => boolean): T[] =>
    (list ?? []).flatMap((x) => {
      if (rectInside(x.rect, rc)) return [x];
      const part = portable(x) ? clipRect(x.rect, rc) : null;
      return part ? [{ ...x, rect: part }] : [];
    });
  const dv = pick(sh.dv, portableDv);
  const cf = pick(sh.cf, portableCf);
  return { ...(dv.length ? { dv } : {}), ...(cf.length ? { cf } : {}) };
}

/** Adds copies of the rules, moved by (dr, dc); nothing is added where the rule they came from already covers the target. */
export function addRules(sh: Sheet, rules: RuleLists, dr: number, dc: number): Sheet {
  let out = sh;
  for (const k of ['dv', 'cf'] as const) {
    const list = rules[k] as (DvRule | CfRule)[] | undefined;
    if (!list?.length) continue;
    const cur = (out[k] ?? []) as (DvRule | CfRule)[];
    const add = list
      .map((x) => ({ ...x, id: newRuleId(x.id), rect: moveRect(x.rect, dr, dc), _from: x.id.replace(/~.*$/, '') }))
      .filter((n) => !cur.some((o) => o.id.replace(/~.*$/, '') === n._from && rectInside(n.rect, o.rect)))
      .map(({ _from, ...x }) => (void _from, x));
    if (add.length) out = { ...out, [k]: [...cur, ...add] };
  }
  return out;
}

/** Cut / clear all: rules that lie completely inside the cleared range are removed. */
function dropRulesInside(sh: Sheet, rc: Rect): Sheet {
  const dv = sh.dv?.filter((x) => !rectInside(x.rect, rc));
  const cf = sh.cf?.filter((x) => !rectInside(x.rect, rc));
  if (dv?.length === sh.dv?.length && cf?.length === sh.cf?.length) return sh;
  return { ...sh, dv: dv?.length ? dv : undefined, cf: cf?.length ? cf : undefined };
}

/** Drag-fill / Ctrl+D / Ctrl+R: the rules of the source are repeated over the filled area (only copies that fit entirely). */
export function fillRules(sh: Sheet, src: Rect, dst: Rect, vertical: boolean): Sheet {
  const rules = rulesInside(sh, src);
  if (!rules.dv && !rules.cf) return sh;
  const step = vertical ? src.r2 - src.r1 + 1 : src.c2 - src.c1 + 1;
  const forward = vertical ? dst.r1 > src.r2 : dst.c1 > src.c2;
  let out = sh;
  for (let t = 1; t < 5000; t++) {
    const off = (forward ? 1 : -1) * step * t;
    const tile = vertical ? moveRect(src, off, 0) : moveRect(src, 0, off);
    if (vertical ? (forward ? tile.r1 > dst.r2 : tile.r2 < dst.r1) : (forward ? tile.c1 > dst.c2 : tile.c2 < dst.c1)) break;
    const part = {
      dv: rules.dv?.filter((x) => rectInside(vertical ? moveRect(x.rect, off, 0) : moveRect(x.rect, 0, off), dst)),
      cf: rules.cf?.filter((x) => rectInside(vertical ? moveRect(x.rect, off, 0) : moveRect(x.rect, 0, off), dst)),
    };
    out = addRules(out, part, vertical ? off : 0, vertical ? 0 : off);
  }
  return out;
}

function shiftMerges(list: Rect[], axis: 'row' | 'col', index: number, count: number): Rect[] {
  const wrapped = shiftRectList(list.map((rect) => ({ rect })), axis, index, count);
  return wrapped.map((w) => w.rect).filter((m) => m.r1 !== m.r2 || m.c1 !== m.c2);
}

// ------------------------------------------------------------ clipboard / fill

export interface Clip {
  rect: Rect;
  raw: string[][];
  fmt: (SheetFmt | undefined)[][];
  text: string;
  sheetId: string;
  cut: boolean;
  /** merged blocks inside the copied range (absolute coordinates of the source) */
  merges?: Rect[];
  /** cell notes inside the copied range, keyed "r,c" of the source */
  notes?: Record<string, string>;
  /** validation / conditional-format rules that lie completely inside the copied range */
  rules?: RuleLists;
}

export function makeClip(sh: Sheet, wb: Workbook, si: number, rc: Rect, cut: boolean): Clip {
  const raw: string[][] = [];
  const fmt: (SheetFmt | undefined)[][] = [];
  const lines: string[] = [];
  for (let r = rc.r1; r <= rc.r2; r++) {
    const rr: string[] = [];
    const ff: (SheetFmt | undefined)[] = [];
    const tt: string[] = [];
    for (let c = rc.c1; c <= rc.c2; c++) {
      rr.push(getRaw(sh, r, c));
      ff.push(sh.fmt[fmtKey(r, c)]);
      const t = wb.text(si, r, c);
      tt.push(/[\t\n\r"]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t);
    }
    raw.push(rr);
    fmt.push(ff);
    lines.push(tt.join('\t'));
  }
  const mg = mergesInside(sh, rc);
  const rl = rulesInside(sh, rc);
  const nt: Record<string, string> = {};
  for (const [k, v] of Object.entries(sh.notes ?? {})) {
    const [r, c] = k.split(',').map(Number);
    if (r >= rc.r1 && r <= rc.r2 && c >= rc.c1 && c <= rc.c2) nt[k] = v;
  }
  return { rect: rc, raw, fmt, text: lines.join('\n'), sheetId: sh.id, cut, ...(mg.length ? { merges: mg } : {}), ...(Object.keys(nt).length ? { notes: nt } : {}), ...(rl.dv || rl.cf ? { rules: rl } : {}) };
}

/** Swaps rows and columns of a clip (formulas keep pointing at their original cells). */
export function transposeClip(clip: Clip): Clip {
  const h = clip.raw.length;
  const w = clip.raw[0]?.length ?? 0;
  const raw = Array.from({ length: w }, (_, j) => Array.from({ length: h }, (_, i) => clip.raw[i][j]));
  const fmt = Array.from({ length: w }, (_, j) => Array.from({ length: h }, (_, i) => clip.fmt[i][j]));
  const text = clip.text.split('\n').map((l) => l.split('\t'));
  const tt = Array.from({ length: w }, (_, j) => Array.from({ length: h }, (_, i) => text[i]?.[j] ?? '').join('\t')).join('\n');
  const o = clip.rect;
  const merges = clip.merges?.map((m) => ({ r1: o.r1 + (m.c1 - o.c1), r2: o.r1 + (m.c2 - o.c1), c1: o.c1 + (m.r1 - o.r1), c2: o.c1 + (m.r2 - o.r1) }));
  const notes = clip.notes
    ? Object.fromEntries(Object.entries(clip.notes).map(([k, v]) => { const [r, c] = k.split(',').map(Number); return [fmtKey(o.r1 + (c - o.c1), o.c1 + (r - o.r1)), v]; }))
    : undefined;
  const { rules: _rules, ...rest } = clip;
  void _rules;
  return { ...rest, raw, fmt, text: tt, rect: { ...clip.rect, r2: clip.rect.r1 + w - 1, c2: clip.rect.c1 + h - 1 }, ...(merges ? { merges } : {}), ...(notes ? { notes } : {}) };
}

/**
 * After cells were moved (cut and paste, or dragged) on one sheet: formulas anywhere in the workbook that pointed at the moved cells
 * now point at the new place. Formulas that do not mention the moved cells are left alone.
 */
export function moveRefs(sheets: Sheet[], sheetId: string, rc: Rect, dr: number, dc: number): Sheet[] {
  const target = sheets.find((x) => x.id === sheetId);
  if (!target || (dr === 0 && dc === 0)) return sheets;
  return sheets.map((sh) => {
    const edits: CellEdit[] = [];
    for (let r = 0; r < sh.data.length; r++) {
      const row = sh.data[r];
      if (!row) continue;
      for (let c = 0; c < row.length; c++) {
        const raw = row[c];
        if (typeof raw !== 'string' || raw[0] !== '=') continue;
        const next = moveRefsInFormula(raw, sh.name, target.name, rc, dr, dc);
        if (next !== raw) edits.push({ r, c, raw: next });
      }
    }
    let out = edits.length ? setCells(sh, edits) : sh;
    // defined names that point at the moved cells, and charts that read exactly them
    if (out.names) {
      const names: Record<string, string> = {};
      let changed = false;
      for (const [k, v] of Object.entries(out.names)) {
        const nv = moveRefsInFormula(v, sh.name, target.name, rc, dr, dc);
        if (nv !== v) changed = true;
        names[k] = nv;
      }
      if (changed) out = { ...out, names };
    }
    if (sh.id === sheetId && out.charts?.length) {
      const inRc = (x: Rect) => x.r1 >= rc.r1 && x.r2 <= rc.r2 && x.c1 >= rc.c1 && x.c2 <= rc.c2;
      if (out.charts.some((ch) => inRc(ch.rect))) {
        out = { ...out, charts: out.charts.map((ch) => (inRc(ch.rect) ? { ...ch, rect: { r1: ch.rect.r1 + dr, r2: ch.rect.r2 + dr, c1: ch.rect.c1 + dc, c2: ch.rect.c2 + dc } } : ch)) };
      }
    }
    if (sh.id === sheetId && (out.cf?.length || out.dv?.length)) {
      // conditional-format and validation rules whose whole range moves keep covering the same cells; a rule that is only partly inside stays
      const inRc = (x: Rect) => x.r1 >= rc.r1 && x.r2 <= rc.r2 && x.c1 >= rc.c1 && x.c2 <= rc.c2;
      const mv = <T extends { rect: Rect }>(list: T[] | undefined): T[] | undefined => (list?.some((x) => inRc(x.rect)) ? list.map((x) => (inRc(x.rect) ? { ...x, rect: { r1: x.rect.r1 + dr, r2: x.rect.r2 + dr, c1: x.rect.c1 + dc, c2: x.rect.c2 + dc } } : x)) : list);
      out = { ...out, ...(out.cf ? { cf: mv(out.cf) } : {}), ...(out.dv ? { dv: mv(out.dv) } : {}) };
    }
    return out;
  });
}

export function pasteClip(sh: Sheet, clip: Clip, at: { r: number; c: number }, what: 'all' | 'values' | 'formats' = 'all', valueAt?: (r: number, c: number) => Val, absolute = false): Sheet {
  const h = clip.raw.length;
  const w = clip.raw[0]?.length ?? 0;
  const edits: CellEdit[] = [];
  const fmt = { ...sh.fmt };
  for (let i = 0; i < h; i++)
    for (let j = 0; j < w; j++) {
      const r = at.r + i;
      const c = at.c + j;
      if (r >= MAX_ROWS || c >= MAX_COLS) continue;
      if (what !== 'formats') {
        let raw = clip.raw[i][j];
        if (isFormula(raw)) {
          if (what === 'values') {
            const v = valueAt ? valueAt(clip.rect.r1 + i, clip.rect.c1 + j) : null;
            raw = v === null || isErr(v) ? '' : typeof v === 'number' ? String(v) : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : /^[=']/.test(v) || parseStoredNumber(v) !== null ? "'" + v : v;
          } else if (!absolute) raw = shiftFormula(raw, r - (clip.rect.r1 + i), c - (clip.rect.c1 + j));
        }
        edits.push({ r, c, raw });
      }
      if (what !== 'values') {
        const f = clip.fmt[i][j];
        if (f) fmt[fmtKey(r, c)] = f;
        else delete fmt[fmtKey(r, c)];
      }
    }
  let out = setCells({ ...sh, fmt }, edits);
  if (what !== 'values' && clip.merges?.length) out = stampMerges(out, clip.merges, { r: clip.rect.r1, c: clip.rect.c1 }, at);
  if (what === 'all' && clip.rules) out = addRules(out, clip.rules, at.r - clip.rect.r1, at.c - clip.rect.c1);
  if (what === 'all' && clip.notes) {
    const notes = { ...(out.notes ?? {}) };
    for (const [k, v] of Object.entries(clip.notes)) { const [r, c] = k.split(',').map(Number); notes[fmtKey(at.r + (r - clip.rect.r1), at.c + (c - clip.rect.c1))] = v; }
    out = { ...out, notes };
  }
  return ensureExtent(out, at.r + h - 1, at.c + w - 1);
}

export interface PasteSpecialOpts {
  what: 'all' | 'formulas' | 'values' | 'formats';
  op: 'none' | 'add' | 'sub' | 'mul' | 'div';
  skipBlanks: boolean;
  transpose: boolean;
}

/** Excel's Paste Special: what to paste, an arithmetic operation with the cells underneath, skip blanks, transpose. */
export function pasteSpecial(sh: Sheet, clip0: Clip, at: { r: number; c: number }, o: PasteSpecialOpts, valueAt?: (r: number, c: number) => Val): Sheet {
  const clip = o.transpose ? transposeClip(clip0) : clip0;
  const h = clip.raw.length;
  const w = clip.raw[0]?.length ?? 0;
  const what = o.what === 'formulas' ? 'all' : o.what;
  if (o.op !== 'none' && o.what !== 'formats') {
    const edits: CellEdit[] = [];
    for (let i = 0; i < h; i++)
      for (let j = 0; j < w; j++) {
        const r = at.r + i;
        const c = at.c + j;
        if (r >= MAX_ROWS || c >= MAX_COLS) continue;
        let raw = clip.raw[i][j];
        if (isFormula(raw)) {
          const v = valueAt ? valueAt(clip.rect.r1 + (o.transpose ? j : i), clip.rect.c1 + (o.transpose ? i : j)) : null;
          raw = typeof v === 'number' ? String(v) : '';
        }
        const a = parseStoredNumber(raw);
        if (a === null) continue;
        const cur = getRaw(sh, r, c);
        const b = cur === '' ? 0 : parseStoredNumber(cur);
        if (b === null) continue;
        const res = o.op === 'add' ? b + a : o.op === 'sub' ? b - a : o.op === 'mul' ? b * a : a === 0 ? NaN : b / a;
        edits.push({ r, c, raw: Number.isFinite(res) ? String(+res.toPrecision(15)) : '=1/0' });
      }
    return ensureExtent(setCells(sh, edits), at.r + h - 1, at.c + w - 1);
  }
  let out = pasteClip(sh, clip, at, what, valueAt ? (r, c) => valueAt(o.transpose ? clip0.rect.r1 + (c - clip.rect.c1) : r, o.transpose ? clip0.rect.c1 + (r - clip.rect.r1) : c) : undefined, o.transpose || clip0.cut === true);
  const restore: CellEdit[] = [];
  const fmt = { ...out.fmt };
  for (let i = 0; i < h; i++)
    for (let j = 0; j < w; j++) {
      const r = at.r + i;
      const c = at.c + j;
      if (o.what === 'formulas' || o.what === 'values') {
        if (o.what === 'formulas') {
          const k = fmtKey(r, c);
          if (sh.fmt[k]) fmt[k] = sh.fmt[k];
          else delete fmt[k];
        }
      }
      if (o.skipBlanks && clip.raw[i][j] === '' && o.what !== 'formats') {
        restore.push({ r, c, raw: getRaw(sh, r, c) });
        const k = fmtKey(r, c);
        if (sh.fmt[k]) fmt[k] = sh.fmt[k];
        else delete fmt[k];
      }
    }
  out = setCells({ ...out, fmt }, restore);
  return out;
}

/** Pastes tab-separated text (from Excel, a web page or another app). */
export function pasteText(sh: Sheet, text: string, at: { r: number; c: number }): Sheet {
  const rows = parseTsv(text);
  const edits: CellEdit[] = [];
  const fmt = { ...sh.fmt };
  rows.forEach((row, i) =>
    row.forEach((cell, j) => {
      const r = at.r + i;
      const c = at.c + j;
      if (r >= MAX_ROWS || c >= MAX_COLS) return;
      const p = importCell(cell, sh.fmt[fmtKey(r, c)]);
      edits.push({ r, c, raw: p.raw });
      if (p.fmt) fmt[fmtKey(r, c)] = { ...(fmt[fmtKey(r, c)] ?? {}), ...p.fmt };
    }),
  );
  const out = setCells({ ...sh, fmt }, edits);
  return ensureExtent(out, at.r + rows.length - 1, at.c + (rows[0]?.length ?? 1) - 1);
}

export function parseTsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let q = false;
  const t = text.replace(/\r\n?/g, '\n');
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) {
      if (ch === '"') {
        if (t[i + 1] === '"') {
          cell += '"';
          i++;
        } else q = false;
      } else cell += ch;
    } else if (ch === '"' && cell === '') q = true;
    else if (ch === '\t') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

/** Converts imported / pasted text to raw cell text (+ the format a typed value implies). */
export function importCell(text: string, existing?: SheetFmt): { raw: string; fmt?: SheetFmt } {
  if (text === '') return { raw: '' };
  if (existing?.nf === 'text') return { raw: /^[=']/.test(text) || parseStoredNumber(text) !== null ? "'" + text : text };
  const t = text.trim();
  // keep identifiers such as 00123 or very long digit strings as text
  if (/^0\d+$/.test(t) || /^\d{16,}$/.test(t) || /^[+]\d+/.test(t)) return { raw: "'" + text };
  const p = parseTyped(text);
  if (p.raw.startsWith('=')) return { raw: "'" + text };
  return { raw: p.raw, fmt: p.fmt };
}

/** Fill copies the note of the source cell to the filled cell. */
function withNotes(sh: Sheet, pairs: { from: { r: number; c: number }; to: { r: number; c: number } }[]): Sheet {
  if (!sh.notes) return sh;
  let notes: Record<string, string> | undefined;
  for (const p of pairs) {
    const n = sh.notes[fmtKey(p.from.r, p.from.c)];
    if (n === undefined) continue;
    notes ??= { ...sh.notes };
    notes[fmtKey(p.to.r, p.to.c)] = n;
  }
  return notes ? { ...sh, notes } : sh;
}

/** Copies the first row (or column) of `src` over the rest of `rc`, adjusting relative references. */
export function fillRange(sh: Sheet, rc: Rect, dir: 'down' | 'right'): Sheet {
  const edits: CellEdit[] = [];
  const pairs: { from: { r: number; c: number }; to: { r: number; c: number } }[] = [];
  const fmt = { ...sh.fmt };
  if (dir === 'down') {
    for (let c = rc.c1; c <= rc.c2; c++) {
      const src = getRaw(sh, rc.r1, c);
      for (let r = rc.r1 + 1; r <= rc.r2; r++) {
        edits.push({ r, c, raw: isFormula(src) ? shiftFormula(src, r - rc.r1, 0) : src });
        const f = sh.fmt[fmtKey(rc.r1, c)];
        if (f) fmt[fmtKey(r, c)] = f;
        pairs.push({ from: { r: rc.r1, c }, to: { r, c } });
      }
    }
  } else {
    for (let r = rc.r1; r <= rc.r2; r++) {
      const src = getRaw(sh, r, rc.c1);
      for (let c = rc.c1 + 1; c <= rc.c2; c++) {
        edits.push({ r, c, raw: isFormula(src) ? shiftFormula(src, 0, c - rc.c1) : src });
        const f = sh.fmt[fmtKey(r, rc.c1)];
        if (f) fmt[fmtKey(r, c)] = f;
        pairs.push({ from: { r, c: rc.c1 }, to: { r, c } });
      }
    }
  }
  const filled = withNotes(setCells({ ...sh, fmt }, edits), pairs);
  const vert = dir === 'down';
  const sRc = vert ? { ...rc, r2: rc.r1 } : { ...rc, c2: rc.c1 };
  const dRc = vert ? { ...rc, r1: rc.r1 + 1 } : { ...rc, c1: rc.c1 + 1 };
  return fillRules(fillMerges(filled, sRc, dRc, vert), sRc, dRc, vert);
}

/** Drag-fill: extends `src` into `dst` (same width/height, adjacent) with Excel-like series. */
/** Lists that autofill continues like Excel's custom lists (a single seed cell cycles through them). */
const FILL_LISTS: string[][] = [
  ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'],
  ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'],
];
function listStep(seed: string, k: number): string | null {
  const t = seed.trim();
  for (const l of FILL_LISTS) {
    const i = l.findIndex((x) => x.toLowerCase() === t.toLowerCase());
    if (i < 0) continue;
    const out = l[(((i + k) % l.length) + l.length) % l.length];
    return t === t.toUpperCase() && /[A-Za-z]/.test(t) ? out.toUpperCase() : t === t.toLowerCase() && /[A-Za-z]/.test(t) ? out.toLowerCase() : out;
  }
  return null;
}

/** Fill the rectangle `dst` from `src` (drag the fill handle). `copy` (Ctrl held) repeats the cells without continuing a series. */
export function autoFill(sh: Sheet, src: Rect, dst: Rect, copy = false): Sheet {
  const edits: CellEdit[] = [];
  const pairs: { from: { r: number; c: number }; to: { r: number; c: number } }[] = [];
  const fmt = { ...sh.fmt };
  const vertical = dst.c1 === src.c1 && dst.c2 === src.c2;
  const h = src.r2 - src.r1 + 1;
  const w = src.c2 - src.c1 + 1;
  const lines = vertical ? w : h;
  for (let line = 0; line < lines; line++) {
    const cells: { r: number; c: number }[] = [];
    if (vertical) for (let r = src.r1; r <= src.r2; r++) cells.push({ r, c: src.c1 + line });
    else for (let c = src.c1; c <= src.c2; c++) cells.push({ r: src.r1 + line, c });
    const raws = cells.map((p) => getRaw(sh, p.r, p.c));
    const nums = raws.map((x) => (isFormula(x) ? null : parseStoredNumber(x)));
    const allNum = !copy && nums.every((x) => x !== null) && raws.length >= 2;
    const step = allNum ? (nums[nums.length - 1]! - nums[0]!) / (nums.length - 1) : 0;
    const forward = vertical ? dst.r1 > src.r2 : dst.c1 > src.c2;
    const count = vertical ? dst.r2 - dst.r1 + 1 : dst.c2 - dst.c1 + 1;
    for (let k = 0; k < count; k++) {
      const target = vertical ? { r: forward ? dst.r1 + k : dst.r2 - k, c: cells[0].c } : { r: cells[0].r, c: forward ? dst.c1 + k : dst.c2 - k };
      const n = lines && raws.length;
      const srcIdx = forward ? k % n : (n - 1 - (k % n)) % n;
      const sc = cells[srcIdx];
      let raw = raws[srcIdx];
      const dr = target.r - sc.r;
      const dc = target.c - sc.c;
      if (isFormula(raw)) raw = shiftFormula(raw, dr, dc);
      else if (allNum) {
        const idx = forward ? nums.length + k : -(k + 1);
        raw = String(Number((nums[0]! + step * idx).toPrecision(12)));
      } else if (raws.length === 1 && !copy) {
        const lst = listStep(raw, forward ? k + 1 : -(k + 1));
        const m = lst !== null ? null :  /^(.*?)(\d+)$/.exec(raw);
        if (lst !== null) raw = lst;
        else if (m && !parseStoredNumber(raw)) raw = m[1] + String(Number(m[2]) + (forward ? k + 1 : -(k + 1))).padStart(m[2].length, '0');
      }
      edits.push({ r: target.r, c: target.c, raw });
      const f = sh.fmt[fmtKey(sc.r, sc.c)];
      if (f) fmt[fmtKey(target.r, target.c)] = f;
      pairs.push({ from: sc, to: target });
    }
  }
  return fillRules(fillMerges(withNotes(setCells({ ...sh, fmt }, edits), pairs), src, dst, vertical), src, dst, vertical);
}

// ------------------------------------------------------------- data tools

export interface SortKey {
  col: number;
  asc: boolean;
  /** sort on the cell's fill or font colour instead of its value: the rows with `color` go first (or last, `onTop` false); the rest keep their order */
  by?: 'bg' | 'fg';
  color?: string;
  onTop?: boolean;
}

const norm = (c: string | undefined) => (c ?? '').trim().toLowerCase();
/** The fill / font colour typed into a cell (conditional formatting is not included); "" when there is none. */
export const cellColor = (sh: Sheet, r: number, c: number, by: 'bg' | 'fg'): string => norm(sh.fmt[fmtKey(r, c)]?.[by]);

/** The colours used in a column (below the header row), with how many cells use each; "" = no colour. */
export function distinctColors(sh: Sheet, col: number, by: 'bg' | 'fg', fromRow: number, toRow: number): { color: string; count: number }[] {
  const m = new Map<string, number>();
  for (let r = fromRow; r <= toRow; r++) {
    const k = cellColor(sh, r, col, by);
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return [...m].map(([color, count]) => ({ color, count })).sort((a, b) => (a.color === '' ? 1 : b.color === '' ? -1 : b.count - a.count));
}

/** Sorts the rows of `rc` by the keys (absolute columns). Rows move with their formats. */
/** Sorting or de-duplicating rows would scramble merged blocks (Excel refuses too). */
export const mergesBlockSort = (sh: Sheet, rc: Rect): boolean => !!sh.merges?.some((m) => rectsTouch(m, rc));

export function sortRange(sh: Sheet, wb: Workbook, si: number, rc: Rect, keys: SortKey[], hasHeader: boolean): Sheet {
  if (mergesBlockSort(sh, rc)) return sh;
  const start = hasHeader ? rc.r1 + 1 : rc.r1;
  if (start >= rc.r2 || !keys.length) return sh;
  const idx: number[] = [];
  for (let r = start; r <= rc.r2; r++) idx.push(r);
  const val = (r: number, c: number): Val => wb.get(si, r, c);
  const cmp = (a: number, b: number) => {
    for (const k of keys) {
      if (k.by) {
        const want = norm(k.color);
        const ma = cellColor(sh, a, k.col, k.by) === want;
        const mb = cellColor(sh, b, k.col, k.by) === want;
        if (ma !== mb) return ma === (k.onTop !== false) ? -1 : 1;
        continue;
      }
      const x = val(a, k.col);
      const y = val(b, k.col);
      const bx = x === null || x === '';
      const by = y === null || y === '';
      if (bx || by) {
        if (bx && by) continue;
        return bx ? 1 : -1; // blanks always last
      }
      const c = compareVals(isErr(x) ? String(x) : x, isErr(y) ? String(y) : y);
      if (c !== 0) return k.asc ? c : -c;
    }
    return a - b;
  };
  const order = idx.slice().sort(cmp);
  const ed = editor(sh.data);
  const fmt = { ...sh.fmt };
  order.forEach((srcR, i) => {
    const dstR = start + i;
    const row = ed.row(dstR);
    for (let c = rc.c1; c <= rc.c2; c++) {
      let raw = getRaw(sh, srcR, c);
      if (isFormula(raw)) raw = shiftFormula(raw, dstR - srcR, 0);
      put(row, c, raw);
      const f = sh.fmt[fmtKey(srcR, c)];
      if (f) fmt[fmtKey(dstR, c)] = f;
      else delete fmt[fmtKey(dstR, c)];
    }
  });
  return { ...sh, data: ed.done(), fmt, ...moveNotes(sh, rc, order.map((srcR, i) => [srcR, start + i] as [number, number]), start, rc.r2) };
}

/** Notes travel with their rows when rows are re-ordered (sort) or squeezed together (remove duplicates); rows past the end lose theirs. */
function moveNotes(sh: Sheet, rc: Rect, moves: [number, number][], r1: number, r2: number): { notes?: Record<string, string> } {
  if (!sh.notes) return {};
  const notes = { ...sh.notes };
  for (const k of Object.keys(notes)) {
    const [r, c] = k.split(',').map(Number);
    if (r >= r1 && r <= r2 && c >= rc.c1 && c <= rc.c2) delete notes[k];
  }
  for (const [from, to] of moves) {
    for (let c = rc.c1; c <= rc.c2; c++) {
      const n = sh.notes[fmtKey(from, c)];
      if (n !== undefined) notes[fmtKey(to, c)] = n;
    }
  }
  return { notes: Object.keys(notes).length ? notes : undefined };
}

export function removeDuplicates(sh: Sheet, wb: Workbook, si: number, rc: Rect, cols: number[], hasHeader: boolean): { sheet: Sheet; removed: number } {
  if (mergesBlockSort(sh, rc)) return { sheet: sh, removed: 0 };
  const start = hasHeader ? rc.r1 + 1 : rc.r1;
  const seen = new Set<string>();
  const keep: number[] = [];
  for (let r = start; r <= rc.r2; r++) {
    const key = cols.map((c) => String(wb.get(si, r, c) ?? '').toLowerCase()).join('\u0001');
    if (seen.has(key)) continue;
    seen.add(key);
    keep.push(r);
  }
  const removed = rc.r2 - start + 1 - keep.length;
  if (!removed) return { sheet: sh, removed: 0 };
  const ed = editor(sh.data);
  const fmt = { ...sh.fmt };
  keep.forEach((srcR, i) => {
    const dstR = start + i;
    if (dstR === srcR) return;
    const row = ed.row(dstR);
    for (let c = rc.c1; c <= rc.c2; c++) {
      let raw = getRaw(sh, srcR, c);
      if (isFormula(raw)) raw = shiftFormula(raw, dstR - srcR, 0);
      put(row, c, raw);
      const f = sh.fmt[fmtKey(srcR, c)];
      if (f) fmt[fmtKey(dstR, c)] = f;
      else delete fmt[fmtKey(dstR, c)];
    }
  });
  for (let r = start + keep.length; r <= rc.r2; r++) {
    const row = ed.row(r);
    for (let c = rc.c1; c <= rc.c2; c++) {
      row[c] = '';
      delete fmt[fmtKey(r, c)];
    }
  }
  return { sheet: { ...sh, data: ed.done(), fmt, ...moveNotes(sh, rc, keep.map((srcR, i) => [srcR, start + i] as [number, number]), start, rc.r2) }, removed };
}

export interface FindOpts {
  text: string;
  matchCase: boolean;
  whole: boolean;
  inFormulas: boolean;
}

/** All cells whose text (or formula) matches. */
export function findCells(sh: Sheet, wb: Workbook, si: number, o: FindOpts, within?: Rect): { r: number; c: number }[] {
  if (!o.text) return [];
  const needle = o.matchCase ? o.text : o.text.toLowerCase();
  const out: { r: number; c: number }[] = [];
  for (let r = within?.r1 ?? 0; r < sh.data.length && r <= (within?.r2 ?? Infinity); r++) {
    const row = sh.data[r];
    for (let c = within?.c1 ?? 0; c < row.length && c <= (within?.c2 ?? Infinity); c++) {
      if (row[c] === '') continue;
      const hay0 = o.inFormulas ? (row[c][0] === "'" ? row[c].slice(1) : row[c]) : wb.text(si, r, c);
      const hay = o.matchCase ? hay0 : hay0.toLowerCase();
      if (o.whole ? hay === needle : hay.includes(needle)) out.push({ r, c });
    }
  }
  return out;
}

export function replaceInCells(sh: Sheet, cells: { r: number; c: number }[], o: FindOpts, to: string): Sheet {
  const re = new RegExp(o.text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), o.matchCase ? 'g' : 'gi');
  const edits: CellEdit[] = cells.map(({ r, c }) => {
    const raw = getRaw(sh, r, c);
    const body = raw[0] === "'" ? raw.slice(1) : raw;
    const next = o.whole ? to : body.replace(re, () => to);
    const p = isFormula(raw) ? { raw: next } : parseTyped(next);
    return { r, c, raw: p.raw };
  });
  return setCells(sh, edits);
}

// --------------------------------------------------------- CSV / tables

export function sheetFromMatrix(id: string, name: string, rows: string[][], rtl: boolean): Sheet {
  const sh = newSheet(id, name, rtl);
  const data: string[][] = [];
  const fmt: Record<string, SheetFmt> = {};
  rows.forEach((row, r) => {
    data.push(
      row.map((cell, c) => {
        const p = importCell(cell);
        if (p.fmt) fmt[fmtKey(r, c)] = p.fmt;
        return p.raw;
      }),
    );
  });
  const b = { rows: data.length, cols: data.reduce((m, r) => Math.max(m, r.length), 0) };
  return { ...sh, data, fmt, rows: Math.max(100, b.rows + 30), cols: Math.max(26, b.cols + 4) };
}

export function sheetFromCsv(id: string, name: string, text: string, parse: (t: string) => string[][], rtl: boolean): Sheet {
  return sheetFromMatrix(id, name, parse(text), rtl);
}

export function sheetFromTable(id: string, table: Table, rtl: boolean): Sheet {
  const rows: string[][] = [table.columns.map((c) => c.name), ...table.rows.map((r) => r.map((v) => (v === null || v === undefined ? '' : String(v))))];
  const sh = sheetFromMatrix(id, table.name, rows, rtl);
  // text columns keep their text exactly
  const data = sh.data.map((row, r) =>
    r === 0
      ? row
      : row.map((raw, c) => {
          const col = table.columns[c];
          if (!col) return raw;
          const orig = table.rows[r - 1][c];
          if (col.type === 'text' && orig !== null && orig !== undefined) {
            const s = String(orig);
            return /^[=']/.test(s) || parseStoredNumber(s) !== null || /^(TRUE|FALSE)$/.test(s) || /^\d{4}[-/]\d{1,2}[-/]\d{1,2}$/.test(s) ? "'" + s : s;
          }
          return raw;
        }),
  );
  const fmt = { ...sh.fmt };
  // bold header row
  table.columns.forEach((_, c) => (fmt[fmtKey(0, c)] = { ...(fmt[fmtKey(0, c)] ?? {}), b: true, bg: '#e8edf7' }));
  return { ...sh, data, fmt, source: table.name, freeze: { rows: 1, cols: 0 } };
}

export interface ExportOptions {
  asDisplayed: boolean;
  /** include hidden / filtered-out rows and hidden columns */
  all?: boolean;
}

/** Values of the used area as strings (dates become text; numbers keep full precision unless asDisplayed). */
export function exportMatrix(sh: Sheet, wb: Workbook, si: number, rc?: Rect, o: ExportOptions = { asDisplayed: false }): string[][] {
  const b = usedBounds(sh);
  const area = rc ?? { r1: 0, c1: 0, r2: Math.max(0, b.rows - 1), c2: Math.max(0, b.cols - 1) };
  const out: string[][] = [];
  for (let r = area.r1; r <= area.r2; r++) {
    if (!o.all && (sh.hiddenRows.includes(r) || isFilteredOut(sh, wb, si, r))) continue;
    const row: string[] = [];
    for (let c = area.c1; c <= area.c2; c++) {
      if (!o.all && sh.hiddenCols.includes(c)) continue;
      const v = wb.get(si, r, c);
      const f = sh.fmt[fmtKey(r, c)];
      if (o.asDisplayed) row.push(wb.text(si, r, c));
      else if (v === null) row.push('');
      else if (isErr(v)) row.push(v.code);
      else if (typeof v === 'number') row.push(f?.nf === 'date' ? formatDate(v, false, v % 1 !== 0) : f?.nf === 'jdate' ? formatDate(v, true, v % 1 !== 0) : f?.nf === 'time' ? wb.text(si, r, c) : String(parseFloat(v.toPrecision(15))));
      else if (typeof v === 'boolean') row.push(v ? 'TRUE' : 'FALSE');
      else row.push(v);
    }
    out.push(row);
  }
  return out;
}

export function matrixToCsv(rows: string[][], delimiter = ',', bom = true, safe = false): string {
  if (safe) rows = rows.map((r) => r.map((c) => (/^[=+\-@\t\r]/.test(c) && !(c.replace(/,/g, '').trim() !== '' && isFinite(+c.replace(/,/g, ''))) ? `'${c}` : c)));
  const q = (s: string) => (new RegExp(`[${delimiter === '\t' ? '\\t' : delimiter}"\\r\\n]`).test(s) || s !== s.trim() ? `"${s.replace(/"/g, '""')}"` : s);
  return (bom ? '﻿' : '') + rows.map((r) => r.map(q).join(delimiter)).join('\r\n') + '\r\n';
}

/** Table made from the used area: first row = column names. */
export function sheetToTable(sh: Sheet, wb: Workbook, si: number, name: string): Table {
  const m = exportMatrix(sh, wb, si, undefined, { asDisplayed: false, all: true });
  const header = m[0] ?? [];
  const rows: Cell[][] = m.slice(1).map((r) => r.map((v) => (v === '' ? null : v)));
  const width = Math.max(header.length, ...rows.map((r) => r.length), 0);
  const cols = Array.from({ length: width }, (_, i) => header[i] || `column${i + 1}`);
  return tableFromResult(name, cols, rows.map((r) => Array.from({ length: width }, (_, i) => r[i] ?? null)));
}

// ----------------------------------------------------------------- filter

export function isFilteredOut(sh: Sheet, wb: Workbook, si: number, r: number): boolean {
  const f = sh.filter;
  if (!f || r <= f.row) return false;
  for (const [cs, hidden] of Object.entries(f.hidden)) {
    if (!hidden.length) continue;
    if (hidden.includes(wb.text(si, r, +cs))) return true;
  }
  if (f.colors) {
    for (const [cs, k] of Object.entries(f.colors)) if (cellColor(sh, r, +cs, k.by) !== norm(k.color)) return true;
  }
  if (f.linked) {
    for (const [cs, ref] of Object.entries(f.linked)) {
      const test = linkedCriterion(wb, si, ref);
      if (test && !test(wb.get(si, r, +cs))) return true;
    }
  }
  return false;
}

/** Resolves "Sheet2!A1:A5" / "'My sheet'!$B$2" / "A1" (relative to sheet si) to a sheet index and a rectangle. */
export function parseLinkRange(wb: Workbook, si: number, ref: string): { si: number; rect: Rect } | null {
  const m = /^\s*(?:(?:'((?:[^']|'')+)'|([^'!]+))!)?([^!]+?)\s*$/.exec(ref);
  if (!m) return null;
  const name = m[1] !== undefined ? m[1].replace(/''/g, "'") : m[2];
  let idx = si;
  if (name !== undefined) {
    idx = wb.sheets.findIndex((x) => x.name.toLowerCase() === name.toLowerCase());
    if (idx < 0) return null;
  }
  const rect = parseRangeText(m[3], wb.sheets[idx].data.length || 1, wb.sheets[idx].cols);
  return rect ? { si: idx, rect } : null;
}

/** Single-cell form of parseLinkRange: [sheet index, row, col]. */
export function parseLinkRef(wb: Workbook, si: number, ref: string): [number, number, number] | null {
  const p = parseLinkRange(wb, si, ref);
  return p && p.rect.r1 === p.rect.r2 && p.rect.c1 === p.rect.c2 ? [p.si, p.rect.r1, p.rect.c1] : null;
}

const linkCache = new WeakMap<Workbook, Map<string, ((v: Val) => boolean) | null>>();

/** Row test for a column linked to a cell or a range: a value passes when it satisfies ANY non-empty cell (OR); null = no filtering (bad reference or all cells empty). */
function linkedCriterion(wb: Workbook, si: number, ref: string): ((v: Val) => boolean) | null {
  let cache = linkCache.get(wb);
  if (!cache) linkCache.set(wb, (cache = new Map()));
  const key = si + '|' + ref;
  if (cache.has(key)) return cache.get(key)!;
  const tests: ((v: Val) => boolean)[] = [];
  const p = parseLinkRange(wb, si, ref);
  if (p) {
    const { rect } = p;
    const r2 = Math.min(rect.r2, Math.max(wb.sheets[p.si].data.length - 1, rect.r1));
    for (let r = rect.r1; r <= r2; r++) {
      for (let c = rect.c1; c <= rect.c2; c++) {
        const v = wb.get(p.si, r, c);
        if (v === null || v === '' || isErr(v)) continue;
        try { tests.push(makeCriterion(v)); } catch { /* skip */ }
      }
    }
  }
  const out = tests.length ? (v: Val) => tests.some((t) => t(v)) : null;
  cache.set(key, out);
  return out;
}

/** Distinct displayed values of a column below the filter header, with counts. */
export function distinctValues(sh: Sheet, wb: Workbook, si: number, col: number, limit = 1000): { value: string; count: number }[] {
  const f = sh.filter;
  const m = new Map<string, number>();
  for (let r = (f?.row ?? 0) + 1; r < sh.data.length; r++) {
    const t = wb.text(si, r, col);
    m.set(t, (m.get(t) ?? 0) + 1);
    if (m.size > limit) break;
  }
  return Array.from(m, ([value, count]) => ({ value, count })).sort((a, b) => compareVals(a.value, b.value));
}

// ------------------------------------------------------- selection summary

export function summarize(wb: Workbook, si: number, rc: Rect, cap = 200_000): { count: number; nums: number; sum: number; min: number; max: number } {
  let count = 0;
  let nums = 0;
  let sum = 0;
  let min = Infinity;
  let max = -Infinity;
  const sh = wb.sheets[si];
  const r2 = Math.min(rc.r2, sh.data.length - 1);
  let seen = 0;
  for (let r = rc.r1; r <= r2; r++) {
    const row = sh.data[r];
    if (!row) continue;
    const c2 = Math.min(rc.c2, row.length - 1);
    for (let c = rc.c1; c <= c2; c++) {
      if (row[c] === '') continue;
      if (++seen > cap) return { count, nums, sum, min: nums ? min : 0, max: nums ? max : 0 };
      const v = wb.get(si, r, c);
      if (v === null) continue;
      count++;
      if (typeof v === 'number') {
        nums++;
        sum += v;
        if (v < min) min = v;
        if (v > max) max = v;
      }
    }
  }
  return { count, nums, sum, min: nums ? min : 0, max: nums ? max : 0 };
}


/**
 * Sheet protection check: would going from `a` to `b` change a locked cell or the layout of a protected sheet?
 * Unlocked cells (format "lock: false") stay editable, like Excel.
 */
export function protectViolation(a: Sheet, b: Sheet): boolean {
  if (!a.protect || !b.protect) return false;
  if (a === b) return false;
  if (a.rows !== b.rows || a.cols !== b.cols) return true;
  for (const k of ['merges', 'cf', 'dv', 'charts', 'filter', 'names', 'notes', 'freeze', 'colW', 'rowH', 'hiddenRows', 'hiddenCols', 'writeOnce', 'protectPass'] as const) {
    if (a[k] !== b[k] && JSON.stringify(a[k] ?? null) !== JSON.stringify(b[k] ?? null)) return true;
  }
  const unlocked = (sh: Sheet, r: number, c: number) => sh.fmt[fmtKey(r, c)]?.lock === false;
  // write-once ranges: editable only while the cell is still empty
  const open = (sh: Sheet, r: number, c: number) => unlocked(sh, r, c) || (!!sh.writeOnce?.some((q) => r >= q.r1 && r <= q.r2 && c >= q.c1 && c <= q.c2) && (sh.data[r]?.[c] ?? '') === '');
  const n = Math.max(a.data.length, b.data.length);
  for (let r = 0; r < n; r++) {
    const x = a.data[r];
    const y = b.data[r];
    if (x === y) continue;
    const w = Math.max(x?.length ?? 0, y?.length ?? 0);
    for (let c = 0; c < w; c++) if ((x?.[c] ?? '') !== (y?.[c] ?? '') && !open(a, r, c)) return true;
  }
  const keys = new Set([...Object.keys(a.fmt), ...Object.keys(b.fmt)]);
  for (const k of keys) {
    if (a.fmt[k] === b.fmt[k]) continue;
    if (JSON.stringify(a.fmt[k] ?? null) === JSON.stringify(b.fmt[k] ?? null)) continue;
    const [r, c] = k.split(',').map(Number);
    if (!unlocked(a, r, c) || b.fmt[k]?.lock !== false) return true;
  }
  return false;
}

/** Indices (rows or columns) a group covers. */
export const groupSpan = (g: { axis: 'row' | 'col'; rect: Rect }): [number, number] => (g.axis === 'row' ? [g.rect.r1, g.rect.r2] : [g.rect.c1, g.rect.c2]);

export function groupCollapsed(sh: Sheet, g: { axis: 'row' | 'col'; rect: Rect }): boolean {
  const [a, b] = groupSpan(g);
  const hid = g.axis === 'row' ? sh.hiddenRows : sh.hiddenCols;
  for (let i = a; i <= b; i++) if (!hid.includes(i)) return false;
  return true;
}

/** Excel's Group / Ungroup / Collapse / Expand for rows and columns. */
export function groupOp(sh: Sheet, op: 'group' | 'ungroup' | 'collapse' | 'expand' | 'collapseAll' | 'expandAll', axis: 'row' | 'col', a: number, b: number): Sheet {
  const list = sh.groups ?? [];
  const mine = (g: { axis: 'row' | 'col' }) => g.axis === axis;
  const overlap = (g: { axis: 'row' | 'col'; rect: Rect }) => mine(g) && groupSpan(g)[0] <= b && groupSpan(g)[1] >= a;
  const setHidden = (x: Sheet, ids: number[], hide: boolean, ax: 'row' | 'col' = axis): Sheet => {
    const k2 = ax === 'row' ? 'hiddenRows' : 'hiddenCols';
    const cur = new Set(x[k2]);
    for (const i of ids) hide ? cur.add(i) : cur.delete(i);
    return { ...x, [k2]: [...cur].sort((p, q) => p - q) };
  };
  const ids = (g: { axis: 'row' | 'col'; rect: Rect }) => {
    const [x, y] = groupSpan(g);
    return Array.from({ length: y - x + 1 }, (_, i) => x + i);
  };
  if (op === 'group') {
    if (list.some((g) => mine(g) && groupSpan(g)[0] === a && groupSpan(g)[1] === b)) return sh;
    const rect: Rect = axis === 'row' ? { r1: a, r2: b, c1: 0, c2: 0 } : { r1: 0, r2: 0, c1: a, c2: b };
    return { ...sh, groups: [...list, { axis, rect }] };
  }
  if (op === 'ungroup') {
    // remove the innermost group touching the selection
    const hit = list.filter(overlap).sort((p, q) => groupSpan(p)[1] - groupSpan(p)[0] - (groupSpan(q)[1] - groupSpan(q)[0]))[0];
    if (!hit) return sh;
    const rest = list.filter((g) => g !== hit);
    const out = setHidden(sh, ids(hit), false);
    return { ...out, groups: rest.length ? rest : undefined };
  }
  if (op === 'collapse' || op === 'expand') {
    const hit = list.filter(overlap).sort((p, q) => groupSpan(p)[1] - groupSpan(p)[0] - (groupSpan(q)[1] - groupSpan(q)[0]))[0];
    return hit ? setHidden(sh, ids(hit), op === 'collapse') : sh;
  }
  let out = sh;
  for (const g of list) out = setHidden(out, ids(g), op === 'collapseAll', g.axis);
  return out;
}

/** Excel-like cell styles (Home ▸ Cell styles): a named bundle of formats. */
export const CELL_STYLES: { id: string; en: string; fa: string; fmt: Partial<SheetFmt> }[] = [
  { id: 'normal', en: 'Normal', fa: 'عادی', fmt: {} },
  { id: 'good', en: 'Good', fa: 'خوب', fmt: { bg: '#c6efce', fg: '#006100' } },
  { id: 'bad', en: 'Bad', fa: 'بد', fmt: { bg: '#ffc7ce', fg: '#9c0006' } },
  { id: 'neutral', en: 'Neutral', fa: 'خنثی', fmt: { bg: '#ffeb9c', fg: '#9c5700' } },
  { id: 'input', en: 'Input', fa: 'ورودی', fmt: { bg: '#ffcc99', fg: '#3f3f76', bds: 'tblr' } },
  { id: 'calc', en: 'Calculation', fa: 'محاسبه', fmt: { bg: '#f2f2f2', fg: '#fa7d00', b: true, bds: 'tblr' } },
  { id: 'check', en: 'Check cell', fa: 'سلول کنترل', fmt: { bg: '#a5a5a5', fg: '#ffffff', b: true, bds: 'tblr', bdw: 2 } },
  { id: 'warn', en: 'Warning text', fa: 'هشدار', fmt: { fg: '#ff0000' } },
  { id: 'note', en: 'Note', fa: 'یادداشت', fmt: { bg: '#ffffcc', fg: '#000000', bds: 'tblr' } },
  { id: 'title', en: 'Title', fa: 'عنوان', fmt: { b: true, fs: 18, fg: '#1f3864' } },
  { id: 'h1', en: 'Heading 1', fa: 'سرفصل ۱', fmt: { b: true, fs: 15, fg: '#1f3864', bds: 'b', bdw: 2, bdc: '#4472c4' } },
  { id: 'h2', en: 'Heading 2', fa: 'سرفصل ۲', fmt: { b: true, fs: 13, fg: '#1f3864', bds: 'b', bdw: 2, bdc: '#8faadc' } },
  { id: 'h3', en: 'Heading 3', fa: 'سرفصل ۳', fmt: { b: true, fs: 13, fg: '#1f3864', bds: 'b', bdc: '#8faadc' } },
  { id: 'total', en: 'Total', fa: 'جمع کل', fmt: { b: true, bds: 'tb', bdw: 2, bdc: '#4472c4' } },
  { id: 'accent1', en: 'Accent 1', fa: 'تأکید ۱', fmt: { bg: '#4472c4', fg: '#ffffff', b: true } },
  { id: 'accent2', en: 'Accent 2', fa: 'تأکید ۲', fmt: { bg: '#ed7d31', fg: '#ffffff', b: true } },
  { id: 'accent3', en: 'Accent 3', fa: 'تأکید ۳', fmt: { bg: '#70ad47', fg: '#ffffff', b: true } },
  { id: 'pct', en: 'Percent', fa: 'درصد', fmt: { nf: 'percent', dec: 0 } },
  { id: 'comma', en: 'Comma', fa: 'هزارگان', fmt: { nf: 'number', dec: 0, sep: true } },
  { id: 'money', en: 'Currency', fa: 'ارز', fmt: { nf: 'currency', dec: 2, sep: true } },
];
const STYLE_KEYS: (keyof SheetFmt)[] = ['bg', 'fg', 'b', 'i', 'u', 's', 'fs', 'bds', 'bdw', 'bdc', 'bd', 'nf', 'dec', 'sep', 'cur', 'code'];
export function applyCellStyle(sh: Sheet, rc: Rect, id: string): Sheet {
  const st = CELL_STYLES.find((x) => x.id === id);
  if (!st) return sh;
  const reset: Partial<SheetFmt> = {};
  for (const k of STYLE_KEYS) (reset as Record<string, unknown>)[k] = undefined;
  return patchFmt(sh, rc, { ...reset, ...st.fmt });
}

/**
 * Goal Seek: find the number to put into `change` so that the formula in `target` gives `goal`.
 * Secant steps first, then bracketing + bisection; returns null when no solution is found.
 */
export function goalSeek(sheets: Sheet[], si: number, target: { r: number; c: number }, goal: number, change: { r: number; c: number }): number | null {
  const f = (x: number): number | null => {
    const sh = setCells(sheets[si], [{ r: change.r, c: change.c, raw: String(x) }]);
    const v = new Workbook(sheets.map((o, i) => (i === si ? sh : o))).get(si, target.r, target.c);
    return typeof v === 'number' && isFinite(v) ? v - goal : null;
  };
  const cur = new Workbook(sheets).get(si, change.r, change.c);
  let x0 = typeof cur === 'number' && isFinite(cur) ? cur : 1;
  let f0 = f(x0);
  if (f0 === null) return null;
  const tol = 1e-9 * Math.max(1, Math.abs(goal));
  if (Math.abs(f0) <= tol) return x0;
  let x1 = x0 + (Math.abs(x0) * 0.1 || 1);
  let f1 = f(x1);
  for (let i = 0; i < 60 && f1 !== null; i++) {
    if (Math.abs(f1) <= tol) return +x1.toPrecision(12);
    if (f1 === f0) break;
    const x2 = x1 - (f1 * (x1 - x0)) / (f1 - f0);
    if (!isFinite(x2)) break;
    x0 = x1;
    f0 = f1;
    x1 = x2;
    f1 = f(x1);
  }
  // bracket then bisect
  const base = typeof cur === 'number' ? cur : 0;
  for (let w = 1; w < 1e12; w *= 4) {
    const a = base - w;
    const b = base + w;
    const fa = f(a);
    const fb = f(b);
    if (fa === null || fb === null || fa * fb > 0) continue;
    let lo = a;
    let hi = b;
    let flo = fa;
    for (let i = 0; i < 200; i++) {
      const mid = (lo + hi) / 2;
      const fm = f(mid);
      if (fm === null) return null;
      if (Math.abs(fm) <= tol) return +mid.toPrecision(12);
      if (flo * fm < 0) hi = mid;
      else { lo = mid; flo = fm; }
    }
    return +((lo + hi) / 2).toPrecision(12);
  }
  return null;
}
