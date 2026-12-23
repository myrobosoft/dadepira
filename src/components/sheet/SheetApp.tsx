import { useEffect, useMemo, useRef, useState } from 'react';
import type { ClipboardEvent as RClipboardEvent, KeyboardEvent as RKeyboardEvent } from 'react';
import { flushSync } from 'react-dom';
import { MAX_COLS, MAX_ROWS, cellName, colName, cycleRef, normRect, parseCellRef, parseRangeText, rectName } from '../../core/a1';
import type { Rect } from '../../core/a1';
import { FUNCS, FUNCTION_GROUPS, validateFormula, shiftFormula } from '../../core/formula';
import { openCall, paramsOf, parseCall } from '../../core/formulaArgs';
import { docOf } from '../../core/formulaDocs';
import { csvSafe, downloadBytes, downloadText, safeFileName } from '../../core/exporters';
import { fetchWebText, onlineOn, setOnline, webCsvUrl } from '../../core/online';
import { uid, uniqueName } from '../../core/ids';
import { FunctionsDialog } from '../FunctionsDialog';
import { onUdfChange, udfTrusted } from '../../core/udf';
import { buildPivotSheet, pivotFields } from '../../core/sheetPivot';
import { decodeBytes, detectDelimiter, parseCsv } from '../../core/importers';
import { nowSerial, parseTyped, todaySerial } from '../../core/numfmt';
import type { FmtSpec } from '../../core/numfmt';
import {
  DEFAULT_COL_W,
  DEFAULT_ROW_H,
  Workbook,
  autoFill,
  clearRange,
  distinctColors,
  distinctValues,
  parseLinkRange,
  ensureExtent,
  exportMatrix,
  addRules,
  fillRange,
  mergesBlockSort,
  rulesInside,
  paintMerges,
  findCells,
  fmtKey,
  getEditRaw,
  getRaw,
  expandForMerges,
  makeClip,
  mergeAt,
  mergeCells,
  transposeClip,
  unmergeCells,
  matrixToCsv,
  parseTsv,
  pasteClip,
  moveRefs,
  pasteText,
  patchFmt,
  groupOp,
  goalSeek,
  applyCellStyle,
  groupCollapsed,
  pasteSpecial,
  protectViolation,
  setBorders,
  removeDuplicates,
  renameSheet,
  replaceInCells,
  restructure,
  setCells,
  sheetFromCsv,
  sheetFromTable,
  sheetToTable,
  sortRange,
  summarize,
  usedBounds,
} from '../../core/sheet';
import type { CfRule } from '../../core/sheetRules';
import type { BorderMode, Clip, FindOpts, Sheet, SheetFmt, SortKey } from '../../core/sheet';
import { autoSumPlan, currentRegion, freeSheetName, guessHeader, rangeText, sheetPrintHtml, textToColumns } from '../../core/sheetOps';
import { afterCellsEdited, askConfirm, replaceTable, setActiveSheet, setFunctions, setSheets, toast, updateSheet } from '../../store/actions';
import { getState, useStore } from '../../store/store';
import { CfDialog, DvDialog } from './rulesDialogs';
import { recordChanges } from '../../core/sheetHistory';
import { HistoryDialog } from './historyDialog';
import { DepMapDialog } from './depMapDialog';
import { buildGraph, roles } from '../../core/depmap';
import { ProtectDialog } from './protectDialog';
import { sheetUndo } from '../../store/sheetUndo';
import { macroRecorder } from '../../store/macroRecorder';
import { sheetActive } from '../../store/sheetActive';
import { ChartDialog, SheetChartView } from './chartUi';
import { newChart } from '../../core/sheetCharts';
import type { SheetChart, SheetChartType } from '../../core/sheetCharts';
import { isExcelName, workbookToXlsx, xlsxToSheets } from '../../core/xlsx';
import { noteMacros } from '../projectIO';
import { emptySolverSpec, runSolver } from '../../core/solverSheet';
import { emptyCompareSpec, highlightDiffs, reportMatrix } from '../../core/rangeCompare';
import { RangeCompareDialog } from './RangeCompareDialog';
import { dvAt, dvItems, makeCf, validateInput } from '../../core/sheetRules';
import { PickCtx } from './rangePick';
import { expandStructured, growTables, renameTableRefs, tableMap, makeTable, tableAt, totalRowEdits, validTableName, TABLE_STYLES } from '../../core/tables';
import type { SheetTable } from '../../core/tables';
import { TableDialog } from './pasteLinkDialogs';
import { convertToRange } from '../../core/tables';
import { repRowsOf, saveView, applyView, deleteView } from '../../core/sheet';
import { FormatCellsDialog } from './formatDialog';
import { SpecialDialog, ShapeDialog, MultiShapeBar, GoalSeekDialog, SolverDialog, LinkDialog, PageSetupDialog, PasteSpecialDialog, SubtotalDialog, DataTableDialog, ScenarioDialog, ConsolidateDialog, CompareDialog, ErrorCheckDialog, EvaluateDialog } from './pasteLinkDialogs';
import { applySubtotal, hasSubtotals, removeSubtotals } from '../../core/subtotal';
import { flashFill } from '../../core/flashFill';
import { Slicers } from './Slicers';
import { consolidate } from '../../core/consolidate';
import { compareSheets, compareSummary, compareTitles } from '../../core/sheetCompare';
import type { ConsFn } from '../../core/consolidate';
import { dependents, precedents } from '../../core/trace';
import { ShapeView } from '../ShapeView';
import { alignBoxes, arrange, breakApart, defaultShape, mergeCandidates, mergeShapes } from '../../core/shapes';
const shapeItems = (sh: { charts?: SheetChart[] }) => (sh.charts ?? []).filter((c) => c.shape).map((c) => ({ id: c.id, rect: { x: c.x, y: c.y, w: c.w, h: c.h }, shape: c.shape! }));
import type { ShapeType } from '../../core/shapes';
import { findSpecial, pointsToRects } from '../../core/gotoSpecial';
import type { SpecialKind } from '../../core/gotoSpecial';
import { evalSteps, findIssues, fixIssue, issueLabel } from '../../core/audit';
import { applyScenario, dataTableEdits, scenarioSummary } from '../../core/whatif';
import { keyOf } from '../../core/keys';
import { QuickAnalysisDialog, ViewsDialog, WebCsvDialog, DedupeDialog, FilterPanel, FindPanel, FunctionArgsDialog, FunctionDialog, NamesDialog, type RefSink, NoteDialog, NumFmtDialog, PivotDialog, OpenTableDialog, SaveTableDialog, ShortcutsDialog, SizeDialog, SortDialog, SplitDialog } from './dialogs';
import { buildLayout, nextVisible } from './layout';
import { ShareDialog } from './shareDialog';
import { useCollab } from '../../store/collab';
import { MenuList, Ribbon } from './Ribbon';
import type { MenuItem, RibbonApi } from './Ribbon';
import { SheetGrid, allRects } from './SheetGrid';
import type { EditState, GridHandle, Hit, Sel } from './SheetGrid';
import { useSx } from './sxText';

// ------------------------------------------------------------------ undo / redo (whole sheet list snapshots)


function writeSheets(next: Sheet[], pushUndo: boolean): void {
  const cur = getState().sheets;
  if (next === cur) return;
  if (pushUndo) sheetUndo.push(cur);
  sheetUndo.mark(next);
  setSheets(() => next);
}

// ------------------------------------------------------------------ helpers

interface Ed extends EditState {
  /** "Enter mode": arrow keys leave the cell instead of moving the caret */
  typing: boolean;
  /** worksheet the edit started on (the edit can follow you to other tabs while you point at cells there) */
  sheetId?: string;
}

const mkSel = (r: number, c: number): Sel => ({ anchor: { r, c }, active: { r, c }, rect: { r1: r, c1: c, r2: r, c2: c } });
const foldRects = (sel: Sel, x: Sheet, fn: (x: Sheet, rc: Rect) => Sheet): Sheet => allRects(sel).reduce(fn, x);
const single = (rc: Rect) => rc.r1 === rc.r2 && rc.c1 === rc.c2;
const FMT_KEYS: (keyof SheetFmt)[] = ['lock', 'b', 'i', 'u', 's', 'va', 'ind', 'ff', 'bds', 'bdw', 'bdc', 'al', 'bg', 'fg', 'bd', 'wrap', 'fs', 'nf', 'dec', 'sep', 'cur', 'code'];
const norm = (t: string) => t.replace(/\r\n/g, '\n').replace(/\n+$/, '');
const OPERATOR_END = /[=(,+\-*/^&<>;]$/;

let measureCtx: CanvasRenderingContext2D | null = null;
function textWidth(text: string, font: string): number {
  if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d');
  if (!measureCtx) return text.length * 7.5;
  measureCtx.font = font;
  let w = 0;
  for (const line of text.split('\n')) w = Math.max(w, measureCtx.measureText(line).width);
  return w;
}

function fitColumn(sh: Sheet, wb: Workbook, si: number, c: number): number {
  let best = 40;
  const n = Math.min(sh.data.length, 4000);
  for (let r = 0; r < n; r++) {
    if ((sh.data[r]?.[c] ?? '') === '') continue;
    const f = sh.fmt[fmtKey(r, c)];
    const w = textWidth(wb.text(si, r, c), `${f?.i ? 'italic ' : ''}${f?.b ? '700 ' : ''}${f?.fs ?? 13}px system-ui, Tahoma, sans-serif`) + 18 + (sh.filter && r === sh.filter.row && c >= sh.filter.c1 && c <= sh.filter.c2 ? 18 : 0);
    if (w > best) best = w;
  }
  return Math.min(600, Math.ceil(best));
}

/** Height a row needs: one line per line of text (wrapped cells also wrap at the column width), tallest cell wins. */
function fitRow(sh: Sheet, wb: Workbook, si: number, r: number): number {
  let best = 0;
  for (let c = 0; c < Math.min(sh.cols, 200); c++) {
    if ((sh.data[r]?.[c] ?? '') === '') continue;
    const f = sh.fmt[fmtKey(r, c)];
    const fs = f?.fs ?? 13;
    const font = `${f?.i ? 'italic ' : ''}${f?.b ? '700 ' : ''}${fs}px system-ui, Tahoma, sans-serif`;
    const avail = Math.max(20, (sh.colW[c] ?? DEFAULT_COL_W) - 12);
    let lines = 0;
    for (const line of wb.text(si, r, c).split('\n')) lines += f?.wrap ? Math.max(1, Math.ceil(textWidth(line, font) / avail)) : 1;
    best = Math.max(best, Math.ceil(lines * fs * 1.4 + 7));
  }
  return Math.max(DEFAULT_ROW_H, Math.min(600, best));
}

const TAB_COLORS: [string, string, string][] = [['none', 'بدون رنگ', ''], ['red', 'قرمز', '#e5484d'], ['orange', 'نارنجی', '#f5a524'], ['green', 'سبز', '#30a46c'], ['blue', 'آبی', '#3b82f6'], ['purple', 'بنفش', '#8e4ec6']];

function jumpTarget(sh: Sheet, from: { r: number; c: number }, dr: number, dc: number, hiddenRow: (r: number) => boolean, hiddenCol: (c: number) => boolean): { r: number; c: number } {
  const has = (r: number, c: number) => getRaw(sh, r, c) !== '';
  const inb = (r: number, c: number) => r >= 0 && c >= 0 && r < sh.rows && c < sh.cols;
  let r = from.r;
  let c = from.c;
  const step = () => {
    r += dr;
    c += dc;
  };
  const nr = r + dr;
  const nc = c + dc;
  if (!inb(nr, nc)) return from;
  if (has(r, c) && has(nr, nc)) {
    while (inb(r + dr, c + dc) && has(r + dr, c + dc)) step();
    return { r, c };
  }
  step();
  while (inb(r + dr, c + dc) && !has(r, c)) step();
  void hiddenRow;
  void hiddenCol;
  return { r, c };
}

const sheetNameOk = (name: string) => name.trim() !== '' && name.length <= 60 && !/[[\]:*?/\\'!]/.test(name);

// ------------------------------------------------------------------ component

export function SheetApp() {
  const s = useSx();
  const lang = useStore((st) => st.lang);
  const sheets = useStore((st) => st.sheets);
  const activeId = useStore((st) => st.activeSheetId);
  const tables = useStore((st) => st.tables);
  const si = Math.max(0, sheets.findIndex((x) => x.id === activeId));
  const sh = sheets[si];
  const [udfVer, setUdfVer] = useState(0);
  useEffect(() => onUdfChange(() => setUdfVer((v) => v + 1)), []);
  const udfCount = useStore((st) => st.functions.length); // functions, macros and the library: all are code that needs the user's permission
  const [, setRecTick] = useState(0);
  useEffect(() => macroRecorder.subscribe(() => setRecTick((x) => x + 1)), []);
  const wb = useMemo(() => new Workbook(sheets), [sheets, udfVer]); // eslint-disable-line react-hooks/exhaustive-deps
  const [zoom, setZoom] = useState(100);
  const z = zoom / 100;
  const layout = useMemo(() => buildLayout(sh, wb, si, z), [sh, wb, si, z]);
  const cfFn = useMemo(() => {
    const u = usedBounds(sh);
    return makeCf(sh.cf, { get: (r, c) => wb.get(si, r, c), evalAt: (f, r, c) => wb.evalAt(si, f, r, c) }, u.rows, u.cols);
  }, [sh, wb, si]);
  /** list sources and custom rules read the workbook as it is now */
  const dvHost = (pending?: { r: number; c: number; raw: string }) => {
    const st = S.current;
    // a custom rule must see the value being typed (as in Excel), so it is evaluated on a copy of the workbook that already holds it
    const evalWb = pending ? new Workbook(st.sheets.map((x) => (x.id === st.sh.id ? setCells(x, [pending]) : x))) : st.wb;
    return {
      range: (name: string | null, rc: Rect) => {
        const i = name === null ? st.si : st.wb.sheets.findIndex((x) => x.name.toLowerCase() === name.toLowerCase());
        const out: ReturnType<typeof st.wb.get>[] = [];
        if (i < 0) return out;
        for (let r = rc.r1; r <= Math.min(rc.r2, rc.r1 + 5000); r++) for (let c = rc.c1; c <= rc.c2; c++) out.push(st.wb.get(i, r, c));
        return out;
      },
      evalAt: (f: string, r: number, c: number) => evalWb.evalAt(st.si, f, r, c),
    };
  };

  const [sel, setSelState] = useState<Sel>(mkSel(0, 0));
  const [edit, setEditState] = useState<Ed | null>(null);
  const [pointRect, setPointRect] = useState<Rect | null>(null);
  const [special, setSpecial] = useState<{ sheetId: string; pts: { r: number; c: number }[] } | null>(null);
  const [trace, setTrace] = useState<{ sheetId: string; items: { rect: Rect; kind: 'prec' | 'dep' }[] } | null>(null);
  const [marquee, setMarquee] = useState<Rect | null>(null);
  const [painting, setPainting] = useState(false);
  const [showRoles, setShowRoles] = useState(false);
  useEffect(() => { if (sh) sheetActive.set(sh.id, sel.active.r, sel.active.c); }, [sh?.id, sel.active.r, sel.active.c]); // eslint-disable-line react-hooks/exhaustive-deps
  const collab = useCollab();
  const peerAt = useMemo(() => {
    const m = new Map<string, { name: string; color: string }>();
    for (const h of collab.here) {
      if (h.sheet !== sh.name || !h.cell) continue;
      const rc = parseCellRef(h.cell);
      if (!rc) continue;
      let x = 0;
      for (const ch of h.id) x = (x * 31 + ch.charCodeAt(0)) % 360;
      m.set(`${rc.r},${rc.c}`, { name: h.name, color: `hsl(${x} 70% 42%)` });
    }
    return m.size ? (r: number, c: number) => m.get(`${r},${c}`) : undefined;
  }, [collab.here, sh.name]);
  const roleOf = useMemo(() => {
    if (!showRoles) return undefined;
    const rl = roles(buildGraph(sheets));
    return (r: number, c: number) => rl.role({ s: si, r, c });
  }, [showRoles, sheets, si]);
  const [dlg, setDlg] = useState<null | { kind: 'sort' | 'webcsv' | 'views' | 'quick' | 'size' | 'dedupe' | 'split' | 'fn' | 'open' | 'save' | 'keys' | 'cf' | 'dv' | 'chart' | 'note' | 'names' | 'numfmt' | 'pivot' | 'udf' | 'fnargs' | 'formatCells' | 'pasteSpecial' | 'link' | 'goalSeek' | 'solver' | 'pageSetup' | 'table' | 'subtotal' | 'errorCheck' | 'evalFormula' | 'consolidate' | 'compare' | 'rangeCmp' | 'dataTable' | 'scenarios' | 'special' | 'shape' | 'history' | 'protect' | 'depmap' | 'share'; arg?: string; args?: string[]; origin?: string; at?: { r: number; c: number } }>(null);
  const [selChart, setSelChart] = useState<string | null>(null);
  const [chartExtra, setChartExtra] = useState<string[]>([]);
  const [find, setFind] = useState<null | { replace: boolean; status: string }>(null);
  const [filterPanel, setFilterPanel] = useState<null | { c: number; x: number; y: number }>(null);
  const [ctx, setCtx] = useState<null | { x: number; y: number; items: MenuItem[] }>(null);
  const [renaming, setRenaming] = useState<null | { id: string; text: string }>(null);

  const grid = useRef<GridHandle>(null);
  const barRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const clipRef = useRef<{ clip: Clip; at: string } | null>(null);
  const sinkRef = useRef<RefSink | null>(null);
  const [picker, setPicker] = useState<{ value: string; set: (v: string) => void } | null>(null);
  const pickerRef = useRef(picker);
  pickerRef.current = picker;
  const startPick = (current: string, set: (v: string) => void) => {
    sinkRef.current = { set: (ref) => setPicker((p) => { if (!p) return p; p.set(ref); return { ...p, value: ref }; }) };
    setPicker({ value: current, set });
  };
  const endPick = () => { sinkRef.current = null; sinkDrag.current = null; setPicker(null); };
  const sinkDrag = useRef<{ r: number; c: number } | null>(null);
  const painterRef = useRef<SheetFmt | undefined>(undefined);
  const painterSrc = useRef<Rect | undefined>(undefined);
  const stickyRef = useRef(false);
  const pointRef = useRef<{ start: number; end: number; anchor: { r: number; c: number }; drag: boolean } | null>(null);
  const cornerRef = useRef<{ r: number; c: number }>({ r: 0, c: 0 });
  const pageRef = useRef(20);
  const selByIdRef = useRef<Record<string, Sel>>({});

  // live values for callbacks that outlive a render
  const L = { sh, si, wb, sel, edit, layout, painting, sheets };
  const S = useRef(L);
  // edit and sel are owned by their setters (they update the ref synchronously); a late render must not roll them back
  S.current = { ...L, edit: S.current.edit, sel: S.current.sel };

  // reset history when the project was replaced from outside
  useEffect(() => {
    sheetUndo.resetIfForeign(sheets);
  }, [sheets]);

  // remember / restore the selection per sheet; clamp to the sheet size
  const prevId = useRef(sh.id);
  useEffect(() => {
    if (prevId.current !== sh.id) {
      selByIdRef.current[prevId.current] = S.current.sel;
      prevId.current = sh.id;
      const next = selByIdRef.current[sh.id] ?? mkSel(0, 0);
      setSelState(next);
      cornerRef.current = { r: next.rect.r2, c: next.rect.c2 };
      // a formula being typed follows you to the other tab (to point at its cells); anything else ends here
      if (!(S.current.edit && S.current.edit.sheetId && S.current.edit.text.startsWith('='))) setEditState(null);
      setMarquee(null);
      setFilterPanel(null);
      setFind((f) => (f ? { ...f, status: '' } : f));
    }
  }, [sh.id]);

  // ---- state setters that also update the live ref immediately
  const setSel = (raw: Sel) => {
    let next = raw;
    const shm = S.current.sh;
    if (shm.merges?.length) {
      const m = mergeAt(shm, raw.active.r, raw.active.c);
      next = { ...raw, rect: expandForMerges(shm, raw.rect), active: m ? { r: m.r1, c: m.c1 } : raw.active };
      if (m && raw.anchor.r === raw.active.r && raw.anchor.c === raw.active.c) next.anchor = next.active;
    }
    S.current.sel = next;
    const { anchor, rect } = next;
    cornerRef.current = { r: anchor.r === rect.r1 ? rect.r2 : rect.r1, c: anchor.c === rect.c1 ? rect.c2 : rect.c1 };
    setSelState(next);
  };
  const setEdit = (e: Ed | null) => {
    S.current.edit = e;
    setEditState(e);
  };

  const commit = (fn: (all: Sheet[]) => Sheet[]) => {
    const before = getState().sheets;
    const next = fn(before);
    const bad = next.some((n, i) => {
      const o = before.find((x) => x.id === n.id) ?? before[i];
      return o && o !== n && protectViolation(o, n);
    });
    if (bad) {
      toast('error', s('This sheet is protected: the cell is locked (or a write-once cell that is already filled). Unprotect the sheet (View ▸ Protect sheet) to change it.', 'این برگه محافظت‌شده است: سلول قفل است (یا سلول یک‌بار‌نوشتنی که قبلاً پر شده). برای تغییر، حفاظت را بردارید (نما ◂ حفاظت برگه).'));
      return;
    }
    for (const n of next) { const o = before.find((x) => x.id === n.id); if (o && o !== n) macroRecorder.note(o, n); }
    macroRecorder.endCommit();
    const logged = next.map((n, i) => { const o = before.find((x) => x.id === n.id) ?? before[i]; return o && o !== n ? recordChanges(o, n) : n; });
    writeSheets(logged, true);
    void afterCellsEdited(before, logged);
  };
  const commitSheet = (fn: (x: Sheet) => Sheet) => commit((all) => {
    const id = S.current.sh.id;
    let changed = false;
    const out = all.map((x) => {
      if (x.id !== id) return x;
      const n0 = fn(x);
      const n = n0 !== x && x.tables?.length ? growTables(x, n0) : n0;
      if (n !== x) changed = true;
      return n;
    });
    return changed ? out : all;
  });

  const rtl = sh.rtl;
  const activeFmt: SheetFmt = sh.fmt[fmtKey(sel.active.r, sel.active.c)] ?? {};

  // ---- selection movement
  const clampRect = (rc: Rect): Rect => rc;
  void clampRect;
  const growIfNeeded = (r: number, c: number) => {
    const cur = S.current.sh;
    if (r >= cur.rows - 1 || c >= cur.cols - 1) writeSheets(getState().sheets.map((x) => (x.id === cur.id ? ensureExtent(x, r < MAX_ROWS ? Math.min(MAX_ROWS - 1, r + 40) : r, c < MAX_COLS ? Math.min(MAX_COLS - 1, c + 4) : c) : x)), false);
  };
  const reveal = (r: number, c: number) => requestAnimationFrame(() => grid.current?.scrollToCell(r, c));

  /** Enter / Tab inside a multi-cell selection walk through the selected cells only (like Excel); false when the selection is a single cell. */
  const cycleSel = (dr: number, dc: number): boolean => {
    const st = S.current;
    const rc = st.sel.rect;
    if ((rc.r2 === rc.r1 && rc.c2 === rc.c1) || allRects(st.sel).length > 1) return false;
    if ((rc.r2 - rc.r1 + 1) * (rc.c2 - rc.c1 + 1) > 100000) return false;
    const a = st.sel.active;
    if (a.r < rc.r1 || a.r > rc.r2 || a.c < rc.c1 || a.c > rc.c2) return false;
    let r = a.r;
    let c = a.c;
    for (let guard = 0; guard < 5000; guard++) {
      if (dr) {
        r += dr;
        if (r > rc.r2) { r = rc.r1; c++; if (c > rc.c2) c = rc.c1; } else if (r < rc.r1) { r = rc.r2; c--; if (c < rc.c1) c = rc.c2; }
      } else {
        c += dc;
        if (c > rc.c2) { c = rc.c1; r++; if (r > rc.r2) r = rc.r1; } else if (c < rc.c1) { c = rc.c2; r--; if (r < rc.r1) r = rc.r2; }
      }
      if (!st.layout.hiddenRow(r) && !st.layout.hiddenCol(c)) break;
    }
    tabStart.current = null;
    setSel({ ...st.sel, active: { r, c } });
    reveal(r, c);
    return true;
  };

  const moveBy = (dr: number, dc: number, extend: boolean) => {
    tabStart.current = null;
    const st = S.current;
    const lay = st.layout;
    const base = { ...(extend ? cornerRef.current : st.sel.active) };
    if (!extend) {
      const bm = st.sh.merges?.length ? mergeAt(st.sh, base.r, base.c) : undefined;
      if (bm) {
        if (dr > 0) base.r = bm.r2;
        if (dc > 0) base.c = bm.c2;
      }
    }
    let r = base.r;
    let c = base.c;
    if (dr) r = nextVisible(lay.hiddenRow, r, dr > 0 ? 1 : -1, MAX_ROWS);
    if (dc) c = nextVisible(lay.hiddenCol, c, dc > 0 ? 1 : -1, MAX_COLS);
    if (dr > 1 || dr < -1) r = Math.max(0, Math.min(MAX_ROWS - 1, base.r + dr));
    r = Math.max(0, Math.min(MAX_ROWS - 1, r));
    c = Math.max(0, Math.min(MAX_COLS - 1, c));
    growIfNeeded(r, c);
    if (extend) {
      const next: Sel = { anchor: st.sel.anchor, active: st.sel.active, rect: normRect(st.sel.anchor, { r, c }) };
      setSel(next);
      cornerRef.current = { r, c };
    } else setSel(mkSel(r, c));
    reveal(r, c);
  };

  /** go to a cell, or stretch the selection to it (Shift): used by Home / End / Ctrl+Home / Ctrl+End */
  const goTo = (r: number, c: number, extend: boolean) => {
    tabStart.current = null;
    const st = S.current;
    if (extend) {
      setSel({ anchor: st.sel.anchor, active: st.sel.active, rect: normRect(st.sel.anchor, { r, c }) });
      cornerRef.current = { r, c };
    } else setSel(mkSel(r, c));
    reveal(r, c);
  };

  const jump = (dr: number, dc: number, extend: boolean) => {
    const st = S.current;
    const base = extend ? cornerRef.current : st.sel.active;
    const t = jumpTarget(st.sh, base, dr, dc, st.layout.hiddenRow, st.layout.hiddenCol);
    if (extend) {
      setSel({ anchor: st.sel.anchor, active: st.sel.active, rect: normRect(st.sel.anchor, t) });
      cornerRef.current = t;
    } else setSel(mkSel(t.r, t.c));
    reveal(t.r, t.c);
  };

  // ---- editing
  const beginEdit = (r: number, c: number, text: string | null, source: 'cell' | 'bar', typing: boolean) => {
    const cur = S.current.sh;
    const t = text ?? getEditRaw(cur, r, c);
    flushSync(() => setEdit({ r, c, text: t, source, typing, sheetId: cur.id }));
    if (source === 'cell') grid.current?.focusEditor();
    else barRef.current?.focus();
  };

  const tabStart = useRef<{ r: number; c: number } | null>(null);
  const finishEdit = (commitIt: boolean, move?: { dr: number; dc: number }, fillSel = false): boolean => {
    const st = S.current;
    const ed = st.edit;
    if (!ed) return true;
    if (ed.sheetId && ed.sheetId !== st.sh.id && st.sheets.some((x) => x.id === ed.sheetId)) {
      // the edit started on another tab: go back there, then finish it
      flushSync(() => setActiveSheet(ed.sheetId!));
      return finishEdit(commitIt, move, fillSel);
    }
    if (commitIt) {
      const text = ed.text;
      let raw = text;
      let implied: FmtSpec | undefined;
      if (text.length > 1 && text[0] === '=') {
        const err = validateFormula(expandStructured(text, st.sh, ed.r, tableMap(st.sheets)));
        if (err) {
          toast('error', `${s('Formula error', 'خطا در فرمول')}: ${err}`);
          return false;
        }
      }
      const rule = dvAt(st.sh.dv, ed.r, ed.c);
      if (rule && !(text.length > 1 && text[0] === '=') && text !== getEditRaw(st.sh, ed.r, ed.c)) {
        const bad = validateInput(rule, text.trim(), dvHost(rule.kind === 'custom' ? { r: ed.r, c: ed.c, raw: text } : undefined), ed.r, ed.c);
        if (bad) {
          if (rule.alert === 'stop') {
            toast('error', `${s('Not allowed', 'مجاز نیست')}: ${bad}`);
            return false;
          }
          toast('info', `${s('Warning', 'هشدار')}: ${bad}`);
        }
      }
      if (text.length > 1 && text[0] === '=') {
        // formula already checked above
      } else if (text !== '') {
        const f = st.sh.fmt[fmtKey(ed.r, ed.c)];
        const p = parseTyped(text);
        if (f?.nf === 'text') raw = p.raw !== text || /^[='"]/.test(text) ? "'" + text : text;
        else {
          raw = p.raw;
          if (p.fmt && !f?.nf) implied = p.fmt;
        }
      }
      const rc0 = st.sel.rect;
      if (fillSel && (rc0.r2 > rc0.r1 || rc0.c2 > rc0.c1)) {
        // Ctrl+Enter: the same entry goes into every selected cell (formulas keep their relative references)
        const list: { r: number; c: number; raw: string }[] = [];
        for (let r = rc0.r1; r <= rc0.r2; r++) for (let c = rc0.c1; c <= rc0.c2; c++) list.push({ r, c, raw: raw[0] === '=' ? shiftFormula(raw, r - ed.r, c - ed.c) : raw });
        commitSheet((x) => {
          let n = setCells(x, list);
          if (implied) n = patchFmt(n, rc0, implied);
          return n;
        });
      } else if (raw !== getRaw(st.sh, ed.r, ed.c) || implied) {
        commitSheet((x) => {
          let n = setCells(x, [{ r: ed.r, c: ed.c, raw }]);
          if (implied) n = patchFmt(n, { r1: ed.r, c1: ed.c, r2: ed.r, c2: ed.c }, implied);
          return n;
        });
      }
    }
    pointRef.current = null;
    setPointRect(null);
    // hand the focus to the grid before the editor unmounts so fast typists lose no keystrokes
    S.current.edit = null;
    grid.current?.focus();
    setEdit(null);
    const rcS = st.sel.rect;
    const inSel = (rcS.r2 > rcS.r1 || rcS.c2 > rcS.c1) && ed.r >= rcS.r1 && ed.r <= rcS.r2 && ed.c >= rcS.c1 && ed.c <= rcS.c2;
    if (move && inSel && !fillSel && (move.dr || move.dc)) {
      // typing into a selected block: Enter / Tab stay inside it, so the whole block can be filled in without clicking
      S.current.sel = { ...st.sel, active: { r: ed.r, c: ed.c } };
      if (cycleSel(move.dr, move.dc)) return true;
    }
    if (move && move.dc !== 0) { if (!tabStart.current) tabStart.current = { r: ed.r, c: ed.c }; }
    if (move) {
      const lay = st.layout;
      let r = ed.r;
      let c = ed.c;
      // like Excel: after a run of Tab entries, Enter returns to the column where the run began
      const ts = tabStart.current;
      if (move.dr && !move.dc) {
        if (ts && ts.r === ed.r) c = ts.c;
        tabStart.current = null;
      }
      if (move.dr) r = nextVisible(lay.hiddenRow, r, move.dr > 0 ? 1 : -1, MAX_ROWS);
      if (move.dc) c = nextVisible(lay.hiddenCol, c, move.dc > 0 ? 1 : -1, MAX_COLS);
      growIfNeeded(r, c);
      setSel(mkSel(r, c));
      reveal(r, c);
    }
    return true;
  };

  const caretOf = (): number => {
    const el = document.activeElement as HTMLInputElement | HTMLTextAreaElement | null;
    if (el && (el.classList.contains('sx-editor') || el.classList.contains('sx-fx-input')) && el.selectionStart !== null) return el.selectionStart;
    return S.current.edit?.text.length ?? 0;
  };

  const setEditText = (text: string, caret?: number, source?: 'cell' | 'bar') => {
    const ed = S.current.edit;
    if (!ed) return;
    flushSync(() => setEdit({ ...ed, text, source: source ?? ed.source }));
    if (caret !== undefined) {
      const el = (document.querySelector('.sx-editor') ?? barRef.current) as HTMLInputElement | HTMLTextAreaElement | null;
      if (el) {
        el.focus();
        el.setSelectionRange(caret, caret);
      }
    }
  };

  /** AutoComplete for text: an earlier entry of the same column that starts with what is being typed (never for numbers or formulas) */
  const autoCompleteText = (typed: string): string | null => {
    const ed = S.current.edit;
    if (!ed || ed.source !== 'cell' || !typed.trim() || typed.startsWith('=') || typed.includes('\n')) return null;
    if (/^[-+(]?[\d.,٠-٩۰-۹٫٬$€%\s]/.test(typed)) return null; // looks like a number, date or amount
    const low = typed.toLowerCase();
    const data = S.current.sh.data;
    for (let r = 0; r < data.length; r++) {
      if (r === ed.r) continue;
      const v = data[r]?.[ed.c];
      if (typeof v !== 'string' || v.length <= typed.length || v[0] === '=' || v.includes('\n')) continue;
      if (v.toLowerCase().startsWith(low) && !/^[-+(]?[\d.,٠-٩۰-۹٫٬$€%\s]/.test(v)) return v;
    }
    return null;
  };

  const onEditChange = (text: string) => {
    pointRef.current = null;
    setPointRect(null);
    const ed = S.current.edit;
    if (ed) setEdit({ ...ed, text });
  };

  /** value of an expression as the current sheet would show it (used by the function-arguments box) */
  const previewExpr = (expr: string, originId?: string): string => {
    try {
      const base = S.current.sheets.find((x) => x.id === originId) ?? S.current.sh;
      const r = base.rows + 1;
      const tmp = setCells(base, [{ r, c: 0, raw: '=' + expr }]);
      const w = new Workbook(S.current.sheets.map((x) => (x.id === base.id ? tmp : x)));
      const idx = S.current.sheets.findIndex((x) => x.id === base.id);
      const v = w.get(idx, r, 0);
      return typeof v === 'string' && v === '' ? '""' : w.text(idx, r, 0);
    } catch {
      return '#ERROR';
    }
  };

  const insertFunctionAt = (name: string) => {
    const ed = S.current.edit;
    if (!ed) {
      beginEdit(S.current.sel.active.r, S.current.sel.active.c, `=${name}(`, 'cell', false);
      return;
    }
    const text = ed.text.startsWith('=') ? ed.text : '=' + ed.text;
    const m = /([A-Za-z][A-Za-z0-9.]*)$/.exec(text);
    const base = m && OPERATOR_END.test(text.slice(0, text.length - m[1].length) || '=') ? text.slice(0, text.length - m[1].length) : text;
    setEditText(`${base}${name}(`, base.length + name.length + 1);
  };

  const onEditKey = (e: RKeyboardEvent<HTMLTextAreaElement | HTMLInputElement>) => {
    e.stopPropagation();
    const ed = S.current.edit;
    if (!ed) return;
    const k = e.key;
    if (e.nativeEvent.isComposing) return;
    if (k === 'Enter') {
      if (e.altKey && e.currentTarget instanceof HTMLTextAreaElement) {
        e.preventDefault();
        const ta = e.currentTarget;
        const a = ta.selectionStart;
        const t = ed.text.slice(0, a) + '\n' + ed.text.slice(ta.selectionEnd);
        setEditText(t, a + 1);
        return;
      }
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) { finishEdit(true, undefined, true); return; }
      finishEdit(true, { dr: e.shiftKey ? -1 : 1, dc: 0 });
    } else if (k === 'Tab') {
      e.preventDefault();
      const sug = suggestions(ed.text);
      if (sug.length && !e.shiftKey) {
        const m = /([A-Za-z][A-Za-z0-9.]*)$/.exec(ed.text)!;
        const base = ed.text.slice(0, ed.text.length - m[1].length);
        setEditText(`${base}${sug[0]}(`, base.length + sug[0].length + 1);
        return;
      }
      finishEdit(true, { dr: 0, dc: e.shiftKey ? -1 : 1 });
    } else if (k === 'Escape') {
      e.preventDefault();
      tabStart.current = null;
      finishEdit(false);
    } else if (k === 'F4') {
      e.preventDefault();
      const r = cycleRef(ed.text, caretOf());
      if (r) setEditText(r.text, r.caret);
    } else if (k === 'F2') {
      e.preventDefault();
      setEdit({ ...ed, typing: !ed.typing });
    } else if (ed.typing && ed.source === 'cell' && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && (k === 'ArrowUp' || k === 'ArrowDown' || k === 'ArrowLeft' || k === 'ArrowRight')) {
      // formula point mode with the keyboard: =  then arrow moves a reference
      e.preventDefault();
      const dr = k === 'ArrowUp' ? -1 : k === 'ArrowDown' ? 1 : 0;
      const dc = k === 'ArrowLeft' ? (rtl ? 1 : -1) : k === 'ArrowRight' ? (rtl ? -1 : 1) : 0;
      if (ed.text.startsWith('=') && (pointRef.current || OPERATOR_END.test(ed.text.slice(0, caretOf())))) {
        const pr = pointRef.current;
        const base = pr ? { r: pr.anchor.r + dr, c: pr.anchor.c + dc } : { r: ed.r + dr, c: ed.c + dc };
        if (base.r >= 0 && base.c >= 0) pointAt(base, base, !pr);
        return;
      }
      finishEdit(true, { dr, dc });
    } else if (k.length === 1 && ed.typing) {
      // typing after an arrow-driven reference starts a new token
      pointRef.current = null;
    }
  };

  /** `Sheet2!` (quoted when needed) when the cells being pointed at are on another tab than `originId` */
  const sheetPrefix = (originId?: string): string => {
    const cur = S.current.sh;
    if (!originId || originId === cur.id) return '';
    return /^[A-Za-z_][A-Za-z0-9_]*$/.test(cur.name) ? `${cur.name}!` : `'${cur.name.replace(/'/g, "''")}'!`;
  };

  /** Is the formula being typed waiting for a reference (after "=", "(", ",", an operator, or right after a reference just pointed)? */
  const canPoint = (): boolean => {
    const ed = S.current.edit;
    if (!ed || !ed.text.startsWith('=')) return false;
    return !!pointRef.current || OPERATOR_END.test(ed.text.slice(0, caretOf()));
  };

  /** Inserts or replaces a cell/range reference while editing a formula. */
  const pointAt = (a: { r: number; c: number }, b: { r: number; c: number }, fresh: boolean) => {
    const ed = S.current.edit;
    if (!ed) return;
    const rc = normRect(a, b);
    const ref = sheetPrefix(ed.sheetId) + (single(rc) ? cellName(rc.r1, rc.c1) : `${cellName(rc.r1, rc.c1)}:${cellName(rc.r2, rc.c2)}`);
    const pr = pointRef.current;
    const caret = caretOf();
    const start = !fresh && pr ? pr.start : caret;
    const end = !fresh && pr ? pr.end : caret;
    const text = ed.text.slice(0, start) + ref + ed.text.slice(end);
    pointRef.current = { start, end: start + ref.length, anchor: a, drag: pr?.drag ?? false };
    setPointRect(rc);
    setEditText(text, start + ref.length);
  };

  const suggestions = (text: string): string[] => {
    if (!text.startsWith('=')) return [];
    const m = /([A-Za-z][A-Za-z0-9.]*)$/.exec(text);
    if (!m) return [];
    const before = text.slice(0, text.length - m[1].length) || '=';
    if (!OPERATOR_END.test(before)) return [];
    const up = m[1].toUpperCase();
    const out: string[] = [];
    for (const g of FUNCTION_GROUPS) for (const n of g.names) if (n.startsWith(up) && n !== up && !out.includes(n)) out.push(n);
    return out.slice(0, 8);
  };

  const onEditBlur = () => {
    setTimeout(() => {
      const st = S.current;
      if (!st.edit) return;
      const ae = document.activeElement as HTMLElement | null;
      if (ae && ae.closest('.sx-editor, .sx-fx-input')) return;
      finishEdit(true);
    }, 0);
  };

  // ---- grid callbacks
  const onSelect = (next: Sel) => {
    if (S.current.edit && !finishEdit(true)) return;
    setSel(next);
  };

  const intercept = (hit: Hit, phase: 'down' | 'move' | 'up', e: { shift: boolean }): boolean => {
    const st = S.current;
    if (st.painting && phase === 'up') {
      const f = painterRef.current;
      if (!stickyRef.current) {
        setPainting(false);
        painterRef.current = undefined;
      }
      const patch: Partial<SheetFmt> = {};
      for (const k of FMT_KEYS) (patch as Record<string, unknown>)[k] = f ? f[k] : undefined;
      const srcRc = painterSrc.current;
      commitSheet((x) => {
        if (!srcRc) return patchFmt(x, st.sel.rect, patch);
        const y = paintMerges(patchFmt(x, st.sel.rect, patch), srcRc, st.sel.rect);
        return addRules(y, rulesInside(y, srcRc), st.sel.rect.r1 - srcRc.r1, st.sel.rect.c1 - srcRc.c1);
      });
      return true;
    }
    // function-arguments box open: clicks / drags on any tab fill the focused box
    const sk = sinkRef.current;
    if (sk && (picker || dlg?.kind === 'fnargs')) {
      const pre = picker ? '' : sheetPrefix(dlg?.origin);
      if (phase === 'down' && hit.kind !== 'none' && hit.kind !== 'corner') {
        if (hit.kind === 'col') { sk.set(`${pre}${colName(hit.c)}:${colName(hit.c)}`, true); return true; }
        if (hit.kind === 'row') { sk.set(`${pre}${hit.r + 1}:${hit.r + 1}`, true); return true; }
        sinkDrag.current = { r: hit.r, c: hit.c };
        sk.set(pre + cellName(hit.r, hit.c), true);
        return true;
      }
      if (sinkDrag.current && hit.kind === 'cell') {
        if (phase === 'move') {
          const a = sinkDrag.current;
          const rc = normRect(a, { r: hit.r, c: hit.c });
          sk.set(pre + (single(rc) ? cellName(rc.r1, rc.c1) : `${cellName(rc.r1, rc.c1)}:${cellName(rc.r2, rc.c2)}`), false);
          return true;
        }
        if (phase === 'up') { sinkDrag.current = null; return true; }
      }
      if (phase === 'up' && sinkDrag.current) { sinkDrag.current = null; return true; }
    }
    const ed = st.edit;
    if (!ed || !ed.text.startsWith('=') || hit.kind !== 'cell') return false;
    const pr = pointRef.current;
    if (phase === 'down') {
      if (!pr && !OPERATOR_END.test(ed.text.slice(0, caretOf()))) return false;
      pointAt({ r: hit.r, c: hit.c }, { r: hit.r, c: hit.c }, !pr);
      if (pointRef.current) pointRef.current.drag = true;
      return true;
    }
    if (!pr || !pr.drag) return false;
    if (phase === 'move') {
      pointAt(pr.anchor, { r: hit.r, c: hit.c }, false);
      if (pointRef.current) {
        pointRef.current.anchor = pr.anchor;
        pointRef.current.drag = true;
      }
      return true;
    }
    pr.drag = false;
    void e;
    return true;
  };

  const onFillDone = (src: Rect, dst: Rect, copy = false) => {
    commitSheet((x) => autoFill(x, src, dst, copy));
    const all: Rect = { r1: Math.min(src.r1, dst.r1), c1: Math.min(src.c1, dst.c1), r2: Math.max(src.r2, dst.r2), c2: Math.max(src.c2, dst.c2) };
    setSel({ anchor: { r: all.r1, c: all.c1 }, active: S.current.sel.active, rect: all });
  };

  /** the selection was dragged by its border: move it (like Cut + Paste, references follow) or copy it with Ctrl */
  const onMoveDone = (src: Rect, dst: Rect, copy: boolean) => {
    const st = S.current;
    if (st.edit) return;
    growIfNeeded(dst.r2, dst.c2);
    const used = usedBounds(st.sh);
    const clip = makeClip(st.sh, st.wb, st.si, { r1: src.r1, c1: src.c1, r2: Math.min(src.r2, Math.max(used.rows, 1) - 1), c2: Math.min(src.c2, Math.max(used.cols, 1) - 1) }, !copy);
    const at = { r: dst.r1, c: dst.c1 };
    commit((all) => {
      const wbNow = new Workbook(all);
      const idxSrc = all.findIndex((x) => x.id === clip.sheetId);
      const moved = all.map((x) => {
        let n = x;
        if (clip.cut && x.id === clip.sheetId) n = clearRange(n, clip.rect, 'all');
        if (x.id === st.sh.id) n = pasteClip(n, clip, at, 'all', (r, c) => (idxSrc >= 0 ? wbNow.get(idxSrc, r, c) : null), clip.cut);
        return n;
      });
      // formulas that pointed at the moved cells follow them
      return clip.cut ? moveRefs(moved, st.sh.id, src, at.r - src.r1, at.c - src.c1) : moved;
    });
    setSel({ anchor: at, active: at, rect: dst });
  };

  // ---- clipboard
  const doCopy = (cut: boolean): Clip | null => {
    const st = S.current;
    if (st.edit) return null;
    if (st.sel.extra?.length) { toast('info', s('Copy and cut do not work on a multiple selection. Select one range.', 'کپی و برش روی چند انتخاب کار نمی‌کند؛ یک محدوده انتخاب کنید.')); return null; }
    const rc = st.sel.rect;
    const used = usedBounds(st.sh);
    const clip = makeClip(st.sh, st.wb, st.si, { r1: rc.r1, c1: rc.c1, r2: Math.min(rc.r2, Math.max(used.rows, 1) - 1), c2: Math.min(rc.c2, Math.max(used.cols, 1) - 1) }, cut);
    clipRef.current = { clip, at: st.sh.id };
    setMarquee(rc);
    return clip;
  };

  const doPaste = (text: string | null, what0: 'all' | 'values' | 'formats' | 'transpose' = 'all') => {
    const tr = what0 === 'transpose';
    const what: 'all' | 'values' | 'formats' = tr ? 'all' : what0;
    const st = S.current;
    const ic = clipRef.current;
    const at = { r: st.sel.rect.r1, c: st.sel.rect.c1 };
    const internal = ic && (text === null || norm(text) === norm(ic.clip.text));
    if (internal && ic) {
      const clip = ic.clip;
      const h = tr ? (clip.raw[0]?.length ?? 0) : clip.raw.length;
      const w = tr ? clip.raw.length : (clip.raw[0]?.length ?? 0);
      commit((all) => {
        const wbNow = new Workbook(all);
        const idxSrc = all.findIndex((x) => x.id === clip.sheetId);
        const done = all.map((x) => {
          let n = x;
          if (clip.cut && what === 'all' && x.id === clip.sheetId) n = clearRange(n, clip.rect, 'all');
          if (x.id === st.sh.id) n = tr ? pasteClip(n, transposeClip(clip), at, 'all', undefined, true) : pasteClip(n, clip, at, what, (r, c) => (idxSrc >= 0 ? wbNow.get(idxSrc, r, c) : null), clip.cut);
          return n;
        });
        // Cut + Paste on one sheet: formulas that pointed at the cut cells follow them (not for a transposed paste or another sheet)
        return clip.cut && what === 'all' && !tr && clip.sheetId === st.sh.id ? moveRefs(done, clip.sheetId, clip.rect, at.r - clip.rect.r1, at.c - clip.rect.c1) : done;
      });
      if (clip.cut && what === 'all') {
        clipRef.current = null;
        setMarquee(null);
      }
      setSel({ anchor: at, active: at, rect: { r1: at.r, c1: at.c, r2: at.r + h - 1, c2: at.c + w - 1 } });
      return;
    }
    if (text === null || what !== 'all') return;
    const rows = parseTsv(text);
    if (!rows.length) return;
    commitSheet((x) => pasteText(x, text, at));
    const h = rows.length;
    const w = Math.max(...rows.map((r) => r.length));
    setSel({ anchor: at, active: at, rect: { r1: at.r, c1: at.c, r2: at.r + h - 1, c2: at.c + w - 1 } });
    clipRef.current = null;
    setMarquee(null);
  };

  const inField = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest?.('input, textarea, select');
  const onCopyEvt = (e: RClipboardEvent, cut: boolean) => {
    if (inField(e.target) || S.current.edit) return;
    const clip = doCopy(cut);
    if (!clip) return;
    e.clipboardData.setData('text/plain', clip.text);
    e.preventDefault();
  };
  const onPasteEvt = (e: RClipboardEvent) => {
    if (inField(e.target) || S.current.edit) return;
    e.preventDefault();
    doPaste(e.clipboardData.getData('text/plain'), 'all');
  };

  // ---- structure helpers
  const selCols = (rc: Rect) => ({ index: rc.c1, count: rc.c2 - rc.c1 + 1 });
  const selRows = (rc: Rect) => ({ index: rc.r1, count: rc.r2 - rc.r1 + 1 });

  const setFmt = (patch: Partial<SheetFmt>) => commitSheet((x) => foldRects(S.current.sel, x, (y, rc) => patchFmt(y, rc, patch)));

  const regionForData = (): { rect: Rect; header: boolean } => {
    const st = S.current;
    const f = st.sh.filter;
    if (f) {
      const used = usedBounds(st.sh);
      return { rect: { r1: f.row, c1: f.c1, r2: Math.max(f.row, used.rows - 1), c2: f.c2 }, header: true };
    }
    const rc = !single(st.sel.rect) ? st.sel.rect : currentRegion(st.sh, st.sel.active.r, st.sel.active.c);
    const used = usedBounds(st.sh);
    const rect = { ...rc, r2: Math.min(rc.r2, Math.max(0, used.rows - 1)), c2: Math.min(rc.c2, Math.max(0, used.cols - 1)) };
    return { rect, header: guessHeader(st.sh, st.wb, st.si, rect) };
  };

  const doSort = (keys: SortKey[], header: boolean, rect: Rect) => {
    if (mergesBlockSort(S.current.sh, rect)) { toast('info', s('The range contains merged cells; unmerge them before sorting.', 'محدوده سلول ادغام‌شده دارد؛ پیش از مرتب‌سازی ادغام را بردارید.')); return; }
    commitSheet((x) => sortRange(x, S.current.wb, S.current.si, rect, keys, header));
  };

  const toggleFilter = () => {
    const st = S.current;
    if (st.sh.filter) {
      commitSheet((x) => ({ ...x, filter: undefined }));
      return;
    }
    const rc = !single(st.sel.rect) ? st.sel.rect : currentRegion(st.sh, st.sel.active.r, st.sel.active.c);
    if (getRaw(st.sh, rc.r1, rc.c1) === '' && single(rc)) {
      toast('info', s('Select a cell inside your data first.', 'ابتدا یک سلول داخل داده‌ها را انتخاب کنید.'));
      return;
    }
    commitSheet((x) => ({ ...x, filter: { row: rc.r1, c1: rc.c1, c2: rc.c2, hidden: {} } }));
  };

  const doFind = (o: FindOpts, dir: 1 | -1 = 1) => {
    const st = S.current;
    const within = !single(st.sel.rect) ? st.sel.rect : undefined;
    const all = findCells(st.sh, st.wb, st.si, o, within);
    if (!all.length) {
      setFind({ replace: find?.replace ?? false, status: s('No matches', 'موردی پیدا نشد') });
      return all;
    }
    const cur = st.sel.active;
    const ordered = all.slice().sort((a, b) => a.r - b.r || a.c - b.c);
    let next = dir === 1 ? ordered.find((p) => p.r > cur.r || (p.r === cur.r && p.c > cur.c)) : undefined;
    if (!next) next = ordered[0];
    if (!within) {
      setSel(mkSel(next.r, next.c));
      reveal(next.r, next.c);
    }
    setFind({ replace: find?.replace ?? false, status: s(`${all.length} match(es)`, `${all.length.toLocaleString('fa-IR')} مورد`) });
    return all;
  };

  const importXlsxFile = async (file: File) => {
    try {
      const names = getState().sheets.map((x) => x.name);
      const buf = await file.arrayBuffer();
      const imported = await xlsxToSheets(buf, () => uid('sh'));
      void noteMacros(file.name, buf);
      const taken = [...names];
      const fresh = imported.map((x) => {
        const name = uniqueName(x.name, taken);
        taken.push(name);
        return { ...x, name };
      });
      commit((all) => [...all, ...fresh]);
      setActiveSheet(fresh[0].id);
      toast('success', s(`Imported ${file.name} (${fresh.length} sheet${fresh.length > 1 ? 's' : ''})`, `${file.name} وارد شد (${fresh.length.toLocaleString('fa-IR')} برگه)`));
    } catch (err) {
      toast('error', s('Could not read this Excel file: ', 'خواندن فایل اکسل ممکن نشد: ') + (err instanceof Error ? err.message : String(err)));
    }
  };

  const exportXlsx = (all: boolean) => {
    const st = S.current;
    const list = all ? st.sheets : [st.sh];
    const bytes = workbookToXlsx(list, all ? st.wb : new Workbook(list));
    downloadBytes(`${safeFileName(all ? 'workbook' : st.sh.name)}.xlsx`, bytes, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    toast('success', s('Excel file downloaded', 'فایل اکسل دانلود شد'));
  };

  const importCsvFile = async (file: File) => {
    try {
      const text = decodeBytes(await file.arrayBuffer());
      const delim = detectDelimiter(text);
      const names = getState().sheets.map((x) => x.name);
      const base = file.name.replace(/\.[^.]+$/, '').replace(/[[\]:*?/\\'!]/g, '_').slice(0, 40) || 'CSV';
      const name = uniqueName(base, names);
      const ns = sheetFromCsv(uid('sh'), name, text, (t) => parseCsv(t, delim), lang === 'fa');
      commit((all) => [...all, ns]);
      setActiveSheet(ns.id);
      toast('success', s(`Imported ${file.name}`, `${file.name} وارد شد`));
    } catch (err) {
      toast('error', err instanceof Error ? err.message : String(err));
    }
  };

  const exportCsv = (mode: string) => {
    const st = S.current;
    const delim = mode === 'semicolon' ? ';' : mode === 'tab' ? '\t' : ',';
    let rows: string[][];
    if (mode === 'shown') rows = exportMatrix(st.sh, st.wb, st.si, undefined, { asDisplayed: true });
    else if (mode === 'selection') rows = exportMatrix(st.sh, st.wb, st.si, st.sel.rect, { asDisplayed: false, all: true });
    else rows = exportMatrix(st.sh, st.wb, st.si, undefined, { asDisplayed: false, all: true });
    const ext = delim === '\t' ? 'tsv' : 'csv';
    downloadText(`${safeFileName(st.sh.name)}.${ext}`, matrixToCsv(rows, delim, true, csvSafe()), delim === '\t' ? 'text/tab-separated-values' : 'text/csv');
    toast('success', s('File downloaded', 'فایل دانلود شد'));
  };

  const printSheet = (selectionOnly = false) => {
    const st = S.current;
    const f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;inset-inline-end:0;bottom:0;width:0;height:0;border:0';
    document.body.appendChild(f);
    f.onload = () => {
      f.contentWindow?.focus();
      f.contentWindow?.print();
      setTimeout(() => f.remove(), 4000);
    };
    f.srcdoc = sheetPrintHtml(st.sh, st.wb, st.si, st.sh.showGrid, selectionOnly ? st.sel.rect : undefined);
  };

  const newSheetNow = (dup?: boolean) => {
    const st = S.current;
    const names = st.sheets.map((x) => x.name);
    let ns: Sheet;
    if (dup) ns = { ...st.sh, id: uid('sh'), name: uniqueName(st.sh.name, names) };
    else ns = { ...(freshSheet(freeSheetName(lang === 'fa' ? 'برگه' : 'Sheet', names), lang === 'fa')) };
    commit((all) => [...all, ns]);
    setActiveSheet(ns.id);
  };

  const hideSheet = (id: string, hide: boolean) => {
    const vis = S.current.sheets.filter((q) => !q.hiddenSheet && q.id !== id);
    commit((all) => all.map((q) => (q.id === id ? { ...q, hiddenSheet: hide || undefined } : q)));
    if (hide && S.current.sh.id === id && vis[0]) setActiveSheet(vis[0].id);
    if (!hide) setActiveSheet(id);
  };

  const sheetMenu = (id: string, x: number, y: number) => {
    const idx = S.current.sheets.findIndex((q) => q.id === id);
    const items: MenuItem[] = [
      { label: s('Rename', 'تغییر نام'), onClick: () => setRenaming({ id, text: S.current.sheets[idx].name }) },
      { label: s('Duplicate', 'تکثیر'), onClick: () => { setActiveSheet(id); setTimeout(() => newSheetNow(true), 0); } },
      { label: s('Move left', 'انتقال به چپ'), disabled: idx === 0, onClick: () => moveSheet(id, -1) },
      { label: s('Move right', 'انتقال به راست'), disabled: idx === S.current.sheets.length - 1, onClick: () => moveSheet(id, 1) },
      { sep: true, label: '' },
      { label: s('Hide', 'مخفی کردن'), disabled: S.current.sheets.filter((q) => !q.hiddenSheet).length <= 1, onClick: () => hideSheet(id, true) },
      ...S.current.sheets.filter((q) => q.hiddenSheet).map((q) => ({ label: s(`Unhide “${q.name}”`, `نمایش «${q.name}»`), onClick: () => hideSheet(q.id, false) })),
      { sep: true, label: '' },
      ...TAB_COLORS.map(([en, fa, hex]) => ({ label: `${hex ? '● ' : ''}${s(`Tab color: ${en}`, `رنگ زبانه: ${fa}`)}`, onClick: () => commit((all) => all.map((q) => (q.id === id ? { ...q, tabColor: hex || undefined } : q))) })),
      { sep: true, label: '' },
      { label: s('Delete', 'حذف'), disabled: S.current.sheets.length <= 1 && false, onClick: () => removeSheet(id) },
    ];
    setCtx({ x, y, items });
  };

  const moveSheet = (id: string, d: number) =>
    commit((all) => {
      const i = all.findIndex((q) => q.id === id);
      const j = i + d;
      if (i < 0 || j < 0 || j >= all.length) return all;
      const out = all.slice();
      [out[i], out[j]] = [out[j], out[i]];
      return out;
    });

  const removeSheet = (id: string) => {
    const target = S.current.sheets.find((q) => q.id === id);
    if (!target) return;
    askConfirm({
      title: s('Delete sheet', 'حذف برگه'),
      message: s(`Delete “${target.name}”? You can undo this with Ctrl+Z.`, `برگهٔ «${target.name}» حذف شود؟ با Ctrl+Z برمی‌گردد.`),
      confirmLabel: s('Delete', 'حذف'),
      danger: true,
      onConfirm: () => commit((all) => all.filter((q) => q.id !== id)),
    });
  };

  const commitRename = () => {
    const rn = renaming;
    setRenaming(null);
    if (!rn) return;
    const name = rn.text.trim();
    const cur = S.current.sheets.find((q) => q.id === rn.id);
    if (!cur || name === cur.name) return;
    if (!sheetNameOk(name)) {
      toast('error', s('Invalid sheet name.', 'نام برگه معتبر نیست.'));
      return;
    }
    if (S.current.sheets.some((q) => q.id !== rn.id && q.name.toLowerCase() === name.toLowerCase())) {
      toast('error', s('A sheet with this name already exists.', 'برگه‌ای با این نام وجود دارد.'));
      return;
    }
    commit((all) => renameSheet(all, rn.id, name));
  };

  // ---- ribbon actions
  const act = (name: string, arg?: string | number) => {
    const st = S.current;
    if (st.edit && !['paste', 'copy', 'cut', 'insertFn', 'functionDialog', 'zoom', 'view'].includes(name)) {
      if (!finishEdit(true)) return;
    }
    const cur = S.current;
    const rc = cur.sel.rect;
    const af: SheetFmt = cur.sh.fmt[fmtKey(cur.sel.active.r, cur.sel.active.c)] ?? {};
    switch (name) {
      case 'undo': {
        const prev = sheetUndo.popUndo();
        if (prev) {
          macroRecorder.undoOne();
          sheetUndo.pushRedoRaw(getState().sheets);
          writeSheets(prev, false);
        }
        break;
      }
      case 'redo': {
        const next = sheetUndo.popRedo();
        if (next) {
          sheetUndo.pushUndoRaw(getState().sheets);
          writeSheets(next, false);
        }
        break;
      }
      case 'copy':
        doCopy(false) && navigator.clipboard?.writeText(clipRef.current!.clip.text).catch(() => undefined);
        break;
      case 'cut':
        doCopy(true) && navigator.clipboard?.writeText(clipRef.current!.clip.text).catch(() => undefined);
        break;
      case 'paste': {
        const what = (arg as 'all' | 'values' | 'formats' | 'transpose') ?? 'all';
        if (clipRef.current) doPaste(null, what);
        else if (what === 'all' && navigator.clipboard?.readText) navigator.clipboard.readText().then((t) => doPaste(t, 'all')).catch(() => toast('info', s('Press Ctrl+V to paste.', 'برای چسباندن Ctrl+V را بزنید.')));
        else toast('info', s('Press Ctrl+V to paste.', 'برای چسباندن Ctrl+V را بزنید.'));
        break;
      }
      case 'painter':
        if (arg === 'sticky') {
          // double-click: keep painting until Esc / the button is pressed again
          if (!painterRef.current) { painterRef.current = { ...af }; painterSrc.current = { ...cur.sel.rect }; }
          stickyRef.current = true;
          setPainting(true);
        } else if (painterRef.current !== undefined || cur.painting) {
          stickyRef.current = false;
          setPainting(false);
          painterRef.current = undefined;
        } else {
          stickyRef.current = false;
          painterRef.current = { ...af };
          painterSrc.current = { ...cur.sel.rect };
          setPainting(true);
        }
        break;
      case 'fs':
        setFmt({ fs: arg === 13 ? undefined : (arg as number) });
        break;
      case 'toggle': {
        const k = arg as 'b' | 'i' | 'u' | 's' | 'wrap';
        setFmt({ [k]: af[k] ? undefined : true });
        break;
      }
      case 'border': {
        const [mode, w] = String(arg).split(':');
        commitSheet((x) => foldRects(S.current.sel, x, (y, rc) => setBorders(y, rc, mode as BorderMode, w ? +w : 1)));
        break;
      }
      case 'valign':
        setFmt({ va: af.va === arg ? undefined : (arg as 'm') });
        break;
      case 'indent':
        setFmt({ ind: Math.max(0, Math.min(15, (af.ind ?? 0) + (arg === 'more' ? 1 : -1))) || undefined });
        break;
      case 'font':
        setFmt({ ff: (arg as string) || undefined });
        break;
      case 'bg':
        setFmt({ bg: (arg as string) || undefined });
        break;
      case 'fg':
        setFmt({ fg: (arg as string) || undefined });
        break;
      case 'align':
        setFmt({ al: af.al === arg ? undefined : (arg as 'l' | 'c' | 'r') });
        break;
      case 'formatCells':
        setDlg({ kind: 'formatCells' });
        break;
      case 'pasteSpecial':
        if (clipRef.current) setDlg({ kind: 'pasteSpecial' });
        else toast('info', s('Copy cells first', 'ابتدا سلول‌ها را کپی کنید'));
        break;
      case 'link':
        setDlg({ kind: 'link' });
        break;
      case 'goalSeek':
        setDlg({ kind: 'goalSeek' });
        break;
      case 'solver':
        setDlg({ kind: 'solver' });
        break;
      case 'subtotal':
        setDlg({ kind: 'subtotal' });
        break;
      case 'trace': {
        if (arg === 'clear') { setTrace(null); break; }
        const { r, c } = cur.sel.active;
        const rects = arg === 'dep' ? dependents(cur.sh, r, c) : precedents(cur.sh, r, c);
        if (!rects.length) { toast('info', arg === 'dep' ? s('No formula on this sheet uses this cell.', 'هیچ فرمولی در این برگه از این سلول استفاده نمی‌کند.') : s('This cell has no formula referring to cells on this sheet.', 'این سلول فرمولی با ارجاع به سلول‌های همین برگه ندارد.')); break; }
        setTrace((t) => ({ sheetId: cur.sh.id, items: [...(t && t.sheetId === cur.sh.id ? t.items : []), ...rects.map((rect) => ({ rect, kind: arg === 'dep' ? 'dep' as const : 'prec' as const }))] }));
        break;
      }
      case 'slicer': {
        const f0 = cur.sh.filter;
        const rc0 = !single(cur.sel.rect) ? cur.sel.rect : currentRegion(cur.sh, cur.sel.active.r, cur.sel.active.c);
        const col0 = Math.min(Math.max(cur.sel.active.c, f0?.c1 ?? rc0.c1), f0?.c2 ?? rc0.c2);
        if (!f0 && getRaw(cur.sh, rc0.r1, rc0.c1) === '' && single(rc0)) { toast('info', s('Select a cell inside your data first.', 'ابتدا یک سلول داخل داده‌ها را انتخاب کنید.')); break; }
        const hrow = f0?.row ?? rc0.r1;
        const title = cur.wb.text(cur.si, hrow, col0) || colName(col0);
        commitSheet((x) => {
          const n = x.slicers ?? [];
          return { ...x, filter: x.filter ?? { row: rc0.r1, c1: rc0.c1, c2: rc0.c2, hidden: {} }, slicers: [...n, { id: uid('sl'), col: col0, title, x: 120 + n.length * 24, y: 220 + n.length * 24 }] };
        });
        break;
      }
      case 'dataTable':
        setDlg({ kind: 'dataTable' });
        break;
      case 'compare':
        setDlg({ kind: 'compare' });
        break;
      case 'rangeCompare':
        setDlg({ kind: 'rangeCmp' });
        break;
      case 'consolidate':
        setDlg({ kind: 'consolidate' });
        break;
      case 'errorCheck':
        setDlg({ kind: 'errorCheck' });
        break;
      case 'special':
        setDlg({ kind: 'special' });
        break;
      case 'evalFormula':
        setDlg({ kind: 'evalFormula' });
        break;
      case 'scenarios':
        setDlg({ kind: 'scenarios' });
        break;
      case 'flashFill': {
        const { sh: fsh, wb: fwb, si: fsi, sel: fsel } = cur;
        const tc = fsel.active.c;
        if (tc === 0) { toast('info', s('Flash Fill needs source data in the columns to the left.', 'پر کردن فلش به داده در ستون‌های سمت چپ نیاز دارد.')); break; }
        // rows: the contiguous block of the nearest source column around the active cell
        const reg = currentRegion(fsh, fsel.active.r, tc - 1);
        const used = usedBounds(fsh);
        const r1 = reg.r1;
        const r2 = Math.min(reg.r2, Math.max(0, used.rows - 1));
        const c0 = Math.max(reg.c1, 0);
        const txt = (r: number, c: number) => { const v = fwb.text(fsi, r, c); return v ?? ''; };
        const srcCols: number[] = [];
        for (let c = c0; c < tc; c++) srcCols.push(c);
        const src: string[][] = [];
        const tgt: string[] = [];
        for (let r = r1; r <= r2; r++) { src.push(srcCols.map((c) => txt(r, c))); tgt.push(txt(r, tc)); }
        const res = flashFill(src, tgt);
        if (!res) { toast('info', s('Flash Fill could not find a pattern. Type one or two examples in this column first.', 'الگویی پیدا نشد. ابتدا یک یا دو نمونه در همین ستون بنویسید.')); break; }
        const edits = res.values.flatMap((v, i) => (v === null ? [] : [{ r: r1 + i, c: tc, raw: v }]));
        if (!edits.length) { toast('info', s('Nothing left to fill.', 'سلول خالی‌ای برای پر کردن نمانده است.')); break; }
        commitSheet((x) => setCells(x, edits));
        toast('info', s(`Flash Fill: ${edits.length} cells filled.`, `پر کردن فلش: ${edits.length} سلول پر شد.`));
        break;
      }
      case 'numfmt':
        if (arg === 'custom') { setDlg({ kind: 'numfmt' }); break; }
        setFmt({ nf: arg === 'general' ? undefined : (arg as FmtSpec['nf']), dec: undefined, sep: arg === 'number' ? true : undefined, cur: undefined });
        break;
      case 'cur':
        setFmt({ nf: 'currency', cur: arg as string });
        break;
      case 'decimals': {
        const text = cur.wb.text(cur.si, cur.sel.active.r, cur.sel.active.c);
        const m = /[.٫](\d+)/.exec(text);
        const now = af.dec ?? (m ? m[1].length : 0);
        const dec = Math.max(0, Math.min(15, now + (arg as number)));
        setFmt({ nf: af.nf && af.nf !== 'general' ? af.nf : 'number', dec, sep: af.sep });
        break;
      }
      case 'insertRows': {
        const { index, count } = selRows(rc);
        macroRecorder.struct(cur.sh.name, 'row', arg === 'after' ? index + count : index, count);
        commit((all) => restructure(all, cur.sh.id, 'row', arg === 'after' ? index + count : index, count));
        break;
      }
      case 'insertCols': {
        const { index, count } = selCols(rc);
        macroRecorder.struct(cur.sh.name, 'col', arg === 'after' ? index + count : index, count);
        commit((all) => restructure(all, cur.sh.id, 'col', arg === 'after' ? index + count : index, count));
        break;
      }
      case 'deleteRows': {
        const { index, count } = selRows(rc);
        macroRecorder.struct(cur.sh.name, 'row', index, -count);
        commit((all) => restructure(all, cur.sh.id, 'row', index, -count));
        setSel(mkSel(Math.min(index, cur.sh.rows - 1), cur.sel.active.c));
        break;
      }
      case 'deleteCols': {
        const { index, count } = selCols(rc);
        macroRecorder.struct(cur.sh.name, 'col', index, -count);
        commit((all) => restructure(all, cur.sh.id, 'col', index, -count));
        setSel(mkSel(cur.sel.active.r, Math.min(index, cur.sh.cols - 1)));
        break;
      }
      case 'sizeDialog':
        setDlg({ kind: 'size', arg: arg as string });
        break;
      case 'merge': {
        const rc = cur.sel.rect;
        if (arg === 'off') commitSheet((x) => unmergeCells(x, rc));
        else if (rc.r1 === rc.r2 && rc.c1 === rc.c2) toast('info', s('Select two or more cells to merge.', 'برای ادغام، دو سلول یا بیشتر انتخاب کنید.'));
        else {
          const hasData = (() => {
            let n = 0;
            for (let r = rc.r1; r <= rc.r2; r++) for (let c = rc.c1; c <= rc.c2; c++) if ((r !== rc.r1 || c !== rc.c1) && getRaw(cur.sh, r, c) !== '') n++;
            return n;
          })();
          const doIt = () => {
            commitSheet((x) => {
              let n = mergeCells(x, rc, arg === 'across' ? 'across' : 'all');
              if (arg === 'center') n = patchFmt(n, { r1: rc.r1, c1: rc.c1, r2: rc.r1, c2: rc.c1 }, { al: 'c' });
              return n;
            });
          };
          if (hasData > 0 && arg !== 'across') askConfirm({ title: s('Merge cells', 'ادغام سلول‌ها'), message: s('Only the top-left value is kept; the other cells will be cleared.', 'فقط مقدار سلول بالا-چپ می‌ماند و بقیه پاک می‌شوند.'), confirmLabel: s('Merge', 'ادغام'), onConfirm: doIt });
          else doIt();
        }
        break;
      }
      case 'note':
        setDlg({ kind: 'note' });
        break;
      case 'functionsJs':
        setDlg({ kind: 'udf' });
        break;
      case 'names':
        setDlg({ kind: 'names' });
        break;
      case 'sparkline': {
        const rc = cur.sel.rect;
        const wide = rc.c2 - rc.c1 >= rc.r2 - rc.r1;
        const ref = `${cellName(rc.r1, rc.c1)}${single(rc) ? '' : ':' + cellName(rc.r2, rc.c2)}`;
        const at = wide ? { r: rc.r1, c: rc.c2 + 1 } : { r: rc.r2 + 1, c: rc.c1 };
        const type = arg === 'line' ? '' : `,"${arg}"`;
        commitSheet((x) => ensureExtent(setCells(x, [{ r: at.r, c: at.c, raw: `=SPARKLINE(${ref}${type})` }]), at.r, at.c));
        break;
      }
      case 'autofit':
        commitSheet((x) => {
          const colW = { ...x.colW };
          for (let c = rc.c1; c <= Math.min(rc.c2, Math.max(usedBounds(x).cols, rc.c1 + 0)); c++) colW[c] = fitColumn(x, cur.wb, cur.si, c);
          return { ...x, colW };
        });
        break;
      case 'autofitRows':
        commitSheet((x) => {
          const rowH = { ...x.rowH };
          for (let r = rc.r1; r <= Math.min(rc.r2, x.rows - 1); r++) { const h = fitRow(x, cur.wb, cur.si, r); if (h === DEFAULT_ROW_H) delete rowH[r]; else rowH[r] = h; }
          return { ...x, rowH };
        });
        break;
      case 'hide':
        commitSheet((x) => (arg === 'rows' ? { ...x, hiddenRows: Array.from(new Set([...x.hiddenRows, ...range(rc.r1, Math.min(rc.r2, x.rows - 1))])) } : { ...x, hiddenCols: Array.from(new Set([...x.hiddenCols, ...range(rc.c1, Math.min(rc.c2, x.cols - 1))])) }));
        break;
      case 'unhide':
        commitSheet((x) => (arg === 'rows' ? { ...x, hiddenRows: x.hiddenRows.filter((r) => r < rc.r1 - 1 || r > rc.r2 + 1) } : { ...x, hiddenCols: x.hiddenCols.filter((c) => c < rc.c1 - 1 || c > rc.c2 + 1) }));
        break;
      case 'autosum': {
        const plan = autoSumPlan(cur.sh, cur.wb, cur.si, rc);
        if (!plan.length) {
          // nothing to total: start an empty formula
          beginEdit(cur.sel.active.r, cur.sel.active.c, `=${arg}(`, 'cell', false);
          break;
        }
        commitSheet((x) => setCells(x, plan.map((p) => ({ r: p.at.r, c: p.at.c, raw: `=${arg}(${rangeText(p.range)})` }))));
        if (plan.length === 1) setSel(mkSel(plan[0].at.r, plan[0].at.c));
        break;
      }
      case 'fill':
        // like Excel: with a single row (column) selected, Ctrl+D (Ctrl+R) copies the cell above (the previous column)
        commitSheet((x) => {
          if (arg === 'down') return rc.r1 === rc.r2 ? (rc.r1 > 0 ? fillRange(x, { ...rc, r1: rc.r1 - 1 }, 'down') : x) : fillRange(x, rc, 'down');
          if (rc.c1 !== rc.c2) return fillRange(x, rc, 'right');
          return rc.c1 > 0 ? fillRange(x, { ...rc, c1: rc.c1 - 1 }, 'right') : x;
        });
        break;
      case 'clear':
        commitSheet((x) => foldRects(cur.sel, x, (y, r) => clearRange(y, r, arg as 'all' | 'contents' | 'formats')));
        break;
      case 'sort': {
        const { rect, header } = regionForData();
        const col = Math.min(Math.max(cur.sel.active.c, rect.c1), rect.c2);
        doSort([{ col, asc: arg === 'asc' }], header, rect);
        break;
      }
      case 'sortDialog':
        setDlg({ kind: 'sort' });
        break;
      case 'filter':
        toggleFilter();
        break;
      case 'find':
        setFind({ replace: arg === 'replace', status: '' });
        break;
      case 'newSheet':
        newSheetNow();
        break;
      case 'dupSheet':
        newSheetNow(true);
        break;
      case 'importCsv':
        fileRef.current?.click();
        break;
      case 'importUrl':
        setDlg({ kind: 'webcsv' });
        break;
      case 'openTable':
        setDlg({ kind: 'open' });
        break;
      case 'saveTable':
        setDlg({ kind: 'save' });
        break;
      case 'exportXlsx':
        exportXlsx(arg === 'all');
        break;
      case 'exportCsv':
        exportCsv(String(arg ?? 'values'));
        break;
      case 'print':
        printSheet(arg === 'selection');
        break;
      case 'pageSetup':
        setDlg({ kind: 'pageSetup' });
        break;
      case 'printFit': {
        const v = String(arg ?? '');
        commitSheet((x) => {
          const { fit: _f, fitW: _w, fitH: _h, ...rest } = x.page ?? {};
          const next = v ? { ...rest, fitW: +v[0], fitH: +v[1] } : rest;
          return { ...x, page: Object.keys(next).length ? next : undefined };
        });
        toast('info', v === '' ? s('Print scaling: none.', 'مقیاس چاپ: بدون تغییر.') : v === '11' ? s('Print: whole sheet on one page.', 'چاپ: کل برگه در یک صفحه.') : v === '10' ? s('Print: all columns on one page wide.', 'چاپ: همهٔ ستون‌ها در یک صفحه.') : s('Print: all rows on one page tall.', 'چاپ: همهٔ ردیف‌ها در یک صفحه.'));
        break;
      }
      case 'asTable': {
        const st2 = S.current;
        const r0 = st2.sel.rect;
        const multi = r0.r2 > r0.r1 || r0.c2 > r0.c1;
        const rect = multi ? r0 : currentRegion(st2.sh, st2.sel.active.r, st2.sel.active.c);
        if (rect.r2 <= rect.r1) { toast('info', s('Select the data (with its header row) first.', 'ابتدا داده‌ها را همراه ردیف عنوان انتخاب کنید.')); break; }
        commit((all) => all.map((x) => (x.id === st2.sh.id ? makeTable(all, x, rect, String(arg || 'blue') as SheetTable['style']) : x)));
        break;
      }
      case 'tableToRange': {
        const t = tableAt(cur.sh, cur.sel.active.r, cur.sel.active.c);
        if (!t) { toast('info', s('Select a cell inside a table first.', 'ابتدا یک سلول داخل جدول را انتخاب کنید.')); break; }
        commit((all) => convertToRange(all, cur.sh.id, t.name));
        toast('info', s(`“${t.name}” is now a normal range.`, `«${t.name}» به محدودهٔ معمولی تبدیل شد.`));
        break;
      }
      case 'printTitles': {
        const rc = cur.sel.rect;
        commitSheet((x) => {
          const { titleRows: _t, repRows: _r, repCols: _c, ...rest } = x.page ?? {};
          const keep = arg === 'rows' ? { ...rest, repCols: x.page?.repCols, repRows: { r1: rc.r1, r2: rc.r2 } } : arg === 'cols' ? { ...rest, repRows: repRowsOf(x.page) ?? undefined, repCols: { c1: rc.c1, c2: rc.c2 } } : rest;
          const clean = Object.fromEntries(Object.entries(keep).filter(([, v]) => v !== undefined));
          return { ...x, page: Object.keys(clean).length ? clean : undefined };
        });
        toast('info', arg === 'rows' ? s(`Rows ${rc.r1 + 1}:${rc.r2 + 1} repeat on every page.`, `ردیف‌های ${rc.r1 + 1}:${rc.r2 + 1} در هر صفحه تکرار می‌شوند.`) : arg === 'cols' ? s(`Columns ${colName(rc.c1)}:${colName(rc.c2)} repeat on every page.`, `ستون‌های ${colName(rc.c1)}:${colName(rc.c2)} در هر صفحه تکرار می‌شوند.`) : s('Repeated rows / columns cleared.', 'تکرار ردیف / ستون حذف شد.'));
        break;
      }
      case 'tableProps':
        if (tableAt(cur.sh, cur.sel.active.r, cur.sel.active.c)) setDlg({ kind: 'table' });
        else toast('info', s('Click inside a table first.', 'ابتدا داخل یک جدول کلیک کنید.'));
        break;
      case 'printArea':
        commitSheet((x) => ({ ...x, page: arg === 'clear' ? (x.page ? { ...x.page, area: undefined } : undefined) : { ...(x.page ?? {}), area: { ...S.current.sel.rect } } }));
        toast('info', arg === 'clear' ? s('Print area cleared', 'ناحیهٔ چاپ پاک شد') : s('Print area set to the selection', 'ناحیهٔ چاپ روی انتخاب تنظیم شد'));
        break;
      case 'pageBreak':
        commitSheet((x) => {
          const br = new Set(x.page?.breaks ?? []);
          const r = S.current.sel.active.r;
          if (arg === 'clear') br.clear();
          else if (br.has(r)) br.delete(r);
          else br.add(r);
          return { ...x, page: { ...(x.page ?? {}), breaks: br.size ? [...br].sort((p, q) => p - q) : undefined } };
        });
        break;
      case 'functionDialog': {
        // like Excel: fx on a cell that is (or is being typed as) a function call edits that call's arguments
        const ed = S.current.edit;
        const text = ed ? ed.text : getEditRaw(S.current.sh, cur.sel.active.r, cur.sel.active.c);
        const call = parseCall(text);
        if (call && (FUNCS[call.name] || docOf(call.name))) setDlg({ kind: 'fnargs', arg: call.name, args: call.args, origin: S.current.sh.id, at: ed ? { r: ed.r, c: ed.c } : { r: cur.sel.active.r, c: cur.sel.active.c } });
        else setDlg({ kind: 'fn', origin: S.current.sh.id, at: ed ? { r: ed.r, c: ed.c } : { r: cur.sel.active.r, c: cur.sel.active.c } });
        break;
      }
      case 'insertFn':
        insertFunctionAt(String(arg));
        break;
      case 'group':
      case 'ungroup':
      case 'collapse':
      case 'expand':
      case 'collapseAll':
      case 'expandAll': {
        const whole = rc.r1 === 0 && rc.r2 >= cur.sh.rows - 1;
        const sarg = String(arg ?? '');
        const m = /^(row|col):(\d+)-(\d+)$/.exec(sarg);
        const axis: 'row' | 'col' = m ? (m[1] as 'row' | 'col') : sarg === 'cols' ? 'col' : sarg === 'rows' ? 'row' : whole ? 'col' : 'row';
        const [a0, b0] = m ? [+m[2], +m[3]] : axis === 'row' ? [rc.r1, rc.r2] : [rc.c1, rc.c2];
        commitSheet((x) => groupOp(x, name as 'group', axis, a0, b0));
        break;
      }
      case 'cellStyle':
        commitSheet((x) => foldRects(S.current.sel, x, (y, rc) => applyCellStyle(y, rc, String(arg))));
        break;
      case 'protect':
        setDlg({ kind: 'protect' });
        break;
      case 'record': {
        if (!macroRecorder.isOn()) {
          macroRecorder.start(arg === 'relative' ? { sheet: cur.sh.name, r: cur.sel.active.r, c: cur.sel.active.c } : undefined);
          toast('info', s('Recording: edit cells, then press Stop & save. Values, formulas, formatting and inserting / deleting rows and columns are recorded (not sorting or big pasted blocks).', 'در حال ضبط: سلول‌ها را ویرایش کنید و بعد «توقف و ذخیره» را بزنید. مقدار، فرمول، قالب‌بندی و درج/حذف ردیف و ستون ضبط می‌شود (نه مرتب‌سازی و چسباندن‌های بزرگ).'));
          break;
        }
        const skipped = macroRecorder.skipped();
        const code = macroRecorder.stop();
        if (!code) { toast('info', s('Nothing was recorded.', 'چیزی ضبط نشد.')); break; }
        const st = getState();
        let n = 1;
        while (st.functions.some((f) => f.name === `REC_${n}`)) n++;
        const name = `REC_${n}`;
        setFunctions([...st.functions, { id: `m${Date.now().toString(36)}`, name, kind: 'macro', code, desc: s('Recorded in Sheets', 'ضبط‌شده در شیت‌ها') }]);
        toast('success', s(`Saved as macro ${name} (▶ Macros).`, `به‌عنوان ماکروی ${name} ذخیره شد (▶ ماکرو).`) + (skipped ? ' ' + s(`${skipped} step(s) were not recorded (bulk or row/column changes).`, `${skipped} مرحله ضبط نشد (تغییر انبوه یا ردیف/ستون).`) : ''));
        break;
      }
      case 'view':
        if (arg === 'roles') { setShowRoles((v) => !v); break; }
        commitSheet((x) => (arg === 'formulas' ? { ...x, showFormulas: !x.showFormulas } : arg === 'grid' ? { ...x, showGrid: !x.showGrid } : arg === 'rtl' ? { ...x, rtl: !x.rtl } : { ...x, faDigits: !x.faDigits }));
        break;
      case 'freeze':
        commitSheet((x) => ({ ...x, freeze: arg === 'sel' ? { rows: cur.sel.active.r, cols: cur.sel.active.c } : arg === 'row' ? { rows: 1, cols: 0 } : arg === 'col' ? { rows: 0, cols: 1 } : { rows: 0, cols: 0 } }));
        break;
      case 'zoom':
        setZoom((v) => (arg === 0 ? 100 : Math.max(40, Math.min(200, v + (arg as number)))));
        break;
      case 'today': {
        const n = arg === 'time' ? +(nowSerial() % 1).toFixed(6) : todaySerial();
        const nf = arg === 'jdate' ? 'jdate' : arg === 'time' ? 'time' : 'date';
        commitSheet((x) => patchFmt(setCells(x, [{ r: cur.sel.active.r, c: cur.sel.active.c, raw: String(n) }]), { r1: cur.sel.active.r, c1: cur.sel.active.c, r2: cur.sel.active.r, c2: cur.sel.active.c }, { nf }));
        break;
      }
      case 'keys':
        setDlg({ kind: 'keys' });
        break;
      case 'insertChart': {
        const rc = cur.sel.rect;
        const sheetNow = S.current.sh;
        const cnt = rc.r1 === rc.r2 && rc.c1 === rc.c2 ? currentRegion(sheetNow, rc.r1, rc.c1) : rc;
        const L2 = S.current.layout;
        const at = { x: Math.max(0, L2.colX[Math.min(L2.cols, cnt.c2 + 2)] + 12), y: Math.max(0, L2.rowY[cnt.r1]) };
        const ch = newChart(uid('ch'), (arg as SheetChartType) || 'column', cnt, sheetNow, S.current.wb, S.current.si, at);
        commitSheet((x) => ({ ...x, charts: [...(x.charts ?? []), ch] }));
        setSelChart(ch.id);
        break;
      }
      case 'insertShape': {
        const type = (arg as ShapeType) || 'rect';
        const line = type === 'line' || type === 'arrowLine' || type === 'dblArrowLine';
        const L2 = S.current.layout;
        const a0 = cur.sel.active;
        const at = { x: Math.max(0, L2.colX[Math.min(L2.cols, a0.c)] + 12), y: Math.max(0, L2.rowY[a0.r] + 6) };
        const ch: SheetChart = { id: uid('ch'), type: 'column', rect: { r1: a0.r, c1: a0.c, r2: a0.r, c2: a0.c }, title: '', x: at.x, y: at.y, w: line ? 220 : 180, h: line ? 24 : 120, stacked: false, header: false, labels: false, shape: defaultShape(type) };
        commitSheet((x) => ({ ...x, charts: [...(x.charts ?? []), ch] }));
        setSelChart(ch.id);
        break;
      }
      case 'deleteChart':
        if (selChart) { const gone = new Set([selChart, ...chartExtra]); commitSheet((x) => ({ ...x, charts: (x.charts ?? []).filter((c) => !gone.has(c.id)) })); setSelChart(null); setChartExtra([]); }
        break;
      case 'cfDialog':
        setDlg({ kind: 'cf' });
        break;
      case 'history':
        setDlg({ kind: 'history' });
        break;
      case 'share':
        setDlg({ kind: 'share' });
        break;
      case 'depmap':
        setDlg({ kind: 'depmap' });
        break;
      case 'dvDialog':
        setDlg({ kind: 'dv' });
        break;
      case 'splitDialog':
        setDlg({ kind: 'split' });
        break;
      case 'dedupeDialog':
        setDlg({ kind: 'dedupe' });
        break;
      case 'views':
        setDlg({ kind: 'views' });
        break;
      case 'quick':
        setDlg({ kind: 'quick' });
        break;
      case 'pivot': {
        const { rect } = regionForData();
        if (rect.r2 <= rect.r1 || rect.c2 <= rect.c1) toast('info', s('Select a data range with a header row and at least two columns.', 'یک محدودهٔ داده با ردیف سرستون و دست‌کم دو ستون انتخاب کنید.'));
        else setDlg({ kind: 'pivot' });
        break;
      }
      default:
        break;
    }
    if (!['formatCells', 'pasteSpecial', 'link', 'goalSeek', 'solver', 'pageSetup', 'table', 'subtotal', 'errorCheck', 'special', 'shape', 'evalFormula', 'consolidate', 'compare', 'rangeCmp', 'dataTable', 'scenarios', 'functionDialog', 'sizeDialog', 'noteDialog', 'note', 'names', 'numfmt', 'pivot', 'functionsJs', 'sortDialog', 'importUrl', 'views', 'quick', 'find', 'importCsv', 'openTable', 'saveTable', 'splitDialog', 'dedupeDialog', 'keys', 'cfDialog', 'dvDialog', 'chartDialog'].includes(name)) requestAnimationFrame(() => !S.current.edit && grid.current?.focus());
  };

  // ---- keyboard
  const openDropdown = (r: number, c: number, x: number, y: number) => {
    const rule = dvAt(S.current.sh.dv, r, c);
    if (!rule || rule.kind !== 'list') return;
    const items = dvItems(rule, dvHost());
    if (items.length === 0) return toast('info', s('The list is empty.', 'فهرست خالی است.'));
    setCtx({ x, y, items: items.slice(0, 300).map((it) => ({ label: it, onClick: () => { beginEdit(r, c, it, 'cell', false); finishEdit(true); } })) });
  };

  const goSheet = (d: number) => {
    const all = S.current.sheets;
    const i = all.findIndex((x) => x.id === S.current.sh.id);
    const n = all[Math.max(0, Math.min(all.length - 1, i + d))];
    if (n && n.id !== S.current.sh.id) setActiveSheet(n.id);
  };
  const focusNameBox = () => (document.querySelector('[data-testid=sx-namebox]') as HTMLInputElement | null)?.focus();
  const wholeCols = () => S.current.sel.rect.r1 === 0 && S.current.sel.rect.r2 >= S.current.layout.rows - 1;

  const onGridKey = (e: RKeyboardEvent<HTMLDivElement>) => {
    if (inField(e.target)) return;
    const st = S.current;
    if (st.edit) return;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key;
    // Keys that browsers keep for themselves (Ctrl+PageUp/Down, Ctrl+1..9, Ctrl+N/T/W ...) get alternatives that always reach the page.
    if (e.altKey && !mod && k === 'ArrowDown') {
      const a = st.sel.active;
      if (dvAt(st.sh.dv, a.r, a.c)?.kind === 'list') {
        e.preventDefault();
        const el = document.querySelector(`.sx-cell[data-r="${a.r}"][data-c="${a.c}"]`);
        const b = el?.getBoundingClientRect();
        if (b) openDropdown(a.r, a.c, b.left, b.bottom);
        return;
      }
    }
    if (e.altKey && !mod && (k === 'PageDown' || k === 'PageUp')) { e.preventDefault(); goSheet(k === 'PageDown' ? 1 : -1); return; }
    if (mod && !e.altKey && (k === 'PageDown' || k === 'PageUp')) { e.preventDefault(); goSheet(k === 'PageDown' ? 1 : -1); return; }
    if (k === 'F11' && e.shiftKey) { e.preventDefault(); act('newSheet'); return; }
    if (k === 'F1') { e.preventDefault(); act('keys'); return; }
    if (mod && !e.altKey && !e.shiftKey && keyOf(e) === 'q') { e.preventDefault(); act('quick'); return; }
    if (k === 'F5' || (mod && keyOf(e) === 'g')) { e.preventDefault(); focusNameBox(); return; }
    if (e.altKey && !mod && e.shiftKey && keyOf(e) === 'n') { e.preventDefault(); act('newSheet'); return; }
    if (e.code === 'Digit9' || e.code === 'Digit0') {
      // Excel: Ctrl+9 / Ctrl+0 hide the rows / columns of the selection, Ctrl+Shift+9 / 0 show them again.
      // Browsers keep Ctrl+digits for themselves, so Alt+Shift+9 / 0 hide as well and always work.
      const what = e.code === 'Digit9' ? 'rows' : 'cols';
      if ((mod && !e.altKey && !e.shiftKey) || (e.altKey && e.shiftKey && !mod)) { e.preventDefault(); act('hide', what); return; }
      if (mod && e.shiftKey && !e.altKey) { e.preventDefault(); act('unhide', what); return; }
    }
    if (mod && !e.altKey && (k === '-' || k === '_' || keyOf(e) === '-')) { e.preventDefault(); act(wholeCols() ? 'deleteCols' : 'deleteRows'); return; }
    if (mod && !e.altKey && (k === '+' || (keyOf(e) === '=' && e.shiftKey))) { e.preventDefault(); act(wholeCols() ? 'insertCols' : 'insertRows', 'before'); return; }
    if (mod && e.shiftKey && (k === ':' || keyOf(e) === ';')) { e.preventDefault(); act('today', 'time'); return; }
    const colDir = (right: boolean) => (right ? (rtl ? -1 : 1) : rtl ? 1 : -1);
    if (mod) {
      const lk = keyOf(e);
      if (lk === 'a') { e.preventDefault(); setSel({ anchor: { r: 0, c: 0 }, active: st.sel.active, rect: { r1: 0, c1: 0, r2: st.layout.rows - 1, c2: st.layout.cols - 1 } }); return; }
      if (lk === 'k' && !e.shiftKey) { e.preventDefault(); act('link'); return; }
      if (lk === 'v' && e.altKey) { e.preventDefault(); act('pasteSpecial'); return; }
      if (e.shiftKey && !e.altKey) {
        // Excel's number-format shortcuts: Ctrl+Shift+1 number, 2 time, 3 date, 4 currency, 5 percent, 6 scientific, ` general
        const nfOf: Record<string, string> = { Digit1: 'number', Digit2: 'time', Digit3: 'date', Digit4: 'currency', Digit5: 'percent', Digit6: 'sci', Backquote: 'general' };
        const nf = nfOf[e.code];
        if (nf) { e.preventDefault(); act('numfmt', nf); return; }
      }
      if (lk === '1' && !e.shiftKey) { e.preventDefault(); act('formatCells'); return; }
      if (lk === '5' && !e.shiftKey) { e.preventDefault(); act('toggle', 's'); return; }
      if (lk === 'b' || lk === 'i' || lk === 'u') { e.preventDefault(); act('toggle', lk); return; }
      if (lk === 'e' && !e.shiftKey && !e.altKey) { e.preventDefault(); act('flashFill'); return; }
      if (lk === 'd') { e.preventDefault(); act('fill', 'down'); return; }
      if (lk === 'r') { e.preventDefault(); act('fill', 'right'); return; }
      if (lk === 'z' && !e.shiftKey) { e.preventDefault(); act('undo'); return; }
      if (lk === 'y' || (lk === 'z' && e.shiftKey)) { e.preventDefault(); act('redo'); return; }
      if (lk === 'f') { e.preventDefault(); act('find', 'find'); return; }
      if (lk === 'h') { e.preventDefault(); act('find', 'replace'); return; }
      if (lk === ';') { e.preventDefault(); act('today', 'date'); return; }
      if (lk === 'l' && e.shiftKey) { e.preventDefault(); act('filter'); return; }
      if (lk === 'p') { e.preventDefault(); act('print'); return; }
      if (k === 'Home') { e.preventDefault(); goTo(0, 0, e.shiftKey); return; }
      if (k === 'End') { e.preventDefault(); const u = usedBounds(st.sh); goTo(Math.max(0, u.rows - 1), Math.max(0, u.cols - 1), e.shiftKey); return; }
      if (k === ' ') { e.preventDefault(); const c = st.sel.active.c; setSel({ anchor: { r: 0, c: st.sel.rect.c1 }, active: st.sel.active, rect: { r1: 0, r2: st.layout.rows - 1, c1: st.sel.rect.c1, c2: Math.max(st.sel.rect.c2, c) } }); return; }
      if (k === 'ArrowUp' || k === 'ArrowDown' || k === 'ArrowLeft' || k === 'ArrowRight') {
        e.preventDefault();
        const dr = k === 'ArrowUp' ? -1 : k === 'ArrowDown' ? 1 : 0;
        const dc = k === 'ArrowLeft' ? colDir(false) : k === 'ArrowRight' ? colDir(true) : 0;
        jump(dr, dc, e.shiftKey);
        return;
      }
      return; // copy / cut / paste are clipboard events
    }
    if (e.altKey) {
      if (k === '=') { e.preventDefault(); act('autosum', 'SUM'); }
      return;
    }
    switch (k) {
      case 'ArrowUp': e.preventDefault(); moveBy(-1, 0, e.shiftKey); return;
      case 'ArrowDown': e.preventDefault(); moveBy(1, 0, e.shiftKey); return;
      case 'ArrowLeft': e.preventDefault(); moveBy(0, colDir(false), e.shiftKey); return;
      case 'ArrowRight': e.preventDefault(); moveBy(0, colDir(true), e.shiftKey); return;
      case 'Tab': e.preventDefault(); if (!cycleSel(0, e.shiftKey ? -1 : 1)) moveBy(0, e.shiftKey ? -1 : 1, false); return;
      case 'Enter': e.preventDefault(); if (!cycleSel(e.shiftKey ? -1 : 1, 0)) moveBy(e.shiftKey ? -1 : 1, 0, false); return;
      case 'PageDown': e.preventDefault(); moveBy(pageRef.current, 0, e.shiftKey); return;
      case 'PageUp': e.preventDefault(); moveBy(-pageRef.current, 0, e.shiftKey); return;
      case 'Home': e.preventDefault(); goTo(e.shiftKey ? cornerRef.current.r : st.sel.active.r, 0, e.shiftKey); return;
      case 'End': e.preventDefault(); goTo(e.shiftKey ? cornerRef.current.r : st.sel.active.r, Math.max(0, usedBounds(st.sh).cols - 1), e.shiftKey); return;
      case 'F2': e.preventDefault(); beginEdit(st.sel.active.r, st.sel.active.c, null, 'cell', false); return;
      case 'Delete':
      case 'Backspace': e.preventDefault(); if (special && special.sheetId === st.sh.id && special.pts.length) { const pts = special.pts; commitSheet((x) => setCells(x, pts.map((p) => ({ r: p.r, c: p.c, raw: '' })))); setSpecial(null); return; } if (selChart) act('deleteChart'); else act('clear', 'contents'); return;
      case 'Escape': setSpecial(null); setMarquee(null); clipRef.current = null; if (st.painting) { setPainting(false); stickyRef.current = false; painterRef.current = undefined; } return;
      case ' ':
        if (e.shiftKey) { e.preventDefault(); const r = st.sel.active.r; setSel({ anchor: { r: st.sel.rect.r1, c: 0 }, active: st.sel.active, rect: { r1: st.sel.rect.r1, r2: Math.max(st.sel.rect.r2, r), c1: 0, c2: st.layout.cols - 1 } }); return; }
        break;
      default:
        break;
    }
    if (k.length === 1 && !e.nativeEvent.isComposing) {
      e.preventDefault();
      beginEdit(st.sel.active.r, st.sel.active.c, k, 'cell', true);
    }
  };

  // ---- context menu
  const onContext = (hit: Hit, x: number, y: number) => {
    const st = S.current;
    if (hit.kind === 'cell' && !(hit.r >= st.sel.rect.r1 && hit.r <= st.sel.rect.r2 && hit.c >= st.sel.rect.c1 && hit.c <= st.sel.rect.c2)) setSel(mkSel(hit.r, hit.c));
    if (hit.kind === 'col' && !(hit.c >= st.sel.rect.c1 && hit.c <= st.sel.rect.c2 && st.sel.rect.r1 === 0)) setSel({ anchor: { r: 0, c: hit.c }, active: { r: 0, c: hit.c }, rect: { r1: 0, r2: st.layout.rows - 1, c1: hit.c, c2: hit.c } });
    if (hit.kind === 'row' && !(hit.r >= st.sel.rect.r1 && hit.r <= st.sel.rect.r2 && st.sel.rect.c1 === 0)) setSel({ anchor: { r: hit.r, c: 0 }, active: { r: hit.r, c: 0 }, rect: { r1: hit.r, r2: hit.r, c1: 0, c2: st.layout.cols - 1 } });
    const base: MenuItem[] = [
      { label: s('Cut', 'برش'), hint: 'Ctrl+X', onClick: () => act('cut') },
      { label: s('Copy', 'کپی'), hint: 'Ctrl+C', onClick: () => act('copy') },
      { label: s('Paste', 'چسباندن'), hint: 'Ctrl+V', onClick: () => act('paste', 'all') },
      { label: s('Paste values only', 'فقط مقدارها'), onClick: () => act('paste', 'values') },
      { label: s('Paste special…', 'چسباندن ویژه…'), hint: 'Ctrl+Alt+V', onClick: () => act('pasteSpecial') },
      { label: s('Link…', 'پیوند…'), hint: 'Ctrl+K', onClick: () => act('link') },
      { label: s('Paste transposed', 'چسباندن جابه‌جاشده'), onClick: () => act('paste', 'transpose') },
      { sep: true, label: '' },
    ];
    let items: MenuItem[];
    if (hit.kind === 'col')
      items = [...base, { label: s('Insert column', 'درج ستون'), onClick: () => act('insertCols', 'before') }, { label: s('Delete column', 'حذف ستون'), onClick: () => act('deleteCols') }, { label: s('Column width…', 'عرض ستون…'), onClick: () => act('sizeDialog', 'col') }, { label: s('AutoFit', 'تنظیم خودکار عرض'), onClick: () => act('autofit') }, { label: s('Hide', 'پنهان'), onClick: () => act('hide', 'cols') }, { label: s('Unhide', 'نمایش'), onClick: () => act('unhide', 'cols') }];
    else if (hit.kind === 'row')
      items = [...base, { label: s('Insert row', 'درج ردیف'), onClick: () => act('insertRows', 'before') }, { label: s('Delete row', 'حذف ردیف'), onClick: () => act('deleteRows') }, { label: s('Row height…', 'ارتفاع ردیف…'), onClick: () => act('sizeDialog', 'row') }, { label: s('AutoFit row height', 'تنظیم خودکار ارتفاع'), onClick: () => act('autofitRows') }, { label: s('Hide', 'پنهان'), onClick: () => act('hide', 'rows') }, { label: s('Unhide', 'نمایش'), onClick: () => act('unhide', 'rows') }];
    else
      items = [...base, { label: s('Insert row', 'درج ردیف'), onClick: () => act('insertRows', 'before') }, { label: s('Insert column', 'درج ستون'), onClick: () => act('insertCols', 'before') }, { label: s('Delete row', 'حذف ردیف'), onClick: () => act('deleteRows') }, { label: s('Delete column', 'حذف ستون'), onClick: () => act('deleteCols') }, { sep: true, label: '' }, { label: s('Merge cells', 'ادغام سلول‌ها'), onClick: () => act('merge', 'all') }, { label: s('Unmerge cells', 'جدا کردن سلول‌ها'), onClick: () => act('merge', 'off') }, { label: s('Cell note…', 'یادداشت سلول…'), onClick: () => act('note') }, { label: s('Format cells…', 'قالب‌بندی سلول‌ها…'), hint: 'Ctrl+1', onClick: () => act('formatCells') }, { sep: true, label: '' }, { label: s('Clear contents', 'پاک کردن محتوا'), hint: 'Del', onClick: () => act('clear', 'contents') }, { label: s('Sort A → Z', 'مرتب‌سازی صعودی'), onClick: () => act('sort', 'asc') }, { label: s('Sort Z → A', 'مرتب‌سازی نزولی'), onClick: () => act('sort', 'desc') }];
    setCtx({ x, y, items });
  };

  // ---- formula bar
  const [nameText, setNameText] = useState<string | null>(null);
  const goName = () => {
    const t = (nameText ?? '').trim();
    setNameText(null);
    if (nameText === null) {
      grid.current?.focus();
      return;
    }
    let target = t;
    for (const x of getState().sheets) {
      const k = Object.keys(x.names ?? {}).find((n) => n.toLowerCase() === t.toLowerCase());
      if (k) target = x.names![k].replace(/^=/, '').replace(/^.*!/, '').replace(/\$/g, '');
    }
    const rc = parseRangeText(target, sh.rows, sh.cols);
    if (!rc) {
      toast('error', s('Not a valid cell reference.', 'ارجاع سلول معتبر نیست.'));
      return;
    }
    growIfNeeded(rc.r2, rc.c2);
    setSel({ anchor: { r: rc.r1, c: rc.c1 }, active: { r: rc.r1, c: rc.c1 }, rect: rc });
    reveal(rc.r1, rc.c1);
    grid.current?.focus();
  };
  const barValue = edit ? edit.text : getEditRaw(sh, sel.active.r, sel.active.c);
  const sug = edit ? suggestions(edit.text) : [];
  const hint = (() => {
    if (!edit || !edit.text.startsWith('=')) return null;
    const c = openCall(edit.text);
    const d = c && docOf(c.name);
    if (!c || !d) return null;
    const ps = paramsOf(c.name, d);
    const at = Math.min(c.arg, ps.length - 1);
    const p = ps[at];
    return { doc: d, ps, at: c.arg >= ps.length && !ps[ps.length - 1]?.variadic ? -1 : at, desc: p && (p.en || p.fa) ? s(p.en ?? p.fa ?? '', p.fa ?? p.en ?? '') : '' };
  })();

  // ---- status bar
  const summary = useMemo(() => {
    const rs = allRects(sel);
    if (rs.length === 1) return single(sel.rect) ? null : summarize(wb, si, sel.rect);
    const t = { count: 0, nums: 0, sum: 0, min: Infinity, max: -Infinity };
    for (const rc of rs) { const q = summarize(wb, si, rc); t.count += q.count; t.nums += q.nums; t.sum += q.sum; t.min = Math.min(t.min, q.min); t.max = Math.max(t.max, q.max); }
    return t;
  }, [wb, si, sel]);
  const fmtN = (n: number) => n.toLocaleString(lang === 'fa' ? 'fa-IR' : 'en-US', { maximumFractionDigits: 4 });

  const dialogs = (() => {
    if (!dlg) return null;
    const close = () => { setDlg(null); requestAnimationFrame(() => grid.current?.focus()); };
    const reg = regionForData();
    switch (dlg.kind) {
      case 'sort':
        return <SortDialog sh={sh} wb={wb} si={si} rect={reg.rect} header={reg.header} onClose={close} onApply={(keys, header) => { close(); if (keys.length) doSort(keys, header, reg.rect); }} />;
      case 'udf':
        return <FunctionsDialog onClose={close} />;
      case 'pivot': {
        const rect = reg.rect;
        const fields = pivotFields(sh, wb, si, rect, true);
        return (
          <PivotDialog
            fields={fields}
            onClose={close}
            onApply={(o) => {
              close();
              const names = getState().sheets.map((x) => x.name);
              const ns = buildPivotSheet(uid('sh'), uniqueName('Pivot', names), S.current.sh, S.current.wb, S.current.si, rect, true, { ...o, names: lang === 'fa' ? 'fa' : 'en', trendTitle: s('Trend', 'روند') }, rtl);
              commit((all) => [...all, ns]);
              setActiveSheet(ns.id);
            }}
          />
        );
      }
      case 'numfmt': {
        const v = wb.get(si, sel.active.r, sel.active.c);
        return <NumFmtDialog initial={activeFmt.nf === 'custom' ? activeFmt.code ?? '' : '#,##0.00'} sample={typeof v === 'number' ? v : 1234.5} onClose={close} onApply={(code) => { close(); setFmt({ nf: 'custom', code, dec: undefined, sep: undefined, cur: undefined }); }} />;
      }
      case 'pasteSpecial':
        return (
          <PasteSpecialDialog
            onClose={close}
            onApply={(o) => {
              close();
              const ic = clipRef.current;
              if (!ic) return;
              const st = S.current;
              const at = { r: st.sel.rect.r1, c: st.sel.rect.c1 };
              const clip = ic.clip;
              const h = o.transpose ? (clip.raw[0]?.length ?? 0) : clip.raw.length;
              const w = o.transpose ? clip.raw.length : (clip.raw[0]?.length ?? 0);
              commit((all) => {
                const wbNow = new Workbook(all);
                const idxSrc = all.findIndex((x) => x.id === clip.sheetId);
                return all.map((x) => {
                  let n = x;
                  if (clip.cut && o.what === 'all' && o.op === 'none' && x.id === clip.sheetId) n = clearRange(n, clip.rect, 'all');
                  if (x.id === st.sh.id) n = pasteSpecial(n, clip, at, o, (r, c) => (idxSrc >= 0 ? wbNow.get(idxSrc, r, c) : null));
                  return n;
                });
              });
              if (clip.cut && o.what === 'all' && o.op === 'none') { clipRef.current = null; setMarquee(null); }
              setSel({ anchor: at, active: at, rect: { r1: at.r, c1: at.c, r2: at.r + h - 1, c2: at.c + w - 1 } });
            }}
          />
        );
      case 'table': {
        const t0 = tableAt(sh, sel.active.r, sel.active.c);
        if (!t0) return null;
        return (
          <TableDialog
            table={t0}
            styles={TABLE_STYLES.map((x) => ({ id: x.id, label: s(x.en, x.fa) }))}
            validName={(n) => validTableName(n) && !getState().sheets.some((o) => (o.tables ?? []).some((t) => t !== t0 && t.name.toLowerCase() === n.toLowerCase()))}
            onClose={close}
            onApply={(n) => {
              close();
              commit((all0) => {
                let all = all0;
                const x0 = all.find((x) => x.id === sh.id);
                const cur0 = x0?.tables?.find((t) => t.name === t0.name);
                if (!x0 || !cur0) return all0;
                let t: SheetTable = { ...cur0, name: n.name, style: n.style, banded: n.banded };
                if (n.name !== cur0.name) all = renameTableRefs(all, cur0.name, n.name);
                const put = (nx: Sheet, tt: SheetTable | null) => all.map((x) => (x.id === sh.id ? { ...nx, tables: tt ? (nx.tables ?? []).map((q) => (q.name === cur0.name ? tt : q)) : (nx.tables ?? []).filter((q) => q.name !== cur0.name) } : x));
                if (n.total && !cur0.total) {
                  all = restructure(all, sh.id, 'row', cur0.rect.r2 + 1, 1);
                  t = { ...t, total: true, rect: { ...t.rect, r2: t.rect.r2 + 1 } };
                  all = put(all.find((x) => x.id === sh.id)!, t);
                  const nx = all.find((x) => x.id === sh.id)!;
                  return all.map((x) => (x.id === sh.id ? setCells(nx, totalRowEdits(nx, t)) : x));
                }
                if (!n.total && cur0.total) {
                  const edits: { r: number; c: number; raw: string }[] = [];
                  for (let c = t.rect.c1; c <= t.rect.c2; c++) edits.push({ r: t.rect.r2, c, raw: '' });
                  all = all.map((x) => (x.id === sh.id ? setCells(x, edits) : x));
                  t = { ...t, total: false, rect: { ...t.rect, r2: t.rect.r2 - 1 } };
                }
                return put(all.find((x) => x.id === sh.id)!, n.convert ? null : t);
              });
            }}
          />
        );
      }
      case 'pageSetup':
        return (
          <PageSetupDialog
            initial={sh.page ?? {}}
            onClose={close}
            onApply={(p, print) => {
              close();
              const keep = sh.page;
              commitSheet((x) => ({ ...x, page: { ...(keep?.area ? { area: keep.area } : {}), ...(keep?.breaks ? { breaks: keep.breaks } : {}), ...p } }));
              if (print) setTimeout(() => printSheet(false), 50);
            }}
          />
        );
      case 'special':
        return (
          <SpecialDialog
            onClose={close}
            onPick={(k) => {
              const rc = sel.rect;
              const single = rc.r1 === rc.r2 && rc.c1 === rc.c2;
              const area = single ? { r1: 0, c1: 0, r2: Math.max(0, sh.data.length - 1), c2: 2000 } : rc;
              const pts = findSpecial(wb, si, k as SpecialKind, area);
              close();
              if (!pts.length) { toast('info', s('No cells found.', 'سلولی پیدا نشد.')); return; }
              setSpecial({ sheetId: sh.id, pts });
              setSel(mkSel(pts[0].r, pts[0].c)); reveal(pts[0].r, pts[0].c);
              toast('info', `${pts.length} ${s('cells found. Press Delete to clear them, Esc to dismiss.', 'سلول پیدا شد. Delete برای پاک کردن، Esc برای بستن.')}`);
            }}
          />
        );
      case 'errorCheck': {
        const toItem = (i: ReturnType<typeof findIssues>[number]) => ({ r: i.r, c: i.c, label: issueLabel(i), kind: i.kind, text: i.text, fixable: i.fix !== undefined });
        return (
          <ErrorCheckDialog
            items={findIssues(wb, si).map(toItem)}
            onClose={close}
            onGo={(i) => { setSel(mkSel(i.r, i.c)); reveal(i.r, i.c); }}
            onFix={(i) => { const f = findIssues(wb, si).find((x) => x.r === i.r && x.c === i.c); if (f) commitSheet((x) => fixIssue(x, f)); }}
            onFixAll={() => { const all = findIssues(wb, si).filter((x) => x.fix !== undefined); commitSheet((x) => all.reduce((acc, f) => fixIssue(acc, f), x)); }}
          />
        );
      }
      case 'evalFormula':
        return <EvaluateDialog cell={cellName(sel.active.r, sel.active.c)} steps={evalSteps(getState().sheets, si, sel.active.r, sel.active.c)} onClose={close} />;
      case 'compare': {
        const gridOf = (w2: Workbook, snap: Sheet[], k: number, maxRows = Infinity): string[][] => {
          const u = usedBounds(snap[k]);
          const g: string[][] = [];
          for (let r = 0; r < Math.min(u.rows, maxRows); r++) { const row: string[] = []; for (let c = 0; c < u.cols; c++) row.push(w2.text(k, r, c) ?? ''); g.push(row); }
          return g;
        };
        return (
          <CompareDialog
            names={getState().sheets.map((x) => x.name)}
            active={sh.name}
            onClose={close}
            setups={(() => { const seen = new Set<string>(); return getState().sheets.flatMap((x) => x.compareSetups ?? []).filter((u) => !seen.has(u.name) && !!seen.add(u.name)); })()}
            onSaveSetups={(list) => {
              const here = sh.id;
              commit((all) => all.map((x) => (x.id === here ? { ...x, compareSetups: list.length ? list : undefined } : x.compareSetups ? { ...x, compareSetups: undefined } : x)));
            }}
            titles={(na, nb, header) => {
              const snap = getState().sheets;
              const ia = snap.findIndex((x) => x.name === na), ib = snap.findIndex((x) => x.name === nb);
              if (ia < 0 || ib < 0) return [];
              const w2 = new Workbook(snap);
              return compareTitles(gridOf(w2, snap, ia, 1), gridOf(w2, snap, ib, 1), header);
            }}
            onRun={(o) => {
              const snap = getState().sheets;
              const ia = snap.findIndex((x) => x.name === o.a), ib = snap.findIndex((x) => x.name === o.b);
              if (ia < 0 || ib < 0 || ia === ib) return s('Choose two different sheets.', 'دو برگهٔ متفاوت انتخاب کنید.');
              const w2 = new Workbook(snap);
              const res = compareSheets(gridOf(w2, snap, ia), gridOf(w2, snap, ib), o.a, o.b, {
                mode: o.mode, keyCols: o.keyCols, compareCols: o.compareCols, header: o.header, ignoreCase: o.ignoreCase,
                labels: { title: s('Sheet comparison', 'مقایسهٔ برگه‌ها'), sheetA: s('Sheet A', 'برگهٔ اول'), sheetB: s('Sheet B', 'برگهٔ دوم'), cell: s('Cell', 'سلول'), key: s('ID', 'شناسه'), column: s('Column', 'ستون'), kind: s('Difference', 'نوع تفاوت'), changed: s('Changed', 'تغییر کرده'), onlyA: s('Only in first', 'فقط در اول'), onlyB: s('Only in second', 'فقط در دوم'), none: s('No differences found.', 'هیچ تفاوتی پیدا نشد.'), summary: s('{a} vs {b}: {n} differences ({c} changed, {oa} only in first, {ob} only in second)', '{a} در برابر {b}: {n} تفاوت ({c} تغییر کرده، {oa} فقط در اول، {ob} فقط در دوم)') },
              });
              if (res.missingKeys) return s(`Both sheets need the column “${res.missingKeys[0]}”.`, `ستون «${res.missingKeys[0]}» باید در هر دو برگه باشد.`);
              const grid2 = res.duplicates?.length
                ? [...res.grid, [], [s('Warning: these IDs appear more than once; only the first row of each was compared:', 'هشدار: این شناسه‌ها بیش از یک بار آمده‌اند و فقط ردیف اول هرکدام مقایسه شد:')], ...res.duplicates.map((d) => [...d.key, d.sheet === 'A' ? s('in first sheet', 'در برگهٔ اول') : s('in second sheet', 'در برگهٔ دوم')])]
                : res.grid;
              const names = snap.map((x) => x.name);
              const raw = (t: string) => (/^[=+@]/.test(t) ? `'${t}` : t);
              const ns = setCells(freshSheet(freeSheetName(s('Differences', 'تفاوت‌ها'), names), lang === 'fa'), grid2.flatMap((row, r) => row.map((t, c) => ({ r, c, raw: raw(t) })).filter((x) => x.raw !== '')));
              const sumGrid = o.summary
                ? compareSummary(gridOf(w2, snap, ia), gridOf(w2, snap, ib), o.a, o.b, { mode: o.mode, keyCols: o.keyCols, compareCols: o.compareCols, header: o.header, ignoreCase: o.ignoreCase, labels: {} as never }, {
                  title: s('Summary of changes', 'خلاصهٔ تغییرات'), rowsA: s('Rows in first sheet', 'ردیف‌های برگهٔ اول'), rowsB: s('Rows in second sheet', 'ردیف‌های برگهٔ دوم'),
                  added: s('New rows (only in second)', 'ردیف‌های تازه (فقط در دوم)'), removed: s('Removed rows (only in first)', 'ردیف‌های حذف‌شده (فقط در اول)'),
                  changedRows: s('Rows with a change', 'ردیف‌های دارای تغییر'), unchanged: s('Rows without change', 'ردیف‌های بدون تغییر'),
                  byColumn: s('Changes per column', 'تغییرها به تفکیک ستون'), column: s('Column', 'ستون'), changes: s('Changes', 'تعداد تغییر'),
                  totalA: s('Total (first)', 'مجموع (اول)'), totalB: s('Total (second)', 'مجموع (دوم)'), diff: s('Difference', 'اختلاف'), pct: s('% change', 'درصد تغییر'), none: s('No columns to compare.', 'ستونی برای مقایسه نیست.'),
                })
                : null;
              const sumSheet = sumGrid ? setCells(freshSheet(freeSheetName(s('Summary', 'خلاصه'), [...names, ns.name]), lang === 'fa'), sumGrid.flatMap((row, r) => row.map((t, c) => ({ r, c, raw: raw(t) })).filter((x) => x.raw !== ''))) : null;
              const secondId = snap[ib].id;
              const paint = (x: Sheet): Sheet => {
                if (!o.highlight || !res.marks?.length) return x;
                const fmt = { ...x.fmt };
                for (const m of res.marks) { const k = fmtKey(m.r, m.c); fmt[k] = { ...(fmt[k] ?? {}), bg: m.kind === 'new' ? '#c6efce' : '#ffeb9c' }; }
                return { ...x, fmt };
              };
              commit((all) => {
                const painted = all.map((x) => (x.id === secondId ? paint(x) : x));
                return sumSheet ? [...painted, sumSheet, ns] : [...painted, ns];
              });
              setActiveSheet(sumSheet ? sumSheet.id : ns.id);
              return null;
            }}
          />
        );
      }
      case 'rangeCmp':
        return (
          <RangeCompareDialog
            initial={sh.rangeCmp ?? emptyCompareSpec(rectName(sel.rect))}
            sheets={getState().sheets}
            si={si}
            onClose={close}
            onSave={(spec) => commitSheet((x) => ({ ...x, rangeCmp: spec }))}
            onHighlight={(run) => { commit((all) => highlightDiffs(all, run)); toast('success', s('Differences coloured: yellow = changed, red = only in A, green = only in B.', 'تفاوت‌ها رنگ شد: زرد = تغییر، قرمز = فقط در A، سبز = فقط در B.')); }}
            onReport={(run) => {
              const snap = getState().sheets;
              const names = snap.map((x) => x.name);
              const raw = (t: string) => (/^[=+@\-]/.test(t) && !isFinite(Number(t)) ? `'${t}` : t);
              const grid = reportMatrix(run, snap, lang === 'fa');
              const ns = setCells(freshSheet(freeSheetName(s('Range comparison', 'مقایسهٔ محدوده‌ها'), names), lang === 'fa'), grid.flatMap((row, r) => row.map((t, c) => ({ r, c, raw: raw(t) })).filter((x) => x.raw !== '')));
              commit((all) => [...all, ns]);
              setActiveSheet(ns.id);
            }}
          />
        );
      case 'consolidate': {
        const q = (n: string) => (/^[A-Za-z_][\w.]*$/.test(n) ? n : `'${n.replace(/'/g, "''")}'`);
        const initial = single(sel.rect) ? '' : `${q(sh.name)}!${rectName(sel.rect)}`;
        return (
          <ConsolidateDialog
            initial={initial}
            onClose={close}
            onRun={(fn, refs, byLabels) => {
              const snap = getState().sheets;
              const w2 = new Workbook(snap);
              const grids: string[][][] = [];
              for (const ref of refs) {
                const m = /^(?:('(?:[^']|'')+'|[^!]+)!)?(.+)$/.exec(ref);
                const nm = m && m[1] ? (m[1][0] === "'" ? m[1].slice(1, -1).replace(/''/g, "'") : m[1]) : sh.name;
                const k = snap.findIndex((x) => x.name.toLowerCase() === nm.toLowerCase());
                const rc = m ? parseRangeText(m[2]) : null;
                if (k < 0 || !rc) return s(`Cannot read “${ref}”.`, `«${ref}» خوانده نشد.`);
                const g: string[][] = [];
                for (let r = rc.r1; r <= rc.r2; r++) { const row: string[] = []; for (let c = rc.c1; c <= rc.c2; c++) row.push(w2.text(k, r, c) ?? ''); g.push(row); }
                grids.push(g);
              }
              const grid = consolidate(grids, fn as ConsFn, byLabels);
              const ns = setCells(freshSheet(freeSheetName(s('Consolidated', 'تجمیع'), snap.map((x) => x.name)), lang === 'fa'), grid.flatMap((row, r) => row.map((raw, c) => ({ r, c, raw })).filter((x) => x.raw !== '')));
              commit((all) => [...all, ns]);
              setActiveSheet(ns.id);
              return null;
            }}
          />
        );
      }
      case 'dataTable': {
        const dRect = sel.rect;
        return (
          <DataTableDialog
            onClose={close}
            onRun={(rowT, colT) => {
              const rp = rowT ? parseCellRef(rowT) : null;
              const cp = colT ? parseCellRef(colT) : null;
              if ((rowT && !rp) || (colT && !cp)) return s('Enter single cells like B4.', 'سلول‌های تکی مثل B4 وارد کنید.');
              if (single(dRect)) return s('Select the whole table first.', 'ابتدا کل جدول را انتخاب کنید.');
              const e = dataTableEdits(getState().sheets, si, dRect, rp, cp);
              if (typeof e === 'string') return s('Select a table with at least 2 rows and 2 columns.', 'جدولی با دست‌کم ۲ ردیف و ۲ ستون انتخاب کنید.');
              commitSheet((x) => setCells(x, e));
              close();
              toast('info', s(`Data table: ${e.length} cells calculated (values; run again to refresh).`, `جدول داده: ${e.length} سلول محاسبه شد (به‌صورت مقدار؛ برای به‌روزرسانی دوباره اجرا کنید).`));
              return null;
            }}
          />
        );
      }
      case 'scenarios': {
        const parseList = (t: string): { r: number; c: number }[] | null => {
          const out: { r: number; c: number }[] = [];
          for (const part of t.split(/[,;،]/)) {
            if (!part.trim()) continue;
            const rc = parseRangeText(part);
            if (!rc) return null;
            for (let r = rc.r1; r <= rc.r2; r++) for (let c = rc.c1; c <= rc.c2; c++) if (out.length < 50) out.push({ r, c });
          }
          return out.length ? out : null;
        };
        return (
          <ScenarioDialog
            onClose={close}
            list={sh.scenarios ?? []}
            cellLabel={(p) => cellName(p.r, p.c)}
            currentValues={(t) => parseList(t)?.map((p) => ({ ...p, v: getRaw(sh, p.r, p.c) })) ?? null}
            onAdd={(name, cells) => commitSheet((x) => ({ ...x, scenarios: [...(x.scenarios ?? []).filter((q) => q.name !== name), { name, cells }] }))}
            onShow={(i) => { const sc = sh.scenarios?.[i]; if (sc) commitSheet((x) => applyScenario(x, sc)); }}
            onDelete={(i) => commitSheet((x) => { const l = (x.scenarios ?? []).filter((_, j) => j !== i); return { ...x, scenarios: l.length ? l : undefined }; })}
            onSummary={(t) => {
              const res = parseList(t);
              if (!res) return s('Enter result cells like B5 or B5:B7.', 'سلول‌های نتیجه را مثل B5 یا B5:B7 بنویسید.');
              const grid = scenarioSummary(getState().sheets, si, sh.scenarios ?? [], res, { title: s('Scenario summary', 'خلاصهٔ سناریو'), current: s('Current values', 'مقادیر فعلی'), changing: s('Changing cells:', 'سلول‌های متغیر:'), result: s('Result cells:', 'سلول‌های نتیجه:') });
              const names = getState().sheets.map((x) => x.name);
              const ns = setCells(freshSheet(freeSheetName(s('Scenario Summary', 'خلاصه سناریو'), names), lang === 'fa'), grid.flatMap((row, r) => row.map((raw, c) => ({ r, c, raw })).filter((x) => x.raw !== '')));
              commit((all) => [...all, ns]);
              setActiveSheet(ns.id);
              return null;
            }}
          />
        );
      }
      case 'subtotal': {
        const rect = reg.rect;
        const labels: string[] = [];
        for (let c = rect.c1; c <= rect.c2; c++) {
          const h = reg.header ? wb.text(si, rect.r1, c) : '';
          labels.push(h ? h : colName(c));
        }
        const by0 = Math.min(Math.max(sel.active.c, rect.c1), rect.c2) - rect.c1;
        const nums: number[] = [];
        for (let c = rect.c1; c <= rect.c2; c++) {
          const r = rect.r1 + (reg.header ? 1 : 0);
          if (c - rect.c1 !== by0 && typeof wb.get(si, r, c) === 'number') nums.push(c - rect.c1);
        }
        return (
          <SubtotalDialog
            labels={labels}
            initial={{ by: by0, fn: 9, cols: nums.slice(0, 1), replace: true, grand: true }}
            canRemove={hasSubtotals(sh, rect)}
            onClose={close}
            onRemove={() => { close(); commit((all) => removeSubtotals(all, sh.id, rect).all); }}
            onApply={(f) => {
              close();
              const snap = getState().sheets;
              const text = (r: number, c: number) => wb.text(si, r, c) ?? '';
              commit(() => applySubtotal(snap, sh.id, rect, text, {
                by: rect.c1 + f.by, fn: f.fn, cols: f.cols.map((i) => rect.c1 + i), replace: f.replace, grand: f.grand, header: reg.header,
                label: (v, fn) => `${v} ${s(fn.code === 9 ? 'Total' : fn.en, fn.code === 9 ? 'جمع' : fn.fa)}`,
                grandLabel: (fn) => s(fn.code === 9 ? 'Grand Total' : `Grand ${fn.en}`, fn.code === 9 ? 'جمع کل' : `${fn.fa} کل`),
              }).all);
            }}
          />
        );
      }
      case 'solver':
        return (
          <SolverDialog
            initial={sh.solver ?? emptySolverSpec(`${colName(sel.active.c)}${sel.active.r + 1}`)}
            onClose={close}
            onRun={(spec) => {
              const run = runSolver(getState().sheets, si, spec);
              if (!run.ok) return s(run.error.en, run.error.fa);
              commitSheet((x) => ({ ...setCells(x, run.writes), solver: spec }));
              return s(run.message.en, run.message.fa);
            }}
          />
        );
      case 'goalSeek':
        return (
          <GoalSeekDialog
            initialTarget={`${colName(sel.active.c)}${sel.active.r + 1}`}
            onClose={close}
            onRun={(t, goal, ch) => {
              const tp = parseCellRef(t);
              const cp = parseCellRef(ch);
              if (!tp || !cp) return s('Enter single cells like B4.', 'سلول‌های تکی مثل B4 وارد کنید.');
              if (getRaw(sh, tp.r, tp.c)[0] !== '=') return s('The set cell must contain a formula.', 'سلول هدف باید فرمول داشته باشد.');
              const v = goalSeek(getState().sheets, si, tp, goal, cp);
              if (v === null) return s('No solution found.', 'جوابی پیدا نشد.');
              commitSheet((x) => setCells(x, [{ r: cp.r, c: cp.c, raw: String(v) }]));
              return s(`Solution found: ${t} = ${goal} when ${ch} = ${v}. It has been written into ${ch}.`, `جواب پیدا شد: وقتی ${ch} برابر ${v} باشد، ${t} برابر ${goal} می‌شود. در ${ch} نوشته شد.`);
            }}
          />
        );
      case 'link': {
        const raw = getRaw(sh, sel.active.r, sel.active.c);
        const m = /^=\s*HYPERLINK\s*\(\s*"((?:[^"]|"")*)"\s*(?:,\s*"((?:[^"]|"")*)")?\s*\)\s*$/i.exec(raw);
        const shown = wb.get(si, sel.active.r, sel.active.c);
        const text0 = m ? (m[2] ?? m[1]).replace(/""/g, '"') : shown === null || shown === undefined ? '' : String(shown);
        return (
          <LinkDialog
            text={text0}
            url={m ? m[1].replace(/""/g, '"') : ''}
            onClose={close}
            onApply={(t, u) => {
              close();
              const q = (x: string) => '"' + x.replace(/"/g, '""') + '"';
              commitSheet((x) => setCells(x, [{ r: sel.active.r, c: sel.active.c, raw: `=HYPERLINK(${q(u)}${t ? ',' + q(t) : ''})` }]));
            }}
          />
        );
      }
      case 'formatCells':
        return (
          <FormatCellsDialog
            initial={activeFmt}
            onClose={close}
            onApply={(patch, borders) => {
              close();
              commitSheet((x) => {
                return foldRects(S.current.sel, x, (y, rc) => {
                  let n = patchFmt(y, rc, patch);
                  for (const b of borders) n = setBorders(n, rc, b.mode, b.w, b.color);
                  return n;
                });
              });
            }}
          />
        );
      case 'names': {
        const all: Record<string, string> = {};
        for (const x of getState().sheets) Object.assign(all, x.names ?? {});
        const rcn = sel.rect;
        const defRef = `${sh.name}!$${colName(rcn.c1)}$${rcn.r1 + 1}${single(rcn) ? '' : `:$${colName(rcn.c2)}$${rcn.r2 + 1}`}`;
        return <NamesDialog names={all} defaultRef={defRef} onClose={close} onApply={(nn) => { close(); commit((list) => list.map((x, i) => ({ ...x, names: i === 0 && Object.keys(nn).length ? nn : undefined }))); }} />;
      }
      case 'note': {
        const key = fmtKey(sel.active.r, sel.active.c);
        return <NoteDialog initial={sh.notes?.[key] ?? ''} onClose={close} onApply={(t) => { close(); commitSheet((x) => { const notes = { ...(x.notes ?? {}) }; if (t.trim()) notes[key] = t; else delete notes[key]; return { ...x, notes: Object.keys(notes).length ? notes : undefined }; }); }} />;
      }
      case 'size': {
        const isCol = dlg.arg === 'col';
        const initial = isCol ? (sh.colW[sel.rect.c1] ?? DEFAULT_COL_W) : (sh.rowH[sel.rect.r1] ?? DEFAULT_ROW_H);
        return (
          <SizeDialog
            kind={isCol ? 'col' : 'row'}
            initial={initial}
            onClose={close}
            onApply={(v) => {
              close();
              const rc = S.current.sel.rect;
              commitSheet((x) => {
                if (isCol) {
                  const colW = { ...x.colW };
                  for (let c = rc.c1; c <= Math.min(rc.c2, x.cols - 1); c++) colW[c] = v;
                  return { ...x, colW };
                }
                const rowH = { ...x.rowH };
                for (let r = rc.r1; r <= Math.min(rc.r2, x.rows - 1); r++) rowH[r] = v;
                return { ...x, rowH };
              });
            }}
          />
        );
      }
      case 'dedupe': {
        const rect = single(sel.rect) ? reg.rect : sel.rect;
        return (
          <DedupeDialog
            sh={sh}
            wb={wb}
            si={si}
            rect={rect}
            header={reg.header}
            onClose={close}
            onApply={(cols, header) => {
              close();
              if (mergesBlockSort(S.current.sh, rect)) { toast('info', s('The range contains merged cells; unmerge them first.', 'محدوده سلول ادغام‌شده دارد؛ ابتدا ادغام را بردارید.')); return; }
              let removed = 0;
              commitSheet((x) => {
                const r = removeDuplicates(x, S.current.wb, S.current.si, rect, cols, header);
                removed = r.removed;
                return r.sheet;
              });
              toast('info', removed ? s(`${removed} duplicate row(s) removed.`, `${removed.toLocaleString('fa-IR')} ردیف تکراری حذف شد.`) : s('No duplicates found.', 'ردیف تکراری پیدا نشد.'));
            }}
          />
        );
      }
      case 'views':
        return (
          <ViewsDialog
            sh={sh}
            onClose={close}
            onSave={(name) => commitSheet((x) => saveView(x, name, uid('vw')))}
            onShow={(id) => { commitSheet((x) => applyView(x, id)); close(); }}
            onDelete={(id) => commitSheet((x) => deleteView(x, id))}
          />
        );
      case 'quick':
        return (
          <QuickAnalysisDialog
            onClose={close}
            onPick={(p) => {
              close();
              const st = S.current;
              const r0 = st.sel.rect;
              const multi = r0.r2 > r0.r1 || r0.c2 > r0.c1;
              const rect = multi ? r0 : currentRegion(st.sh, st.sel.active.r, st.sel.active.c);
              const addCf = (rule: Partial<CfRule>) => commitSheet((x) => ({ ...x, cf: [...(x.cf ?? []), { id: uid('cf'), rect, kind: 'cell', ...rule } as CfRule] }));
              if (p.group === 'fmt') {
                if (p.id === 'bar') addCf({ kind: 'bar', colors: ['#5b9bd5'] });
                else if (p.id === 'scale') addCf({ kind: 'scale', colors: ['#f8696b', '#63be7b'] });
                else if (p.id === 'icons') addCf({ kind: 'icons', iset: 'arrows3', imode: 'percent' });
                else if (p.id === 'gt') addCf({ op: 'above', bg: '#c6efce', fg: '#006100' });
                else if (p.id === 'top') addCf({ op: 'top', n: 10, bg: '#c6efce', fg: '#006100' });
                else addCf({ op: 'dup', bg: '#ffc7ce', fg: '#9c0006' });
              } else if (p.group === 'chart') {
                act('insertChart', p.id);
              } else if (p.group === 'total') {
                act('autosum', p.id);
              } else if (p.group === 'table') {
                act('asTable');
              } else {
                act('sparkline', p.id);
              }
            }}
          />
        );
      case 'webcsv':
        return (
          <WebCsvDialog
            online={onlineOn()}
            onClose={close}
            onTurnOn={() => { setOnline(true); setDlg({ kind: 'webcsv' }); }}
            onImport={async (raw) => {
              const url = webCsvUrl(raw);
              if (!url) return s('Enter an address that starts with https://', 'نشانی‌ای وارد کنید که با https:// شروع شود');
              try {
                const text = await fetchWebText(url);
                if (/^\s*<(!doctype|html)/i.test(text)) return s('The address returned a web page, not a CSV table (for Google Sheets, publish the sheet to the web as CSV).', 'نشانی یک صفحهٔ وب برگرداند، نه جدول CSV (برای Google Sheets، برگه را به‌صورت CSV در وب منتشر کنید).');
                const delim = detectDelimiter(text);
                const names = getState().sheets.map((x) => x.name);
                const name = uniqueName('Web', names);
                const ns = sheetFromCsv(uid('sh'), name, text, (t) => parseCsv(t, delim), lang === 'fa');
                commit((all) => [...all, ns]);
                setActiveSheet(ns.id);
                close();
                toast('success', s('Imported from the web', 'از وب وارد شد'));
                return null;
              } catch (err) {
                return s('Could not download it. The address may be wrong, not shared, or blocked by the browser (CORS).', 'دریافت نشد. نشانی ممکن است اشتباه باشد، برای همگان باز نباشد، یا مرورگر آن را ببندد (CORS).') + ' (' + (err instanceof Error ? err.message : String(err)) + ')';
              }
            }}
          />
        );
      case 'split':
        return (
          <SplitDialog
            onClose={close}
            onApply={(d) => {
              close();
              const rc = S.current.sel.rect;
              commitSheet((x) => textToColumns(x, { ...rc, c2: rc.c1 }, d).sheet);
            }}
          />
        );
      case 'fn':
        return <FunctionDialog onClose={close} onInsert={(n) => setDlg({ kind: 'fnargs', arg: n, args: [], origin: dlg.origin, at: dlg.at })} />;
      case 'fnargs':
        return (
          <FunctionArgsDialog
            name={dlg.arg ?? 'SUM'}
            initial={dlg.args ?? []}
            preview={(e) => previewExpr(e, dlg.origin)}
            registerSink={(k) => { sinkRef.current = k; }}
            onBack={() => setDlg({ kind: 'fn', origin: dlg.origin, at: dlg.at })}
            onClose={() => { sinkRef.current = null; close(); }}
            onOk={(f) => {
              sinkRef.current = null;
              const at = dlg.at ?? { r: S.current.sel.active.r, c: S.current.sel.active.c };
              if (S.current.edit) { S.current.edit = null; setEdit(null); }
              if (dlg.origin && dlg.origin !== S.current.sh.id) flushSync(() => setActiveSheet(dlg.origin!));
              commitSheet((x) => setCells(x, [{ r: at.r, c: at.c, raw: f }]));
              setSel(mkSel(at.r, at.c));
              close();
            }}
          />
        );
      case 'open':
        return (
          <OpenTableDialog
            tables={tables}
            onClose={close}
            onOpen={(t) => {
              close();
              const ns = sheetFromTable(uid('sh'), t, lang === 'fa');
              ns.name = uniqueName(t.name.replace(/[[\]:*?/\\'!]/g, '_'), S.current.sheets.map((q) => q.name));
              commit((all) => [...all, ns]);
              setActiveSheet(ns.id);
            }}
          />
        );
      case 'keys':
        return <ShortcutsDialog onClose={close} />;
      case 'protect':
        return <ProtectDialog sheet={sh} sel={sel.rect} onClose={close} onApply={(next) => { close(); commit((all) => all.map((x) => (x.id === sh.id ? next : x))); }} />;
      case 'share':
        return <ShareDialog onClose={close} />;
      case 'depmap':
        return <DepMapDialog sheets={sheets} si={si} active={sel.active} onClose={close} onGo={(x) => { if (sheets[x.s].id !== sh.id) setActiveSheet(sheets[x.s].id); setSel(mkSel(x.r, x.c)); reveal(x.r, x.c); }} />;
      case 'history':
        return (
          <HistoryDialog
            sheet={sh}
            sel={sel.rect}
            active={sel.active}
            fa={lang === 'fa'}
            onClose={close}
            onRestore={(edits) => { close(); commitSheet((x) => setCells(x, edits)); }}
          />
        );
      case 'cf':
        return (
          <CfDialog
            rules={sh.cf ?? []}
            defaultRange={sel.rect}
            rows={sh.rows}
            cols={sh.cols}
            fa={lang === 'fa'}
            onClose={close}
            onApply={(rules) => { close(); commitSheet((x) => ({ ...x, cf: rules.length ? rules : undefined })); }}
          />
        );
      case 'shape': {
        const ch = sh.charts?.find((c) => c.id === dlg.arg);
        if (!ch || !ch.shape) return null;
        return (
          <ShapeDialog
            st={ch.shape}
            onChange={(p) => commitSheet((x) => ({ ...x, charts: (x.charts ?? []).map((c) => (c.id === ch.id && c.shape ? { ...c, shape: { ...c.shape, ...p } } : c)) }))}
            onClose={close}
            arrange={{
              onArrange: (op) => commitSheet((x) => ({ ...x, charts: arrange(x.charts ?? [], ch.id, op) })),
              canMerge: mergeCandidates(shapeItems(sh), ch.id).length > 0,
              onMerge: (op) => {
                const items = shapeItems(sh);
                const others = mergeCandidates(items, ch.id);
                const m = mergeShapes([{ rect: { x: ch.x, y: ch.y, w: ch.w, h: ch.h }, shape: ch.shape! }, ...others], op);
                if (!m) return;
                const drop = new Set(others.map((o) => o.id));
                commitSheet((x) => ({ ...x, charts: (x.charts ?? []).filter((c) => !drop.has(c.id)).map((c) => (c.id === ch.id ? { ...c, x: m.rect.x, y: m.rect.y, w: m.rect.w, h: m.rect.h, shape: m.shape } : c)) }));
              },
              onBreak: () => {
                if (!ch.shape?.parts) return;
                const pieces = breakApart({ rect: { x: ch.x, y: ch.y, w: ch.w, h: ch.h }, shape: ch.shape }).map((q): SheetChart => ({ ...ch, id: uid('ch'), x: q.rect.x, y: q.rect.y, w: q.rect.w, h: q.rect.h, shape: q.shape }));
                close();
                commitSheet((x) => { const l = (x.charts ?? []).slice(); const i = l.findIndex((c) => c.id === ch.id); l.splice(i, 1, ...pieces); return { ...x, charts: l }; });
                setSelChart(pieces[0].id);
              },
            }}
            onDelete={() => { close(); setSelChart(null); commitSheet((x) => ({ ...x, charts: (x.charts ?? []).filter((c) => c.id !== ch.id) })); }}
          />
        );
      }
      case 'chart': {
        const ch = sh.charts?.find((c) => c.id === dlg.arg);
        if (!ch) return null;
        return (
          <ChartDialog
            ch={ch}
            rows={sh.rows}
            cols={sh.cols}
            onClose={close}
            onApply={(n) => { close(); commitSheet((x) => ({ ...x, charts: (x.charts ?? []).map((c) => (c.id === n.id ? n : c)) })); }}
            onDelete={() => { close(); setSelChart(null); commitSheet((x) => ({ ...x, charts: (x.charts ?? []).filter((c) => c.id !== ch.id) })); }}
          />
        );
      }
      case 'dv':
        return (
          <DvDialog
            rules={sh.dv ?? []}
            sel={sel.rect}
            rows={sh.rows}
            cols={sh.cols}
            onClose={close}
            onApply={(rules) => { close(); commitSheet((x) => ({ ...x, dv: rules.length ? rules : undefined })); }}
          />
        );
      case 'save':
        return (
          <SaveTableDialog
            defaultName={sh.source ?? sh.name}
            existing={tables.map((t) => t.name)}
            onClose={close}
            onSave={(name) => {
              close();
              const t = sheetToTable(S.current.sh, S.current.wb, S.current.si, name.trim());
              replaceTable(t);
              updateSheet(S.current.sh.id, (x) => ({ ...x, source: t.name }));
              toast('success', s(`Saved as table “${t.name}” (${t.rows.length.toLocaleString()} rows).`, `به عنوان جدول «${t.name}» ذخیره شد (${t.rows.length.toLocaleString('fa-IR')} ردیف).`));
            }}
          />
        );
      default:
        return null;
    }
  })();

  const rib: RibbonApi = {
    fmt: activeFmt,
    canUndo: sheetUndo.canUndo(),
    canRedo: sheetUndo.canRedo(),
    painting,
    hasFilter: !!sh.filter,
    showGrid: sh.showGrid,
    showFormulas: sh.showFormulas,
    showRoles,
    rtl: sh.rtl,
    faDigits: sh.faDigits,
    freezeOn: sh.freeze.rows > 0 || sh.freeze.cols > 0,
    protectOn: !!sh.protect,
    recording: macroRecorder.isOn(),
    recordedCount: macroRecorder.count(),
    zoom,
    multi: !single(sel.rect),
    act,
  };

  const fp = filterPanel;
  const fpHidden = fp && sh.filter ? (sh.filter.hidden[fp.c] ?? []) : [];

  return (
    <div className="sx-app" data-testid="sheet-app" onCopy={(e) => onCopyEvt(e, false)} onCut={(e) => onCopyEvt(e, true)} onPaste={onPasteEvt}>
      <Ribbon api={rib} />
      {udfCount > 0 && !udfTrusted() && (
        <div className="udf-warn" role="alert" data-testid="udf-banner" style={{ margin: '4px 8px' }}>
          <span>{lang === 'fa' ? 'این پروژه توابع سفارشی دارد که تا اجازهٔ شما خاموش‌اند.' : 'This project has custom functions that stay off until you allow them.'}</span>
          <button className="btn" onClick={() => setDlg({ kind: 'udf' })}>{lang === 'fa' ? 'بررسی و اجازه' : 'Review & allow'}</button>
        </div>
      )}
      <div className="sx-formulabar" dir="ltr">
        <input
          className="sx-namebox"
          data-testid="sx-namebox"
          aria-label={s('Name box', 'جعبهٔ نام')}
          value={nameText ?? rectName(sel.rect.r1 === sel.rect.r2 && sel.rect.c1 === sel.rect.c2 ? { r1: sel.active.r, c1: sel.active.c, r2: sel.active.r, c2: sel.active.c } : sel.rect)}
          onChange={(e) => setNameText(e.target.value)}
          onFocus={(e) => e.currentTarget.select()}
          onBlur={() => setNameText(null)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') goName();
            if (e.key === 'Escape') { setNameText(null); grid.current?.focus(); }
          }}
        />
        <button type="button" className="sx-fxbtn" title={s('Insert function', 'درج تابع')} aria-label={s('Insert function', 'درج تابع')} onMouseDown={(e) => e.preventDefault()} onClick={() => act('functionDialog')}>
          <i>fx</i>
        </button>
        <div className="sx-fxwrap">
          <input
            ref={barRef}
            className="sx-fx-input"
            data-testid="sx-formula-input"
            dir="auto"
            spellCheck={false}
            aria-label={s('Formula bar', 'نوار فرمول')}
            value={barValue}
            onFocus={() => {
              const st = S.current;
              if (!st.edit) flushSync(() => setEdit({ r: st.sel.active.r, c: st.sel.active.c, text: getRaw(st.sh, st.sel.active.r, st.sel.active.c), source: 'bar', typing: false, sheetId: st.sh.id }));
              else if (st.edit.source !== 'bar') setEdit({ ...st.edit, source: 'bar' });
            }}
            onChange={(e) => {
              const st = S.current;
              pointRef.current = null;
              setPointRect(null);
              if (st.edit) setEdit({ ...st.edit, text: e.target.value, source: 'bar' });
            }}
            onKeyDown={onEditKey}
            onBlur={onEditBlur}
          />
          {sug.length > 0 && (
            <div className="sx-suggest" dir="ltr" data-testid="sx-suggest">
              {sug.map((n) => (
                <button key={n} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insertFunctionAt(n)}>
                  {n}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      {hint && (
        <div className="sx-hint" data-testid="sx-hint">
          <div dir="ltr" className="sx-hint-sig">
            {hint.doc.sig.slice(0, hint.doc.sig.indexOf('(') + 1)}
            {hint.ps.map((p, i) => (
              <span key={i}>
                {i > 0 && ', '}
                <span className={i === hint.at ? 'cur' : ''}>{p.optional ? `[${p.name}]` : p.name}{p.variadic ? ', …' : ''}</span>
              </span>
            ))}
            )
          </div>
          {(hint.desc || hint.doc.en) && <div className="sx-hint-desc">{hint.desc ? <><b dir="ltr">{hint.ps[hint.at]?.name}</b>: {hint.desc}</> : s(hint.doc.en, hint.doc.fa)}</div>}
        </div>
      )}
      <div className="sx-gridwrap">
        {selChart && chartExtra.length > 0 && (() => {
          const picked = (sh.charts ?? []).filter((c) => c.shape && (c.id === selChart || chartExtra.includes(c.id)));
          const ordered = [...picked.filter((c) => c.id === selChart), ...picked.filter((c) => c.id !== selChart)];
          return (
            <MultiShapeBar
              count={picked.length}
              canMerge={picked.length > 1 && picked.every((c) => c.shape && !c.shape.parts && c.shape.type !== 'line' && c.shape.type !== 'arrowLine' && c.shape.type !== 'dblArrowLine')}
              onAlign={(op) => {
                const boxes = alignBoxes(picked.map((c) => ({ id: c.id, rect: { x: c.x, y: c.y, w: c.w, h: c.h } })), op);
                commitSheet((x) => ({ ...x, charts: (x.charts ?? []).map((c) => (boxes[c.id] ? { ...c, ...boxes[c.id] } : c)) }));
              }}
              onMerge={(op) => {
                const m = mergeShapes(ordered.map((c) => ({ rect: { x: c.x, y: c.y, w: c.w, h: c.h }, shape: c.shape! })), op);
                if (!m) return;
                const drop = new Set(ordered.slice(1).map((c) => c.id));
                commitSheet((x) => ({ ...x, charts: (x.charts ?? []).filter((c) => !drop.has(c.id)).map((c) => (c.id === ordered[0].id ? { ...c, ...m.rect, shape: m.shape } : c)) }));
                setChartExtra([]);
              }}
              onDelete={() => { const gone = new Set([selChart, ...chartExtra]); commitSheet((x) => ({ ...x, charts: (x.charts ?? []).filter((c) => !gone.has(c.id)) })); setSelChart(null); setChartExtra([]); }}
            />
          );
        })()}
        <SheetGrid
          ref={grid}
          roleOf={roleOf}
          peerAt={peerAt}
          sheet={sh}
          wb={wb}
          si={si}
          layout={layout}
          sel={sel}
          edit={edit && edit.sheetId && edit.sheetId !== sh.id ? null : edit}
          traces={[...(trace && trace.sheetId === sh.id ? trace.items : []), ...(special && special.sheetId === sh.id ? pointsToRects(special.pts).map((rect) => ({ rect, kind: 'dep' as const })) : [])]}
          marquee={pointRect ?? (clipRef.current && clipRef.current.at === sh.id ? marquee : null)}
          fillPreview={null}
          onSelect={onSelect}
          onEditChange={onEditChange}
          onEditKey={onEditKey}
          onEditBlur={onEditBlur}
          onDoubleClick={(r, c) => { if (S.current.edit) finishEdit(true); beginEdit(r, c, null, 'cell', false); }}
          onContext={onContext}
          onResizeCol={(c, w) => {
            const rc = S.current.sel.rect;
            const whole = rc.r1 === 0 && c >= rc.c1 && c <= rc.c2;
            commitSheet((x) => {
              const colW = { ...x.colW };
              for (let k = whole ? rc.c1 : c; k <= (whole ? Math.min(rc.c2, x.cols - 1) : c); k++) colW[k] = w;
              return { ...x, colW };
            });
          }}
          onResizeRow={(r, h) => {
            const rc = S.current.sel.rect;
            const whole = rc.c1 === 0 && r >= rc.r1 && r <= rc.r2;
            commitSheet((x) => {
              const rowH = { ...x.rowH };
              for (let k = whole ? rc.r1 : r; k <= (whole ? Math.min(rc.r2, x.rows - 1) : r); k++) rowH[k] = h;
              return { ...x, rowH };
            });
          }}
          onAutoFitCol={(c) => {
            const rc = S.current.sel.rect;
            const whole = rc.r1 === 0 && c >= rc.c1 && c <= rc.c2;
            commitSheet((x) => {
              const colW = { ...x.colW };
              for (let k = whole ? rc.c1 : c; k <= (whole ? Math.min(rc.c2, x.cols - 1) : c); k++) colW[k] = fitColumn(x, S.current.wb, S.current.si, k);
              return { ...x, colW };
            });
          }}
          onAutoFitRow={(r) => {
            const rc = S.current.sel.rect;
            const whole = rc.c1 === 0 && r >= rc.r1 && r <= rc.r2;
            commitSheet((x) => {
              const rowH = { ...x.rowH };
              for (let k = whole ? rc.r1 : r; k <= (whole ? Math.min(rc.r2, x.rows - 1) : r); k++) {
                const h = fitRow(x, S.current.wb, S.current.si, k);
                if (h === DEFAULT_ROW_H) delete rowH[k]; else rowH[k] = h;
              }
              return { ...x, rowH };
            });
          }}
          onFillDone={onFillDone}
          onMoveDone={onMoveDone}
          autoComplete={autoCompleteText}
          onZoom={(d) => act('zoom', d * 10)}
          onFillDouble={() => {
            const { sh: fsh, sel: fsel } = S.current;
            const rc = fsel.rect;
            // the neighbouring column (left first, then right) decides where the data ends
            const side = [rc.c1 - 1, rc.c2 + 1].filter((c) => c >= 0);
            let last = rc.r2;
            for (const c of side) {
              let r = rc.r2;
              while (getRaw(fsh, r + 1, c) !== '') r++;
              if (r > last) { last = r; break; }
            }
            if (last > rc.r2) onFillDone(rc, { r1: rc.r2 + 1, r2: last, c1: rc.c1, c2: rc.c2 }, false);
          }}
            onGroupToggle={(g) => act(groupCollapsed(sh, g) ? 'expand' : 'collapse', `${g.axis}:${g.axis === 'row' ? g.rect.r1 : g.rect.c1}-${g.axis === 'row' ? g.rect.r2 : g.rect.c2}`)}
          onFilterButton={(c, x, y) => setFilterPanel({ c, x, y })}
          cf={cfFn}
          charts={sh.charts}
          selChart={selChart}
          chartExtra={chartExtra}
          onChartsMove={(ids, dx, dy) => commitSheet((x) => ({ ...x, charts: (x.charts ?? []).map((c) => (ids.includes(c.id) ? { ...c, x: Math.max(0, c.x + dx), y: Math.max(0, c.y + dy) } : c)) }))}
          onChartSelect={(id, add) => {
            if (add && id && selChart && id !== selChart) setChartExtra((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id]));
            else if (!add && id && chartExtra.length > 0 && (id === selChart || chartExtra.includes(id))) { /* keep the group */ }
            else { setSelChart(id); setChartExtra([]); }
            if (id) requestAnimationFrame(() => grid.current?.focus());
          }}
          onChartChange={(id, g) => commitSheet((x) => ({ ...x, charts: (x.charts ?? []).map((c) => (c.id === id ? { ...c, ...g } : c)) }))}
          onChartOpen={(id) => setDlg({ kind: sh.charts?.find((c) => c.id === id)?.shape ? 'shape' : 'chart', arg: id })}
          renderChart={(ch, w, h) => (ch.shape ? <ShapeView st={ch.shape} w={w} h={h} /> : <SheetChartView ch={ch} wb={wb} si={si} />)}
          hasDropdown={(r, c) => dvAt(sh.dv, r, c)?.kind === 'list'}
          onDropdown={openDropdown}
          intercept={intercept}
          onKeyDown={onGridKey}
          onViewport={(v) => (pageRef.current = v.rows)}
        />
        {find && (
          <FindPanel
            replace={find.replace}
            status={find.status}
            onClose={() => { setFind(null); grid.current?.focus(); }}
            onNext={(o) => { doFind(o, 1); }}
            onAll={(o) => {
              const all = findCells(S.current.sh, S.current.wb, S.current.si, o);
              setFind({ replace: find.replace, status: all.length ? s(`${all.length} match(es): ${all.slice(0, 8).map((p) => cellName(p.r, p.c)).join(', ')}${all.length > 8 ? '…' : ''}`, `${all.length.toLocaleString('fa-IR')} مورد: ${all.slice(0, 8).map((p) => cellName(p.r, p.c)).join('، ')}${all.length > 8 ? '…' : ''}`) : s('No matches', 'موردی پیدا نشد') });
              if (all[0]) { setSel(mkSel(all[0].r, all[0].c)); reveal(all[0].r, all[0].c); }
            }}
            onReplace={(o, to) => {
              const st = S.current;
              const cell = { r: st.sel.active.r, c: st.sel.active.c };
              const hits = findCells(st.sh, st.wb, st.si, o, { r1: cell.r, c1: cell.c, r2: cell.r, c2: cell.c });
              if (hits.length) commitSheet((x) => replaceInCells(x, hits, o, to));
              doFind(o, 1);
            }}
            onReplaceAll={(o, to) => {
              const st = S.current;
              const hits = findCells(st.sh, st.wb, st.si, o, !single(st.sel.rect) ? st.sel.rect : undefined);
              if (hits.length) commitSheet((x) => replaceInCells(x, hits, o, to));
              setFind({ replace: true, status: hits.length ? s(`${hits.length} replaced`, `${hits.length.toLocaleString('fa-IR')} مورد جایگزین شد`) : s('No matches', 'موردی پیدا نشد') });
            }}
          />
        )}
      </div>
      <div className="sx-foot">
        <div className="sx-tabsbar" role="tablist" aria-label={s('Sheets', 'برگه‌ها')}>
          {sheets.filter((x) => !x.hiddenSheet || x.id === sh.id).map((x) =>
            renaming?.id === x.id ? (
              <input
                key={x.id}
                className="sx-tab-input"
                autoFocus
                value={renaming.text}
                onChange={(e) => setRenaming({ id: x.id, text: e.target.value })}
                onBlur={commitRename}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitRename();
                  if (e.key === 'Escape') setRenaming(null);
                }}
                data-testid="sx-tab-rename"
              />
            ) : (
              <button
                key={x.id}
                type="button"
                role="tab"
                aria-selected={x.id === sh.id}
                className={`sx-sheettab${x.id === sh.id ? ' on' : ''}`}
                style={x.tabColor ? { boxShadow: `inset 0 -3px 0 ${x.tabColor}` } : undefined}
                data-testid="sx-sheet-tab"
                onMouseDown={(e) => { if (S.current.edit) e.preventDefault(); }}
                onClick={() => {
                  const ed = S.current.edit;
                  if (ed && !canPoint()) finishEdit(true);
                  setActiveSheet(x.id);
                  if (ed && S.current.edit) {
                    // keep typing the formula in the formula bar while you look at / pick from another tab
                    setEdit({ ...S.current.edit, source: 'bar' });
                    requestAnimationFrame(() => barRef.current?.focus());
                  }
                }}
                onDoubleClick={() => setRenaming({ id: x.id, text: x.name })}
                onContextMenu={(e) => { e.preventDefault(); sheetMenu(x.id, e.clientX, e.clientY); }}
              >
                {x.protect ? '🔒 ' : ''}{x.name}
              </button>
            ),
          )}
          <button type="button" className="sx-addsheet" title={s('New sheet', 'برگهٔ جدید')} aria-label={s('New sheet', 'برگهٔ جدید')} data-testid="sx-add-sheet" onClick={() => act('newSheet')}>+</button>
        </div>
        {macroRecorder.isOn() && (
          <button className="btn danger sm" data-testid="rec-pill" style={{ position: 'absolute', insetBlockEnd: 40, insetInlineEnd: 16, zIndex: 5 }} onClick={() => act('record')}>
            ● {s(`Recording · ${macroRecorder.count()} edits — Stop & save`, `در حال ضبط · ${macroRecorder.count()} ویرایش — توقف و ذخیره`)}
          </button>
        )}
        <div className="sx-status" aria-live="polite" data-testid="sx-status">
          {summary && summary.count > 0 && (
            <>
              {summary.nums > 0 && <span>{s('Average', 'میانگین')}: <b>{fmtN(summary.sum / summary.nums)}</b></span>}
              <span>{s('Count', 'تعداد')}: <b>{fmtN(summary.count)}</b></span>
              {summary.nums > 0 && <span>{s('Sum', 'جمع')}: <b>{fmtN(summary.sum)}</b></span>}
              {summary.nums > 1 && <span>{s('Min', 'کمینه')}: <b>{fmtN(summary.min)}</b></span>}
              {summary.nums > 1 && <span>{s('Max', 'بیشینه')}: <b>{fmtN(summary.max)}</b></span>}
            </>
          )}
        </div>
        <div className="sx-zoom" dir="ltr">
          <button type="button" aria-label={s('Zoom out', 'کوچک‌تر')} onClick={() => act('zoom', -10)}>−</button>
          <input type="range" min={40} max={200} step={10} value={zoom} aria-label={s('Zoom', 'بزرگ‌نمایی')} onChange={(e) => setZoom(+e.target.value)} />
          <button type="button" aria-label={s('Zoom in', 'بزرگ‌تر')} onClick={() => act('zoom', 10)}>+</button>
          <span>{zoom}%</span>
        </div>
      </div>
      <input ref={fileRef} type="file" accept=".csv,.tsv,.txt,.xlsx,.xlsm,.xltx,.xltm,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden data-testid="sx-file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void (isExcelName(f.name) ? importXlsxFile(f) : importCsvFile(f)); }} />
      {sh.slicers?.length && sh.filter ? (
        <Slicers
          list={sh.slicers}
          values={(c) => distinctValues(sh, wb, si, c)}
          hidden={(c) => sh.filter?.hidden[c] ?? []}
          onFilter={(c, hidden) => commitSheet((x) => {
            if (!x.filter) return x;
            const h = { ...x.filter.hidden };
            if (hidden.length) h[c] = hidden; else delete h[c];
            return { ...x, filter: { ...x.filter, hidden: h } };
          })}
          onMove={(id, nx, ny) => commitSheet((x) => ({ ...x, slicers: x.slicers?.map((q) => (q.id === id ? { ...q, x: nx, y: ny } : q)) }))}
          onRemove={(id) => commitSheet((x) => { const l = (x.slicers ?? []).filter((q) => q.id !== id); return { ...x, slicers: l.length ? l : undefined }; })}
        />
      ) : null}
      {ctx && <CtxMenu x={ctx.x} y={ctx.y} items={ctx.items} onClose={() => setCtx(null)} />}
      {fp && sh.filter && (
        <FilterPanel
          x={fp.x}
          y={fp.y}
          values={distinctValues(sh, wb, si, fp.c)}
          hidden={fpHidden}
          linked={sh.filter.linked?.[fp.c] ?? ''}
          linkOk={(ref) => parseLinkRange(wb, si, ref) !== null}
          colors={(['bg', 'fg'] as const).flatMap((by) => distinctColors(sh, fp.c, by, sh.filter!.row + 1, Math.max(sh.filter!.row, usedBounds(sh).rows - 1)).map((c) => ({ by, ...c })))}
          colorSel={sh.filter.colors?.[fp.c] ? `${sh.filter.colors[fp.c].by}:${sh.filter.colors[fp.c].color}` : ''}
          onClose={() => setFilterPanel(null)}
          onApply={(hidden, linked, color) => commitSheet((x) => {
            if (!x.filter) return x;
            const h = { ...x.filter.hidden };
            if (hidden.length) h[fp.c] = hidden;
            else delete h[fp.c];
            const l = { ...x.filter.linked };
            if (linked) l[fp.c] = linked;
            else delete l[fp.c];
            const cl = { ...x.filter.colors };
            if (color) { const i = color.indexOf(':'); cl[fp.c] = { by: color.slice(0, i) as 'bg' | 'fg', color: color.slice(i + 1) }; } else delete cl[fp.c];
            return { ...x, filter: { ...x.filter, hidden: h, linked: Object.keys(l).length ? l : undefined, colors: Object.keys(cl).length ? cl : undefined } };
          })}
          onSort={(asc) => {
            const f = sh.filter!;
            const used = usedBounds(sh);
            doSort([{ col: fp.c, asc }], true, { r1: f.row, c1: f.c1, r2: Math.max(f.row, used.rows - 1), c2: f.c2 });
          }}
        />
      )}
      <PickCtx.Provider value={startPick}>
        <div style={picker ? { display: 'none' } : undefined}>{dialogs}</div>
      </PickCtx.Provider>
      {picker && (
        <div className="sx-pickbar" role="dialog" data-testid="sx-pickbar">
          <span>{s('Select the range on the sheet', 'محدوده را روی شیت انتخاب کنید')}</span>
          <input className="input" dir="ltr" readOnly value={picker.value} data-testid="sx-pickbar-val" />
          <button type="button" className="btn sm primary" data-testid="sx-pickbar-ok" onClick={endPick}>{s('OK', 'تأیید')}</button>
        </div>
      )}
    </div>
  );
}

function range(a: number, b: number): number[] {
  const out: number[] = [];
  for (let i = a; i <= b; i++) out.push(i);
  return out;
}

function freshSheet(name: string, rtl: boolean): Sheet {
  return { id: uid('sh'), name, data: [], fmt: {}, colW: {}, rowH: {}, hiddenRows: [], hiddenCols: [], rows: 100, cols: 26, freeze: { rows: 0, cols: 0 }, rtl, showGrid: true, showFormulas: false, faDigits: false };
}

function CtxMenu({ x, y, items, onClose }: { x: number; y: number; items: MenuItem[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });
  useEffect(() => {
    const el = ref.current;
    if (el) setPos({ left: Math.max(6, Math.min(window.innerWidth - el.offsetWidth - 6, x)), top: Math.max(6, Math.min(window.innerHeight - el.offsetHeight - 6, y)) });
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && onClose();
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('mousedown', h);
    document.addEventListener('keydown', k);
    window.addEventListener('blur', onClose);
    return () => {
      document.removeEventListener('mousedown', h);
      document.removeEventListener('keydown', k);
      window.removeEventListener('blur', onClose);
    };
  }, [x, y, onClose]);
  return (
    <div ref={ref} className="sx-pop sx-ctx" style={pos} data-testid="sx-ctx" onMouseDown={(e) => e.preventDefault()} onContextMenu={(e) => e.preventDefault()}>
      <MenuList items={items} onDone={onClose} />
    </div>
  );
}
