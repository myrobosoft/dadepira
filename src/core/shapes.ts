// Vector shapes shared by Slides, Sheets, Reports and Apps: one description, drawn as SVG path data.

export type ShapeType =
  | 'rect' | 'round' | 'ellipse' | 'triangle' | 'rtriangle' | 'diamond' | 'parallelogram' | 'trapezoid'
  | 'pentagon' | 'hexagon' | 'octagon' | 'star' | 'star4' | 'heart' | 'plus' | 'cross' | 'cloud' | 'cylinder'
  | 'arrowR' | 'arrowL' | 'arrowU' | 'arrowD' | 'arrowLR' | 'chevron' | 'callout' | 'banner'
  | 'line' | 'arrowLine' | 'dblArrowLine';

export interface ShapeStyle {
  type: ShapeType;
  /** CSS colour or 'none' */
  fill: string;
  stroke: string;
  strokeW: number;
  opacity: number;
  dash?: 'solid' | 'dashed' | 'dotted';
  /** degrees */
  rotate?: number;
  /** soft shadow */
  shadow?: boolean;
  /** text inside the shape */
  text?: string;
  textColor?: string;
  textSize?: number;
  bold?: boolean;
  /** merged shape: the parts and how they are combined (the shape's own `type` is then ignored) */
  parts?: ShapePart[];
  op?: MergeOp;
  /** how the fill is painted (default solid) */
  fx?: FillFx;
  /** second colour of gradients, glass and glossy fills */
  fill2?: string;
  /** gradient direction in degrees (0 = left→right, 90 = top→bottom) */
  angle?: number;
  metal?: MetalKind;
  /** opacity of the fill alone (the outline and text stay opaque), 0..1 */
  fillAlpha?: number;
}

export type FillFx = 'solid' | 'linear' | 'radial' | 'metal' | 'glass' | 'mirror' | 'glossy' | 'frosted';
export type MetalKind = 'gold' | 'silver' | 'chrome' | 'copper' | 'steel';
export const FILL_FX: FillFx[] = ['solid', 'linear', 'radial', 'metal', 'glass', 'mirror', 'glossy', 'frosted'];
export const FILL_FX_NAMES: Record<FillFx, [string, string]> = {
  solid: ['Solid', 'ساده'], linear: ['Linear gradient', 'گرادیان خطی'], radial: ['Radial gradient', 'گرادیان شعاعی'], metal: ['Metallic', 'فلزی'],
  glass: ['Glass (transparent)', 'شیشه‌ای (شفاف)'], mirror: ['Mirror', 'آینه‌ای'], glossy: ['Glossy', 'براق'], frosted: ['Frosted glass', 'شیشهٔ مات'],
};
export const METALS: MetalKind[] = ['gold', 'silver', 'chrome', 'copper', 'steel'];
export const METAL_NAMES: Record<MetalKind, [string, string]> = { gold: ['Gold', 'طلایی'], silver: ['Silver', 'نقره‌ای'], chrome: ['Chrome', 'کروم'], copper: ['Copper', 'مسی'], steel: ['Steel', 'استیل'] };
const METAL_STOPS: Record<MetalKind, [number, string][]> = {
  gold: [[0, '#fff3b0'], [0.22, '#e8b923'], [0.45, '#8a6508'], [0.6, '#f7dc6f'], [0.8, '#b8860b'], [1, '#fff0a0']],
  silver: [[0, '#ffffff'], [0.25, '#c0c4cc'], [0.5, '#7b818c'], [0.7, '#e3e6eb'], [1, '#9aa0aa']],
  chrome: [[0, '#f4f9ff'], [0.3, '#8fa6c2'], [0.48, '#1e2a3a'], [0.52, '#c9d6e6'], [0.75, '#7088a8'], [1, '#eef4fb']],
  copper: [[0, '#ffd2b0'], [0.3, '#d2783a'], [0.55, '#8c3f14'], [0.75, '#e59a62'], [1, '#a4501f']],
  steel: [[0, '#eef1f4'], [0.3, '#a9b2bd'], [0.5, '#5d6772'], [0.7, '#cfd5dc'], [1, '#808a96']],
};

export type MergeOp = 'union' | 'combine' | 'intersect' | 'subtract';
/** A part of a merged shape; x/y/w/h are fractions of the merged box (0..1), rotate in degrees. */
export interface ShapePart { type: ShapeType; x: number; y: number; w: number; h: number; rotate?: number }

export interface Box { x: number; y: number; w: number; h: number }
export interface Placed { rect: Box; shape: ShapeStyle }

/** Order of the elements: 'front'/'back' move to the ends, 'forward'/'backward' one step. */
export type ArrangeOp = 'front' | 'forward' | 'backward' | 'back';
export function arrange<T extends { id: string }>(list: T[], id: string, op: ArrangeOp): T[] {
  const i = list.findIndex((x) => x.id === id);
  if (i < 0) return list;
  const out = list.slice();
  const [it] = out.splice(i, 1);
  const j = op === 'front' ? out.length : op === 'back' ? 0 : op === 'forward' ? Math.min(out.length, i + 1) : Math.max(0, i - 1);
  out.splice(j, 0, it);
  return out;
}

const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
export const canMerge = (p: Placed) => !isLine(p.shape.type) && !p.shape.parts;
/** Other shapes that overlap `base` (candidates for merging with it). */
export function mergeCandidates<T extends { id: string }>(list: (T & Placed)[], baseId: string): (T & Placed)[] {
  const base = list.find((x) => x.id === baseId);
  if (!base || !canMerge(base)) return [];
  return list.filter((x) => x.id !== baseId && canMerge(x) && overlaps(base.rect, x.rect));
}

/**
 * Merges shapes into one (Union, Combine = exclusive or, Intersect, Subtract). The first shape is the base: it keeps
 * its colours, and for Subtract the others are cut out of it.
 */
export function mergeShapes(items: Placed[], op: MergeOp): Placed | null {
  if (items.length < 2 || !items.every(canMerge)) return null;
  const x1 = Math.min(...items.map((i) => i.rect.x)), y1 = Math.min(...items.map((i) => i.rect.y));
  const x2 = Math.max(...items.map((i) => i.rect.x + i.rect.w)), y2 = Math.max(...items.map((i) => i.rect.y + i.rect.h));
  const W = x2 - x1, H = y2 - y1;
  const parts: ShapePart[] = items.map((i) => ({ type: i.shape.type, x: (i.rect.x - x1) / W, y: (i.rect.y - y1) / H, w: i.rect.w / W, h: i.rect.h / H, rotate: i.shape.rotate }));
  const base = items[0].shape;
  return { rect: { x: x1, y: y1, w: W, h: H }, shape: { ...base, type: 'rect', rotate: 0, parts, op } };
}

/** The inverse of merging: the parts become separate shapes again. */
export function breakApart(p: Placed): Placed[] {
  const st = p.shape;
  if (!st.parts) return [p];
  return st.parts.map((q) => ({ rect: { x: p.rect.x + q.x * p.rect.w, y: p.rect.y + q.y * p.rect.h, w: q.w * p.rect.w, h: q.h * p.rect.h }, shape: { ...st, type: q.type, rotate: q.rotate, parts: undefined, op: undefined } }));
}

let uidN = 0;
/** SVG of a merged shape (path + masks), drawn in a w×h box. */
export function compositeInner(st: ShapeStyle, w: number, h: number, fill: string): string {
  const parts = st.parts ?? [];
  const id = `mg${++uidN}`;
  const path = (q: ShapePart) => {
    const pw = q.w * w, ph = q.h * h, px = q.x * w, py = q.y * h;
    return `<path d="${shapePath(q.type, pw, ph)}" transform="translate(${r2(px)} ${r2(py)}) rotate(${q.rotate ?? 0} ${r2(pw / 2)} ${r2(ph / 2)})"`;
  };
  const sw = st.strokeW, stroke = `stroke="${st.stroke}" stroke-width="${sw}" stroke-linejoin="round"`;
  const op = st.op ?? 'union';
  if (op === 'union' || op === 'combine') {
    // one fill rule over all outlines: nonzero = union, evenodd = overlaps become holes
    const rule = op === 'union' ? 'nonzero' : 'evenodd';
    return parts.map((q) => `${path(q)} fill="${fill}" fill-rule="${rule}" ${stroke}/>`).join('');
  }
  if (op === 'subtract') {
    const m = `<mask id="${id}" maskUnits="userSpaceOnUse" x="-20%" y="-20%" width="140%" height="140%"><rect x="-${w}" y="-${h}" width="${w * 3}" height="${h * 3}" fill="#fff"/>${parts.slice(1).map((q) => `${path(q)} fill="#000"/>`).join('')}</mask>`;
    return `<defs>${m}</defs><g mask="url(#${id})">${path(parts[0])} fill="${fill}" ${stroke}/></g>`;
  }
  // intersect: nested clips
  const defs = parts.slice(1).map((q, i) => `<clipPath id="${id}-${i}">${path(q)}/></clipPath>`).join('');
  let inner = `${path(parts[0])} fill="${fill}" ${stroke}/>`;
  parts.slice(1).forEach((_, i) => { inner = `<g clip-path="url(#${id}-${i})">${inner}</g>`; });
  return `<defs>${defs}</defs>${inner}`;
}

export const SHAPE_GROUPS: { en: string; fa: string; types: ShapeType[] }[] = [
  { en: 'Basic', fa: 'پایه', types: ['rect', 'round', 'ellipse', 'triangle', 'rtriangle', 'diamond', 'parallelogram', 'trapezoid', 'pentagon', 'hexagon', 'octagon', 'cylinder'] },
  { en: 'Arrows', fa: 'پیکان‌ها', types: ['arrowR', 'arrowL', 'arrowU', 'arrowD', 'arrowLR', 'chevron'] },
  { en: 'Stars & symbols', fa: 'ستاره و نماد', types: ['star', 'star4', 'heart', 'plus', 'cross', 'cloud', 'callout', 'banner'] },
  { en: 'Lines', fa: 'خط‌ها', types: ['line', 'arrowLine', 'dblArrowLine'] },
];

export const SHAPE_NAMES: Record<ShapeType, [string, string]> = {
  rect: ['Rectangle', 'مستطیل'], round: ['Rounded rectangle', 'مستطیل گرد'], ellipse: ['Ellipse', 'بیضی'], triangle: ['Triangle', 'مثلث'],
  rtriangle: ['Right triangle', 'مثلث قائم'], diamond: ['Diamond', 'لوزی'], parallelogram: ['Parallelogram', 'متوازی‌الاضلاع'], trapezoid: ['Trapezoid', 'ذوزنقه'],
  pentagon: ['Pentagon', 'پنج‌ضلعی'], hexagon: ['Hexagon', 'شش‌ضلعی'], octagon: ['Octagon', 'هشت‌ضلعی'], star: ['Star', 'ستاره'], star4: ['4-point star', 'ستارهٔ چهارپر'],
  heart: ['Heart', 'قلب'], plus: ['Plus', 'به‌علاوه'], cross: ['Cross', 'ضربدر'], cloud: ['Cloud', 'ابر'], cylinder: ['Cylinder', 'استوانه'],
  arrowR: ['Arrow right', 'پیکان راست'], arrowL: ['Arrow left', 'پیکان چپ'], arrowU: ['Arrow up', 'پیکان بالا'], arrowD: ['Arrow down', 'پیکان پایین'],
  arrowLR: ['Double arrow', 'پیکان دوطرفه'], chevron: ['Chevron', 'شورون'], callout: ['Speech bubble', 'حباب گفتگو'], banner: ['Banner', 'روبان'],
  line: ['Line', 'خط'], arrowLine: ['Arrow', 'خط پیکان‌دار'], dblArrowLine: ['Double arrow line', 'خط دوپیکانه'],
};

export const LINE_TYPES: ShapeType[] = ['line', 'arrowLine', 'dblArrowLine'];
export const isLine = (t: ShapeType) => LINE_TYPES.includes(t);

export function defaultShape(type: ShapeType): ShapeStyle {
  return isLine(type)
    ? { type, fill: 'none', stroke: 'var(--accent, #2a78d6)', strokeW: 4, opacity: 1 }
    : { type, fill: 'var(--accent, #2a78d6)', stroke: 'none', strokeW: 0, opacity: 1 };
}

const poly = (pts: [number, number][]) => 'M' + pts.map((p) => `${r2(p[0])},${r2(p[1])}`).join(' L') + ' Z';
const r2 = (n: number) => Math.round(n * 100) / 100;

function regular(n: number, w: number, h: number, rot = -Math.PI / 2): [number, number][] {
  return Array.from({ length: n }, (_, i) => {
    const a = rot + (i * 2 * Math.PI) / n;
    return [w / 2 + (w / 2) * Math.cos(a), h / 2 + (h / 2) * Math.sin(a)] as [number, number];
  });
}
function starPts(n: number, w: number, h: number, inner: number): [number, number][] {
  return Array.from({ length: n * 2 }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / n;
    const k = i % 2 ? inner : 1;
    return [w / 2 + (w / 2) * k * Math.cos(a), h / 2 + (h / 2) * k * Math.sin(a)] as [number, number];
  });
}

/** SVG path data of the shape filling a w×h box. Lines are drawn left→right through the vertical middle. */
export function shapePath(type: ShapeType, w: number, h: number): string {
  const m = Math.min(w, h);
  switch (type) {
    case 'rect': return `M0,0 H${w} V${h} H0 Z`;
    case 'round': { const r = Math.min(m * 0.2, 40); return `M${r},0 H${w - r} Q${w},0 ${w},${r} V${h - r} Q${w},${h} ${w - r},${h} H${r} Q0,${h} 0,${h - r} V${r} Q0,0 ${r},0 Z`; }
    case 'ellipse': return `M0,${h / 2} A${w / 2},${h / 2} 0 1 0 ${w},${h / 2} A${w / 2},${h / 2} 0 1 0 0,${h / 2} Z`;
    case 'triangle': return poly([[w / 2, 0], [w, h], [0, h]]);
    case 'rtriangle': return poly([[0, 0], [w, h], [0, h]]);
    case 'diamond': return poly([[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]]);
    case 'parallelogram': return poly([[w * 0.2, 0], [w, 0], [w * 0.8, h], [0, h]]);
    case 'trapezoid': return poly([[w * 0.2, 0], [w * 0.8, 0], [w, h], [0, h]]);
    case 'pentagon': return poly(regular(5, w, h));
    case 'hexagon': return poly(regular(6, w, h, 0));
    case 'octagon': return poly(regular(8, w, h, Math.PI / 8));
    case 'star': return poly(starPts(5, w, h, 0.42));
    case 'star4': return poly(starPts(4, w, h, 0.32));
    case 'plus': { const a = w / 3, b = h / 3; return poly([[a, 0], [2 * a, 0], [2 * a, b], [w, b], [w, 2 * b], [2 * a, 2 * b], [2 * a, h], [a, h], [a, 2 * b], [0, 2 * b], [0, b], [a, b]]); }
    case 'cross': { const t = 0.22; const a = w * t, b = h * t; return poly([[a, 0], [w / 2, h / 2 - b], [w - a, 0], [w, b], [w / 2 + a, h / 2], [w, h - b], [w - a, h], [w / 2, h / 2 + b], [a, h], [0, h - b], [w / 2 - a, h / 2], [0, b]]); }
    case 'heart': return `M${w / 2},${h} C${-w * 0.15},${h * 0.45} ${w * 0.15},${-h * 0.15} ${w / 2},${h * 0.28} C${w * 0.85},${-h * 0.15} ${w * 1.15},${h * 0.45} ${w / 2},${h} Z`;
    case 'cloud': return `M${w * 0.25},${h * 0.85} C${-w * 0.05},${h * 0.85} ${-w * 0.02},${h * 0.45} ${w * 0.22},${h * 0.45} C${w * 0.2},${h * 0.1} ${w * 0.6},${-h * 0.02} ${w * 0.65},${h * 0.3} C${w * 0.95},${h * 0.2} ${w * 1.05},${h * 0.7} ${w * 0.8},${h * 0.72} C${w * 0.95},${h * 0.95} ${w * 0.5},${h * 1.05} ${w * 0.25},${h * 0.85} Z`;
    case 'cylinder': { const e = Math.min(h * 0.18, w * 0.25); return `M0,${e} A${w / 2},${e} 0 0 1 ${w},${e} V${h - e} A${w / 2},${e} 0 0 1 0,${h - e} Z M0,${e} A${w / 2},${e} 0 0 0 ${w},${e}`; }
    case 'arrowR': { const t = h * 0.3, hd = Math.min(w * 0.45, h * 0.9); return poly([[0, t], [w - hd, t], [w - hd, 0], [w, h / 2], [w - hd, h], [w - hd, h - t], [0, h - t]]); }
    case 'arrowL': { const t = h * 0.3, hd = Math.min(w * 0.45, h * 0.9); return poly([[w, t], [hd, t], [hd, 0], [0, h / 2], [hd, h], [hd, h - t], [w, h - t]]); }
    case 'arrowD': { const t = w * 0.3, hd = Math.min(h * 0.45, w * 0.9); return poly([[t, 0], [w - t, 0], [w - t, h - hd], [w, h - hd], [w / 2, h], [0, h - hd], [t, h - hd]]); }
    case 'arrowU': { const t = w * 0.3, hd = Math.min(h * 0.45, w * 0.9); return poly([[t, h], [w - t, h], [w - t, hd], [w, hd], [w / 2, 0], [0, hd], [t, hd]]); }
    case 'arrowLR': { const t = h * 0.3, hd = Math.min(w * 0.3, h * 0.9); return poly([[0, h / 2], [hd, 0], [hd, t], [w - hd, t], [w - hd, 0], [w, h / 2], [w - hd, h], [w - hd, h - t], [hd, h - t], [hd, h]]); }
    case 'chevron': { const k = Math.min(w * 0.35, h * 0.6); return poly([[0, 0], [w - k, 0], [w, h / 2], [w - k, h], [0, h], [k, h / 2]]); }
    case 'callout': { const b = h * 0.8, r = Math.min(m * 0.15, 30); return `M${r},0 H${w - r} Q${w},0 ${w},${r} V${b - r} Q${w},${b} ${w - r},${b} H${w * 0.4} L${w * 0.22},${h} L${w * 0.28},${b} H${r} Q0,${b} 0,${b - r} V${r} Q0,0 ${r},0 Z`; }
    case 'banner': { const n = w * 0.08; return poly([[0, h * 0.15], [w, h * 0.15], [w - n, h / 2], [w, h * 0.85], [0, h * 0.85], [n, h / 2]]); }
    case 'line': case 'arrowLine': case 'dblArrowLine': return `M0,${h / 2} H${w}`;
  }
}

/** Arrow heads of the line types as small filled triangles at the ends (size follows stroke width). */
export function lineHeads(type: ShapeType, w: number, h: number, sw: number): string[] {
  const s = Math.max(10, sw * 3.2);
  const y = h / 2;
  const right = `M${w},${y} L${w - s},${y - s / 2} L${w - s},${y + s / 2} Z`;
  const left = `M0,${y} L${s},${y - s / 2} L${s},${y + s / 2} Z`;
  return type === 'arrowLine' ? [right] : type === 'dblArrowLine' ? [right, left] : [];
}

export const dashArray = (d: ShapeStyle['dash'], sw: number): string | undefined =>
  d === 'dashed' ? `${sw * 3},${sw * 2}` : d === 'dotted' ? `${sw},${sw * 1.6}` : undefined;

/** Self-contained SVG markup (for exports and HTML printing). */
export function shapeSvgMarkup(raw: ShapeStyle, w: number, h: number): string {
  const st = safeShape(raw);
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));
  const line = isLine(st.type);
  const sw = line ? Math.max(1, st.strokeW) : st.strokeW;
  const heads = lineHeads(st.type, w, h, sw).map((p) => `<path d="${p}" fill="${esc(st.stroke)}"/>`).join('');
  const txt = st.text
    ? `<text x="${w / 2}" y="${h / 2}" text-anchor="middle" dominant-baseline="central" font-size="${st.textSize ?? 24}" font-weight="${st.bold ? 700 : 400}" fill="${esc(st.textColor ?? '#fff')}">${esc(st.text)}</text>`
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" overflow="visible"><g opacity="${st.opacity}" transform="rotate(${st.rotate ?? 0} ${w / 2} ${h / 2})">${shapeBody(st, w, h, esc)}${heads}${txt}</g></svg>`;
}

export type AlignOp = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom' | 'hdist' | 'vdist';
/** New rectangles for the items after aligning (relative to their joint bounds) or distributing them evenly. */
export function alignBoxes<T extends { id: string; rect: Box }>(items: T[], op: AlignOp): Record<string, Box> {
  const out: Record<string, Box> = {};
  if (items.length < 2) return out;
  const x1 = Math.min(...items.map((i) => i.rect.x)), y1 = Math.min(...items.map((i) => i.rect.y));
  const x2 = Math.max(...items.map((i) => i.rect.x + i.rect.w)), y2 = Math.max(...items.map((i) => i.rect.y + i.rect.h));
  if (op === 'hdist' || op === 'vdist') {
    const h = op === 'hdist';
    const sorted = [...items].sort((a, b) => (h ? a.rect.x - b.rect.x : a.rect.y - b.rect.y));
    const total = sorted.reduce((s, i) => s + (h ? i.rect.w : i.rect.h), 0);
    const gap = ((h ? x2 - x1 : y2 - y1) - total) / (sorted.length - 1);
    let pos = h ? x1 : y1;
    for (const i of sorted) {
      out[i.id] = h ? { ...i.rect, x: Math.round(pos) } : { ...i.rect, y: Math.round(pos) };
      pos += (h ? i.rect.w : i.rect.h) + gap;
    }
    return out;
  }
  for (const i of items) {
    const r = i.rect;
    out[i.id] =
      op === 'left' ? { ...r, x: x1 } : op === 'right' ? { ...r, x: x2 - r.w } : op === 'center' ? { ...r, x: Math.round((x1 + x2) / 2 - r.w / 2) }
      : op === 'top' ? { ...r, y: y1 } : op === 'bottom' ? { ...r, y: y2 - r.h } : { ...r, y: Math.round((y1 + y2) / 2 - r.h / 2) };
  }
  return out;
}


let fillN = 0;
const lg = (id: string, ang: number, stops: [number, string, number?][]) => {
  const a = (ang * Math.PI) / 180;
  const x = Math.cos(a) / 2, y = Math.sin(a) / 2;
  return `<linearGradient id="${id}" x1="${0.5 - x}" y1="${0.5 - y}" x2="${0.5 + x}" y2="${0.5 + y}">${stops.map(([o, c, op]) => `<stop offset="${o}" stop-color="${c}"${op !== undefined ? ` stop-opacity="${op}"` : ''}/>`).join('')}</linearGradient>`;
};

/** Paint server (defs), the fill reference and extra layers drawn over the shape (clipped to it). */
export function fillSpec(st: ShapeStyle): { defs: string; fill: string; over: string[] } {
  const fx = st.fx ?? 'solid';
  const id = `sf${++fillN}`;
  const c1 = st.fill === 'none' ? '#2a78d6' : st.fill, c2 = st.fill2 ?? '#ffffff';
  const ang = st.angle ?? 90;
  switch (fx) {
    case 'linear': return { defs: lg(id, ang, [[0, c1], [1, c2]]), fill: `url(#${id})`, over: [] };
    case 'radial': return { defs: `<radialGradient id="${id}" cx="0.5" cy="0.5" r="0.7" fx="0.35" fy="0.3"><stop offset="0" stop-color="${c2}"/><stop offset="1" stop-color="${c1}"/></radialGradient>`, fill: `url(#${id})`, over: [] };
    case 'metal': return { defs: lg(id, st.angle ?? 135, METAL_STOPS[st.metal ?? 'gold']), fill: `url(#${id})`, over: [] };
    case 'glossy':
      return { defs: lg(id, 90, [[0, c1], [1, c2 === '#ffffff' ? shade(c1, -0.35) : c2]]) + `<linearGradient id="${id}o" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset=".5" stop-color="#fff" stop-opacity=".12"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></linearGradient>`, fill: `url(#${id})`, over: [`<rect x="0" y="0" width="%W%" height="%H%" fill="url(#${id}o)"/>`] };
    case 'glass':
      return { defs: lg(id, 90, [[0, c1, 0.55], [1, c1, 0.18]]) + `<linearGradient id="${id}o" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".7"/><stop offset=".45" stop-color="#fff" stop-opacity=".18"/><stop offset=".46" stop-color="#fff" stop-opacity="0"/></linearGradient>`, fill: `url(#${id})`, over: [`<rect x="0" y="0" width="%W%" height="%H%" fill="url(#${id}o)"/>`] };
    case 'frosted':
      return { defs: lg(id, 135, [[0, '#ffffff', 0.55], [1, c1, 0.35]]), fill: `url(#${id})`, over: [] };
    case 'mirror':
      return { defs: lg(id, 135, [[0, '#dfe9f3'], [0.4, '#8ea3b8'], [0.5, '#46586b'], [0.6, '#b9c9d9'], [1, '#f1f6fb']]) + `<linearGradient id="${id}o" x1="0" y1="0" x2="1" y2="1"><stop offset="0.12" stop-color="#fff" stop-opacity="0"/><stop offset="0.2" stop-color="#fff" stop-opacity=".85"/><stop offset="0.3" stop-color="#fff" stop-opacity="0"/><stop offset="0.42" stop-color="#fff" stop-opacity=".45"/><stop offset="0.5" stop-color="#fff" stop-opacity="0"/></linearGradient>`, fill: `url(#${id})`, over: [`<rect x="0" y="0" width="%W%" height="%H%" fill="url(#${id}o)"/>`] };
    default: return { defs: '', fill: st.fill, over: [] };
  }
}

/** Lightens (+) or darkens (−) a #rrggbb colour; other colour forms are returned unchanged. */
export function shade(c: string, k: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(c);
  if (!m) return c;
  const n = parseInt(m[1], 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k)));
  return '#' + [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => f(v).toString(16).padStart(2, '0')).join('');
}

const COLOR = /^(#[0-9a-f]{3,8}|[a-z]{3,30}|(rgb|hsl)a?\([\d\s.,%/+-]+\)|var\(--[\w-]+(\s*,\s*(#[0-9a-f]{3,8}|[a-z]{3,30}))?\))$/i;
const color = (c: unknown, d: string): string => (typeof c === 'string' && COLOR.test(c.trim()) ? c : d);
const num = (v: unknown, d: number): number => (v !== null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d);
const opt = (v: unknown): number | undefined => (v === undefined ? undefined : num(v, 0));
const oneOf = <T,>(v: unknown, list: readonly T[], d: T): T => (list.includes(v as T) ? (v as T) : d);
const typeOf = (v: unknown): ShapeType => (Object.prototype.hasOwnProperty.call(SHAPE_NAMES, String(v)) ? (v as ShapeType) : 'rect');

/** A shape style read from a file, reduced to values that are safe to write into SVG markup. */
export function safeShape(st: ShapeStyle): ShapeStyle {
  return {
    ...st,
    type: typeOf(st.type),
    fill: color(st.fill, 'none'),
    stroke: color(st.stroke, 'none'),
    fill2: st.fill2 === undefined ? undefined : color(st.fill2, '#ffffff'),
    textColor: st.textColor === undefined ? undefined : color(st.textColor, '#fff'),
    strokeW: num(st.strokeW, 0),
    opacity: num(st.opacity, 1),
    rotate: opt(st.rotate),
    angle: opt(st.angle),
    textSize: opt(st.textSize),
    fillAlpha: st.fillAlpha === undefined ? undefined : num(st.fillAlpha, 1),
    dash: st.dash === undefined ? undefined : oneOf(st.dash, ['solid', 'dashed', 'dotted'] as const, 'solid'),
    fx: st.fx === undefined ? undefined : oneOf(st.fx, FILL_FX, 'solid'),
    metal: st.metal === undefined ? undefined : oneOf(st.metal, METALS, 'gold'),
    op: st.op === undefined ? undefined : oneOf(st.op, ['union', 'combine', 'intersect', 'subtract'] as const, 'union'),
    parts: Array.isArray(st.parts) ? st.parts.map((q) => ({ type: typeOf(q?.type), x: num(q?.x, 0), y: num(q?.y, 0), w: num(q?.w, 1), h: num(q?.h, 1), rotate: num(q?.rotate, 0) })) : undefined,
  };
}

/** Complete body of a shape (fill effects, merge, outline) as SVG markup in a w×h box. */
export function shapeBody(raw: ShapeStyle, w: number, h: number, esc: (s: string) => string = (x) => x): string {
  const st = safeShape(raw); // the result is inserted as markup: nothing from a file goes in unchecked
  const line = isLine(st.type);
  const sw = line ? Math.max(1, st.strokeW) : st.strokeW;
  const da = dashArray(st.dash, sw);
  const sp = line ? { defs: '', fill: 'none', over: [] as string[] } : fillSpec(st);
  const fa = st.fillAlpha !== undefined && st.fillAlpha < 1 ? ` fill-opacity="${st.fillAlpha}"` : '';
  if (st.parts) return `<defs>${sp.defs}</defs>` + compositeInner(st, w, h, esc(sp.fill)).replace(/ fill="/g, `${fa} fill="`);
  const d = shapePath(st.type, w, h);
  const id = `sc${++fillN}`;
  const clip = sp.over.length ? `<clipPath id="${id}"><path d="${d}"/></clipPath>` : '';
  const over = sp.over.map((o) => `<g clip-path="url(#${id})">${o.replace('%W%', String(w)).replace('%H%', String(h))}</g>`).join('');
  return `<defs>${sp.defs}${clip}</defs><path d="${d}" fill="${esc(sp.fill)}"${fa} stroke="${esc(st.stroke)}" stroke-width="${sw}"${da ? ` stroke-dasharray="${da}"` : ''} stroke-linejoin="round" stroke-linecap="round"/>${over}`;
}
