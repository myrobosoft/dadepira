// Pure helpers used by the sheet UI (kept free of React so they can be unit tested).
import { cellName, colName } from './a1';
import type { Rect } from './a1';
import { MAX_COLS, MAX_ROWS } from './a1';
import { DEFAULT_COL_W, DEFAULT_ROW_H, borderSides, fitOf, repRowsOf, getRaw, setCells, usedBounds } from './sheet';
import type { CellEdit, Sheet, Workbook } from './sheet';
import { parseTyped } from './numfmt';

const filled = (sh: Sheet, r: number, c: number) => getRaw(sh, r, c) !== '';

/** The block of contiguous data around a cell (like Ctrl+A inside a table in Excel). */
export function currentRegion(sh: Sheet, r: number, c: number): Rect {
  const b = usedBounds(sh);
  if (!b.rows || !b.cols) return { r1: r, c1: c, r2: r, c2: c };
  const rc = { r1: r, c1: c, r2: r, c2: c };
  let changed = true;
  const rowHas = (rr: number, c1: number, c2: number) => {
    for (let cc = Math.max(0, c1); cc <= Math.min(b.cols - 1, c2); cc++) if (filled(sh, rr, cc)) return true;
    return false;
  };
  const colHas = (cc: number, r1: number, r2: number) => {
    for (let rr = Math.max(0, r1); rr <= Math.min(b.rows - 1, r2); rr++) if (filled(sh, rr, cc)) return true;
    return false;
  };
  while (changed) {
    changed = false;
    if (rc.r1 > 0 && rowHas(rc.r1 - 1, rc.c1 - 1, rc.c2 + 1)) (rc.r1--, (changed = true));
    if (rc.r2 < b.rows - 1 && rowHas(rc.r2 + 1, rc.c1 - 1, rc.c2 + 1)) (rc.r2++, (changed = true));
    if (rc.c1 > 0 && colHas(rc.c1 - 1, rc.r1 - 1, rc.r2 + 1)) (rc.c1--, (changed = true));
    if (rc.c2 < b.cols - 1 && colHas(rc.c2 + 1, rc.r1 - 1, rc.r2 + 1)) (rc.c2++, (changed = true));
  }
  return rc;
}

/** Guesses whether the first row of the block is a header (text over data of another type, or bold). */
export function guessHeader(sh: Sheet, wb: Workbook, si: number, rc: Rect): boolean {
  if (rc.r2 <= rc.r1) return false;
  let allText = true;
  let bold = true;
  let anyCell = false;
  for (let c = rc.c1; c <= rc.c2; c++) {
    const v = wb.get(si, rc.r1, c);
    if (v === null) continue;
    anyCell = true;
    if (typeof v !== 'string') allText = false;
    if (!sh.fmt[`${rc.r1},${c}`]?.b) bold = false;
  }
  if (!anyCell || !allText) return false;
  if (bold) return true;
  for (let c = rc.c1; c <= rc.c2; c++) {
    const below = wb.get(si, rc.r1 + 1, c);
    if (below !== null && typeof below !== 'string') return true;
  }
  return false;
}

/** Where AutoSum puts its formula and which range it totals. */
export function autoSumPlan(_sh: Sheet, wb: Workbook, si: number, rc: Rect): { at: { r: number; c: number }; range: Rect }[] {
  const isNum = (r: number, c: number) => typeof wb.get(si, r, c) === 'number';
  const plans: { at: { r: number; c: number }; range: Rect }[] = [];
  const single = rc.r1 === rc.r2 && rc.c1 === rc.c2;
  if (single) {
    const { r, c } = { r: rc.r1, c: rc.c1 };
    let r0 = r - 1;
    while (r0 >= 0 && isNum(r0, c)) r0--;
    if (r0 < r - 1) return [{ at: { r, c }, range: { r1: r0 + 1, r2: r - 1, c1: c, c2: c } }];
    let c0 = c - 1;
    while (c0 >= 0 && isNum(r, c0)) c0--;
    if (c0 < c - 1) return [{ at: { r, c }, range: { r1: r, r2: r, c1: c0 + 1, c2: c - 1 } }];
    return [];
  }
  if (rc.r2 > rc.r1) for (let c = rc.c1; c <= rc.c2; c++) plans.push({ at: { r: rc.r2 + 1, c }, range: { r1: rc.r1, r2: rc.r2, c1: c, c2: c } });
  else for (let r = rc.r1; r <= rc.r2; r++) plans.push({ at: { r, c: rc.c2 + 1 }, range: { r1: r, r2: r, c1: rc.c1, c2: rc.c2 } });
  return plans.filter((p) => p.at.r < MAX_ROWS && p.at.c < MAX_COLS);
}

export const rangeText = (rc: Rect) => (rc.r1 === rc.r2 && rc.c1 === rc.c2 ? cellName(rc.r1, rc.c1) : `${cellName(rc.r1, rc.c1)}:${cellName(rc.r2, rc.c2)}`);

/** Splits the first column of the rect into the columns to its right. */
export function textToColumns(sh: Sheet, rc: Rect, delimiter: string | RegExp): { sheet: Sheet; width: number } {
  const edits: CellEdit[] = [];
  let width = 1;
  for (let r = rc.r1; r <= rc.r2; r++) {
    const raw = getRaw(sh, r, rc.c1);
    if (raw === '') continue;
    const text = raw[0] === "'" ? raw.slice(1) : raw;
    const parts = text.split(delimiter).map((s) => s.trim());
    width = Math.max(width, parts.length);
    parts.forEach((p, i) => {
      if (rc.c1 + i < MAX_COLS) edits.push({ r, c: rc.c1 + i, raw: parseTyped(p).raw });
    });
  }
  return { sheet: setCells(sh, edits), width };
}

/** Next free "Sheet N" style name. */
export function freeSheetName(base: string, taken: string[]): string {
  const set = new Set(taken.map((t) => t.toLowerCase()));
  for (let i = 1; ; i++) {
    const n = `${base}${i}`;
    if (!set.has(n.toLowerCase())) return n;
  }
}

export function columnLabel(_sh: Sheet, wb: Workbook, si: number, c: number, headerRow: number | null): string {
  const head = headerRow === null ? '' : wb.text(si, headerRow, c);
  return head ? `${colName(c)} — ${head}` : colName(c);
}

const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!);

const PAPER_MM: Record<string, [number, number]> = { A4: [210, 297], A3: [297, 420], A5: [148, 210], Letter: [216, 279], Legal: [216, 356] };
const MARGIN_MM = { narrow: 6, normal: 12, wide: 22 };

/** Printable HTML of a sheet as displayed (merges, borders, widths, fonts) and honouring its page setup. */
export function sheetPrintHtml(sh: Sheet, wb: Workbook, si: number, grid: boolean, selection?: Rect): string {
  const pg = sh.page ?? {};
  const used = usedBounds(sh);
  const area: Rect = selection ?? pg.area ?? { r1: 0, c1: 0, r2: Math.max(0, used.rows - 1), c2: Math.max(0, used.cols - 1) };
  const showGrid = pg.grid ?? grid;
  const paper = PAPER_MM[pg.paper ?? 'A4'];
  const [pw, ph] = pg.orient === 'landscape' ? [paper[1], paper[0]] : paper;
  const mm = MARGIN_MM[pg.margin ?? 'normal'];
  const cols: number[] = [];
  for (let c = area.c1; c <= area.c2; c++) if (!sh.hiddenCols.includes(c)) cols.push(c);
  const widthPx = cols.reduce((a, c) => a + (sh.colW[c] ?? DEFAULT_COL_W), 0) + (pg.headings ? 40 : 0);
  const availPx = ((pw - 2 * mm) / 25.4) * 96;
  const fit = fitOf(pg);
  let zoom = (pg.scale ?? 100) / 100;
  if (fit) {
    // like Excel: shrink (never enlarge) so that the sheet fits W pages wide and H pages tall; 0 = as many as needed
    const heightPx = Array.from({ length: area.r2 - area.r1 + 1 }, (_, i) => area.r1 + i).filter((r) => !sh.hiddenRows.includes(r)).reduce((a, r) => a + (sh.rowH[r] ?? DEFAULT_ROW_H), 0) + (pg.headings ? DEFAULT_ROW_H : 0);
    const availH = ((ph - 2 * mm) / 25.4) * 96;
    const zs = [1];
    if (fit.w && widthPx > 0) zs.push((fit.w * availPx) / widthPx);
    if (fit.h && heightPx > 0) zs.push((fit.h * availH * 0.97) / heightPx);
    zoom = Math.min(...zs);
  }
  zoom = Math.max(0.1, Math.min(4, zoom));
  const merges = sh.merges ?? [];
  const covered = new Set<string>();
  const heads = new Map<string, Rect>();
  for (const m of merges) {
    if (m.r2 < area.r1 || m.r1 > area.r2 || m.c2 < area.c1 || m.c1 > area.c2) continue;
    heads.set(`${m.r1},${m.c1}`, m);
    for (let r = m.r1; r <= m.r2; r++) for (let c = m.c1; c <= m.c2; c++) if (r !== m.r1 || c !== m.c1) covered.add(`${r},${c}`);
  }
  const rep = (() => {
    const r = repRowsOf(pg);
    if (!r) return null;
    const r1 = Math.max(r.r1, area.r1);
    const r2 = Math.min(r.r2, area.r2);
    return r2 >= r1 ? { r1, r2 } : null;
  })();
  const headings = (cs: number[]) => (pg.headings ? `<tr class="hd"><th></th>${cs.map((c) => `<th>${colName(c)}</th>`).join('')}</tr>` : '');
  const rowHtml = (r: number, cs: number[]): string => {
    const tds: string[] = [];
    if (pg.headings) tds.push(`<th>${r + 1}</th>`);
    for (const c of cs) {
      if (covered.has(`${r},${c}`)) continue;
      const f = sh.fmt[`${r},${c}`];
      const v = wb.get(si, r, c);
      const m = heads.get(`${r},${c}`);
      const st: string[] = [];
      if (f?.b) st.push('font-weight:700');
      if (f?.i) st.push('font-style:italic');
      const dec = `${f?.u ? 'underline ' : ''}${f?.s ? 'line-through' : ''}`.trim();
      if (dec) st.push(`text-decoration:${dec}`);
      if (f?.bg) st.push(`background:${f.bg}`);
      if (f?.fg) st.push(`color:${f.fg}`);
      if (f?.fs) st.push(`font-size:${f.fs}px`);
      if (f?.ff) st.push(`font-family:${f.ff.replace(/[^\w\s-]/g, '')}`);
      if (f?.va) st.push(`vertical-align:${f.va === 't' ? 'top' : f.va === 'm' ? 'middle' : 'bottom'}`);
      if (f?.ind) st.push(`padding-inline-start:${6 + f.ind * 9}px`);
      st.push(f?.wrap ? 'white-space:pre-wrap' : 'white-space:nowrap');
      const sides = borderSides(f);
      const bw = f?.bdw ?? 1;
      const bc = f?.bdc ?? '#555';
      for (const [ch, side] of [['t', 'top'], ['b', 'bottom'], ['l', 'left'], ['r', 'right']] as const) if (sides.includes(ch)) st.push(`border-${side}:${bw}px solid ${bc}`);
      const al = f?.al === 'c' ? 'center' : f?.al === 'r' ? 'right' : f?.al === 'l' ? 'left' : typeof v === 'number' ? 'right' : '';
      if (al) st.push(`text-align:${al}`);
      // a merged cell that is cut by a page band only spans the columns of this band
      const span = m ? ` colspan="${m.c2 - m.c1 + 1 - cols.filter((x) => x >= m.c1 && x <= m.c2 && !cs.includes(x)).length}" rowspan="${m.r2 - m.r1 + 1}"` : '';
      tds.push(`<td${span} style="${st.join(';')}">${esc(wb.text(si, r, c))}</td>`);
    }
    const hRow = sh.rowH[r];
    const brk = !fit && pg.breaks?.includes(r) && r > area.r1 ? ' class="brk"' : '';
    return `<tr${brk}${hRow ? ` style="height:${hRow}px"` : ''}>${tds.join('')}</tr>`;
  };
  const visRows = (a: number, b: number) => Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => a + i).filter((r) => !sh.hiddenRows.includes(r));
  // vertical pages: rows above the repeated rows print once; the repeated rows become the table header of what follows
  const tableOf = (cs: number[]): string => {
    const colgroup = `<colgroup>${pg.headings ? '<col style="width:40px">' : ''}${cs.map((c) => `<col style="width:${sh.colW[c] ?? DEFAULT_COL_W}px">`).join('')}</colgroup>`;
    const rowsOf = (rows: number[]) => rows.map((r) => rowHtml(r, cs)).join('');
    const tbl = (head: string, rows: number[]) => `<table>${colgroup}${head ? `<thead>${head}</thead>` : ''}<tbody>${rowsOf(rows)}</tbody></table>`;
    if (!rep) return tbl(headings(cs), visRows(area.r1, area.r2));
    const above = visRows(area.r1, rep.r1 - 1);
    return (above.length ? tbl(headings(cs), above) : '') + tbl((above.length ? '' : headings(cs)) + rowsOf(visRows(rep.r1, rep.r2)), visRows(rep.r2 + 1, area.r2));
  };
  // horizontal pages: columns that do not fit the page width go to further bands (the repeated columns come along)
  const repC = pg.repCols ? cols.filter((c) => c >= pg.repCols!.c1 && c <= pg.repCols!.c2) : [];
  const availCss = availPx / zoom;
  const colPx = (c: number) => sh.colW[c] ?? DEFAULT_COL_W;
  const bands: number[][] = [];
  {
    const hw = pg.headings ? 40 : 0;
    let cur: number[] = [];
    let w = hw;
    for (const c of cols) {
      if (cur.length && w + colPx(c) > availCss && cur.some((x) => !repC.includes(x))) {
        bands.push(cur);
        cur = repC.filter((x) => x < c);
        w = hw + cur.reduce((a, x) => a + colPx(x), 0);
      }
      if (cur.includes(c)) continue;
      cur.push(c);
      w += colPx(c);
    }
    if (cur.length) bands.push(cur);
  }
  const body = bands.map((cs, i) => `<div class="band${i ? ' bandbrk' : ''}">${tableOf(cs)}</div>`).join('');
  const tokens = (t: string) => esc(t).replace(/&amp;N/g, esc(sh.name)).replace(/&amp;D/g, new Date().toLocaleDateString());
  const margin = (pos: 'top' | 'bottom', t?: string) => {
    if (!t) return '';
    const parts = t.split(/(\{page\}|\{pages\})/).map((x) => (x === '{page}' ? ' counter(page) ' : x === '{pages}' ? ' counter(pages) ' : JSON.stringify(tokens(x).replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'))));
    return `@${pos}-center{content:${parts.join(' ')};font:10px system-ui,Tahoma,sans-serif;color:#555}`;
  };
  return `<!doctype html><html dir="${sh.rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><title>${esc(sh.name)}</title><style>
body{font:13px/1.35 system-ui,Tahoma,sans-serif;margin:0${pg.center ? ';display:flex;justify-content:center' : ''}}
table{border-collapse:collapse;table-layout:fixed;zoom:${zoom}}
td,th{padding:2px 6px;overflow:hidden;${showGrid ? 'border:1px solid #bbb;' : ''}}
th{background:#eee;font-weight:600;text-align:center;border:1px solid #bbb}
tr.brk{break-before:page}
.bandbrk{break-before:page}
thead{display:table-header-group}tr{break-inside:avoid}
@page{size:${pw}mm ${ph}mm;margin:${mm}mm;${margin('top', pg.header)}${margin('bottom', pg.footer)}}
</style></head><body>${body}</body></html>`;
}
