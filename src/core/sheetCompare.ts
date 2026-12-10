// Data ▸ Compare sheets: list every difference between two sheets (or two ranges) on a new sheet.
import { cellName, colName } from './a1';

export interface CompareOpts {
  /** 'cell' compares cell by cell (same address); 'key' matches rows by the value of a key column. */
  mode: 'cell' | 'key';
  /** Key column titles (letters when there is no header) used when mode = 'key'; several = a combined key (e.g. first + last name). */
  keyCols?: string[];
  /** Columns to compare in key mode (titles); empty / missing = every column. */
  compareCols?: string[];
  /** First row holds column titles (used by the key mode to name the changed column). */
  header: boolean;
  ignoreCase: boolean;
  /** Labels for the result (translated by the caller). */
  labels: { title: string; sheetA: string; sheetB: string; cell: string; key: string; column: string; kind: string; changed: string; onlyA: string; onlyB: string; none: string; summary: string };
}

/** A cell of the second sheet to colour: 'changed' = value differs, 'new' = the row exists only in the second sheet. */
export interface CompareMark { r: number; c: number; kind: 'changed' | 'new' }
export interface CompareResult { marks?: CompareMark[]; missingKeys?: string[]; duplicates?: { sheet: 'A' | 'B'; key: string[] }[]; grid: string[][]; changed: number; onlyA: number; onlyB: number; total: number }

const norm = (t: string, ic: boolean): string => {
  let x = (t ?? '').trim().replace(/\s+/g, ' ');
  if (ic) x = x.toLowerCase();
  const n = x.replace(/,/g, '');
  if (n !== '' && isFinite(+n)) return String(+(+n).toPrecision(12));
  return x;
};

/** `a` and `b` are the displayed texts of the two sheets. */
export function compareSheets(a: string[][], b: string[][], nameA: string, nameB: string, o: CompareOpts): CompareResult {
  const L = o.labels;
  const rows: string[][] = [];
  let changed = 0, onlyA = 0, onlyB = 0, total = 0;
  const marks: CompareMark[] = [];
  const same = (x: string, y: string) => norm(x, o.ignoreCase) === norm(y, o.ignoreCase);
  const w = (g: string[][]) => g.reduce((m, r) => Math.max(m, r.length), 0);

  if (o.mode === 'cell') {
    const R = Math.max(a.length, b.length), C = Math.max(w(a), w(b));
    for (let r = 0; r < R; r++) {
      for (let c = 0; c < C; c++) {
        const x = a[r]?.[c] ?? '', y = b[r]?.[c] ?? '';
        total++;
        if (same(x, y)) continue;
        const kind = x === '' ? L.onlyB : y === '' ? L.onlyA : L.changed;
        if (x === '') onlyB++; else if (y === '') onlyA++; else changed++;
        rows.push([cellName(r, c), x, y, kind]);
        if (y !== '') marks.push({ r, c, kind: x === '' ? 'new' : 'changed' });
      }
    }
    const head = [L.cell, `${L.sheetA}: ${nameA}`, `${L.sheetB}: ${nameB}`, L.kind];
    return { ...finish(head, rows, L, changed, onlyA, onlyB, total, nameA, nameB), marks };
  }

  const start = o.header ? 1 : 0;
  const titleOf = (g: string[][], c: number) => (o.header ? (g[0]?.[c] ?? '').trim() : colName(c)) || colName(c);
  /** title → column index (first one wins) for one sheet */
  const index = (g: string[][]) => {
    const m = new Map<string, number>();
    for (let c = 0; c < w(g); c++) { const t = titleOf(g, c).toLowerCase(); if (!m.has(t)) m.set(t, c); }
    return m;
  };
  const ia = index(a), ib = index(b);
  const keys = (o.keyCols && o.keyCols.length ? o.keyCols : [titleOf(a, 0)]).map((t) => t.toLowerCase());
  const missing = keys.filter((t) => !ia.has(t) || !ib.has(t));
  if (missing.length) return { ...finish([L.key], [], L, 0, 0, 0, 0, nameA, nameB), missingKeys: missing };
  const allTitles: string[] = [];
  for (const g of [a, b]) for (let c = 0; c < w(g); c++) { const t = titleOf(g, c); if (!allTitles.some((x) => x.toLowerCase() === t.toLowerCase())) allTitles.push(t); }
  const cmp = (o.compareCols && o.compareCols.length ? o.compareCols : allTitles).filter((t) => !keys.includes(t.toLowerCase()));
  const keyOf = (row: string[], idx: Map<string, number>) => keys.map((t) => norm(row[idx.get(t)!] ?? '', o.ignoreCase)).join('\u0001');
  const dups: { sheet: 'A' | 'B'; key: string[] }[] = [];
  const mapOf = (g: string[][], idx: Map<string, number>, side: 'A' | 'B') => {
    const m = new Map<string, string[]>();
    for (let r = start; r < g.length; r++) {
      const k = keyOf(g[r], idx);
      if (k.replace(/\u0001/g, '') === '') continue;
      if (m.has(k)) { if (dups.length < 200) dups.push({ sheet: side, key: keys.map((t) => g[r][idx.get(t)!] ?? '') }); continue; }
      m.set(k, g[r]);
    }
    return m;
  };
  const ma = mapOf(a, ia, 'A'), mb = mapOf(b, ib, 'B');
  const rowOfB = new Map<string[], number>(); b.forEach((row, r) => rowOfB.set(row, r));
  const shownKeys = (row: string[], idx: Map<string, number>) => keys.map((t) => row[idx.get(t)!] ?? '');
  const pad = (k: string[]) => k;
  for (const [k, ra] of ma) {
    const rb = mb.get(k);
    if (!rb) { onlyA++; total++; rows.push([...pad(shownKeys(ra, ia)), '', '', '', L.onlyA]); continue; }
    for (const t of cmp) {
      const ca = ia.get(t.toLowerCase()), cb = ib.get(t.toLowerCase());
      if (ca === undefined && cb === undefined) continue;
      total++;
      const x = ca === undefined ? '' : (ra[ca] ?? ''), y = cb === undefined ? '' : (rb[cb] ?? '');
      if (same(x, y)) continue;
      const kind = x === '' ? L.onlyB : y === '' ? L.onlyA : L.changed;
      if (x === '') onlyB++; else if (y === '') onlyA++; else changed++;
      rows.push([...shownKeys(ra, ia), t, x, y, kind]);
      if (cb !== undefined && y !== '') marks.push({ r: rowOfB.get(rb)!, c: cb, kind: x === '' ? 'new' : 'changed' });
    }
  }
  for (const [k, rb] of mb) if (!ma.has(k)) { onlyB++; total++; { rows.push([...shownKeys(rb, ib), '', '', '', L.onlyB]); for (let c = 0; c < w(b); c++) marks.push({ r: rowOfB.get(rb)!, c, kind: 'new' }); } }
  const head = [...keys.map((_, i) => (keys.length > 1 ? `${L.key} ${i + 1}: ${allTitles.find((x) => x.toLowerCase() === keys[i]) ?? keys[i]}` : `${L.key}: ${allTitles.find((x) => x.toLowerCase() === keys[i]) ?? keys[i]}`)), L.column, `${L.sheetA}: ${nameA}`, `${L.sheetB}: ${nameB}`, L.kind];
  return { ...finish(head, rows, L, changed, onlyA, onlyB, total, nameA, nameB), marks, ...(dups.length ? { duplicates: dups } : {}) };
}

/** Column titles of both sheets (union, first sheet first) — what the dialog offers as key / compare columns. */
export function compareTitles(a: string[][], b: string[][], header: boolean): string[] {
  const out: string[] = [];
  const w = (g: string[][]) => g.reduce((m, r) => Math.max(m, r.length), 0);
  for (const g of [a, b]) for (let c = 0; c < w(g); c++) {
    const t = (header ? (g[0]?.[c] ?? '').trim() : '') || colName(c);
    if (!out.some((x) => x.toLowerCase() === t.toLowerCase())) out.push(t);
  }
  return out;
}

function finish(head: string[], rows: string[][], L: CompareOpts['labels'], changed: number, onlyA: number, onlyB: number, total: number, nameA: string, nameB: string): CompareResult {
  const sum = L.summary.replace('{a}', nameA).replace('{b}', nameB).replace('{n}', String(rows.length)).replace('{c}', String(changed)).replace('{oa}', String(onlyA)).replace('{ob}', String(onlyB));
  const grid: string[][] = [[L.title], [sum], [], head, ...(rows.length ? rows : [[L.none]])];
  return { grid, changed, onlyA, onlyB, total };
}

// ---------- Summary of the changes (key mode) ----------
export interface SummaryLabels {
  title: string; rowsA: string; rowsB: string; added: string; removed: string; changedRows: string; unchanged: string;
  byColumn: string; column: string; changes: string; totalA: string; totalB: string; diff: string; pct: string; none: string;
}

const FA_DIGITS = /[۰-۹٠-٩]/g;
const toNum = (t: string): number | null => {
  const x = (t ?? '').replace(FA_DIGITS, (d) => String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0x06f0 ? 0x06f0 : 0x0660)))
    .replace(/[٫]/g, '.').replace(/[٬,\s]/g, '');
  return x !== '' && isFinite(+x) ? +x : null;
};
const round = (n: number) => String(+n.toPrecision(12));

/** A short report: how many rows were added / removed / changed, how many changes per column, and
 *  total, difference and % change for the numeric columns. Needs key mode (rows matched by key). */
export function compareSummary(a: string[][], b: string[][], nameA: string, nameB: string, o: CompareOpts, L: SummaryLabels): string[][] | null {
  if (o.mode !== 'key') return null;
  const w = (g: string[][]) => g.reduce((m, r) => Math.max(m, r.length), 0);
  const start = o.header ? 1 : 0;
  const titleOf = (g: string[][], c: number) => (o.header ? (g[0]?.[c] ?? '').trim() : colName(c)) || colName(c);
  const index = (g: string[][]) => { const m = new Map<string, number>(); for (let c = 0; c < w(g); c++) { const t = titleOf(g, c).toLowerCase(); if (!m.has(t)) m.set(t, c); } return m; };
  const ia = index(a), ib = index(b);
  const keys = (o.keyCols && o.keyCols.length ? o.keyCols : [titleOf(a, 0)]).map((t) => t.toLowerCase());
  if (keys.some((t) => !ia.has(t) || !ib.has(t))) return null;
  const titles: string[] = [];
  for (const g of [a, b]) for (let c = 0; c < w(g); c++) { const t = titleOf(g, c); if (!titles.some((x) => x.toLowerCase() === t.toLowerCase())) titles.push(t); }
  const cols = (o.compareCols && o.compareCols.length ? o.compareCols : titles).filter((t) => !keys.includes(t.toLowerCase()));
  const keyOf = (row: string[], idx: Map<string, number>) => keys.map((t) => norm(row[idx.get(t)!] ?? '', o.ignoreCase)).join('\u0001');
  const rowsOf = (g: string[][], idx: Map<string, number>) => {
    const m = new Map<string, string[]>();
    for (let r = start; r < g.length; r++) { const k = keyOf(g[r], idx); if (k.replace(/\u0001/g, '') !== '' && !m.has(k)) m.set(k, g[r]); }
    return m;
  };
  const ma = rowsOf(a, ia), mb = rowsOf(b, ib);
  const same = (x: string, y: string) => norm(x, o.ignoreCase) === norm(y, o.ignoreCase);
  const perCol = new Map<string, number>(cols.map((t) => [t, 0]));
  let removed = 0, added = 0, changedRows = 0, unchanged = 0;
  for (const [k, ra] of ma) {
    const rb = mb.get(k);
    if (!rb) { removed++; continue; }
    let any = false;
    for (const t of cols) {
      const ca = ia.get(t.toLowerCase()), cb = ib.get(t.toLowerCase());
      if (ca === undefined && cb === undefined) continue;
      if (!same(ca === undefined ? '' : (ra[ca] ?? ''), cb === undefined ? '' : (rb[cb] ?? ''))) { perCol.set(t, (perCol.get(t) ?? 0) + 1); any = true; }
    }
    if (any) changedRows++; else unchanged++;
  }
  for (const k of mb.keys()) if (!ma.has(k)) added++;

  const colTotal = (m: Map<string, string[]>, idx: Map<string, number>, t: string): number | null | undefined => {
    const c = idx.get(t.toLowerCase());
    if (c === undefined) return undefined;
    let s = 0, n = 0;
    for (const row of m.values()) { const v = (row[c] ?? '').trim(); if (v === '') continue; const x = toNum(v); if (x === null) return null; s += x; n++; }
    return n ? s : undefined;
  };
  const grid: string[][] = [[L.title], [`${nameA} → ${nameB}`], [],
    [L.rowsA, String(ma.size)], [L.rowsB, String(mb.size)], [L.added, String(added)], [L.removed, String(removed)], [L.changedRows, String(changedRows)], [L.unchanged, String(unchanged)], [],
    [L.byColumn], [L.column, L.changes, L.totalA, L.totalB, L.diff, L.pct]];
  for (const t of cols) {
    const ta = colTotal(ma, ia, t), tb = colTotal(mb, ib, t);
    const row = [t, String(perCol.get(t) ?? 0)];
    if (typeof ta === 'number' && typeof tb === 'number') {
      const d = tb - ta;
      row.push(round(ta), round(tb), round(d), ta === 0 ? '' : `${round(+(d / Math.abs(ta) * 100).toFixed(2))}%`);
    }
    grid.push(row);
  }
  if (!cols.length) grid.push([L.none]);
  return grid;
}
