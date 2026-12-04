import type { Cell, Table } from './types';
import type { DNode, Diagram } from './diagram';

/** A shape linked to a data table: shows one aggregated number under its label and can change colour by thresholds. */
export type DataAgg = 'count' | 'sum' | 'avg' | 'min' | 'max' | 'first' | 'last' | 'distinct';
export const DATA_AGGS: DataAgg[] = ['count', 'sum', 'avg', 'min', 'max', 'first', 'last', 'distinct'];
export interface DataBind {
  table: string;
  col?: string;
  agg: DataAgg;
  /** only rows where this column equals the value */
  whereCol?: string;
  whereVal?: string;
  /** text shown before the number, e.g. "Sales: " */
  prefix?: string;
  /** thresholds: at or above `good` is green, at or below `bad` is red (if bad > good the scale is reversed: lower is better) */
  good?: number;
  bad?: number;
}

const enc = encodeURIComponent;
const dec = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };

export function dataToText(id: string, b: DataBind): string {
  const kv: [string, string | number | undefined][] = [['table', b.table], ['col', b.col], ['agg', b.agg], ['wc', b.whereCol], ['wv', b.whereVal], ['pre', b.prefix], ['good', b.good], ['bad', b.bad]];
  return `%% data ${id} ` + kv.filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => `${k}=${enc(String(v))}`).join('|');
}

export function parseDataLine(line: string): { id: string; bind: DataBind } | null {
  const m = /^\s*%%\s*data\s+(\S+)\s+(.+)$/.exec(line);
  if (!m) return null;
  const o: Record<string, string> = {};
  for (const part of m[2].split('|')) { const i = part.indexOf('='); if (i > 0) o[part.slice(0, i).trim()] = dec(part.slice(i + 1)); }
  if (!o.table) return null;
  const agg = (DATA_AGGS as string[]).includes(o.agg) ? (o.agg as DataAgg) : 'count';
  const num = (s?: string) => (s !== undefined && s !== '' && Number.isFinite(Number(s)) ? Number(s) : undefined);
  return { id: m[1], bind: { table: o.table, col: o.col || undefined, agg, whereCol: o.wc || undefined, whereVal: o.wv, prefix: o.pre, good: num(o.good), bad: num(o.bad) } };
}

const same = (c: Cell, v: string) => (c === null ? v === '' : String(c).trim() === v.trim() || (Number.isFinite(Number(c)) && Number.isFinite(Number(v)) && v.trim() !== '' && Number(c) === Number(v)));

/** The number (or text) a binding shows, or null when the table / column is missing. */
export function bindValue(b: DataBind, tables: Table[]): number | string | null {
  const t = tables.find((x) => x.name === b.table);
  if (!t) return null;
  let rows = t.rows;
  if (b.whereCol) {
    const wi = t.columns.findIndex((c) => c.name === b.whereCol);
    if (wi < 0) return null;
    rows = rows.filter((r) => same(r[wi] ?? null, b.whereVal ?? ''));
  }
  if (b.agg === 'count' && !b.col) return rows.length;
  const ci = t.columns.findIndex((c) => c.name === b.col);
  if (ci < 0) return null;
  const vals = rows.map((r) => r[ci] ?? null).filter((v): v is string | number => v !== null && v !== '');
  const nums = vals.map(Number).filter((n) => Number.isFinite(n));
  switch (b.agg) {
    case 'count': return vals.length;
    case 'distinct': return new Set(vals.map(String)).size;
    case 'sum': return nums.reduce((a, x) => a + x, 0);
    case 'avg': return nums.length ? nums.reduce((a, x) => a + x, 0) / nums.length : null;
    case 'min': return nums.length ? Math.min(...nums) : null;
    case 'max': return nums.length ? Math.max(...nums) : null;
    case 'first': return vals.length ? vals[0] : null;
    case 'last': return vals.length ? vals[vals.length - 1] : null;
  }
}

export const fmtBound = (v: number | string | null): string => {
  if (v === null) return '?';
  if (typeof v === 'string') return v;
  return String(Math.round(v * 100) / 100);
};

export type Level = 'good' | 'warn' | 'bad' | null;
export function bindLevel(b: DataBind, v: number | string | null): Level {
  const n = typeof v === 'number' ? v : Number(v);
  if (v === null || !Number.isFinite(n) || (b.good === undefined && b.bad === undefined)) return null;
  const g = b.good, d = b.bad;
  if (g !== undefined && d !== undefined && d > g) return n <= g ? 'good' : n >= d ? 'bad' : 'warn'; // lower is better
  if (g !== undefined && n >= g) return 'good';
  if (d !== undefined && n <= d) return 'bad';
  return g !== undefined || d !== undefined ? 'warn' : null;
}
const LEVEL_STYLE = { good: { fill: '#bbf7d0', stroke: '#16a34a' }, warn: { fill: '#fef08a', stroke: '#ca8a04' }, bad: { fill: '#fecaca', stroke: '#dc2626' } } as const;

/** Show the linked numbers: appends a line to each bound shape's label and colours it by its thresholds. Returns a new diagram. */
export function applyBindings(d: Diagram, tables: Table[]): Diagram {
  if (!d.nodes.some((n) => n.data)) return d;
  const nodes: DNode[] = d.nodes.map((n) => {
    if (!n.data) return n;
    const v = bindValue(n.data, tables);
    const lv = bindLevel(n.data, v);
    const shown = v === null ? '⚠ ?' : fmtBound(v);
    return { ...n, label: `${n.label}\\n${n.data.prefix ?? ''}${shown}`, style: lv ? { ...n.style, ...LEVEL_STYLE[lv], color: '#0f172a' } : n.style };
  });
  return { ...d, nodes };
}
