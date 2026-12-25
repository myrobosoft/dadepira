// Opens a PowerPoint file (.pptx) as slides of this app: text, bullets, pictures, tables, shapes, lines,
// speaker notes and plain slide backgrounds. Pure code (no DOM). What cannot be brought over is counted in
// `skipped` so the person is told instead of losing it silently.
import { unzip } from './xlsx';
import { contrastRatio } from './deckThemes';
import { defaultShape } from './shapes';
import type { ShapeType } from './shapes';
import { uid } from './ids';
import { SLIDE_H, SLIDE_W } from './types';
import type { Slide, SlideEl, SlideRect, SlideText, TransKind } from './types';

export type Skipped = Partial<Record<'chart' | 'smartart' | 'picture' | 'media' | 'background' | 'other', number>>;

// ------------------------------------------------------------------ a small XML reader

export interface XNode { name: string; attrs: Record<string, string>; kids: XNode[]; text: string }

const decode = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|lt|gt|amp|quot|apos);/gi, (all, m: string) => {
    if (m[0] === '#') {
      const n = m[1] === 'x' || m[1] === 'X' ? parseInt(m.slice(2), 16) : parseInt(m.slice(1), 10);
      return n <= 0x10ffff ? String.fromCodePoint(n) : all;
    }
    return { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }[m.toLowerCase() as 'lt'];
  });

/** Element names and attribute names without their namespace prefix, except `r:` attributes (relationship ids). */
export function parseXml(xml: string): XNode {
  const root: XNode = { name: '', attrs: {}, kids: [], text: '' };
  const stack = [root];
  const re = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<[?!][^>]*>|<\/[^>]*>|<([^\s/>]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const top = stack[stack.length - 1];
    if (m[2]) {
      const node: XNode = { name: m[2].replace(/^[^:]*:/, ''), attrs: {}, kids: [], text: '' };
      for (const a of m[3].matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) node.attrs[a[1].startsWith('r:') ? a[1] : a[1].replace(/^[^:]*:/, '')] = decode(a[2] ?? a[3] ?? '');
      top.kids.push(node);
      if (!m[4]) stack.push(node);
    } else if (m[5] !== undefined) top.text += decode(m[5]);
    else if (m[1] !== undefined) top.text += m[1];
    else if (m[0].startsWith('</') && stack.length > 1) stack.pop();
  }
  return root.kids[0] ?? root;
}

const kid = (n: XNode | undefined, ...path: string[]): XNode | undefined => path.reduce<XNode | undefined>((x, name) => x?.kids.find((k) => k.name === name), n);
const all = (n: XNode | undefined, name: string): XNode[] => n?.kids.filter((k) => k.name === name) ?? [];
const find = (n: XNode | undefined, name: string): XNode | undefined => {
  if (!n) return undefined;
  if (n.name === name) return n;
  for (const k of n.kids) { const f = find(k, name); if (f) return f; }
  return undefined;
};

// ------------------------------------------------------------------ package

interface Rel { type: string; target: string; external: boolean }
interface Part { path: string; xml: XNode; rels: Map<string, Rel> }

const join = (from: string, target: string): string => {
  const parts = target.startsWith('/') ? [] : from.split('/').slice(0, -1);
  for (const p of target.split('/')) { if (p === '..') parts.pop(); else if (p && p !== '.') parts.push(p); }
  return parts.join('/');
};

function reader(files: Map<string, Uint8Array>) {
  const cache = new Map<string, Part | undefined>();
  const text = new TextDecoder();
  return (path: string | undefined): Part | undefined => {
    if (!path) return undefined;
    if (cache.has(path)) return cache.get(path);
    const data = files.get(path);
    let part: Part | undefined;
    if (data) {
      const rels = new Map<string, Rel>();
      const r = files.get(path.replace(/([^/]+)$/, '_rels/$1.rels'));
      if (r) for (const x of parseXml(text.decode(r)).kids) rels.set(x.attrs.Id, { type: x.attrs.Type?.split('/').pop() ?? '', target: x.attrs.TargetMode === 'External' ? x.attrs.Target : join(path, x.attrs.Target), external: x.attrs.TargetMode === 'External' });
      part = { path, xml: parseXml(text.decode(data)), rels };
    }
    cache.set(path, part);
    return part;
  };
}
const related = (p: Part | undefined, type: string): string | undefined => [...(p?.rels.values() ?? [])].find((r) => r.type === type)?.target;

// ------------------------------------------------------------------ colours

const CLR_MAP: Record<string, string> = { bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2' };

/** PowerPoint's "lighter / darker" variants of a colour: lightness × lumMod + lumOff. */
function shade(hex: string, mod: number, off: number): string {
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  const h = !d ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  const L = Math.min(1, Math.max(0, l * mod + off)), c = (1 - Math.abs(2 * L - 1)) * s, x = c * (1 - Math.abs((h % 2) - 1));
  const rgb = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][Math.floor(h) % 6];
  return rgb.map((v) => Math.round((v + L - c / 2) * 255).toString(16).padStart(2, '0')).join('');
}

function colourOf(fill: XNode | undefined, scheme: Map<string, string>, map: Record<string, string> = CLR_MAP): string | undefined {
  const c = fill?.kids.find((k) => k.name === 'srgbClr' || k.name === 'schemeClr' || k.name === 'sysClr');
  if (!c) return undefined;
  const hex = c.name === 'srgbClr' ? c.attrs.val : c.name === 'sysClr' ? c.attrs.lastClr : scheme.get(map[c.attrs.val] ?? c.attrs.val);
  if (!hex || !/^[0-9a-f]{6}$/i.test(hex)) return undefined;
  const lum = (name: string, def: number) => Number(kid(c, name)?.attrs.val ?? def) / 100000;
  const mod = lum('lumMod', 100000), off = lum('lumOff', 0);
  return `#${(mod === 1 && off === 0 ? hex : shade(hex, mod, off)).toLowerCase()}`;
}

// ------------------------------------------------------------------ geometry

interface Box { x: number; y: number; w: number; h: number; rot: number; flipH: boolean; flipV: boolean }
type Map2 = (b: Box) => Box;

function boxOf(xfrm: XNode | undefined): Box | undefined {
  const off = kid(xfrm, 'off'), ext = kid(xfrm, 'ext');
  if (!off || !ext) return undefined;
  return { x: Number(off.attrs.x) || 0, y: Number(off.attrs.y) || 0, w: Number(ext.attrs.cx) || 0, h: Number(ext.attrs.cy) || 0, rot: (Number(xfrm!.attrs.rot) || 0) / 60000, flipH: xfrm!.attrs.flipH === '1', flipV: xfrm!.attrs.flipV === '1' };
}

/** A group draws its children in its own coordinates (chOff/chExt), scaled into the group's box. */
function groupMap(grp: XNode, outer: Map2): Map2 {
  const x = kid(grp, 'grpSpPr', 'xfrm');
  const g = boxOf(x), off = kid(x, 'chOff'), ext = kid(x, 'chExt');
  if (!g || !off || !ext) return outer;
  const sx = g.w / (Number(ext.attrs.cx) || g.w || 1), sy = g.h / (Number(ext.attrs.cy) || g.h || 1);
  return (b) => outer({ ...b, x: g.x + (b.x - (Number(off.attrs.x) || 0)) * sx, y: g.y + (b.y - (Number(off.attrs.y) || 0)) * sy, w: b.w * sx, h: b.h * sy });
}

// ------------------------------------------------------------------ placeholders

type PhKind = 'title' | 'subtitle' | 'body' | 'other';
const phKind = (type: string | undefined, isPh: boolean): PhKind =>
  !isPh ? 'other' : type === 'title' || type === 'ctrTitle' ? 'title' : type === 'subTitle' ? 'subtitle' : !type || type === 'body' || type === 'obj' ? 'body' : 'other';

const phOf = (sp: XNode): XNode | undefined => kid(sp, 'nvSpPr', 'nvPr', 'ph') ?? kid(sp, 'nvPicPr', 'nvPr', 'ph') ?? kid(sp, 'nvGraphicFramePr', 'nvPr', 'ph');

/** The matching placeholder shape on a layout or master: same idx, else same kind of placeholder. */
function samePh(part: Part | undefined, ph: XNode): XNode | undefined {
  const shapes = all(kid(part?.xml, 'cSld', 'spTree'), 'sp').filter((s) => phOf(s));
  const kindOf = (p: XNode) => phKind(p.attrs.type, true);
  return (ph.attrs.idx !== undefined ? shapes.find((s) => phOf(s)!.attrs.idx === ph.attrs.idx) : undefined) ?? shapes.find((s) => kindOf(phOf(s)!) === kindOf(ph));
}

// ------------------------------------------------------------------ text

const paragraphText = (p: XNode): string => p.kids.map((r) => (r.name === 'r' || r.name === 'fld' ? kid(r, 't')?.text ?? '' : r.name === 'br' ? '\n' : '')).join('');

interface TextLook { size: number; bold: boolean; italic: boolean; align: SlideText['align']; list?: SlideText['list']; fill?: XNode }

/** `chain` = the shape on the slide, then its layout and master placeholders, then the master's text style. */
function lookOf(paras: XNode[], chain: (XNode | undefined)[], kind: PhKind, unit: number): TextLook {
  const first = paras.find((p) => paragraphText(p).trim()) ?? paras[0];
  const run = first?.kids.find((k) => k.name === 'r' || k.name === 'fld');
  const inherited = chain.flatMap((s) => [kid(s, 'txBody', 'lstStyle', 'lvl1pPr') ?? kid(s, 'lvl1pPr')]).filter((x): x is XNode => !!x);
  const pprs = [kid(first, 'pPr'), ...inherited].filter((x): x is XNode => !!x);
  const rprs = [kid(run, 'rPr'), kid(first, 'pPr', 'defRPr'), ...inherited.map((x) => kid(x, 'defRPr'))].filter((x): x is XNode => !!x);
  const attr = (nodes: XNode[], name: string) => nodes.find((n) => n.attrs[name] !== undefined)?.attrs[name];
  const scale = Number(find(kid(chain[0], 'txBody', 'bodyPr'), 'normAutofit')?.attrs.fontScale ?? 100000) / 100000;
  const pt = (Number(attr(rprs, 'sz')) || (kind === 'title' ? 4400 : kind === 'body' || kind === 'subtitle' ? 2800 : 1800)) / 100;
  const rtl = attr(pprs, 'rtl') === '1';
  const algn = attr(pprs, 'algn') ?? (rtl ? 'r' : 'l');
  const align = algn === 'ctr' ? 'center' : (algn === 'r') === rtl ? 'start' : 'end';
  const bu = pprs.map((p) => p.kids.find((k) => k.name === 'buNone' || k.name === 'buChar' || k.name === 'buAutoNum')).find(Boolean);
  const list = bu?.name === 'buAutoNum' ? 'number' : bu?.name === 'buChar' && paras.filter((p) => paragraphText(p).trim()).length > 0 ? 'bullet' : undefined;
  const flag = (name: string) => { const v = attr(rprs, name); return v === '1' || v === 'true'; };
  return { size: Math.max(8, Math.round(pt * 12700 * unit * scale)), bold: flag('b'), italic: flag('i'), align, fill: rprs.map((r) => kid(r, 'solidFill')).find(Boolean), ...(list && kind !== 'title' ? { list } : {}) };
}

// ------------------------------------------------------------------ shapes

const SHAPES: Record<string, ShapeType> = {
  rect: 'rect', roundRect: 'round', ellipse: 'ellipse', triangle: 'triangle', rtTriangle: 'rtriangle', diamond: 'diamond', parallelogram: 'parallelogram', trapezoid: 'trapezoid',
  pentagon: 'pentagon', hexagon: 'hexagon', octagon: 'octagon', star5: 'star', star4: 'star4', heart: 'heart', mathPlus: 'plus', plus: 'cross', cloud: 'cloud', can: 'cylinder',
  rightArrow: 'arrowR', leftArrow: 'arrowL', upArrow: 'arrowU', downArrow: 'arrowD', leftRightArrow: 'arrowLR', chevron: 'chevron', wedgeRoundRectCallout: 'callout', ribbon2: 'banner',
};

const MIME: [string, number[]][] = [['image/png', [0x89, 0x50, 0x4e, 0x47]], ['image/jpeg', [0xff, 0xd8, 0xff]], ['image/gif', [0x47, 0x49, 0x46, 0x38]]];
function dataUrl(data: Uint8Array | undefined): string | undefined {
  const mime = data && MIME.find(([, sig]) => sig.every((b, i) => data[i] === b))?.[0];
  if (!mime) return undefined;
  let bin = '';
  for (let i = 0; i < data.length; i += 0x8000) bin += String.fromCharCode(...data.subarray(i, i + 0x8000));
  return `data:${mime};base64,${btoa(bin)}`;
}

const TRANSITIONS: Record<string, TransKind> = { fade: 'fade', push: 'slideL', zoom: 'zoom', cover: 'cover', wipe: 'slideL' };

// ------------------------------------------------------------------ import

/**
 * Ordinary black text on a light slide goes back to following the theme. A colour that would vanish into the slide
 * (white text made for a dark picture we could not bring over) is dropped too, unless something lies under the text.
 */
function keepColours(els: SlideEl[], bg: string, normal: string[]) {
  const light = contrastRatio(bg, '#000000') > contrastRatio(bg, '#ffffff');
  els.forEach((el, i) => {
    if (el.kind !== 'text' || !el.colorHex) return;
    const r = el.rect;
    const covered = els.slice(0, i).some((u) => (u.kind === 'image' || (u.kind === 'shape' && u.shape.fill !== 'none')) && u.rect.x < r.x + r.w && r.x < u.rect.x + u.rect.w && u.rect.y < r.y + r.h && r.y < u.rect.y + u.rect.h);
    if ((light && normal.includes(el.colorHex)) || (!covered && contrastRatio(el.colorHex, bg) < 1.5 && contrastRatio('#171a1f', bg) > 4.5)) delete el.colorHex;
  });
}

export interface PptxImport { slides: Slide[]; skipped: Skipped }

export async function importPptx(buf: ArrayBuffer): Promise<PptxImport> {
  let files: Map<string, Uint8Array>;
  try { files = await unzip(buf); } catch { throw new Error('not a .pptx file'); }
  const read = reader(files);
  const deck = read('ppt/presentation.xml');
  if (!deck) throw new Error('not a .pptx file');
  const sz = kid(deck.xml, 'sldSz');
  const cx = Number(sz?.attrs.cx) || 12192000, cy = Number(sz?.attrs.cy) || 6858000;
  // keep the proportions: a 4:3 deck is centred on the wide slide
  const unit = Math.min(SLIDE_W / cx, SLIDE_H / cy);
  const dx = (SLIDE_W - cx * unit) / 2, dy = (SLIDE_H - cy * unit) / 2;
  const skipped: Skipped = {};
  const skip = (k: keyof Skipped) => { skipped[k] = (skipped[k] ?? 0) + 1; };
  const rectOf = (b: Box): SlideRect => ({ x: Math.round(b.x * unit + dx), y: Math.round(b.y * unit + dy), w: Math.max(1, Math.round(b.w * unit)), h: Math.max(1, Math.round(b.h * unit)) });

  const slides: Slide[] = [];
  for (const id of all(kid(deck.xml, 'sldIdLst'), 'sldId')) {
    const part = read(deck.rels.get(id.attrs['r:id'])?.target);
    if (!part) continue;
    const layout = read(related(part, 'slideLayout'));
    const master = read(related(layout, 'slideMaster'));
    const scheme = new Map<string, string>();
    for (const c of find(read(related(master, 'theme'))?.xml, 'clrScheme')?.kids ?? []) {
      const v = kid(c, 'srgbClr')?.attrs.val ?? kid(c, 'sysClr')?.attrs.lastClr;
      if (v) scheme.set(c.name, v);
    }
    const els: SlideEl[] = [];
    // bg1 / tx1 … mean what the master (or an override on the layout or slide) says: dark templates swap them
    const map = { ...CLR_MAP, ...kid(master?.xml, 'clrMap')?.attrs, ...kid(layout?.xml, 'clrMapOvr', 'overrideClrMapping')?.attrs, ...kid(part.xml, 'clrMapOvr', 'overrideClrMapping')?.attrs };
    const colour = (fill: XNode | undefined) => colourOf(fill, scheme, map);
    const normal = [`#${(scheme.get(map.tx1) ?? '000000').toLowerCase()}`, '#000000'];

    const shape = (sp: XNode, place: Map2) => {
      const ph = phOf(sp);
      const onLayout = ph ? samePh(layout, ph) : undefined;
      const onMaster = ph ? samePh(master, phOf(onLayout ?? sp) ?? ph) : undefined;
      const kind = phKind(ph?.attrs.type ?? (onLayout && phOf(onLayout)?.attrs.type), !!ph);
      if (ph && ['dt', 'ftr', 'sldNum'].includes(ph.attrs.type ?? '')) return;
      const own = kid(sp, 'spPr', 'xfrm');
      const box = boxOf(own) ?? boxOf(kid(onLayout, 'spPr', 'xfrm')) ?? boxOf(kid(onMaster, 'spPr', 'xfrm'));
      if (!box) return;
      const b = place(box);
      const spPr = kid(sp, 'spPr');
      const paras = all(kid(sp, 'txBody'), 'p');
      const text = paras.map(paragraphText).join('\n').replace(/^\n+|\n+$/g, '');
      const style = kid(master?.xml, 'txStyles', kind === 'title' ? 'titleStyle' : kind === 'other' ? 'otherStyle' : 'bodyStyle');
      const look = lookOf(paras, [sp, onLayout, onMaster, style], kind, unit);
      const fill = colour(kid(spPr, 'solidFill')) ?? (!ph && spPr && !kid(spPr, 'noFill') && !kid(spPr, 'solidFill') ? colour(kid(sp, 'style', 'fillRef')) : undefined);
      const run = paras.flatMap((p) => all(p, 'r'))[0];
      const textColor = colour(kid(run, 'rPr', 'solidFill')) ?? colour(kid(sp, 'style', 'fontRef')) ?? colour(look.fill);
      const ln = kid(spPr, 'ln');
      const stroke = kid(ln, 'noFill') ? undefined : colour(kid(ln, 'solidFill'));
      const prst = kid(spPr, 'prstGeom')?.attrs.prst ?? 'rect';
      const isBox = !ph && kid(sp, 'nvSpPr', 'cNvSpPr')?.attrs.txBox !== '1';
      if (isBox && (fill || stroke || prst !== 'rect')) {
        const type = SHAPES[prst] ?? 'rect';
        els.push({ id: uid('el'), kind: 'shape', rect: rectOf(b), shape: { ...defaultShape(type), fill: fill ?? 'none', stroke: stroke ?? 'none', strokeW: stroke ? Math.max(1, Math.round((Number(ln?.attrs.w) || 9525) * unit)) : 0, ...(b.rot ? { rotate: b.rot } : {}), ...(text ? { text, textSize: look.size, bold: look.bold, ...(textColor ? { textColor } : {}) } : {}) } });
      } else if (text) {
        els.push({ id: uid('el'), kind: 'text', rect: rectOf(b), text, size: look.size, bold: look.bold, italic: look.italic, align: look.align, color: 'text', ...(textColor ? { colorHex: textColor } : {}), ...(look.list ? { list: look.list } : {}), ...(b.rot ? { rot: b.rot } : {}), ...(kind !== 'other' ? { role: kind } : {}) });
      }
    };

    const walk = (tree: XNode | undefined, place: Map2) => {
      for (const n of tree?.kids ?? []) {
        if (n.name === 'sp') shape(n, place);
        else if (n.name === 'grpSp') walk(n, groupMap(n, place));
        else if (n.name === 'AlternateContent') walk(kid(n, 'Fallback') ?? kid(n, 'Choice'), place);
        else if (n.name === 'pic') {
          if (find(kid(n, 'nvPicPr'), 'videoFile') || find(kid(n, 'nvPicPr'), 'audioFile')) skip('media');
          const ph = phOf(n);
          const box = boxOf(kid(n, 'spPr', 'xfrm')) ?? (ph ? boxOf(kid(samePh(layout, ph), 'spPr', 'xfrm')) : undefined);
          const src = dataUrl(files.get(part.rels.get(find(n, 'blip')?.attrs['r:embed'] ?? '')?.target ?? ''));
          if (!box || !src) { skip('picture'); continue; }
          const b = place(box);
          const alt = kid(n, 'nvPicPr', 'cNvPr')?.attrs.descr;
          els.push({ id: uid('el'), kind: 'image', rect: rectOf(b), src, fit: 'fill', ...(alt ? { alt } : {}), ...(b.rot ? { rot: b.rot } : {}) });
        } else if (n.name === 'cxnSp') {
          const box = boxOf(kid(n, 'spPr', 'xfrm'));
          if (!box) continue;
          const b = place(box);
          const ln = kid(n, 'spPr', 'ln');
          const head = kid(ln, 'headEnd')?.attrs.type, tail = kid(ln, 'tailEnd')?.attrs.type;
          const type: ShapeType = head && head !== 'none' && tail && tail !== 'none' ? 'dblArrowLine' : (tail && tail !== 'none') || (head && head !== 'none') ? 'arrowLine' : 'line';
          const def = defaultShape(type);
          els.push({ id: uid('el'), kind: 'shape', rect: rectOf(b), shape: { ...def, stroke: colour(kid(ln, 'solidFill')) ?? def.stroke, ...(b.rot ? { rotate: b.rot } : {}) } });
        } else if (n.name === 'graphicFrame') {
          const tbl = find(n, 'tbl');
          const box = boxOf(kid(n, 'xfrm'));
          if (tbl && box) {
            const cells = all(tbl, 'tr').map((tr) => all(tr, 'tc').map((tc) => all(kid(tc, 'txBody'), 'p').map(paragraphText).join('\n')));
            const size = Number(find(tbl, 'rPr')?.attrs.sz) || 1800;
            const flags = kid(tbl, 'tblPr')?.attrs;
            if (cells.length) els.push({ id: uid('el'), kind: 'table', rect: rectOf(place(box)), cells, header: flags?.firstRow === '1', zebra: flags?.bandRow === '1', size: Math.round((size / 100) * 12700 * unit) });
          } else skip(find(n, 'chart') ? 'chart' : find(n, 'relIds') ? 'smartart' : 'other');
        }
      }
    };
    walk(kid(part.xml, 'cSld', 'spTree'), (b) => b);

    const slide: Slide = { id: uid('sl'), theme: 'plain', elements: els, notes: '' };
    const bg = [part, layout, master].map((p) => kid(p?.xml, 'cSld', 'bg')).find(Boolean);
    if (bg) {
      const back = colour(kid(bg, 'bgPr', 'solidFill')) ?? colour(kid(bg, 'bgRef'));
      if (!back) skip('background');
      else if (back !== '#ffffff') slide.bg = { kind: 'solid', color: back };
    }
    keepColours(els, slide.bg?.kind === 'solid' ? slide.bg.color : '#ffffff', normal);
    const notes = read(related(part, 'notesSlide'));
    const notesBody = all(kid(notes?.xml, 'cSld', 'spTree'), 'sp').find((s) => phOf(s)?.attrs.type === 'body');
    slide.notes = all(kid(notesBody, 'txBody'), 'p').map(paragraphText).join('\n').trim();
    const transition = find(part.xml, 'transition')?.kids.map((k) => TRANSITIONS[k.name]).find(Boolean);
    if (transition) slide.transition = { kind: transition, ms: 500 };
    slides.push(slide);
  }
  if (!slides.length) throw new Error('the .pptx file has no slides');
  return { slides, skipped };
}
