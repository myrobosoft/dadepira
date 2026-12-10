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

/* ---------- charts drawn inside a shape ---------- */
export type ChartKind = 'column' | 'bar' | 'line' | 'pie';
export const CHART_KINDS: ChartKind[] = ['column', 'bar', 'line', 'pie'];
export interface ChartBind { table: string; /** category column (labels) */ cat?: string; /** value column; empty = count rows */ val?: string; agg: DataAgg; kind: ChartKind; /** keep the biggest N (the rest are dropped) */ top: number; title?: string }
export interface ChartPoint { label: string; value: number }
export const CHART_COLORS = ['#2563eb', '#f97316', '#16a34a', '#a855f7', '#e11d48', '#0891b2', '#ca8a04', '#64748b'];

export function chartToText(id: string, b: ChartBind): string {
  const kv: [string, string | number | undefined][] = [['table', b.table], ['cat', b.cat], ['val', b.val], ['agg', b.agg], ['kind', b.kind], ['top', b.top], ['title', b.title]];
  return `%% chart ${id} ` + kv.filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => `${k}=${enc(String(v))}`).join('|');
}
export function parseChartLine(line: string): { id: string; bind: ChartBind } | null {
  const m = /^\s*%%\s*chart\s+(\S+)\s+(.+)$/.exec(line);
  if (!m) return null;
  const o: Record<string, string> = {};
  for (const part of m[2].split('|')) { const i = part.indexOf('='); if (i > 0) o[part.slice(0, i).trim()] = dec(part.slice(i + 1)); }
  if (!o.table) return null;
  const agg = (DATA_AGGS as string[]).includes(o.agg) ? (o.agg as DataAgg) : 'sum';
  const kind = (CHART_KINDS as string[]).includes(o.kind) ? (o.kind as ChartKind) : 'column';
  const top = Number.isFinite(Number(o.top)) && Number(o.top) >= 1 ? Math.min(30, Math.floor(Number(o.top))) : 8;
  return { id: m[1], bind: { table: o.table, cat: o.cat || undefined, val: o.val || undefined, agg, kind, top, title: o.title || undefined } };
}

/** Group a table by the category column and aggregate the value column. null = table or column missing. */
export function chartPoints(b: ChartBind, tables: Table[]): ChartPoint[] | null {
  const t = tables.find((x) => x.name === b.table);
  if (!t) return null;
  const ci = b.cat ? t.columns.findIndex((c) => c.name === b.cat) : -1;
  const vi = b.val ? t.columns.findIndex((c) => c.name === b.val) : -1;
  if ((b.cat && ci < 0) || (b.val && vi < 0)) return null;
  const groups = new Map<string, number[]>();
  t.rows.forEach((r, k) => {
    const key = ci >= 0 ? String(r[ci] ?? '').trim() || '—' : String(k + 1);
    const cell = vi >= 0 ? r[vi] : 1;
    const n = Number(cell);
    if (vi >= 0 && (cell === null || cell === '' || !Number.isFinite(n))) { if (b.agg !== 'count' && b.agg !== 'distinct') return; }
    const g = groups.get(key) ?? [];
    g.push(vi >= 0 ? (Number.isFinite(n) ? n : 0) : 1);
    groups.set(key, g);
  });
  let pts: ChartPoint[] = [...groups].map(([label, v]) => {
    let value: number;
    switch (b.agg) {
      case 'count': value = v.length; break;
      case 'distinct': value = new Set(v).size; break;
      case 'avg': value = v.reduce((a, x) => a + x, 0) / v.length; break;
      case 'min': value = Math.min(...v); break;
      case 'max': value = Math.max(...v); break;
      case 'first': value = v[0]; break;
      case 'last': value = v[v.length - 1]; break;
      default: value = v.reduce((a, x) => a + x, 0);
    }
    return { label, value };
  });
  // line charts keep the table order (usually time); the others show the biggest first
  if (b.kind !== 'line') pts = pts.sort((a, c) => c.value - a.value);
  return pts.slice(0, b.top);
}

const xe = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmtN = (v: number) => (Math.abs(v) >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : Math.abs(v) >= 1e4 ? (v / 1e3).toFixed(1) + 'k' : String(Math.round(v * 100) / 100));
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

/** SVG for a small chart inside the box (x,y,w,h). Fixed hex colours so SVG/PNG exports look the same everywhere. */
export function chartSvg(b: ChartBind, pts: ChartPoint[] | null, x: number, y: number, w: number, h: number, ink: string): string {
  const title = b.title ? `<text x="${x + w / 2}" y="${y + 18}" text-anchor="middle" font-size="13" font-weight="600" fill="${ink}">${xe(clip(b.title, Math.floor(w / 7)))}</text>` : '';
  const top = y + (b.title ? 26 : 8);
  if (!pts || !pts.length) return `${title}<text x="${x + w / 2}" y="${y + h / 2 + 5}" text-anchor="middle" font-size="13" fill="${ink}">${pts === null ? '⚠ ?' : '—'}</text>`;
  const col = (i: number) => CHART_COLORS[i % CHART_COLORS.length];
  const grid = '#94a3b8';
  const n = pts.length;
  const max = Math.max(...pts.map((p) => p.value), 0), min = Math.min(...pts.map((p) => p.value), 0);
  const span = max - min || 1;
  let body = '';
  if (b.kind === 'pie') {
    const tot = pts.reduce((a, p) => a + Math.max(p.value, 0), 0);
    const r = Math.max(10, Math.min((h - (top - y) - 10) / 2, w * 0.28)), cx = x + 12 + r, cy = top + (h - (top - y) - 6) / 2;
    if (tot <= 0) body = `<text x="${x + w / 2}" y="${cy}" text-anchor="middle" font-size="13" fill="${ink}">—</text>`;
    else if (n === 1) body = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${col(0)}"/>`;
    else {
      let a0 = -Math.PI / 2;
      body = pts.map((p, i) => {
        const v = Math.max(p.value, 0); if (v === 0) return '';
        const a1 = a0 + (v / tot) * Math.PI * 2, big = a1 - a0 > Math.PI ? 1 : 0;
        const d = `M${cx} ${cy}L${(cx + r * Math.cos(a0)).toFixed(1)} ${(cy + r * Math.sin(a0)).toFixed(1)}A${r} ${r} 0 ${big} 1 ${(cx + r * Math.cos(a1)).toFixed(1)} ${(cy + r * Math.sin(a1)).toFixed(1)}Z`;
        a0 = a1; return `<path d="${d}" fill="${col(i)}" stroke="#fff" stroke-width="1.5"/>`;
      }).join('');
    }
    const lx = cx + r + 12, rows = Math.min(n, Math.max(1, Math.floor((h - (top - y) - 6) / 15)));
    body += pts.slice(0, rows).map((p, i) => `<rect x="${lx}" y="${top + i * 15 + 2}" width="9" height="9" rx="2" fill="${col(i)}"/><text x="${lx + 13}" y="${top + i * 15 + 11}" font-size="11" fill="${ink}">${xe(clip(p.label, Math.max(4, Math.floor((x + w - lx - 14) / 6))))} ${tot > 0 ? Math.round((Math.max(p.value, 0) / tot) * 100) + '%' : ''}</text>`).join('');
    return title + body;
  }
  if (b.kind === 'bar') {
    const lw = Math.min(w * 0.32, 80), px = x + lw + 6, pw = w - lw - 14, ph = h - (top - y) - 6, bh = Math.min(22, ph / n - 4);
    const zero = px + ((0 - min) / span) * pw;
    body = pts.map((p, i) => {
      const by = top + (ph / n) * i + (ph / n - bh) / 2, x1 = px + ((Math.min(p.value, 0) - min) / span) * pw, x2 = px + ((Math.max(p.value, 0) - min) / span) * pw;
      return `<text x="${px - 4}" y="${by + bh / 2 + 4}" text-anchor="end" font-size="11" fill="${ink}">${xe(clip(p.label, Math.floor(lw / 6)))}</text><rect x="${x1.toFixed(1)}" y="${by.toFixed(1)}" width="${Math.max(1, x2 - x1).toFixed(1)}" height="${bh.toFixed(1)}" rx="2" fill="${col(0)}"/><text x="${(Math.max(x2, zero) + 4).toFixed(1)}" y="${by + bh / 2 + 4}" font-size="10" fill="${ink}">${fmtN(p.value)}</text>`;
    }).join('');
    return title + `<line x1="${zero.toFixed(1)}" x2="${zero.toFixed(1)}" y1="${top}" y2="${top + ph}" stroke="${grid}"/>` + body;
  }
  // column / line
  const left = x + 10, pw = w - 20, bottom = y + h - 18, ph = bottom - top - 12;
  const yv = (v: number) => bottom - ((v - Math.min(min, 0)) / (max - Math.min(min, 0) || 1)) * ph;
  const slot = pw / n, base = yv(0);
  const lab = (i: number) => (n > 8 && i % Math.ceil(n / 8) ? '' : `<text x="${(left + slot * (i + 0.5)).toFixed(1)}" y="${y + h - 5}" text-anchor="middle" font-size="10" fill="${ink}">${xe(clip(pts[i].label, Math.max(3, Math.floor(slot / 5.5))))}</text>`);
  if (b.kind === 'column') {
    const bw = Math.max(3, Math.min(34, slot - 4));
    body = pts.map((p, i) => { const v = yv(p.value), cx = left + slot * (i + 0.5); return `<rect x="${(cx - bw / 2).toFixed(1)}" y="${Math.min(v, base).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, Math.abs(base - v)).toFixed(1)}" rx="2" fill="${col(0)}"/>` + (n <= 8 ? `<text x="${cx.toFixed(1)}" y="${(Math.min(v, base) - 3).toFixed(1)}" text-anchor="middle" font-size="10" fill="${ink}">${fmtN(p.value)}</text>` : '') + lab(i); }).join('');
  } else {
    const xy = pts.map((p, i) => [left + slot * (i + 0.5), yv(p.value)] as const);
    body = (n > 1 ? `<polyline points="${xy.map(([a, c]) => `${a.toFixed(1)},${c.toFixed(1)}`).join(' ')}" fill="none" stroke="${col(0)}" stroke-width="2.2" stroke-linejoin="round"/>` : '') + xy.map(([a, c], i) => `<circle cx="${a.toFixed(1)}" cy="${c.toFixed(1)}" r="3.2" fill="${col(0)}" stroke="#fff" stroke-width="1.2"/>` + (n <= 8 ? `<text x="${a.toFixed(1)}" y="${(c - 8).toFixed(1)}" text-anchor="middle" font-size="10" fill="${ink}">${fmtN(pts[i].value)}</text>` : '') + lab(i)).join('');
  }
  return title + `<line x1="${left}" x2="${left + pw}" y1="${base.toFixed(1)}" y2="${base.toFixed(1)}" stroke="${grid}"/>` + body;
}

/** Show the linked numbers: appends a line to each bound shape's label and colours it by its thresholds. Returns a new diagram. */
export function applyBindings(d: Diagram, tables: Table[]): Diagram {
  if (!d.nodes.some((n) => n.data || n.chart)) return d;
  const nodes: DNode[] = d.nodes.map((n) => {
    if (n.chart) return { ...n, shape: 'round' as const, label: '', chartPts: chartPoints(n.chart, tables), w: n.w ?? 280, h: n.h ?? 190 };
    if (!n.data) return n;
    const v = bindValue(n.data, tables);
    const lv = bindLevel(n.data, v);
    const shown = v === null ? '⚠ ?' : fmtBound(v);
    return { ...n, label: `${n.label}\\n${n.data.prefix ?? ''}${shown}`, style: lv ? { ...n.style, ...LEVEL_STYLE[lv], color: '#0f172a' } : n.style };
  });
  return { ...d, nodes };
}
