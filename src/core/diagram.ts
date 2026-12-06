import { jumpPaths } from './diagramJumps';
import { routeAround, simplify } from './diagramRoute';
import type { Rect } from './diagramRoute';
import { firstPage } from './diagramPages';
import { applyBindings, chartSvg, chartToText, parseChartLine, parseDataLine, dataToText } from './diagramData';
import type { ChartBind, ChartPoint } from './diagramData';
import type { DataBind } from './diagramData';
import type { Table } from './types';
// Flowcharts from text (a small subset of the Mermaid syntax), laid out automatically and drawn as SVG.
//
//   direction LR              (TD = top→down is the default; also TB, RL, BT)
//   A[Start] --> B{Valid?}
//   B -->|yes| C(Save) --> D((Done))
//   B -.->|no| E([Error])
//
// Shapes: [rect]  (rounded)  {decision}  ((circle))  (((double)))  ([pill])  {{hex}}  [(db)]  [[sub]]  [/para/]  [/trap\]  [\trap/]  >flag]
// Links:  -->  ---  -.->  ==>  <-->  --o  --x  ~~~(invisible)   with |label| or  -- label -->   ;  linkStyle 0 stroke:#f00,stroke-width:3
// Groups: subgraph id [Title] ... end      Links on nodes: click A "https://…"      Ready colours: :::success :::danger :::warning :::info :::muted
//         curve smooth|straight|step       (route style of the links)

/** Shapes with their own text syntax (Mermaid) … */
export type BaseShape = 'rect' | 'round' | 'diamond' | 'circle' | 'dcircle' | 'pill' | 'hex' | 'para' | 'trap' | 'itrap' | 'flag' | 'db' | 'sub';
/** … and library shapes (BPMN, UML, network, ER, general), saved as a rectangle plus a `%% shape id kind` line so other readers still see a box. */
export type ExtShape = 'ellipse' | 'doc' | 'note' | 'cloud' | 'bpStart' | 'bpEnd' | 'bpXor' | 'bpPlus' | 'bpData' | 'actor' | 'class' | 'server' | 'pc' | 'router' | 'firewall';
export type Shape = BaseShape | ExtShape;
export const EXT_SHAPES: ExtShape[] = ['ellipse', 'doc', 'note', 'cloud', 'bpStart', 'bpEnd', 'bpXor', 'bpPlus', 'bpData', 'actor', 'class', 'server', 'pc', 'router', 'firewall'];
/** Shapes drawn as an icon with the label underneath. */
export const ICON_SHAPES: Shape[] = ['actor', 'server', 'pc', 'router', 'firewall'];
export interface NodeStyle { fill?: string; stroke?: string; color?: string; width?: number; dash?: boolean }
export interface DNode { id: string; label: string; shape: Shape; style?: NodeStyle; cls?: string; /** link opened when the node is clicked */ href?: string; /** manual position (top-left), set by the visual designer */ x?: number; y?: number; /** manual size, set by dragging a resize handle in the designer */ w?: number; h?: number; /** linked to a data table: shows an aggregated number */ data?: DataBind; /** a real chart drawn inside the shape from table data */ chart?: ChartBind; /** computed points for the chart (display copy only) */ chartPts?: ChartPoint[] | null; /** a small badge on the top-left corner: a glyph (emoji / letter) or a picture */ icon?: NodeIcon }
/** A badge on a shape: `glyph` is any short text (emoji), `img` a small picture (base64, mime short name). */
export interface NodeIcon { glyph?: string; img?: { mime: 'png' | 'jpeg' | 'svg' | 'gif' | 'webp'; b64: string } }
export const IMG_MIME: Record<string, string> = { png: 'image/png', jpeg: 'image/jpeg', svg: 'image/svg+xml', gif: 'image/gif', webp: 'image/webp' };
export const MAX_ICON_B64 = 80_000;
export type EdgeEnd = 'arrow' | 'circle' | 'cross';
/** Side of a shape a link is glued to: Top, Right, Bottom, Left. */
export type Side = 'T' | 'R' | 'B' | 'L';
export interface DEdge { from: string; to: string; label: string; style: 'solid' | 'dash' | 'thick'; arrow: boolean; /** arrow head at the start (<--) / other end kinds (--o, --x) */ start?: EdgeEnd; end?: EdgeEnd; /** layout-only link (~~~) */ invisible?: boolean; color?: string; width?: number; /** glued to this side of the source / target shape */ fp?: Side; tp?: Side; /** bend points the link passes through (set by dragging in the designer) */ via?: [number, number][] }
/** A box around some nodes (subgraph). `nodes` are the direct members; `parent` nests one group in another. */
export interface DGroup { id: string; title: string; nodes: string[]; parent?: string; /** drawn as a swimlane: solid title strip, all lanes the same length */ lane?: boolean }
export type Curve = 'smooth' | 'straight' | 'step';
export interface Diagram { dir: 'TD' | 'LR' | 'BT' | 'RL'; nodes: DNode[]; edges: DEdge[]; errors: string[]; groups?: DGroup[]; curve?: Curve; /** right-angled links are routed around the other shapes */ avoid?: boolean; /** a line hops over the lines it crosses */ jumps?: boolean }

/** What each ready-made class looks like. */
const BUILTIN_CLASSES: Record<string, NodeStyle> = {
  success: { fill: '#dcfce7', stroke: '#16a34a', color: '#14532d' },
  danger: { fill: '#fee2e2', stroke: '#dc2626', color: '#7f1d1d' },
  warning: { fill: '#fef3c7', stroke: '#d97706', color: '#78350f' },
  info: { fill: '#dbeafe', stroke: '#2563eb', color: '#1e3a8a' },
  muted: { fill: '#f1f5f9', stroke: '#94a3b8', color: '#475569' },
};
export const READY_CLASSES = Object.keys(BUILTIN_CLASSES);
export const classStyle = (name: string): NodeStyle | undefined => BUILTIN_CLASSES[name];

interface LinkTok { len: number; style: DEdge['style']; start?: EdgeEnd; end?: EdgeEnd; invisible?: boolean; label: string }
const END_OF: Record<string, EdgeEnd> = { '>': 'arrow', o: 'circle', x: 'cross', '<': 'arrow' };

/** One link operator at the start of `rest` (after a node), or null. */
function parseLink(rest: string): LinkTok | null {
  let m = /^\s*~~~+\s*/.exec(rest);
  if (m) return { len: m[0].length, style: 'solid', invisible: true, label: '' };
  // "-- text -->"  "-. text .->"  "== text ==>"
  m = /^\s*(<|o(?=-)|x(?=-))?(--|-\.|==)\s+([^<>|]+?)\s+(-->|---|\.->|\.-|==>|===|--o|--x|==o|==x|\.-o|\.-x)\s*(?:\|([^|]*)\|)?\s*/.exec(rest);
  if (m) {
    const close = m[4];
    const style: DEdge['style'] = close.startsWith('=') ? 'thick' : close.includes('.') ? 'dash' : 'solid';
    const last = close[close.length - 1];
    return { len: m[0].length, style, start: m[1] ? END_OF[m[1]] : undefined, end: last === '>' || last === 'o' || last === 'x' ? END_OF[last] : undefined, label: (m[3] + (m[5] ? ' ' + m[5] : '')).trim() };
  }
  const forms: [RegExp, DEdge['style']][] = [[/^\s*(<|o(?=-)|x(?=-))?-\.+-(>|o(?=\s|$|\|)|x(?=\s|$|\|))?\s*(?:\|([^|]*)\|)?\s*/, 'dash'], [/^\s*(<|o(?==)|x(?==))?={2,}(>|o(?=\s|$|\|)|x(?=\s|$|\|))?\s*(?:\|([^|]*)\|)?\s*/, 'thick'], [/^\s*(<|o(?=-)|x(?=-))?-{2,}(>|o(?=\s|$|\|)|x(?=\s|$|\|))?\s*(?:\|([^|]*)\|)?\s*/, 'solid']];
  for (const [re, style] of forms) {
    m = re.exec(rest);
    if (m) return { len: m[0].length, style, start: m[1] ? END_OF[m[1]] : undefined, end: m[2] ? END_OF[m[2]] : undefined, label: (m[3] ?? '').trim() };
  }
  return null;
}


function parseNodeAt(src: string, from: number): { id: string; label?: string; shape?: Shape; cls?: string; end: number } | null {
  const ws = /^\s*/.exec(src.slice(from))![0].length;
  const pos = from + ws;
  const idm = /^[\p{L}\p{N}_]+/u.exec(src.slice(pos));
  if (!idm) return null;
  const i = pos + idm[0].length;
  const pairs: [string, string, Shape][] = [['(((', ')))', 'dcircle'], ['((', '))', 'circle'], ['([', '])', 'pill'], ['[(', ')]', 'db'], ['[[', ']]', 'sub'], ['{{', '}}', 'hex'], ['[/', '\\]', 'trap'], ['[\\', '/]', 'itrap'], ['[/', '/]', 'para'], ['[\\', '\\]', 'para'], ['>', ']', 'flag'], ['[', ']', 'rect'], ['(', ')', 'round'], ['{', '}', 'diamond']];
  const cls = (end: number) => {
    const m = /^:::([\p{L}\p{N}_-]+)/u.exec(src.slice(end));
    return m ? { cls: m[1], end: end + m[0].length } : { cls: undefined, end };
  };
  for (const [o, c, shape] of pairs) {
    if (!src.startsWith(o, i)) continue;
    const j = src.indexOf(c, i + o.length);
    if (j < 0) continue;
    let label = src.slice(i + o.length, j).trim();
    if (/^".*"$/.test(label)) label = label.slice(1, -1);
    const k = cls(j + c.length);
    return { id: idm[0], label, shape, cls: k.cls, end: k.end };
  }
  const k = cls(i);
  return { id: idm[0], cls: k.cls, end: k.end };
}

export function parseDiagram(code: string): Diagram {
  code = firstPage(code);
  const d: Diagram = { dir: 'TD', nodes: [], edges: [], errors: [], groups: [] };
  const byId = new Map<string, DNode>();
  const classes = new Map<string, NodeStyle>();
  const groupStack: DGroup[] = [];
  const touch = (n: { id: string; label?: string; shape?: Shape; cls?: string }) => {
    let x = byId.get(n.id);
    if (!x) {
      x = { id: n.id, label: n.label ?? n.id, shape: n.shape ?? 'rect' };
      byId.set(n.id, x);
      d.nodes.push(x);
    } else {
      if (n.label !== undefined) x.label = n.label;
      if (n.shape) x.shape = n.shape;
    }
    if (n.cls) x.cls = n.cls;
    const g = groupStack[groupStack.length - 1];
    if (g && !(d.groups ?? []).some((o) => o.nodes.includes(n.id))) g.nodes.push(n.id);
    return x.id;
  };
  const pins = new Map<string, [number, number]>();
  const sizes = new Map<string, [number, number]>();
  const edgeMeta: [number, string][] = [];
  const shapes = new Map<string, ExtShape>();
  const laneIds = new Set<string>();
  const datas = new Map<string, DataBind>();
  const charts = new Map<string, ChartBind>();
  const icons = new Map<string, NodeIcon>();
  const linkStyles: [string, NodeStyle & { 'stroke-width'?: number }][] = [];
  code.split(/\r?\n|;/).forEach((raw, ln) => {
    const pm = /^\s*%%\s*pos\s+(\S+)\s+(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec(raw);
    if (pm) { pins.set(pm[1], [Number(pm[2]), Number(pm[3])]); return; }
    const em = /^\s*%%\s*edge\s+(\d+)\s*(.*)$/.exec(raw);
    if (em) { edgeMeta.push([Number(em[1]), em[2]]); return; }
    if (/^\s*%%\s*avoid\s*$/.test(raw)) { d.avoid = true; return; }
    if (/^\s*%%\s*jumps\s*$/.test(raw)) { d.jumps = true; return; }
    const gm = /^\s*%%\s*icon\s+(\S+)\s+(.+?)\s*$/.exec(raw);
    if (gm) { icons.set(gm[1], { ...icons.get(gm[1]), glyph: Array.from(gm[2]).slice(0, 4).join('') }); return; }
    const im = /^\s*%%\s*image\s+(\S+)\s+(png|jpeg|svg|gif|webp)\s+([A-Za-z0-9+/=]+)\s*$/.exec(raw);
    if (im && im[3].length <= MAX_ICON_B64) { icons.set(im[1], { ...icons.get(im[1]), img: { mime: im[2] as 'png', b64: im[3] } }); return; }
    const dl = parseDataLine(raw);
    if (dl) { datas.set(dl.id, dl.bind); return; }
    const cl = parseChartLine(raw);
    if (cl) { charts.set(cl.id, cl.bind); return; }
    const lm = /^\s*%%\s*lane\s+(\S+)\s*$/.exec(raw);
    if (lm) { laneIds.add(lm[1]); return; }
    const shm = /^\s*%%\s*shape\s+(\S+)\s+(\w+)\s*$/.exec(raw);
    if (shm) { if ((EXT_SHAPES as string[]).includes(shm[2])) shapes.set(shm[1], shm[2] as ExtShape); return; }
    const szm = /^\s*%%\s*size\s+(\S+)\s+(\d+(?:\.\d+)?)\s*[x,]\s*(\d+(?:\.\d+)?)\s*$/.exec(raw);
    if (szm) { sizes.set(szm[1], [Number(szm[2]), Number(szm[3])]); return; }
    const line = raw.replace(/%%.*$/, '').trim();
    if (!line) return;
    const dm = /^(?:flowchart|graph|direction)\s+(TD|TB|LR|RL|BT)\b/i.exec(line);
    if (dm) {
      const v = dm[1].toUpperCase();
      d.dir = v === 'TB' ? 'TD' : (v as Diagram['dir']);
      return;
    }
    if (/^(flowchart|graph)\s*$/i.test(line)) return;
    const cv = /^curve\s+(smooth|straight|step)\s*$/i.exec(line);
    if (cv) { d.curve = cv[1].toLowerCase() as Curve; return; }
    const sg = /^subgraph\s+(.+)$/i.exec(line);
    if (sg) {
      const t = sg[1].trim();
      const m = /^([\p{L}\p{N}_]+)\s*\[\s*"?(.*?)"?\s*\]$/u.exec(t);
      const id = m ? m[1] : 'g' + ((d.groups?.length ?? 0) + 1);
      const title = (m ? m[2] : t.replace(/^"(.*)"$/, '$1')).trim() || id;
      const g: DGroup = { id: d.groups!.some((o) => o.id === id) ? id + '_' + (d.groups!.length + 1) : id, title, nodes: [], parent: groupStack[groupStack.length - 1]?.id };
      d.groups!.push(g);
      groupStack.push(g);
      return;
    }
    if (/^end$/i.test(line)) { groupStack.pop(); return; }
    const sm = /^style\s+(\S+)\s+(.+)$/i.exec(line);
    if (sm) {
      const st = parseStyle(sm[2]);
      for (const id of sm[1].split(',')) { touch({ id }); byId.get(id)!.style = { ...byId.get(id)!.style, ...st }; }
      return;
    }
    const cd = /^classDef\s+(\S+)\s+(.+)$/i.exec(line);
    if (cd) { for (const nm of cd[1].split(',')) classes.set(nm, parseStyle(cd[2])); return; }
    const cm = /^class\s+(\S+)\s+(\S+)$/i.exec(line);
    if (cm) { for (const id of cm[1].split(',')) { touch({ id }); byId.get(id)!.cls = cm[2]; } return; }
    const ls = /^linkStyle\s+(default|[\d,\s]+)\s+(.+)$/i.exec(line);
    if (ls) { linkStyles.push([ls[1].trim(), parseStyle(ls[2]) as NodeStyle]); return; }
    const ck = /^click\s+([\p{L}\p{N}_]+)\s+(?:href\s+)?"([^"]*)"/iu.exec(line);
    if (ck) { touch({ id: ck[1] }); byId.get(ck[1])!.href = ck[2]; return; }
    let pos = 0;
    let prev: string[] = [];
    let first = true;
    let tok: LinkTok | null = null;
    for (;;) {
      // one node, or several joined by &
      const ids: string[] = [];
      for (;;) {
        const n = parseNodeAt(line, pos);
        if (!n) {
          d.errors.push(`${ln + 1}`);
          return;
        }
        ids.push(touch(n));
        pos = n.end;
        const amp = /^\s*&\s*/.exec(line.slice(pos));
        if (!amp) break;
        pos += amp[0].length;
      }
      if (!first && tok) {
        const t = tok;
        for (const a of prev) for (const b of ids) {
          const e: DEdge = { from: a, to: b, label: t.label, style: t.style, arrow: t.end === 'arrow' };
          if (t.start) e.start = t.start;
          if (t.end && t.end !== 'arrow') e.end = t.end;
          if (t.invisible) e.invisible = true;
          d.edges.push(e);
        }
      }
      first = false;
      tok = parseLink(line.slice(pos));
      if (!tok) {
        if (line.slice(pos).trim()) d.errors.push(`${ln + 1}`);
        return;
      }
      pos += tok.len;
      prev = ids;
    }
  });
  d.nodes.forEach((n) => { if (!n.cls) return; const cs = classes.get(n.cls) ?? BUILTIN_CLASSES[n.cls]; if (cs) n.style = { ...cs, ...n.style }; });
  for (const g of d.groups ?? []) if (laneIds.has(g.id)) g.lane = true;
  for (const n of d.nodes) { const b = datas.get(n.id); if (b) n.data = b; const cb = charts.get(n.id); if (cb) n.chart = cb; const ic = icons.get(n.id); if (ic) n.icon = ic; }
  for (const [i, meta] of edgeMeta) {
    const e = d.edges[i];
    if (!e) continue;
    const fp = /\bfp=([TRBL])\b/.exec(meta), tp = /\btp=([TRBL])\b/.exec(meta), via = /\bvia=([-\d.,_]+)/.exec(meta);
    if (fp) e.fp = fp[1] as Side; if (tp) e.tp = tp[1] as Side;
    if (via) { const v = via[1].split('_').map((q) => q.split(',').map(Number)).filter((q) => q.length === 2 && q.every(Number.isFinite)) as [number, number][]; if (v.length) e.via = v; }
  }
  for (const n of d.nodes) { const q = pins.get(n.id); if (q) { n.x = q[0]; n.y = q[1]; } const z = sizes.get(n.id); if (z) { n.w = z[0]; n.h = z[1]; } const sh = shapes.get(n.id); if (sh) n.shape = sh; }
  for (const [which, st] of linkStyles) {
    const idx = which === 'default' ? d.edges.map((_, i) => i) : which.split(/[,\s]+/).filter(Boolean).map(Number);
    for (const i of idx) { const e = d.edges[i]; if (!e) continue; if (st.stroke) e.color = st.stroke; if (st.width) e.width = st.width; }
  }
  if (!d.groups!.length) delete d.groups;
  return d;
}

function parseStyle(t: string): NodeStyle {
  const out: NodeStyle = {};
  for (const part of t.split(',')) {
    const [k, ...v] = part.split(':');
    const val = v.join(':').trim();
    if (!/^(#[0-9a-f]{3,8}|[a-z]{3,20}|rgba?\([\d\s.,%]+\))$/i.test(val)) continue;
    const key = k.trim().toLowerCase();
    if (key === 'fill' || key === 'stroke' || key === 'color') out[key] = val;
  }
  for (const part of t.split(',')) {
    const [k, ...v] = part.split(':');
    const key = k.trim().toLowerCase(), val = v.join(':').trim();
    if (key === 'stroke-width' && /^\d+(\.\d+)?(px)?$/.test(val)) out.width = Math.min(8, parseFloat(val));
    if (key === 'stroke-dasharray' && val && val !== 'none') out.dash = true;
  }
  return out;
}

// ------------------------------------------------------------------ layout

export interface Placed { node: DNode; x: number; y: number; w: number; h: number; lines: string[] }
export interface Routed { edge: DEdge; pts: [number, number][]; lx: number; ly: number; /** smooth curve (SVG path data); `pts` is then a sampled polyline of it */ path?: string }
export interface PlacedGroup { group: DGroup; lane?: boolean; x: number; y: number; w: number; h: number; depth: number }
export interface Layout { w: number; h: number; nodes: Placed[]; edges: Routed[]; groups: PlacedGroup[] }

const CH = 9; // approx. width of a character at 15px
const LINE_H = 20;
const MAX_CHARS = 18;

function wrap(label: string): string[] {
  const out: string[] = [];
  for (const part of label.split(/\\n|<br\s*\/?>/i)) {
    let cur = '';
    for (const w of part.split(/\s+/)) {
      if (cur && (cur + ' ' + w).length > MAX_CHARS) {
        out.push(cur);
        cur = w;
      } else cur = cur ? cur + ' ' + w : w;
    }
    out.push(cur);
  }
  return out.length ? out : [''];
}

export function layoutDiagram(d: Diagram): Layout {
  const horizontal = d.dir === 'LR' || d.dir === 'RL';
  const hasGroups = (d.groups?.length ?? 0) > 0;
  const placed = new Map<string, Placed>();
  for (const n of d.nodes) {
    const lines = wrap(n.label);
    const tw = Math.max(...lines.map((l) => l.length)) * CH;
    const th = lines.length * LINE_H;
    let w = tw + 36;
    let h = th + 22;
    if (n.shape === 'diamond') { w = tw * 1.5 + 40; h = th * 1.7 + 30; }
    if (n.shape === 'hex') { w = tw + 64; }
    if (n.shape === 'para') { w = tw + 56; }
    if (n.shape === 'db') { h = th + 38; }
    if (n.shape === 'circle') { w = h = Math.max(tw + 30, th + 30, 64); }
    if (n.shape === 'dcircle') { w = h = Math.max(tw + 42, th + 42, 76); }
    if (n.shape === 'trap' || n.shape === 'itrap') { w = tw + 56; }
    if (n.shape === 'flag') { w = tw + 54; }
    let fw = Math.max(w, 90), fh = Math.max(h, 44);
    if (ICON_SHAPES.includes(n.shape)) { fw = Math.max(tw + 20, 70); fh = th + 66; }
    else if (n.shape === 'bpStart' || n.shape === 'bpEnd') { fw = fh = 44; }
    else if (n.shape === 'bpXor' || n.shape === 'bpPlus') { fw = fh = 56; }
    else if (n.shape === 'cloud') { fw = tw + 70; fh = th + 46; }
    else if (n.shape === 'ellipse') { fw = tw + 60; fh = th + 36; }
    else if (n.shape === 'class') { fw = Math.max(tw + 30, 120); fh = th + 26; }
    else if (n.shape === 'doc' || n.shape === 'note' || n.shape === 'bpData') { fh = th + 34; }
    if (n.w && n.h) { fw = Math.max(n.w, 40); fh = Math.max(n.h, 28); if (n.shape === 'circle' || n.shape === 'dcircle') fw = fh = Math.max(fw, fh); }
    placed.set(n.id, { node: n, x: 0, y: 0, w: fw, h: fh, lines });
  }
  // layers: longest path from the sources, ignoring edges that close a cycle
  const out = new Map<string, string[]>();
  d.nodes.forEach((n) => out.set(n.id, []));
  d.edges.forEach((e) => out.get(e.from)?.push(e.to));
  const state = new Map<string, number>();
  const back = new Set<string>();
  const dfs = (u: string) => {
    state.set(u, 1);
    for (const v of out.get(u) ?? []) {
      if (state.get(v) === 1) back.add(u + '>' + v);
      else if (!state.get(v)) dfs(v);
    }
    state.set(u, 2);
  };
  const indeg = new Map<string, number>();
  d.edges.forEach((e) => indeg.set(e.to, (indeg.get(e.to) ?? 0) + 1));
  d.nodes.filter((n) => !indeg.get(n.id)).forEach((n) => !state.get(n.id) && dfs(n.id));
  d.nodes.forEach((n) => !state.get(n.id) && dfs(n.id));
  const fwd = d.edges.filter((e) => !back.has(e.from + '>' + e.to) && e.from !== e.to);
  const layer = new Map<string, number>();
  d.nodes.forEach((n) => layer.set(n.id, 0));
  for (let k = 0; k < d.nodes.length; k++) {
    let ch = false;
    for (const e of fwd) if ((layer.get(e.to) ?? 0) < (layer.get(e.from) ?? 0) + 1) { layer.set(e.to, (layer.get(e.from) ?? 0) + 1); ch = true; }
    if (!ch) break;
  }
  const nl = Math.max(0, ...layer.values()) + 1;
  const layers: string[][] = Array.from({ length: nl }, () => []);
  d.nodes.forEach((n) => layers[layer.get(n.id)!].push(n.id));
  // order inside layers: barycentre sweeps
  const pos = new Map<string, number>();
  layers.forEach((l) => l.forEach((id, i) => pos.set(id, i)));
  const nb = (id: string, up: boolean) => fwd.filter((e) => (up ? e.to === id : e.from === id)).map((e) => pos.get(up ? e.from : e.to)!);
  for (let it = 0; it < 4; it++) {
    for (let li = 1; li < nl; li++) { layers[li].sort((a, b) => avg(nb(a, true), pos.get(a)!) - avg(nb(b, true), pos.get(b)!)); layers[li].forEach((id, i) => pos.set(id, i)); }
    for (let li = nl - 2; li >= 0; li--) { layers[li].sort((a, b) => avg(nb(a, false), pos.get(a)!) - avg(nb(b, false), pos.get(b)!)); layers[li].forEach((id, i) => pos.set(id, i)); }
  }
  let laneKey: ((id: string) => string) | null = null;
  // members of one subgraph sit next to each other in every layer
  if (hasGroups) {
    const gOf = new Map<string, string[]>();
    const gs = d.groups!;
    const chain = (g: DGroup | undefined): string[] => (g ? [...chain(gs.find((o) => o.id === g.parent)), g.id] : []);
    for (const g of gs) for (const id of g.nodes) gOf.set(id, chain(g));
    const cluster = (ids: string[], depth: number): string[] => {
      const buckets: { key: string; items: string[] }[] = [];
      for (const id of ids) {
        const key = gOf.get(id)?.[depth] ?? '';
        const b = key ? buckets.find((x) => x.key === key) : undefined;
        if (b) b.items.push(id); else buckets.push({ key, items: [id] });
      }
      return buckets.flatMap((b) => (b.key ? cluster(b.items, depth + 1) : b.items));
    };
    // one global order of top-level groups (declaration order, loose shapes last) so the boxes become parallel lanes
    const rank = (id: string) => { const k = gOf.get(id)?.[0]; const i = k ? gs.findIndex((g) => g.id === k) : gs.length; return i < 0 ? gs.length : i; };
    layers.forEach((l, li) => { layers[li] = cluster([...l].sort((x, y) => rank(x) - rank(y)), 0); });
    laneKey = (id) => gOf.get(id)?.[0] ?? '';
  }
  // coordinates (TD first; swap for LR)
  const GAP_IN = 36 + (hasGroups ? 26 : 0), GAP_LAYER = 64 + (hasGroups ? 30 : 0), PAD = 24 + (hasGroups ? 22 : 0);
  const size = (p: Placed) => (horizontal ? { across: p.h, along: p.w } : { across: p.w, along: p.h });
  const spans = layers.map((l) => l.reduce((s, id) => s + size(placed.get(id)!).across, 0) + GAP_IN * Math.max(0, l.length - 1));
  const maxSpan = Math.max(0, ...spans);
  // lanes: every top-level group owns one band across all layers, so boxes never overlap
  const laneStart = new Map<string, number>();
  let laneTotal = 0;
  if (laneKey) {
    const thick = new Map<string, number>();
    for (const l of layers) {
      const per = new Map<string, number>();
      for (const id of l) per.set(laneKey(id), (per.has(laneKey(id)) ? per.get(laneKey(id))! + GAP_IN : 0) + size(placed.get(id)!).across);
      for (const [k, v] of per) thick.set(k, Math.max(thick.get(k) ?? 0, v));
    }
    let at = 0;
    for (const [k, v] of thick) { laneStart.set(k, at); at += v + GAP_IN + 18; }
    laneTotal = Math.max(0, at - GAP_IN - 18);
  }
  let along = PAD;
  layers.forEach((l, li) => {
    const depth = Math.max(0, ...l.map((id) => size(placed.get(id)!).along));
    let across = PAD + (maxSpan - spans[li]) / 2;
    const used = new Map<string, number>();
    for (const id of l) {
      const p = placed.get(id)!;
      const s = size(p);
      if (laneKey) { const k = laneKey(id); across = PAD + laneStart.get(k)! + (used.get(k) ?? 0); used.set(k, (used.get(k) ?? 0) + s.across + GAP_IN); }
      const a = across, b = along + (depth - s.along) / 2;
      if (horizontal) { p.x = b; p.y = a; } else { p.x = a; p.y = b; }
      across += s.across + GAP_IN;
    }
    along += depth + GAP_LAYER;
  });
  const spanAll = laneKey ? laneTotal : maxSpan;
  let W = horizontal ? along - GAP_LAYER + PAD : spanAll + PAD * 2;
  let H = horizontal ? spanAll + PAD * 2 : along - GAP_LAYER + PAD;
  if (d.dir === 'BT') for (const p of placed.values()) p.y = H - p.y - p.h;
  if (d.dir === 'RL') for (const p of placed.values()) p.x = W - p.x - p.w;
  // manual positions (visual designer): pinned nodes keep their place, the rest stay where the automatic layout put them
  const manual = d.nodes.some((n) => n.x !== undefined && n.y !== undefined);
  if (manual) {
    for (const n of d.nodes) {
      const p = placed.get(n.id)!;
      if (n.x !== undefined && n.y !== undefined) { p.x = n.x; p.y = n.y; }
    }
    const all = [...placed.values()];
    const dx = PAD - Math.min(...all.map((p) => p.x)), dy = PAD - Math.min(...all.map((p) => p.y));
    for (const p of all) { p.x += dx; p.y += dy; }
    W = Math.max(...all.map((p) => p.x + p.w)) + PAD;
    H = Math.max(...all.map((p) => p.y + p.h)) + PAD;
  }
  // subgraph boxes (from where the members ended up), then make room for them
  const boxes: PlacedGroup[] = [];
  if (hasGroups) {
    const gs = d.groups!;
    const members = (g: DGroup): string[] => [...g.nodes, ...gs.filter((o) => o.parent === g.id).flatMap(members)];
    const depthOf = (g: DGroup): number => (g.parent ? 1 + depthOf(gs.find((o) => o.id === g.parent) ?? ({ id: '', title: '', nodes: [] } as DGroup)) : 0);
    const height = (g: DGroup): number => 1 + Math.max(0, ...gs.filter((o) => o.parent === g.id).map(height));
    for (const g of gs) {
      const ps = members(g).map((id) => placed.get(id)).filter((q): q is Placed => !!q);
      if (!ps.length) continue;
      const pad = 14 + 10 * (height(g) - 1);
      const x0 = Math.min(...ps.map((q) => q.x)) - pad, y0 = Math.min(...ps.map((q) => q.y)) - pad - 20;
      const x1 = Math.max(...ps.map((q) => q.x + q.w)) + pad, y1 = Math.max(...ps.map((q) => q.y + q.h)) + pad;
      boxes.push({ group: g, x: x0, y: y0, w: Math.max(x1 - x0, g.title.length * 8 + 28), h: y1 - y0, depth: depthOf(g) });
    }
    // swimlanes: every lane gets the same length along the flow so they read as parallel bands
    const lanes = boxes.filter((b) => b.group.lane);
    if (lanes.length > 1) {
      if (horizontal) { const l = Math.min(...lanes.map((b) => b.x)), r = Math.max(...lanes.map((b) => b.x + b.w)); for (const b of lanes) { b.x = l; b.w = r - l; } }
      else { const t = Math.min(...lanes.map((b) => b.y)), bt = Math.max(...lanes.map((b) => b.y + b.h)); for (const b of lanes) { b.y = t; b.h = bt - t; } }
    }
    for (const b of boxes) if (b.group.lane) b.lane = true;
    if (boxes.length) {
      const dx = Math.max(0, 8 - Math.min(...boxes.map((b) => b.x))), dy = Math.max(0, 8 - Math.min(...boxes.map((b) => b.y)));
      if (dx || dy) { for (const q of placed.values()) { q.x += dx; q.y += dy; } for (const b of boxes) { b.x += dx; b.y += dy; } }
      W = Math.max(W + dx, ...boxes.map((b) => b.x + b.w + 8));
      H = Math.max(H + dy, ...boxes.map((b) => b.y + b.h + 8));
    }
  }
  // ports: where each link leaves / enters a node (auto layout only), spread along the side
  const portOf = new Map<string, [number, number]>();
  const curve: Curve = d.curve ?? 'smooth';
  const flat = (e: DEdge) => !manual && !back.has(e.from + '>' + e.to) && e.from !== e.to && (layer.get(e.from) ?? 0) !== (layer.get(e.to) ?? 0);
  if (!manual && curve !== 'straight') {
    const outs = new Map<string, DEdge[]>(), ins = new Map<string, DEdge[]>();
    for (const e of d.edges) if (flat(e) && !e.invisible) { (outs.get(e.from) ?? outs.set(e.from, []).get(e.from)!).push(e); (ins.get(e.to) ?? ins.set(e.to, []).get(e.to)!).push(e); }
    const centre = (q: Placed) => (horizontal ? q.y + q.h / 2 : q.x + q.w / 2);
    const spread = (m: Map<string, DEdge[]>, isOut: boolean) => {
      for (const [id, list] of m) {
        const q = placed.get(id)!;
        list.sort((e1, e2) => centre(placed.get(isOut ? e1.to : e1.from)!) - centre(placed.get(isOut ? e2.to : e2.from)!));
        const tipShape = q.node.shape === 'diamond' || q.node.shape === 'circle' || q.node.shape === 'dcircle';
        const span = horizontal ? q.h : q.w;
        list.forEach((e, k) => {
          const off = tipShape || list.length === 1 ? span / 2 : span * (0.14 + (0.72 * (k + 1 - 0.5)) / list.length);
          const fwd = (layer.get(e.to) ?? 0) > (layer.get(e.from) ?? 0);
          const sideEnd = isOut === fwd; // leaving towards later layers / entering from earlier ones: the "far" side
          let pt: [number, number];
          if (horizontal) pt = [d.dir === 'LR' ? (sideEnd ? q.x + q.w : q.x) : sideEnd ? q.x : q.x + q.w, q.y + off];
          else pt = [q.x + off, d.dir === 'TD' ? (sideEnd ? q.y + q.h : q.y) : sideEnd ? q.y : q.y + q.h];
          portOf.set((isOut ? 'o:' : 'i:') + e.from + '>' + e.to + '#' + d.edges.indexOf(e), pt);
        });
      }
    };
    spread(outs, true); spread(ins, false);
  }
  // edges
  const edges: Routed[] = [];
  for (const [ei, e] of d.edges.entries()) {
    const a = placed.get(e.from), b = placed.get(e.to);
    if (!a || !b || e.invisible) continue;
    const ac: [number, number] = [a.x + a.w / 2, a.y + a.h / 2];
    const bc: [number, number] = [b.x + b.w / 2, b.y + b.h / 2];
    if (a === b) {
      const x = a.x + a.w, y = a.y + a.h / 2;
      edges.push({ edge: e, pts: [[x, y - 8], [x + 36, y - 8], [x + 36, y + 8], [x + 2, y + 8]], lx: x + 40, ly: y });
      W = Math.max(W, x + 70);
      continue;
    }
    if (e.fp || e.tp || e.via?.length || (d.avoid && curve === 'step')) {
      const r = customRoute(a, b, e, curve, d.avoid ? [...placed.values()].map((q): Rect => ({ x: q.x, y: q.y, w: q.w, h: q.h })) : undefined);
      for (const q of r.pts) { W = Math.max(W, q[0] + PAD); H = Math.max(H, q[1] + PAD); }
      edges.push({ edge: e, pts: r.pts, lx: r.lx, ly: r.ly });
      continue;
    }
    let s = edgePoint(a, bc), t = edgePoint(b, ac);
    const isBack = !manual && back.has(e.from + '>' + e.to);
    if (manual && d.edges.some((o) => o.from === e.to && o.to === e.from)) {
      // two opposite links: draw them side by side
      const len = Math.hypot(bc[0] - ac[0], bc[1] - ac[1]) || 1;
      const ox = (-(bc[1] - ac[1]) / len) * 9, oy = ((bc[0] - ac[0]) / len) * 9;
      s = edgePoint(a, [bc[0] + ox, bc[1] + oy]); t = edgePoint(b, [ac[0] + ox, ac[1] + oy]);
      s = [s[0] + ox, s[1] + oy]; t = [t[0] + ox, t[1] + oy];
    }
    let pts: [number, number][];
    if (isBack) {
      const off = 46;
      pts = horizontal ? [s, [s[0], Math.max(a.y + a.h, b.y + b.h) + off] as [number, number], [t[0], Math.max(a.y + a.h, b.y + b.h) + off] as [number, number], t] : [s, [Math.max(a.x + a.w, b.x + b.w) + off, s[1]] as [number, number], [Math.max(a.x + a.w, b.x + b.w) + off, t[1]] as [number, number], t];
      W = Math.max(W, horizontal ? W : Math.max(a.x + a.w, b.x + b.w) + off + PAD);
      H = Math.max(H, horizontal ? Math.max(a.y + a.h, b.y + b.h) + off + PAD : H);
    } else pts = [s, t];
    let path: string | undefined;
    const po = portOf.get('o:' + e.from + '>' + e.to + '#' + ei), pi = portOf.get('i:' + e.from + '>' + e.to + '#' + ei);
    if (po && pi && !isBack) {
      const sp = po, tp = pi;
      const dirx = horizontal ? (d.dir === 'LR' ? 1 : -1) : 0, diry = horizontal ? 0 : d.dir === 'TD' ? 1 : -1;
      const dist = Math.hypot(tp[0] - sp[0], tp[1] - sp[1]);
      if (curve === 'step') {
        pts = horizontal ? [sp, [(sp[0] + tp[0]) / 2, sp[1]], [(sp[0] + tp[0]) / 2, tp[1]], tp] : [sp, [sp[0], (sp[1] + tp[1]) / 2], [tp[0], (sp[1] + tp[1]) / 2], tp];
      } else {
        const k = Math.max(26, dist * 0.45);
        const c1: [number, number] = [sp[0] + dirx * k, sp[1] + diry * k], c2: [number, number] = [tp[0] - dirx * k, tp[1] - diry * k];
        path = `M${sp[0]} ${sp[1]}C${c1[0]} ${c1[1]} ${c2[0]} ${c2[1]} ${tp[0]} ${tp[1]}`;
        const at = (u: number): [number, number] => { const v = 1 - u; return [v * v * v * sp[0] + 3 * v * v * u * c1[0] + 3 * v * u * u * c2[0] + u * u * u * tp[0], v * v * v * sp[1] + 3 * v * v * u * c1[1] + 3 * v * u * u * c2[1] + u * u * u * tp[1]]; };
        pts = Array.from({ length: 9 }, (_, q) => at(q / 8));
      }
    }
    if (!path && pts.length === 2 && curve === 'smooth' && !isBack && Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]) > 40) {
      const [p0, p1] = pts;
      const hz = Math.abs(p1[0] - p0[0]) > Math.abs(p1[1] - p0[1]);
      const k = Math.max(20, (hz ? Math.abs(p1[0] - p0[0]) : Math.abs(p1[1] - p0[1])) * 0.45);
      const sg = hz ? Math.sign(p1[0] - p0[0]) : Math.sign(p1[1] - p0[1]);
      const c1: [number, number] = hz ? [p0[0] + sg * k, p0[1]] : [p0[0], p0[1] + sg * k], c2: [number, number] = hz ? [p1[0] - sg * k, p1[1]] : [p1[0], p1[1] - sg * k];
      path = `M${p0[0]} ${p0[1]}C${c1[0]} ${c1[1]} ${c2[0]} ${c2[1]} ${p1[0]} ${p1[1]}`;
      const at = (u: number): [number, number] => { const v = 1 - u; return [v * v * v * p0[0] + 3 * v * v * u * c1[0] + 3 * v * u * u * c2[0] + u * u * u * p1[0], v * v * v * p0[1] + 3 * v * v * u * c1[1] + 3 * v * u * u * c2[1] + u * u * u * p1[1]]; };
      pts = Array.from({ length: 9 }, (_, q) => at(q / 8));
    }
    const mid = path ? pts[4] : pts.length === 2 ? [(pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2] : pts.length === 4 ? [(pts[1][0] + pts[2][0]) / 2, (pts[1][1] + pts[2][1]) / 2] : pts[Math.floor(pts.length / 2)];
    edges.push({ edge: e, pts, lx: mid[0], ly: mid[1], path });
  }
  return { w: W, h: H, nodes: [...placed.values()], edges, groups: boxes };
}

function avg(v: number[], fallback: number): number {
  return v.length ? v.reduce((s, x) => s + x, 0) / v.length : fallback;
}

const SIDE_DIR: Record<Side, [number, number]> = { T: [0, -1], R: [1, 0], B: [0, 1], L: [-1, 0] };
/** Middle of one side of a shape. */
export function sidePoint(p: { x: number; y: number; w: number; h: number; node?: { shape: Shape } }, side: Side): [number, number] {
  // slanted shapes: the left / right middle of the outline sits 9 px inside the box
  const slant = p.node && (p.node.shape === 'para' || p.node.shape === 'trap' || p.node.shape === 'itrap') ? 9 : 0;
  return side === 'T' ? [p.x + p.w / 2, p.y] : side === 'B' ? [p.x + p.w / 2, p.y + p.h] : side === 'L' ? [p.x + slant, p.y + p.h / 2] : [p.x + p.w - slant, p.y + p.h / 2];
}
/** The side of a rectangle nearest to a point. */
export function nearestSide(p: { x: number; y: number; w: number; h: number }, pt: [number, number]): Side {
  const d: [Side, number][] = [['T', Math.abs(pt[1] - p.y)], ['B', Math.abs(pt[1] - (p.y + p.h))], ['L', Math.abs(pt[0] - p.x)], ['R', Math.abs(pt[0] - (p.x + p.w))]];
  d.sort((x, y) => x[1] - y[1]);
  return d[0][0];
}
/** Make every segment horizontal or vertical: between two points that are not aligned an elbow is inserted that keeps the current heading first. */
export function orthogonalize(pts: [number, number][], firstHorizontal: boolean): [number, number][] {
  const out: [number, number][] = [pts[0]];
  let horiz = firstHorizontal;
  for (let i = 1; i < pts.length; i++) {
    const a = out[out.length - 1], b = pts[i];
    if (a[0] !== b[0] && a[1] !== b[1]) out.push(horiz ? [b[0], a[1]] : [a[0], b[1]]);
    const l = out[out.length - 1];
    if (l[0] !== b[0] || l[1] !== b[1]) { horiz = l[1] === b[1]; out.push(b); }
  }
  return out;
}
/** A link with glued sides and / or bend points: right-angled when a side is chosen or the chart uses right-angle lines, otherwise straight segments through the bends. */
function customRoute(a: Placed, b: Placed, e: DEdge, curve: Curve, obstacles?: Rect[]): { pts: [number, number][]; lx: number; ly: number } {
  const ac: [number, number] = [a.x + a.w / 2, a.y + a.h / 2], bc: [number, number] = [b.x + b.w / 2, b.y + b.h / 2];
  const via = e.via ?? [];
  if (obstacles && !via.length && (e.fp || e.tp || curve === 'step')) {
    // automatic routing around the other shapes (links with hand-made bends are left alone)
    const fs = e.fp ?? nearestSide(a, bc), ts = e.tp ?? nearestSide(b, ac);
    const s0 = sidePoint(a, fs), t0 = sidePoint(b, ts);
    const STUB = 20;
    const s1: [number, number] = [s0[0] + SIDE_DIR[fs][0] * STUB, s0[1] + SIDE_DIR[fs][1] * STUB], t1: [number, number] = [t0[0] + SIDE_DIR[ts][0] * STUB, t0[1] + SIDE_DIR[ts][1] * STUB];
    const mid = routeAround(s1, t1, obstacles.filter((o) => o.x !== a.x || o.y !== a.y || o.w !== a.w || o.h !== a.h).filter((o) => o.x !== b.x || o.y !== b.y || o.w !== b.w || o.h !== b.h).concat([{ x: a.x, y: a.y, w: a.w, h: a.h }, { x: b.x, y: b.y, w: b.w, h: b.h }]), 8);
    if (mid) {
      const pts = simplify([s0, ...mid, t0]);
      const segs: number[] = [];
      for (let i = 1; i < pts.length; i++) segs.push(Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      const total = segs.reduce((x, y) => x + y, 0) / 2;
      let acc = 0, lm: [number, number] = pts[0];
      for (let i = 0; i < segs.length; i++) { if (acc + segs[i] >= total) { const u = segs[i] ? (total - acc) / segs[i] : 0; lm = [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * u, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * u]; break; } acc += segs[i]; }
      return { pts, lx: lm[0], ly: lm[1] };
    }
  }
  const s = e.fp ? sidePoint(a, e.fp) : edgePoint(a, via[0] ?? bc);
  const t = e.tp ? sidePoint(b, e.tp) : edgePoint(b, via.length ? via[via.length - 1] : ac);
  const ortho = !!(e.fp || e.tp) || curve === 'step';
  let pts: [number, number][];
  if (ortho) {
    const STUB = 20;
    const anchors: [number, number][] = [s];
    if (e.fp) anchors.push([s[0] + SIDE_DIR[e.fp][0] * STUB, s[1] + SIDE_DIR[e.fp][1] * STUB]);
    anchors.push(...via);
    if (e.tp) anchors.push([t[0] + SIDE_DIR[e.tp][0] * STUB, t[1] + SIDE_DIR[e.tp][1] * STUB]);
    anchors.push(t);
    const startHoriz = e.fp ? e.fp === 'L' || e.fp === 'R' : Math.abs(anchors[1][0] - s[0]) >= Math.abs(anchors[1][1] - s[1]);
    pts = orthogonalize(anchors, startHoriz);
  } else pts = [s, ...via, t];
  const segs: number[] = [];
  for (let i = 1; i < pts.length; i++) segs.push(Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = segs.reduce((x, y) => x + y, 0) / 2;
  let acc = 0, mid: [number, number] = pts[0];
  for (let i = 0; i < segs.length; i++) {
    if (acc + segs[i] >= total) { const u = segs[i] ? (total - acc) / segs[i] : 0; mid = [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * u, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * u]; break; }
    acc += segs[i];
  }
  return { pts, lx: mid[0], ly: mid[1] };
}

/** Where the line from the node centre towards `to` leaves the node outline. */
function edgePoint(p: Placed, to: [number, number]): [number, number] {
  const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
  const dx = to[0] - cx, dy = to[1] - cy;
  if (!dx && !dy) return [cx, cy];
  let k: number;
  if (p.node.shape === 'circle') k = p.w / 2 / Math.hypot(dx, dy);
  else if (p.node.shape === 'diamond') k = 1 / (Math.abs(dx) / (p.w / 2) + Math.abs(dy) / (p.h / 2));
  else k = Math.min(Math.abs(dx) > 0 ? p.w / 2 / Math.abs(dx) : Infinity, Math.abs(dy) > 0 ? p.h / 2 / Math.abs(dy) : Infinity);
  return [cx + dx * k, cy + dy * k];
}

// ------------------------------------------------------------------ SVG

export interface DiagramColors { node: string; stroke: string; text: string; line: string; accent: string; bg: string }

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** SVG markup (viewBox = layout size). Colours are CSS values (var(--x) works inside the page). */
export function diagramSvg(code: string, c: DiagramColors, font = 'inherit', tables?: Table[]): { svg: string; w: number; h: number; errors: string[] } {
  const d = tables ? applyBindings(parseDiagram(code), tables) : parseDiagram(code);
  if (!d.nodes.length) return { svg: '', w: 0, h: 0, errors: d.errors };
  const L = layoutDiagram(d);
  const parts: string[] = [];
  // arrow / circle / cross ends, one set per line colour
  const colours = [c.line, ...new Set(L.edges.map((r) => r.edge.color).filter((x): x is string => !!x))];
  const mk = (col: string, k: number) => {
    const f = `fill="${col}"`;
    return `<marker id="dgar${k}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" ${f}/></marker>` +
      `<marker id="dgci${k}" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="8" markerHeight="8" orient="auto"><circle cx="5" cy="5" r="3.6" fill="${c.bg}" stroke="${col}" stroke-width="1.6"/></marker>` +
      `<marker id="dgcr${k}" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="8" markerHeight="8" orient="auto"><path d="M1.5 1.5L8.5 8.5M8.5 1.5L1.5 8.5" stroke="${col}" stroke-width="1.8" fill="none"/></marker>`;
  };
  parts.push(`<defs>${colours.map(mk).join('')}</defs>`);
  const mid = (k: EdgeEnd | undefined, ci: number) => (k === 'arrow' ? `dgar${ci}` : k === 'circle' ? `dgci${ci}` : k === 'cross' ? `dgcr${ci}` : '');
  // subgraph boxes first (behind everything), outer ones before inner ones
  for (const b of [...L.groups].sort((p, q) => p.depth - q.depth)) {
    if (b.lane) {
      parts.push(`<g><rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" fill="${c.accent}" fill-opacity=".04" stroke="${c.stroke}" stroke-width="1.6"/><rect x="${b.x}" y="${b.y}" width="${b.w}" height="24" fill="${c.accent}" fill-opacity=".22" stroke="${c.stroke}" stroke-width="1.6"/><text x="${b.x + b.w / 2}" y="${b.y + 17}" text-anchor="middle" font-size="13" font-weight="700" fill="${c.text}">${esc(b.group.title)}</text></g>`);
      continue;
    }
    parts.push(`<g><rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="12" fill="${c.accent}" fill-opacity="${0.05 + b.depth * 0.04}" stroke="${c.stroke}" stroke-opacity=".55" stroke-dasharray="6 4" stroke-width="1.4"/><text x="${b.x + 12}" y="${b.y + 17}" font-size="13" font-weight="600" fill="${c.text}" fill-opacity=".8">${esc(b.group.title)}</text></g>`);
  }
  const hop = d.jumps ? jumpPaths(L.edges.map((r) => (r.path ? [] : r.pts))) : [];
  for (const [ri, r] of L.edges.entries()) {
    const e = r.edge;
    const dash = e.style === 'dash' ? ' stroke-dasharray="6 5"' : '';
    const sw = e.width ?? (e.style === 'thick' ? 3.2 : 1.8);
    const col = e.color ?? c.line;
    const ci = Math.max(0, colours.indexOf(col));
    const p = r.pts;
    const dpath = r.path ?? (hop[ri] || `M${p[0][0]} ${p[0][1]}` + p.slice(1).map((q) => `L${q[0]} ${q[1]}`).join(''));
    const endK: EdgeEnd | undefined = e.end ?? (e.arrow ? 'arrow' : undefined);
    const me = mid(endK, ci), ms = mid(e.start, ci);
    parts.push(`<path d="${dpath}" fill="none" stroke="${col}" stroke-width="${sw}"${dash} stroke-linejoin="round"${me ? ` marker-end="url(#${me})"` : ''}${ms ? ` marker-start="url(#${ms})"` : ''}/>`);
    if (e.label) {
      const w = e.label.length * 8 + 14;
      parts.push(`<rect x="${r.lx - w / 2}" y="${r.ly - 11}" width="${w}" height="22" rx="6" fill="${c.bg}" opacity=".92"/><text x="${r.lx}" y="${r.ly + 5}" text-anchor="middle" font-size="13" fill="${c.text}" opacity=".85">${esc(e.label)}</text>`);
    }
  }
  for (const p of L.nodes) {
    const { x, y, w, h } = p;
    const ns = p.node.style ?? {};
    const fill = ns.fill ?? (p.node.shape === 'diamond' ? c.accent : c.node);
    const fa = !ns.fill && p.node.shape === 'diamond' ? ' fill-opacity=".16"' : '';
    const sk = ns.stroke ?? c.stroke;
    const ak = ns.stroke ?? c.accent;
    const tc = ns.color ?? c.text;
    let shape: string;
    switch (p.node.shape) {
      case 'diamond': shape = `<polygon points="${x + w / 2},${y} ${x + w},${y + h / 2} ${x + w / 2},${y + h} ${x},${y + h / 2}" fill="${fill}"${fa} stroke="${ak}" stroke-width="2"/>`; break;
      case 'circle': shape = `<ellipse cx="${x + w / 2}" cy="${y + h / 2}" rx="${w / 2}" ry="${h / 2}" fill="${fill}" stroke="${ak}" stroke-width="2"/>`; break;
      case 'dcircle': shape = `<ellipse cx="${x + w / 2}" cy="${y + h / 2}" rx="${w / 2}" ry="${h / 2}" fill="${fill}" stroke="${ak}" stroke-width="2"/><ellipse cx="${x + w / 2}" cy="${y + h / 2}" rx="${w / 2 - 6}" ry="${h / 2 - 6}" fill="none" stroke="${ak}" stroke-width="1.5"/>`; break;
      case 'trap': shape = `<polygon points="${x + 18},${y} ${x + w - 18},${y} ${x + w},${y + h} ${x},${y + h}" fill="${fill}" stroke="${sk}" stroke-width="1.8"/>`; break;
      case 'itrap': shape = `<polygon points="${x},${y} ${x + w},${y} ${x + w - 18},${y + h} ${x + 18},${y + h}" fill="${fill}" stroke="${sk}" stroke-width="1.8"/>`; break;
      case 'flag': shape = `<polygon points="${x + 16},${y} ${x + w},${y} ${x + w},${y + h} ${x + 16},${y + h} ${x},${y + h / 2}" fill="${fill}" stroke="${sk}" stroke-width="1.8"/>`; break;
      case 'pill': shape = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="${fill}" stroke="${ak}" stroke-width="2"/>`; break;
      case 'round': shape = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="14" fill="${fill}" stroke="${sk}" stroke-width="1.8"/>`; break;
      case 'hex': shape = `<polygon points="${x + 20},${y} ${x + w - 20},${y} ${x + w},${y + h / 2} ${x + w - 20},${y + h} ${x + 20},${y + h} ${x},${y + h / 2}" fill="${fill}" stroke="${sk}" stroke-width="1.8"/>`; break;
      case 'para': shape = `<polygon points="${x + 18},${y} ${x + w},${y} ${x + w - 18},${y + h} ${x},${y + h}" fill="${fill}" stroke="${sk}" stroke-width="1.8"/>`; break;
      case 'db': shape = `<path d="M${x} ${y + 10}v${h - 20}a${w / 2} 10 0 0 0 ${w} 0v${-(h - 20)}" fill="${fill}" stroke="${sk}" stroke-width="1.8"/><ellipse cx="${x + w / 2}" cy="${y + 10}" rx="${w / 2}" ry="10" fill="${fill}" stroke="${sk}" stroke-width="1.8"/>`; break;
      case 'sub': shape = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="${fill}" stroke="${sk}" stroke-width="1.8"/><line x1="${x + 10}" x2="${x + 10}" y1="${y}" y2="${y + h}" stroke="${sk}" stroke-width="1.5"/><line x1="${x + w - 10}" x2="${x + w - 10}" y1="${y}" y2="${y + h}" stroke="${sk}" stroke-width="1.5"/>`; break;
      case 'ellipse': shape = `<ellipse cx="${x + w / 2}" cy="${y + h / 2}" rx="${w / 2}" ry="${h / 2}" fill="${fill}" stroke="${sk}" stroke-width="1.8"/>`; break;
      case 'doc': shape = `<path d="M${x} ${y}H${x + w}V${y + h - 10}C${x + w * 0.75} ${y + h - 22} ${x + w * 0.6} ${y + h + 2} ${x + w / 2} ${y + h - 8}C${x + w * 0.35} ${y + h - 18} ${x + w * 0.2} ${y + h + 4} ${x} ${y + h - 8}Z" fill="${fill}" stroke="${sk}" stroke-width="1.8"/>`; break;
      case 'note': shape = `<path d="M${x} ${y}H${x + w - 14}L${x + w} ${y + 14}V${y + h}H${x}Z" fill="${fill}" stroke="${sk}" stroke-width="1.8"/><path d="M${x + w - 14} ${y}V${y + 14}H${x + w}" fill="none" stroke="${sk}" stroke-width="1.5"/>`; break;
      case 'bpData': shape = `<path d="M${x} ${y}H${x + w - 14}L${x + w} ${y + 14}V${y + h}H${x}Z" fill="${fill}" stroke="${sk}" stroke-width="1.8"/><path d="M${x + w - 14} ${y}V${y + 14}H${x + w}" fill="none" stroke="${sk}" stroke-width="1.5"/>`; break;
      case 'cloud': shape = `<path d="M${x + w * 0.25} ${y + h * 0.85}C${x - w * 0.02} ${y + h * 0.85} ${x - w * 0.02} ${y + h * 0.4} ${x + w * 0.22} ${y + h * 0.42}C${x + w * 0.2} ${y + h * 0.05} ${x + w * 0.55} ${y - h * 0.05} ${x + w * 0.62} ${y + h * 0.25}C${x + w * 0.8} ${y + h * 0.1} ${x + w * 1.0} ${y + h * 0.4} ${x + w * 0.85} ${y + h * 0.6}C${x + w * 1.02} ${y + h * 0.85} ${x + w * 0.9} ${y + h * 0.95} ${x + w * 0.75} ${y + h * 0.85}Z" fill="${fill}" stroke="${sk}" stroke-width="1.8"/>`; break;
      case 'bpStart': shape = `<ellipse cx="${x + w / 2}" cy="${y + h / 2}" rx="${w / 2}" ry="${h / 2}" fill="${fill}" stroke="#16a34a" stroke-width="2"/>`; break;
      case 'bpEnd': shape = `<ellipse cx="${x + w / 2}" cy="${y + h / 2}" rx="${w / 2}" ry="${h / 2}" fill="${fill}" stroke="#dc2626" stroke-width="4"/>`; break;
      case 'bpXor': shape = `<polygon points="${x + w / 2},${y} ${x + w},${y + h / 2} ${x + w / 2},${y + h} ${x},${y + h / 2}" fill="${fill}" stroke="${ak}" stroke-width="2"/><path d="M${x + w * 0.35} ${y + h * 0.35}L${x + w * 0.65} ${y + h * 0.65}M${x + w * 0.65} ${y + h * 0.35}L${x + w * 0.35} ${y + h * 0.65}" stroke="${ak}" stroke-width="3" fill="none"/>`; break;
      case 'bpPlus': shape = `<polygon points="${x + w / 2},${y} ${x + w},${y + h / 2} ${x + w / 2},${y + h} ${x},${y + h / 2}" fill="${fill}" stroke="${ak}" stroke-width="2"/><path d="M${x + w / 2} ${y + h * 0.3}V${y + h * 0.7}M${x + w * 0.3} ${y + h / 2}H${x + w * 0.7}" stroke="${ak}" stroke-width="3" fill="none"/>`; break;
      case 'class': shape = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="${fill}" stroke="${sk}" stroke-width="1.8"/><line x1="${x}" x2="${x + w}" y1="${y + LINE_H + 8}" y2="${y + LINE_H + 8}" stroke="${sk}" stroke-width="1.5"/>`; break;
      case 'actor': { const cx = x + w / 2; shape = `<g fill="none" stroke="${sk}" stroke-width="1.8"><circle cx="${cx}" cy="${y + 9}" r="7" fill="${fill}"/><path d="M${cx} ${y + 16}V${y + 36}M${cx - 14} ${y + 24}H${cx + 14}M${cx} ${y + 36}L${cx - 11} ${y + 52}M${cx} ${y + 36}L${cx + 11} ${y + 52}"/></g>`; break; }
      case 'server': { const cx = x + w / 2; shape = [0, 1, 2].map((k) => `<rect x="${cx - 20}" y="${y + 2 + k * 17}" width="40" height="14" rx="2" fill="${fill}" stroke="${sk}" stroke-width="1.6"/><circle cx="${cx + 13}" cy="${y + 9 + k * 17}" r="2" fill="${ak}"/>`).join(''); break; }
      case 'pc': { const cx = x + w / 2; shape = `<rect x="${cx - 22}" y="${y + 2}" width="44" height="30" rx="3" fill="${fill}" stroke="${sk}" stroke-width="1.8"/><path d="M${cx - 8} ${y + 44}H${cx + 8}M${cx} ${y + 32}V${y + 44}" stroke="${sk}" stroke-width="2" fill="none"/>`; break; }
      case 'router': { const cx = x + w / 2; shape = `<ellipse cx="${cx}" cy="${y + 26}" rx="24" ry="18" fill="${fill}" stroke="${sk}" stroke-width="1.8"/><path d="M${cx - 14} ${y + 26}H${cx + 14}M${cx - 9} ${y + 21}L${cx - 14} ${y + 26}L${cx - 9} ${y + 31}M${cx + 9} ${y + 21}L${cx + 14} ${y + 26}L${cx + 9} ${y + 31}M${cx} ${y + 14}V${y + 38}" stroke="${ak}" stroke-width="1.8" fill="none"/>`; break; }
      case 'firewall': { const cx = x + w / 2; shape = `<rect x="${cx - 24}" y="${y + 6}" width="48" height="40" fill="${fill}" stroke="${sk}" stroke-width="1.8"/><path d="M${cx - 24} ${y + 19}H${cx + 24}M${cx - 24} ${y + 32}H${cx + 24}M${cx} ${y + 6}V${y + 19}M${cx - 12} ${y + 19}V${y + 32}M${cx + 12} ${y + 19}V${y + 32}M${cx} ${y + 32}V${y + 46}" stroke="${ak}" stroke-width="1.5" fill="none"/>`; break; }
      default: shape = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="5" fill="${fill}" stroke="${sk}" stroke-width="1.8"/>`;
    }
    if (ns.width) shape = shape.replace(/stroke-width="[\d.]+"/g, `stroke-width="${ns.width}"`);
    if (ns.dash) shape = shape.replace(/ stroke="/g, ' stroke-dasharray="6 4" stroke="');
    const n = p.lines.length;
    const tspans = p.lines.map((ln, i) => `<tspan x="${x + w / 2}" dy="${i === 0 ? 0 : LINE_H}">${esc(ln)}</tspan>`).join('');
    const href = p.node.href && /^(https?:\/\/|mailto:|#p=|#)/i.test(p.node.href) ? p.node.href : '';
    const open = href ? `<a href="${esc(href)}"${/^https?:/i.test(href) ? ' target="_blank" rel="noopener noreferrer"' : ''} style="cursor:pointer">` : '';
    const below = ICON_SHAPES.includes(p.node.shape), small = p.node.shape === 'bpStart' || p.node.shape === 'bpEnd';
    const ty = below ? y + 64 : small ? y + h + 16 : p.node.shape === 'class' ? y + 24 : y + h / 2 - ((n - 1) * LINE_H) / 2 + 5;
    const ic = p.node.icon;
    if (ic && (ic.img || ic.glyph)) {
      const bx = x + 2, by = y + 2;
      shape += `<circle cx="${bx}" cy="${by}" r="15" fill="${c.bg}" stroke="${sk}" stroke-width="1.4"/>`;
      shape += ic.img ? `<image href="data:${IMG_MIME[ic.img.mime]};base64,${ic.img.b64}" x="${bx - 11}" y="${by - 11}" width="22" height="22" preserveAspectRatio="xMidYMid meet"/>` : `<text x="${bx}" y="${by + 6}" text-anchor="middle" font-size="17" fill="${c.text}">${esc(ic.glyph ?? '')}</text>`;
    }
    if (p.node.chart) { parts.push(`${open}<g>${shape}${chartSvg(p.node.chart, p.node.chartPts ?? null, x, y, w, h, tc)}</g>${href ? '</a>' : ''}`); continue; }
    parts.push(`${open}<g>${shape}<text x="${x + w / 2}" y="${ty}" text-anchor="middle" font-size="15" fill="${tc}">${tspans}</text></g>${href ? '</a>' : ''}`);
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Math.ceil(L.w)} ${Math.ceil(L.h)}" width="100%" height="100%" preserveAspectRatio="xMidYMid meet" font-family="${font}" direction="ltr">${parts.join('')}</svg>`;
  return { svg, w: L.w, h: L.h, errors: d.errors };
}

export const SAMPLE_DIAGRAM = `flowchart TD
A([شروع]) --> B[دریافت سفارش]
B --> C{موجودی کافی است؟}
C -->|بله| D[ارسال سفارش]
C -->|خیر| E[ثبت پیش‌سفارش]
E --> B
D --> F((پایان))`;

// -------------------------------------------------------------- generators

/** Chart code from rows that point to their parent (org chart, category tree, bill of materials…). */
export function diagramFromRows(
  rows: (string | number | null)[][],
  cols: { id: number; parent: number; label: number },
  dir: Diagram['dir'] = 'TD',
  max = 150,
): string {
  const lines: string[] = [`flowchart ${dir}`];
  const idOf = new Map<string, string>();
  const key = (v: string | number | null) => (v === null || v === '' ? '' : String(v).trim());
  const safe = (t: string) => t.replace(/["\[\]{}()|]/g, ' ').replace(/\s+/g, ' ').trim();
  rows.slice(0, max).forEach((r, i) => {
    const k = key(r[cols.id]);
    if (!k) return;
    idOf.set(k, 'n' + (i + 1));
  });
  rows.slice(0, max).forEach((r) => {
    const k = key(r[cols.id]);
    const me = idOf.get(k);
    if (!me) return;
    lines.push(`${me}["${safe(String(r[cols.label] ?? k)) || k}"]`);
  });
  rows.slice(0, max).forEach((r) => {
    const me = idOf.get(key(r[cols.id]));
    const par = idOf.get(key(r[cols.parent]));
    if (me && par && me !== par) lines.push(`${par} --> ${me}`);
  });
  return lines.join('\n');
}

/** Words (English / Persian) people put in a "shape" column → chart node brackets. */
const SHAPE_WORDS: [RegExp, [string, string]][] = [
  [/^(start|end|begin|stop|terminator|terminal|شروع|پایان|آغاز|پایان‌ه|ترمینال)$/i, ['([', '])']],
  [/^(decision|if|condition|question|branch|تصمیم|شرط|پرسش|سؤال|سوال)$/i, ['{', '}']],
  [/^(data|input|output|io|i\/o|ورودی|خروجی|داده)$/i, ['[/', '/]']],
  [/^(database|db|storage|archive|پایگاه داده|دیتابیس|بایگانی|آرشیو)$/i, ['[(', ')]']],
  [/^(subprocess|sub-process|predefined|زیرفرایند|زیر فرایند)$/i, ['[[', ']]']],
  [/^(connector|on-page|junction|اتصال|اتصال‌دهنده)$/i, ['((', '))']],
  [/^(process|step|task|action|فرایند|مرحله|فعالیت|اقدام)$/i, ['[', ']']],
];

/**
 * A flowchart from a table of steps, like Visio's "Data Visualizer": one row per step with an id, a description, the id(s) of the
 * next step(s), and optionally a shape word, a label for the arrows and a "function" column that becomes swimlanes.
 * Without a shape column the shapes are guessed: no step leads into it → start, nothing follows it → end, two or more next steps → decision.
 */
export function diagramFromProcess(
  rows: (string | number | null)[][],
  cols: { id: number; label: number; next: number; shape?: number; link?: number; lane?: number },
  dir: Diagram['dir'] = 'TD',
  max = 150,
): { code: string; warnings: string[] } {
  const warnings: string[] = [];
  const key = (v: string | number | null | undefined) => (v === null || v === undefined || v === '' ? '' : String(v).trim());
  const safe = (t: string) => t.replace(/["\[\]{}()|]/g, ' ').replace(/\s+/g, ' ').trim();
  const split = (v: string) => v.split(/[,;،؛\n]/).map((x) => x.trim()).filter(Boolean);
  const steps = rows.slice(0, max).filter((r) => key(r[cols.id]) !== '');
  if (rows.length > max) warnings.push(`only the first ${max} steps were used`);
  const nodeOf = new Map<string, string>();
  steps.forEach((r, i) => { const k = key(r[cols.id]); if (nodeOf.has(k)) warnings.push(`step id “${k}” is used twice; the first row is used`); else nodeOf.set(k, 'n' + (i + 1)); });
  const nexts = steps.map((r) => split(key(r[cols.next])));
  const incoming = new Set<string>();
  nexts.forEach((ns) => ns.forEach((n) => incoming.add(n)));
  const lines: string[] = [`flowchart ${dir}`];
  const nodeLine = (r: (string | number | null)[], i: number) => {
    const k = key(r[cols.id]);
    let br: [string, string] | undefined;
    const word = cols.shape !== undefined ? key(r[cols.shape]) : '';
    if (word) br = SHAPE_WORDS.find(([re]) => re.test(word))?.[1];
    if (!br) br = nexts[i].length === 0 ? ['([', '])'] : !incoming.has(k) ? ['([', '])'] : nexts[i].length >= 2 ? ['{', '}'] : ['[', ']'];
    return `${nodeOf.get(k)}${br[0]}"${safe(key(r[cols.label]) || k) || k}"${br[1]}`;
  };
  const lanes = new Map<string, number[]>();
  steps.forEach((r, i) => {
    if (cols.lane === undefined) return;
    const l = key(r[cols.lane]);
    if (!lanes.has(l)) lanes.set(l, []);
    lanes.get(l)!.push(i);
  });
  if (cols.lane !== undefined && lanes.size > 0) {
    let li = 0;
    for (const [title, idx] of lanes) {
      li++;
      lines.push(`subgraph lane${li} ["${safe(title) || ' '}"]`);
      idx.forEach((i) => lines.push('  ' + nodeLine(steps[i], i)));
      lines.push('end');
    }
    for (let k = 1; k <= lanes.size; k++) lines.push(`%% lane lane${k}`);
  } else steps.forEach((r, i) => lines.push(nodeLine(r, i)));
  steps.forEach((r, i) => {
    const me = nodeOf.get(key(r[cols.id]))!;
    const lab = cols.link !== undefined ? split(key(r[cols.link])) : [];
    nexts[i].forEach((n, j) => {
      const to = nodeOf.get(n);
      if (!to) { warnings.push(`step “${key(r[cols.id])}” points to “${n}”, which is not in the table`); return; }
      const l = lab.length === nexts[i].length ? lab[j] : lab.length === 1 ? lab[0] : '';
      lines.push(l ? `${me} -->|${safe(l)}| ${to}` : `${me} --> ${to}`);
    });
  });
  return { code: lines.join('\n'), warnings };
}

export const DIAGRAM_TEMPLATES: { id: string; en: string; fa: string; code: string }[] = [
  { id: 'process', en: 'Process with a decision', fa: 'فرایند با تصمیم', code: SAMPLE_DIAGRAM },
  {
    id: 'steps', en: 'Steps left to right', fa: 'مراحل چپ به راست',
    code: `flowchart LR
A([Start]):::go --> B[Collect] --> C[Review] --> D[Approve] --> E([Done]):::go
classDef go fill:#16a34a,stroke:#166534,color:#fff`,
  },
  {
    id: 'approval', en: 'Approval flow', fa: 'گردش تأیید',
    code: `flowchart TD
R([Request]) --> M{Manager OK?}
M -->|yes| F{Finance OK?}
M -->|no| X[[Rejected]]
F -->|yes| P[/Payment/]
F -->|no| X
P --> DB[(Archive)]
style X fill:#fee2e2,stroke:#dc2626,color:#7f1d1d`,
  },
  {
    id: 'lanes', en: 'Swimlanes (groups)', fa: 'خط شنا (گروه‌بندی)',
    code: `flowchart LR
subgraph cust ["Customer"]
  A([Order]) --> B[Pay]
end
subgraph shop ["Shop"]
  C{In stock?} -->|yes| D[Pack]
  C -->|no| E[[Back-order]]:::warning
  D --> F[/Ship/]
end
subgraph fin ["Finance"]
  G[(Ledger)]
end
A --> C
B --> G
F --> H((Delivered)):::success
E -.-> D`,
  },
  {
    id: 'links', en: 'Link kinds & colours', fa: 'انواع خط و رنگ',
    code: `flowchart LR
A[Source]:::info <--> B[Both ways]
B --o C[Circle end]
C --x D[Cross end]:::danger
D -. optional .-> E[Dotted]:::muted
E == main path ==> F[Thick]:::success
click F "https://example.com"
linkStyle 4 stroke:#16a34a,stroke-width:4px`,
  },
  {
    id: 'org', en: 'Org chart', fa: 'چارت سازمانی',
    code: `flowchart TD
CEO[Managing director] --> CTO[Technology] & CFO[Finance] & COO[Operations]
CTO --> DEV[Developers] & QA[Quality]
CFO --> ACC[Accounting]
COO --> LOG[Logistics] & SUP[Support]`,
  },
];

// ------------------------------------------------------------------ export

/** Standalone SVG file text with concrete colours (for saving / inserting elsewhere). */
export function diagramSvgFile(code: string, c: DiagramColors, tables?: Table[]): string {
  const o = diagramSvg(code, c, 'Vazirmatn, Tahoma, Arial, sans-serif', tables);
  if (!o.svg) return '';
  const bg = `<rect width="100%" height="100%" fill="${c.bg}"/>`;
  return o.svg.replace(/(<svg[^>]*>)/, `$1${bg}`).replace('width="100%" height="100%"', `width="${Math.ceil(o.w)}" height="${Math.ceil(o.h)}"`);
}

/** Colours for a chart that leaves the app (report, SVG/PNG file): light, print-friendly. */
export const DIAGRAM_PRINT_COLORS: DiagramColors = { node: '#f1f5f9', stroke: '#334155', text: '#0f172a', line: '#475569', accent: '#4f46e5', bg: '#ffffff' };

// ----------------------------------------------------------- serialise

const OPEN: Record<BaseShape, [string, string]> = { rect: ['[', ']'], round: ['(', ')'], diamond: ['{', '}'], circle: ['((', '))'], dcircle: ['(((', ')))'], pill: ['([', '])'], hex: ['{{', '}}'], para: ['[/', '/]'], trap: ['[/', '\\]'], itrap: ['[\\', '/]'], flag: ['>', ']'], db: ['[(', ')]'], sub: ['[[', ']]'] };
const START_CH: Record<EdgeEnd, string> = { arrow: '<', circle: 'o', cross: 'x' };
const END_CH: Record<EdgeEnd, string> = { arrow: '>', circle: 'o', cross: 'x' };

/** The link operator text of an edge (-->, <-.->, ==o, ~~~ …). */
export function linkText(e: DEdge): string {
  if (e.invisible) return '~~~';
  const end: EdgeEnd | undefined = e.end ?? (e.arrow ? 'arrow' : undefined);
  const st = e.start ? START_CH[e.start] : '';
  if (e.style === 'dash') return `${st}-.-${end ? END_CH[end] : ''}`;
  if (e.style === 'thick') return `${st}==${end ? END_CH[end] : '='}`;
  return `${st}--${end ? END_CH[end] : '-'}`;
}

/** Code for a diagram model, including manual positions (`%% pos id x,y`) so a layout made in the designer survives. */
export function serializeDiagram(d: Diagram, pins?: Map<string, [number, number]>): string {
  const lines: string[] = [`flowchart ${d.dir}`];
  if (d.avoid) lines.push('%% avoid');
  if (d.jumps) lines.push('%% jumps');
  if (d.curve && d.curve !== 'smooth') lines.push(`curve ${d.curve}`);
  const safe = (t: string) => t.replace(/"/g, "'").replace(/\r?\n/g, '\\n');
  const decl = (n: DNode, ind = '') => {
    const [o, c] = OPEN[(EXT_SHAPES as string[]).includes(n.shape) ? 'rect' : (n.shape as BaseShape)];
    lines.push(`${ind}${n.id}${o}"${safe(n.label)}"${c}`);
  };
  const groups = d.groups ?? [];
  const inGroup = new Set(groups.flatMap((g) => g.nodes));
  for (const n of d.nodes) if (!inGroup.has(n.id)) decl(n);
  const emit = (g: DGroup, ind: string) => {
    lines.push(`${ind}subgraph ${g.id} ["${safe(g.title)}"]`);
    for (const id of g.nodes) { const n = d.nodes.find((q) => q.id === id); if (n) decl(n, ind + '  '); }
    for (const k of groups.filter((o) => o.parent === g.id)) emit(k, ind + '  ');
    lines.push(`${ind}end`);
  };
  for (const g of groups.filter((o) => !o.parent || !groups.some((q) => q.id === o.parent))) emit(g, '');
  d.edges.forEach((e) => lines.push(`${e.from} ${linkText(e)}${e.label ? `|${e.label.replace(/\|/g, '/')}|` : ''} ${e.to}`));
  d.edges.forEach((e, i) => {
    if (!e.color && !e.width) return;
    lines.push(`linkStyle ${i} ${[e.color && `stroke:${e.color}`, e.width && `stroke-width:${e.width}px`].filter(Boolean).join(',')}`);
  });
  for (const n of d.nodes) {
    const st = n.style;
    if (!st || (!st.fill && !st.stroke && !st.color && !st.width && !st.dash)) continue;
    lines.push(`style ${n.id} ${[st.fill && `fill:${st.fill}`, st.stroke && `stroke:${st.stroke}`, st.color && `color:${st.color}`, st.width && `stroke-width:${st.width}px`, st.dash && 'stroke-dasharray:6 4'].filter(Boolean).join(',')}`);
  }
  d.edges.forEach((e, i) => {
    if (!e.fp && !e.tp && !e.via?.length) return;
    lines.push(`%% edge ${i}${e.fp ? ' fp=' + e.fp : ''}${e.tp ? ' tp=' + e.tp : ''}${e.via?.length ? ' via=' + e.via.map((q) => `${Math.round(q[0])},${Math.round(q[1])}`).join('_') : ''}`);
  });
  for (const g of groups) if (g.lane) lines.push(`%% lane ${g.id}`);
  for (const n of d.nodes) if ((EXT_SHAPES as string[]).includes(n.shape)) lines.push(`%% shape ${n.id} ${n.shape}`);
  for (const n of d.nodes) if (n.data) lines.push(dataToText(n.id, n.data));
  for (const n of d.nodes) if (n.chart) lines.push(chartToText(n.id, n.chart));
  for (const n of d.nodes) if (n.icon) { if (n.icon.glyph) lines.push(`%% icon ${n.id} ${n.icon.glyph.replace(/[;\r\n]/g, '')}`); if (n.icon.img) lines.push(`%% image ${n.id} ${n.icon.img.mime} ${n.icon.img.b64}`); }
  for (const n of d.nodes) if (n.href) lines.push(`click ${n.id} "${n.href.replace(/"/g, '%22')}"`);
  for (const n of d.nodes) {
    const q = pins?.get(n.id) ?? (n.x !== undefined && n.y !== undefined ? ([n.x, n.y] as [number, number]) : undefined);
    if (q) lines.push(`%% pos ${n.id} ${Math.round(q[0])},${Math.round(q[1])}`);
    if (n.w && n.h) lines.push(`%% size ${n.id} ${Math.round(n.w)}x${Math.round(n.h)}`);
  }
  return lines.join('\n');
}
