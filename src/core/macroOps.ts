// Applies the writes a macro asked for to copies of the project's tables and sheets. Pure: the caller stores the result
// in one step, so a macro either changes everything or (when it fails) nothing.
import type { MacroOp } from './udf';
import type { Cell, ColType, Table } from './types';
import type { Sheet } from './sheet';
import { parseRangeText } from './a1';
import { patchFmt, restructure } from './sheet';
import type { SheetFmt } from './sheet';
import { FMT_PROPS } from './macroRecorder';
import { coerce } from './typeDetect';

export const MACRO_MAX_CELLS = 400_000;
export interface MacroPlan {
  tables: Table[];
  sheets: Sheet[];
  toasts: { msg: string; kind: string }[];
  stats: { cells: number; rowsAdded: number; tablesSet: number };
}

const lc = (s: string) => s.trim().toLowerCase();

function guessType(vals: unknown[]): ColType {
  const v = vals.filter((x) => x !== null && x !== undefined && x !== '');
  if (!v.length) return 'text';
  if (v.every((x) => typeof x === 'boolean')) return 'boolean';
  if (v.every((x) => typeof x === 'number' && Number.isFinite(x))) return v.every((x) => Number.isInteger(x)) ? 'integer' : 'real';
  return 'text';
}
const cellOf = (v: unknown, type: ColType): Cell => {
  const c = coerce(v, type);
  return c === undefined ? (v === null || v === undefined ? null : String(v)) : c;
};
const rawText = (v: unknown): string => (v === null || v === undefined ? '' : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : typeof v === 'object' ? JSON.stringify(v) : String(v));

export function planMacroOps(ops: MacroOp[], tables0: Table[], sheets0: Sheet[], activeSheetId: string | null): MacroPlan {
  let tables = tables0;
  let sheets = sheets0;
  const plan: MacroPlan = { tables, sheets, toasts: [], stats: { cells: 0, rowsAdded: 0, tablesSet: 0 } };
  let budget = MACRO_MAX_CELLS;
  const spend = (n: number) => { budget -= n; if (budget < 0) throw new Error('too much data written (limit ' + MACRO_MAX_CELLS + ' cells)'); };
  const findTable = (name: string) => tables.findIndex((t) => lc(t.name) === lc(name));

  for (const o of ops) {
    if (o.op === 'toast') { plan.toasts.push({ msg: String(o.msg ?? '').slice(0, 300), kind: String(o.kind ?? 'info') }); continue; }
    if (o.op === 'cells') {
      const addr = String(o.addr ?? '');
      const bang = addr.lastIndexOf('!');
      const sn = bang >= 0 ? addr.slice(0, bang).replace(/^'|'$/g, '') : '';
      const sh = sn ? sheets.find((x) => lc(x.name) === lc(sn)) : (sheets.find((x) => x.id === activeSheetId) ?? sheets[0]);
      if (!sh) throw new Error(sn ? 'no sheet "' + sn + '"' : 'there is no sheet');
      const rc = parseRangeText(bang >= 0 ? addr.slice(bang + 1) : addr);
      if (!rc) throw new Error('bad cell address "' + addr + '"');
      const vals = Array.isArray(o.values) ? (o.values as unknown[]) : [[o.values]];
      const grid: unknown[][] = vals.length && vals.every((r) => Array.isArray(r)) ? (vals as unknown[][]) : [vals];
      const w = Math.max(0, ...grid.map((r) => r.length));
      spend(grid.length * w);
      const data = sh.data.map((r) => r.slice());
      const need = rc.r1 + grid.length;
      while (data.length < need) data.push([]);
      grid.forEach((row, i) => {
        const line = data[rc.r1 + i];
        row.forEach((v, j) => { while (line.length <= rc.c1 + j) line.push(''); line[rc.c1 + j] = rawText(v); });
      });
      const next: Sheet = { ...sh, data, rows: Math.max(sh.rows, need), cols: Math.max(sh.cols, rc.c1 + w) };
      sheets = sheets.map((x) => (x.id === sh.id ? next : x));
      plan.stats.cells += grid.length * w;
      continue;
    }
    if (o.op === 'struct') {
      const sn = String(o.sheet ?? '');
      const sh = sheets.find((x) => lc(x.name) === lc(sn));
      if (!sh) throw new Error('no sheet "' + sn + '"');
      const axis = o.axis === 'col' ? 'col' : 'row';
      let at: number;
      if (axis === 'col' && typeof o.at === 'string') {
        const m = /^([A-Za-z]{1,3})$/.exec(o.at.trim());
        if (!m) throw new Error('bad column "' + o.at + '"');
        at = [...m[1].toUpperCase()].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1;
      } else at = Number(o.at) - 1;
      const n = Math.trunc(Number(o.n));
      if (!Number.isInteger(at) || at < 0 || !Number.isInteger(n) || n === 0 || Math.abs(n) > 10000) throw new Error('bad row/column position or count');
      spend(Math.abs(n) * 10);
      sheets = restructure(sheets, sh.id, axis, at, n);
      plan.stats.cells += Math.abs(n);
      continue;
    }
    if (o.op === 'format') {
      const addr = String(o.addr ?? '');
      const bang = addr.lastIndexOf('!');
      const sn = bang >= 0 ? addr.slice(0, bang).replace(/^'|'$/g, '') : '';
      const sh = sn ? sheets.find((x) => lc(x.name) === lc(sn)) : (sheets.find((x) => x.id === activeSheetId) ?? sheets[0]);
      if (!sh) throw new Error(sn ? 'no sheet "' + sn + '"' : 'there is no sheet');
      const rc = parseRangeText(bang >= 0 ? addr.slice(bang + 1) : addr);
      if (!rc) throw new Error('bad cell address "' + addr + '"');
      const src = (o.fmt && typeof o.fmt === 'object' ? o.fmt : {}) as Record<string, unknown>;
      const patch: Record<string, unknown> = {};
      for (const p of FMT_PROPS) {
        if (!(p in src)) continue;
        const v = src[p];
        if (v === null) patch[p] = undefined;
        else if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') patch[p] = v;
        else throw new Error('bad format value for "' + p + '"');
      }
      for (const k of Object.keys(src)) if (!(FMT_PROPS as readonly string[]).includes(k)) throw new Error('unknown format property "' + k + '"');
      spend((Math.min(rc.r2, 5000) - rc.r1 + 1) * (Math.min(rc.c2, 500) - rc.c1 + 1));
      const next = patchFmt(sh, rc, patch as Partial<SheetFmt>);
      sheets = sheets.map((x) => (x.id === sh.id ? next : x));
      plan.stats.cells += (rc.r2 - rc.r1 + 1) * (rc.c2 - rc.c1 + 1);
      continue;
    }
    if (o.op === 'add' || o.op === 'set') {
      const name = String(o.table ?? '').trim();
      if (!name) throw new Error('table name is missing');
      const rows = Array.isArray(o.rows) ? (o.rows as unknown[]) : null;
      if (!rows) throw new Error(o.op + 'Rows needs an array of rows');
      const idx = findTable(name);
      const isObj = (r: unknown): r is Record<string, unknown> => !!r && typeof r === 'object' && !Array.isArray(r);
      if (idx < 0) {
        if (o.op === 'add') throw new Error('no table "' + name + '"');
        if (!rows.every(isObj)) throw new Error('to create table "' + name + '" give rows as objects {column: value}');
        const keys: string[] = [];
        for (const r of rows as Record<string, unknown>[]) for (const k of Object.keys(r)) if (!keys.includes(k)) keys.push(k);
        if (!keys.length) throw new Error('table "' + name + '" would have no columns');
        const cols = keys.map((k) => ({ name: k, type: guessType((rows as Record<string, unknown>[]).map((r) => r[k])) }));
        spend(rows.length * cols.length);
        const t: Table = { name, columns: cols, rows: (rows as Record<string, unknown>[]).map((r) => cols.map((c) => cellOf(r[c.name], c.type))) };
        tables = [...tables, t];
        plan.stats.tablesSet++; plan.stats.rowsAdded += rows.length;
        continue;
      }
      const tb = tables[idx];
      spend(rows.length * tb.columns.length);
      const keyIdx = new Map(tb.columns.map((c, i) => [lc(c.name), i]));
      const conv = (r: unknown): Cell[] => {
        if (Array.isArray(r)) return tb.columns.map((c, i) => cellOf(r[i], c.type));
        if (isObj(r)) {
          const out: Cell[] = tb.columns.map(() => null);
          for (const [k, v] of Object.entries(r)) {
            const j = keyIdx.get(lc(k));
            if (j === undefined) throw new Error('table "' + tb.name + '" has no column "' + k + '"');
            out[j] = cellOf(v, tb.columns[j].type);
          }
          return out;
        }
        throw new Error('a row must be an object or an array');
      };
      const newRows = rows.map(conv);
      tables = tables.map((t, i) => (i === idx ? { ...t, rows: o.op === 'add' ? [...t.rows, ...newRows] : newRows } : t));
      if (o.op === 'set') plan.stats.tablesSet++;
      plan.stats.rowsAdded += newRows.length;
      continue;
    }
    throw new Error('unknown operation ' + String(o.op));
  }
  plan.tables = tables;
  plan.sheets = sheets;
  return plan;
}
