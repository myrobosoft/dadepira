import type { Rect } from './a1';
import { colName } from './a1';
import type { Sheet } from './sheet';
import { getRaw, setCells } from './sheet';

/** An Excel-style table ("Format as table"): a header row, banded rows, optional total row, structured references. */
export interface SheetTable {
  name: string;
  /** header row .. last row (including the total row when `total`) */
  rect: Rect;
  style: 'blue' | 'green' | 'orange' | 'gray' | 'plain';
  banded: boolean;
  total: boolean;
}

export const TABLE_STYLES: { id: SheetTable['style']; en: string; fa: string; head: string; band: string }[] = [
  { id: 'blue', en: 'Blue', fa: 'آبی', head: '#4472c4', band: 'rgba(68,114,196,.20)' },
  { id: 'green', en: 'Green', fa: 'سبز', head: '#70ad47', band: 'rgba(112,173,71,.22)' },
  { id: 'orange', en: 'Orange', fa: 'نارنجی', head: '#ed7d31', band: 'rgba(237,125,49,.22)' },
  { id: 'gray', en: 'Gray', fa: 'خاکستری', head: '#7f7f7f', band: 'rgba(127,127,127,.20)' },
  { id: 'plain', en: 'Plain (bold header only)', fa: 'ساده (فقط سرستون پررنگ)', head: '', band: '' },
];

/** Look of one cell coming from its table, or null. */
export function tableLook(sh: Sheet, r: number, c: number): { bg?: string; fg?: string; b?: boolean; topLine?: boolean } | null {
  const ts = sh.tables;
  if (!ts) return null;
  for (const t of ts) {
    const q = t.rect;
    if (r < q.r1 || r > q.r2 || c < q.c1 || c > q.c2) continue;
    const st = TABLE_STYLES.find((x) => x.id === t.style) ?? TABLE_STYLES[0];
    if (r === q.r1) return st.head ? { bg: st.head, fg: '#ffffff', b: true } : { b: true };
    if (t.total && r === q.r2) return { b: true, topLine: true, bg: st.band || undefined };
    if (t.banded && st.band && (r - q.r1) % 2 === 1) return { bg: st.band };
    return {};
  }
  return null;
}

export const tableAt = (sh: Sheet, r: number, c: number): SheetTable | undefined => sh.tables?.find((t) => r >= t.rect.r1 && r <= t.rect.r2 && c >= t.rect.c1 && c <= t.rect.c2);

export function uniqueTableName(all: Sheet[], base = 'Table'): string {
  const used = new Set(all.flatMap((s) => (s.tables ?? []).map((t) => t.name.toLowerCase())));
  let i = 1;
  while (used.has(`${base}${i}`.toLowerCase())) i++;
  return `${base}${i}`;
}

export const validTableName = (n: string): boolean => /^[A-Za-z_؀-ۿ][\w.؀-ۿ]*$/.test(n) && !/^[A-Za-z]{1,3}\d+$/.test(n);

/** Header texts of a table (as typed). */
export function tableHeaders(sh: Sheet, t: SheetTable): string[] {
  const out: string[] = [];
  for (let c = t.rect.c1; c <= t.rect.c2; c++) out.push(getRaw(sh, t.rect.r1, c).replace(/^'/, '') || `Column${c - t.rect.c1 + 1}`);
  return out;
}

export function makeTable(all: Sheet[], sh: Sheet, rect: Rect, style: SheetTable['style'], name?: string): Sheet {
  // header cells must hold unique text
  const seen = new Set<string>();
  const edits = [];
  for (let c = rect.c1; c <= rect.c2; c++) {
    let h = getRaw(sh, rect.r1, c).trim();
    if (!h || h[0] === '=') h = `Column${c - rect.c1 + 1}`;
    let u = h;
    for (let i = 2; seen.has(u.toLowerCase()); i++) u = `${h}${i}`;
    seen.add(u.toLowerCase());
    if (u !== getRaw(sh, rect.r1, c)) edits.push({ r: rect.r1, c, raw: u });
  }
  const base = edits.length ? setCells(sh, edits) : sh;
  const t: SheetTable = { name: name ?? uniqueTableName(all), rect: { ...rect }, style, banded: true, total: false };
  const tables = (base.tables ?? []).filter((x) => !overlaps(x.rect, rect));
  return { ...base, tables: [...tables, t], filter: base.filter ?? { row: rect.r1, c1: rect.c1, c2: rect.c2, hidden: {} } };
}

const overlaps = (a: Rect, b: Rect) => a.r1 <= b.r2 && a.r2 >= b.r1 && a.c1 <= b.c2 && a.c2 >= b.c1;

/** Excel grows a table when you type right below or beside it. */
export function growTables(prev: Sheet, next: Sheet): Sheet {
  if (!next.tables?.length || next.data === prev.data) return next;
  let changed = false;
  const tables = next.tables.map((t) => {
    if (t.total) return t;
    const q = t.rect;
    const rowFilled = (r: number) => {
      for (let c = q.c1; c <= q.c2; c++) if (getRaw(next, r, c) !== '' && getRaw(prev, r, c) === '') return true;
      return false;
    };
    const colFilled = (c: number) => {
      for (let r = q.r1; r <= q.r2; r++) if (getRaw(next, r, c) !== '' && getRaw(prev, r, c) === '') return true;
      return false;
    };
    let rect = q;
    if (q.r2 + 1 < next.rows && rowFilled(q.r2 + 1) && !next.tables!.some((o) => o !== t && overlaps(o.rect, { ...q, r1: q.r2 + 1, r2: q.r2 + 1 }))) rect = { ...rect, r2: q.r2 + 1 };
    if (q.c2 + 1 < next.cols && colFilled(q.c2 + 1) && !next.tables!.some((o) => o !== t && overlaps(o.rect, { ...rect, c1: q.c2 + 1, c2: q.c2 + 1 }))) rect = { ...rect, c2: q.c2 + 1 };
    if (rect !== q) changed = true;
    return rect === q ? t : { ...t, rect };
  });
  if (!changed) return next;
  let out: Sheet = { ...next, tables };
  // a new column gets a header name if none was typed
  for (const t of tables) {
    const old = next.tables!.find((x) => x.name === t.name)!;
    if (t.rect.c2 > old.rect.c2 && getRaw(out, t.rect.r1, t.rect.c2) === '') out = setCells(out, [{ r: t.rect.r1, c: t.rect.c2, raw: `Column${t.rect.c2 - t.rect.c1 + 1}` }]);
  }
  if (out.filter && tables.some((t) => t.rect.r1 === out.filter!.row)) {
    const t = tables.find((x) => x.rect.r1 === out.filter!.row && x.rect.c1 <= out.filter!.c1 && x.rect.c2 >= out.filter!.c1);
    if (t) out = { ...out, filter: { ...out.filter!, c1: t.rect.c1, c2: t.rect.c2 } };
  }
  return out;
}

/** Fills the total row with SUBTOTAL(109, …) for numeric columns. */
export function totalRowEdits(sh: Sheet, t: SheetTable): { r: number; c: number; raw: string }[] {
  const out: { r: number; c: number; raw: string }[] = [];
  const hs = tableHeaders(sh, t);
  for (let c = t.rect.c1; c <= t.rect.c2; c++) {
    if (c === t.rect.c1) { out.push({ r: t.rect.r2, c, raw: 'Total' }); continue; }
    let num = 0;
    let txt = 0;
    for (let r = t.rect.r1 + 1; r < t.rect.r2; r++) {
      const v = getRaw(sh, r, c);
      if (v === '') continue;
      if (/^=/.test(v) || !isNaN(Number(v.replace(/,/g, '')))) num++;
      else txt++;
    }
    out.push({ r: t.rect.r2, c, raw: num > txt ? `=SUBTOTAL(109,${t.name}[${hs[c - t.rect.c1]}])` : '' });
  }
  return out;
}

interface TableInfo { sheet: Sheet; t: SheetTable }

/** Rewrites structured references (Table1[Col], Table1[[#Headers],[Col]], [@Col], Table1) into plain ranges. */
export function expandStructured(raw: string, curSheet: Sheet, row: number, byName: Map<string, TableInfo>): string {
  if (byName.size === 0 && !raw.includes('[@')) return raw;
  if (!raw.includes('[') && !hasTableWord(raw, byName)) return raw;
  const q = (n: string) => (/^[A-Za-z_][A-Za-z0-9_]*$/.test(n) ? n : `'${n.replace(/'/g, "''")}'`);
  const rng = (info: TableInfo, kind: 'data' | 'all' | 'headers' | 'totals', col?: string, atRow?: number): string | null => {
    const { sheet, t } = info;
    const hs = tableHeaders(sheet, t);
    let c1 = t.rect.c1;
    let c2 = t.rect.c2;
    if (col !== undefined) {
      const i = hs.findIndex((h) => h.toLowerCase() === col.toLowerCase());
      if (i < 0) return null;
      c1 = c2 = t.rect.c1 + i;
    }
    let r1 = t.rect.r1 + 1;
    let r2 = t.rect.r2 - (t.total ? 1 : 0);
    if (kind === 'all') { r1 = t.rect.r1; r2 = t.rect.r2; }
    if (kind === 'headers') { r1 = r2 = t.rect.r1; }
    if (kind === 'totals') { if (!t.total) return null; r1 = r2 = t.rect.r2; }
    if (atRow !== undefined) r1 = r2 = atRow;
    const a = `$${colName(c1)}$${r1 + 1}`;
    const b = `$${colName(c2)}$${r2 + 1}`;
    return `${q(sheet.name)}!${a}${a === b ? '' : ':' + b}`;
  };
  const here = (): TableInfo | undefined => {
    for (const info of byName.values()) if (info.sheet === curSheet && row >= info.t.rect.r1 && row <= info.t.rect.r2) return info;
    return undefined;
  };
  const colOf = (s: string) => s.replace(/^\[|\]$/g, '').replace(/'([[\]#'@])/g, '$1').trim();
  let out = '';
  let i = 0;
  while (i < raw.length) {
    const ch = raw[i];
    if (ch === '"') { // skip string literals
      let j = i + 1;
      while (j < raw.length && (raw[j] !== '"' || raw[j + 1] === '"')) j += raw[j] === '"' ? 2 : 1;
      out += raw.slice(i, j + 1);
      i = j + 1;
      continue;
    }
    // [@Col] or [@[Col name]] with the table implied
    let m = /^\[@(\[([^\]]+)\]|([^\]\[]+))\]/.exec(raw.slice(i));
    if (m && (i === 0 || !/[\w\]]/.test(raw[i - 1]))) {
      const info = here();
      const r = info ? rng(info, 'data', (m[2] ?? m[3]).trim(), row) : null;
      out += r ?? '#REF!';
      i += m[0].length;
      continue;
    }
    m = /^([A-Za-z_؀-ۿ][\w.؀-ۿ]*)(\[(?:[^\]\[]|\[[^\]]*\])*\])?/.exec(raw.slice(i));
    if (m && (i === 0 || !/[\w.!$'\]]/.test(raw[i - 1]))) {
      const info = byName.get(m[1].toLowerCase());
      if (info) {
        const rest = raw.slice(i + m[1].length);
        if (m[2]) {
          const inner = m[2].slice(1, -1).trim();
          let res: string | null = null;
          const thisRow = /^\[#This Row\]\s*,\s*\[([^\]]+)\]$/i.exec(inner);
          const spec = /^\[#(all|data|headers|totals)\]$/i.exec(inner) ?? /^#(all|data|headers|totals)$/i.exec(inner);
          const two = /^\[#(all|data|headers|totals)\]\s*,\s*\[([^\]]+)\]$/i.exec(inner);
          const at = /^@(?:\[([^\]]+)\]|(.+))$/.exec(inner);
          if (thisRow) res = rng(info, 'data', thisRow[1].trim(), row);
          else if (spec) res = rng(info, spec[1].toLowerCase() as 'data', undefined);
          else if (two) res = rng(info, two[1].toLowerCase() as 'data', two[2].trim());
          else if (at) res = rng(info, 'data', (at[1] ?? at[2]).trim(), row);
          else res = rng(info, 'data', colOf(inner));
          out += res ?? '#REF!';
          i += m[0].length;
          continue;
        }
        if (!/^\s*[(!]/.test(rest)) {
          out += rng(info, 'data') ?? '#REF!';
          i += m[1].length;
          continue;
        }
      }
      out += m[1];
      i += m[1].length;
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

const hasTableWord = (raw: string, byName: Map<string, TableInfo>) => {
  const low = raw.toLowerCase();
  for (const k of byName.keys()) if (low.includes(k)) return true;
  return false;
};

export function tableMap(all: Sheet[]): Map<string, TableInfo> {
  const m = new Map<string, TableInfo>();
  for (const sheet of all) for (const t of sheet.tables ?? []) m.set(t.name.toLowerCase(), { sheet, t });
  return m;
}

/** Renaming a table rewrites the formulas that use it, like Excel. */
export function renameTableRefs(all: Sheet[], from: string, to: string): Sheet[] {
  const esc = from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?<![\\w.!$'\\]])${esc}(?![\\w(!.])`, 'gi');
  return all.map((sh) => {
    let changed = false;
    const data = sh.data.map((row) => (row ? row.map((raw) => {
      if (!raw || raw[0] !== '=' || !raw.toLowerCase().includes(from.toLowerCase())) return raw;
      const parts = raw.split(/("(?:[^"]|"")*")/);
      const out = parts.map((p, i) => (i % 2 ? p : p.replace(re, to))).join('');
      if (out !== raw) changed = true;
      return out;
    }) : row));
    return changed ? { ...sh, data } : sh;
  });
}

/** "Convert to Range": the table stays as plain cells, formulas that used its structured references become A1 references. */
export function convertToRange(all: Sheet[], sheetId: string, name: string): Sheet[] {
  const map = tableMap(all);
  const key = name.toLowerCase();
  if (!map.has(key)) return all;
  return all.map((sh) => {
    let data = sh.data;
    sh.data.forEach((row, r) => row.forEach((raw, c) => {
      if (raw[0] !== '=') return;
      const next = expandStructured(raw, sh, r, map);
      if (next !== raw) { if (data === sh.data) data = sh.data.map((x) => x.slice()); data[r][c] = next; }
    }));
    if (sh.id !== sheetId) return data === sh.data ? sh : { ...sh, data };
    const tables = (sh.tables ?? []).filter((t) => t.name.toLowerCase() !== key);
    return { ...sh, data, tables: tables.length ? tables : undefined };
  });
}
