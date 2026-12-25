// PowerPoint (.pptx) export without any library: OOXML parts written by hand and zipped with the xlsx ZIP writer.
import { zipStore } from './xlsx';
import { FONT_STACKS } from './deckThemes';
import { slideTheme } from './slideBg';
import { listItems } from './slideRich';
import { isDeckLink, slideJump, webLink } from './slideLink';
import type { DeckTheme, Presentation, Slide, SlideEl, SlideShape, SlideTable, SlideText } from './types';

const EMU = 6350; // 1 slide unit (1920 wide) = 6350 EMU → 13.333 in
const CX = 1920 * EMU, CY = 1080 * EMU;
const enc = new TextEncoder();
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const e = (n: number) => Math.round(n * EMU);
const RTL = /[֐-ࣿיִ-﷿ﹰ-﻿]/;

const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

/** CSS colour → 6 hex digits (theme variables fall back to the theme colours). */
export function hex6(c: string | undefined, th: DeckTheme, fallback = 'text'): string {
  const v = (c ?? '').trim();
  let m = /^#([0-9a-f]{6})$/i.exec(v);
  if (m) return m[1].toUpperCase();
  m = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(v);
  if (m) return (m[1] + m[1] + m[2] + m[2] + m[3] + m[3]).toUpperCase();
  m = /^rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)/i.exec(v);
  if (m) return [m[1], m[2], m[3]].map((x) => Math.min(255, Number(x)).toString(16).padStart(2, '0')).join('').toUpperCase();
  const name = /var\(--([a-z0-9-]+)/i.exec(v)?.[1] ?? fallback;
  const pick = name.startsWith('accent') ? th.accent : name === 'text-3' ? th.text3 : name === 'text-2' ? th.text2 : name === 'border' || name === 'border-strong' ? th.border : name === 'surface' ? th.surface : th.text;
  return hex6(pick, th, 'text') === pick ? pick.replace('#', '').toUpperCase() : hex6(pick, th, 'text');
}

/** `a` over `b` at the given strength, as a #RRGGBB colour. */
function mix(a: string, b: string, k: number, th: DeckTheme): string {
  const x = hex6(a, th), y = hex6(b, th);
  const ch = (i: number) => Math.round(parseInt(x.slice(i, i + 2), 16) * k + parseInt(y.slice(i, i + 2), 16) * (1 - k)).toString(16).padStart(2, '0');
  return `#${ch(0)}${ch(2)}${ch(4)}`;
}

export function imageSize(b: Uint8Array): { w: number; h: number; ext: 'png' | 'jpeg' | 'gif' } | null {
  if (b[0] === 0x89 && b[1] === 0x50) return { w: ((b[16] << 24) | (b[17] << 16) | (b[18] << 8) | b[19]) >>> 0, h: ((b[20] << 24) | (b[21] << 16) | (b[22] << 8) | b[23]) >>> 0, ext: 'png' };
  if (b[0] === 0x47 && b[1] === 0x49) return { w: b[6] | (b[7] << 8), h: b[8] | (b[9] << 8), ext: 'gif' };
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const mk = b[i + 1];
      if (mk >= 0xc0 && mk <= 0xcf && mk !== 0xc4 && mk !== 0xc8 && mk !== 0xcc) return { h: (b[i + 5] << 8) | b[i + 6], w: (b[i + 7] << 8) | b[i + 8], ext: 'jpeg' };
      i += 2 + ((b[i + 2] << 8) | b[i + 3]);
    }
  }
  return null;
}

export function dataUrlBytes(u: string): Uint8Array | null {
  const m = /^data:[^;,]*(;base64)?,(.*)$/s.exec(u);
  if (!m) return null;
  if (m[1]) { const s = atob(m[2]); return Uint8Array.from(s, (c) => c.charCodeAt(0)); }
  return enc.encode(decodeURIComponent(m[2]));
}

const PRST: Record<string, string> = {
  rect: 'rect', round: 'roundRect', ellipse: 'ellipse', triangle: 'triangle', rtriangle: 'rtTriangle', diamond: 'diamond', parallelogram: 'parallelogram', trapezoid: 'trapezoid',
  pentagon: 'pentagon', hexagon: 'hexagon', octagon: 'octagon', star: 'star5', star4: 'star4', heart: 'heart', plus: 'mathPlus', cross: 'plus', cloud: 'cloud', cylinder: 'can',
  arrowR: 'rightArrow', arrowL: 'leftArrow', arrowU: 'upArrow', arrowD: 'downArrow', arrowLR: 'leftRightArrow', chevron: 'chevron', callout: 'wedgeRoundRectCallout', banner: 'ribbon2',
};
const LINES = new Set(['line', 'arrowLine', 'dblArrowLine']);

export interface PptxOptions {
  theme: DeckTheme;
  /** pictures made by the caller for elements PowerPoint cannot draw itself (flowcharts), keyed by element id */
  pictures?: Map<string, Uint8Array>;
  fa?: boolean;
}

interface Ctx { cur?: number; total?: number; th: DeckTheme; media: { name: string; data: Uint8Array }[]; rels: string[]; nextId: number; pictures: Map<string, Uint8Array>; fa: boolean }

const fontOf = (th: DeckTheme, role: 'title' | 'body'): string => {
  const id = role === 'title' ? th.fontTitle : th.fontBody;
  const first = (FONT_STACKS[id as string] ?? FONT_STACKS.sans).split(',')[0].replace(/['"]/g, '').replace(/ Variable$/, '').trim();
  return /inter/i.test(first) ? 'Calibri' : first;
};

function xfrm(r: { x: number; y: number; w: number; h: number }, rot?: number, tag = 'a:xfrm'): string {
  return `<${tag}${rot ? ` rot="${Math.round(rot * 60000)}"` : ''}><a:off x="${e(r.x)}" y="${e(r.y)}"/><a:ext cx="${Math.max(1, e(r.w))}" cy="${Math.max(1, e(r.h))}"/></${tag}>`;
}

/** <a:hlinkClick> for a web link, or a jump to another slide of the deck ("#next", "#slide:N"…) */
function linkTag(c: Ctx, link: string | undefined): string {
  if (!link) return '';
  const id = `rId${c.rels.length + 2}`;
  if (isDeckLink(link)) {
    const to = slideJump(link, c.cur ?? 0, c.total ?? 1);
    if (to === null) return '';
    c.rels.push(`<Relationship Id="${id}" Type="${REL}/slide" Target="slide${to + 1}.xml"/>`);
    return `<a:hlinkClick r:id="${id}" action="ppaction://hlinksldjump"/>`;
  }
  const w = webLink(link);
  if (!w) return '';
  c.rels.push(`<Relationship Id="${id}" Type="${REL}/hyperlink" Target="${esc(w)}" TargetMode="External"/>`);
  return `<a:hlinkClick r:id="${id}"/>`;
}

function runProps(c: Ctx, o: { size: number; bold: boolean; italic: boolean; color: string; font: string; link?: string; rtl: boolean }): string {
  const link = linkTag(c, o.link);
  return `<a:rPr lang="${o.rtl ? 'fa-IR' : 'en-US'}" sz="${Math.max(100, Math.round(o.size * 50))}" b="${o.bold ? 1 : 0}" i="${o.italic ? 1 : 0}" dirty="0"><a:solidFill><a:srgbClr val="${o.color}"/></a:solidFill><a:latin typeface="${esc(o.font)}"/><a:cs typeface="${esc(o.font)}"/>${link}</a:rPr>`;
}

function textBody(c: Ctx, el: SlideText): string {
  const th = c.th;
  const title = el.role === 'title' || (el.role === undefined && el.bold && el.size >= 60);
  const color = hex6(el.colorHex ? el.colorHex : el.color === 'accent' ? th.accent : el.color === 'muted' ? th.text2 : th.text, th);
  const font = fontOf(th, title ? 'title' : 'body');
  const rtl = RTL.test(el.text);
  const algn = el.align === 'center' ? 'ctr' : (el.align === 'end') !== rtl ? 'r' : 'l';
  const text = title && th.titleUpper ? el.text.toUpperCase() : el.text;
  const items = el.list ? listItems(text, el.list, c.fa) : text.split(/\r?\n/).map((t) => ({ mark: '', text: t }));
  const ps = items.map((it) => {
    const ppr = `<a:pPr algn="${algn}" rtl="${rtl ? 1 : 0}"${el.list && it.text ? ` marL="${e(el.size * 0.9)}" indent="-${e(el.size * 0.9)}"` : ''}>${el.list && it.text ? (el.list === 'bullet' ? '<a:buFont typeface="Arial"/><a:buChar char="•"/>' : '<a:buFont typeface="+mj-lt"/><a:buAutoNum type="arabicPeriod"/>') : '<a:buNone/>'}</a:pPr>`;
    const rp = { size: el.size, bold: el.bold || (title && th.titleBold), italic: el.italic, color, font, link: el.link, rtl };
    return `<a:p>${ppr}${it.text ? `<a:r>${runProps(c, rp)}<a:t>${esc(it.text)}</a:t></a:r>` : `<a:endParaRPr lang="en-US" sz="${Math.round(el.size * 50)}"/>`}</a:p>`;
  }).join('');
  return `<p:txBody><a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0" rtlCol="${rtl ? 1 : 0}" anchor="t"><a:normAutofit/></a:bodyPr><a:lstStyle/>${ps}</p:txBody>`;
}

const fx = (el: { shadow?: boolean }) => (el.shadow ? '<a:effectLst><a:outerShdw blurRad="95250" dist="50800" dir="5400000" algn="t" rotWithShape="0"><a:srgbClr val="000000"><a:alpha val="35000"/></a:srgbClr></a:outerShdw></a:effectLst>' : '');

function shapeXml(c: Ctx, el: SlideShape, id: number): string {
  const st = el.shape, th = c.th;
  const line = LINES.has(st.type);
  const fill = !line && st.fill !== 'none' ? `<a:solidFill><a:srgbClr val="${hex6(st.fill, th, 'accent')}">${st.opacity < 1 ? `<a:alpha val="${Math.round(st.opacity * 100000)}"/>` : ''}</a:srgbClr></a:solidFill>` : '<a:noFill/>';
  const sw = st.strokeW > 0 && st.stroke !== 'none' ? st.strokeW : 0;
  const ln = sw ? `<a:ln w="${e(sw)}"><a:solidFill><a:srgbClr val="${hex6(st.stroke, th, 'accent')}"/></a:solidFill>${st.dash === 'dashed' ? '<a:prstDash val="dash"/>' : st.dash === 'dotted' ? '<a:prstDash val="sysDot"/>' : ''}${st.type === 'arrowLine' || st.type === 'dblArrowLine' ? '<a:tailEnd type="triangle"/>' : ''}${st.type === 'dblArrowLine' ? '<a:headEnd type="triangle"/>' : ''}</a:ln>` : '<a:ln><a:noFill/></a:ln>';
  const rot = (el.rot ?? 0) + (st.rotate ?? 0);
  const txt = st.text
    ? `<p:txBody><a:bodyPr anchor="ctr" wrap="square"/><a:lstStyle/><a:p><a:pPr algn="ctr"/><a:r>${runProps(c, { size: st.textSize ?? 36, bold: !!st.bold, italic: false, color: hex6(st.textColor ?? th.text, th), font: fontOf(th, 'body'), rtl: RTL.test(st.text) })}<a:t>${esc(st.text)}</a:t></a:r></a:p></p:txBody>`
    : '<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="en-US"/></a:p></p:txBody>';
  if (line) return `<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="${id}" name="Line ${id}"/><p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr><p:spPr>${xfrm(el.rect, rot)}<a:prstGeom prst="line"><a:avLst/></a:prstGeom>${ln}</p:spPr></p:cxnSp>`;
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${el.link ? 'Button' : 'Shape'} ${id}">${linkTag(c, el.link)}</p:cNvPr><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(el.rect, rot)}<a:prstGeom prst="${PRST[st.type] ?? 'rect'}"><a:avLst/></a:prstGeom>${fill}${ln}${fx(el)}</p:spPr>${txt}</p:sp>`;
}

function picXml(c: Ctx, bytes: Uint8Array, el: { rect: { x: number; y: number; w: number; h: number }; rot?: number; opacity?: number; shadow?: boolean }, id: number, name: string, descr: string, fit: 'contain' | 'cover' | 'fill', link?: string): string {
  const sz = imageSize(bytes);
  const ext = sz?.ext ?? 'png';
  const file = `image${c.media.length + 1}.${ext}`;
  c.media.push({ name: `ppt/media/${file}`, data: bytes });
  const rid = `rId${c.rels.length + 2}`;
  c.rels.push(`<Relationship Id="${rid}" Type="${REL}/image" Target="../media/${file}"/>`);
  let r = el.rect, crop = '';
  if (sz && sz.w && sz.h && fit !== 'fill') {
    const k = el.rect.w / el.rect.h, ik = sz.w / sz.h;
    if (fit === 'contain') {
      const w = k > ik ? el.rect.h * ik : el.rect.w, h = k > ik ? el.rect.h : el.rect.w / ik;
      r = { x: el.rect.x + (el.rect.w - w) / 2, y: el.rect.y + (el.rect.h - h) / 2, w, h };
    } else {
      const cut = k > ik ? (1 - ik / k) / 2 : (1 - k / ik) / 2;
      crop = k > ik ? `<a:srcRect t="${Math.round(cut * 100000)}" b="${Math.round(cut * 100000)}"/>` : `<a:srcRect l="${Math.round(cut * 100000)}" r="${Math.round(cut * 100000)}"/>`;
    }
  }
  let hl = '';
  hl = linkTag(c, link);
  return `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="${esc(name)}" descr="${esc(descr)}">${hl}</p:cNvPr><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${rid}">${el.opacity !== undefined && el.opacity < 1 ? `<a:alphaModFix amt="${Math.round(el.opacity * 100000)}"/>` : ''}</a:blip>${crop}<a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${xfrm(r, el.rot)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${fx(el)}</p:spPr></p:pic>`;
}

function tableXml(c: Ctx, el: SlideTable, id: number): string {
  const th = c.th;
  const cols = Math.max(1, ...el.cells.map((r) => r.length)), rows = el.cells.length;
  const cw = Math.floor(e(el.rect.w) / cols), rh = Math.max(e(el.size * 1.9), Math.floor(e(el.rect.h) / Math.max(1, rows)));
  const sz = Math.round(el.size * 50);
  const rowsXml = el.cells.map((row, ri) => {
    const head = el.header && ri === 0;
    const fill = head ? th.accent : el.zebra && (ri - (el.header ? 1 : 0)) % 2 === 1 ? mix(th.accent, th.bg.kind === 'solid' ? th.bg.color : th.surface, 0.1, th) : null;
    const cells = Array.from({ length: cols }, (_, ci) => {
      const t = row[ci] ?? '';
      const rtl = RTL.test(t);
      const color = head ? 'FFFFFF' : hex6(th.text, th);
      return `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p><a:pPr algn="${rtl ? 'r' : 'l'}" rtl="${rtl ? 1 : 0}"/>${t ? `<a:r><a:rPr lang="${rtl ? 'fa-IR' : 'en-US'}" sz="${sz}" b="${head ? 1 : 0}" dirty="0"><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:latin typeface="${esc(fontOf(th, 'body'))}"/><a:cs typeface="${esc(fontOf(th, 'body'))}"/></a:rPr><a:t>${esc(t)}</a:t></a:r>` : `<a:endParaRPr lang="en-US" sz="${sz}"/>`}</a:p></a:txBody><a:tcPr>${['L', 'R', 'T', 'B'].map((s) => `<a:ln${s} w="9525"><a:solidFill><a:srgbClr val="${hex6(th.border, th)}"/></a:solidFill></a:ln${s}>`).join('')}${fill ? `<a:solidFill><a:srgbClr val="${hex6(fill, th)}"/></a:solidFill>` : '<a:noFill/>'}</a:tcPr></a:tc>`;
    }).join('');
    return `<a:tr h="${rh}">${cells}</a:tr>`;
  }).join('');
  return `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="Table ${id}"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>${xfrm(el.rect, undefined, 'p:xfrm')}<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="${el.header ? 1 : 0}" bandRow="${el.zebra ? 1 : 0}"/><a:tblGrid>${Array.from({ length: cols }, () => `<a:gridCol w="${cw}"/>`).join('')}</a:tblGrid>${rowsXml}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
}

function placeholderBox(c: Ctx, el: SlideEl, id: number, label: string): string {
  const th = c.th;
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${esc(label)}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(el.rect)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln w="19050"><a:solidFill><a:srgbClr val="${hex6(th.text3, th)}"/></a:solidFill><a:prstDash val="dash"/></a:ln></p:spPr><p:txBody><a:bodyPr anchor="ctr"/><a:lstStyle/><a:p><a:pPr algn="ctr"/><a:r><a:rPr lang="en-US" sz="2000" dirty="0"><a:solidFill><a:srgbClr val="${hex6(th.text3, th)}"/></a:solidFill></a:rPr><a:t>${esc(label)}</a:t></a:r></a:p></p:txBody></p:sp>`;
}

function elementXml(c: Ctx, el: SlideEl, id: number): string {
  switch (el.kind) {
    case 'text': return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Text ${id}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(el.rect, el.rot)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/>${fx(el)}</p:spPr>${textBody(c, el)}</p:sp>`;
    case 'shape': return shapeXml(c, el, id);
    case 'image': { const b = dataUrlBytes(el.src); return b && imageSize(b) ? picXml(c, b, el, id, `Picture ${id}`, el.alt ?? '', el.fit, el.link) : placeholderBox(c, el, id, el.alt || 'Picture'); }
    case 'table': return tableXml(c, el, id);
    case 'diagram': { const b = c.pictures.get(el.id); return b ? picXml(c, b, el, id, `Flowchart ${id}`, el.alt?.trim() || 'Flowchart', 'contain') : placeholderBox(c, el, id, 'Flowchart'); }
    case 'chart': { const b = c.pictures.get(el.id); return b ? picXml(c, b, el, id, `Chart ${id}`, el.alt?.trim() || 'Chart', 'contain') : placeholderBox(c, el, id, 'Chart (not exported)'); }
    default: { const b = c.pictures.get(el.id); return b ? picXml(c, b, el, id, `App ${id}`, 'App', 'contain') : placeholderBox(c, el, id, 'App (not exported)'); }
  }
}

const TRANS: Record<string, string> = { fade: '<p:fade/>', slideL: '<p:push dir="l"/>', slideR: '<p:push dir="r"/>', zoom: '<p:zoom/>', flip: '<p:fade/>', cover: '<p:cover dir="u"/>' };

function bgXml(th: DeckTheme): string {
  const b = th.bg;
  return `<p:bg><p:bgPr>${b.kind === 'solid' ? `<a:solidFill><a:srgbClr val="${hex6(b.color, th)}"/></a:solidFill>` : `<a:gradFill rotWithShape="1"><a:gsLst><a:gs pos="0"><a:srgbClr val="${hex6(b.from, th)}"/></a:gs><a:gs pos="100000"><a:srgbClr val="${hex6(b.to, th)}"/></a:gs></a:gsLst><a:lin ang="${Math.round(((b.angle + 270) % 360) * 60000)}" scaled="0"/></a:gradFill>`}<a:effectLst/></p:bgPr></p:bg>`;
}

function slideXml(c0: Ctx, slide: Slide, pres: Presentation, index: number): string {
  c0.cur = index; c0.total = pres.slides.length;
  const th2 = slideTheme(c0.th, slide.bg);
  const c: Ctx = th2 === c0.th ? c0 : { ...c0, th: th2 };
  let id = 2;
  // a picture background becomes a full-slide picture at the back (plus a veil), the colour stays as the slide fill
  let backPic = '';
  if (slide.bg?.kind === 'image') {
    const bytes = dataUrlBytes(slide.bg.src);
    if (bytes && imageSize(bytes)) {
      backPic = picXml(c, bytes, { rect: { x: 0, y: 0, w: 1920, h: 1080 } }, ++id, 'Background', '', slide.bg.fit);
      if (slide.bg.dim > 0) backPic += `<p:sp><p:nvSpPr><p:cNvPr id="${++id}" name="Veil"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm({ x: 0, y: 0, w: 1920, h: 1080 })}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="${slide.bg.tone === 'dark' ? '000000' : 'FFFFFF'}"><a:alpha val="${Math.round(Math.min(80, slide.bg.dim) * 1000)}"/></a:srgbClr></a:solidFill><a:ln><a:noFill/></a:ln></p:spPr></p:sp>`;
    }
  }
  const els: SlideEl[] = [...(slide.noMaster ? [] : pres.master ?? []), ...slide.elements];
  const body = els.map((el) => elementXml(c, el, ++id)).join('');
  const f = pres.footer;
  let footer = '';
  if (f && (f.text || f.number) && !(f.skipFirst && index === 0)) {
    const t = [f.text, f.number ? `${index + 1} / ${pres.slides.length}` : ''].filter(Boolean).join('   ·   ');
    footer = `<p:sp><p:nvSpPr><p:cNvPr id="${++id}" name="Footer"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm({ x: 60, y: 1010, w: 1800, h: 40 })}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr><p:txBody><a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0"/><a:lstStyle/><a:p><a:pPr algn="${RTL.test(t) ? 'r' : 'l'}" rtl="${RTL.test(t) ? 1 : 0}"/><a:r><a:rPr lang="en-US" sz="1300" dirty="0"><a:solidFill><a:srgbClr val="${hex6(c.th.text3, c.th)}"/></a:solidFill></a:rPr><a:t>${esc(t)}</a:t></a:r></a:p></p:txBody></p:sp>`;
  }
  const tr = slide.transition && slide.transition.kind !== 'none' ? `<p:transition spd="${(slide.transition.ms ?? 500) > 700 ? 'slow' : 'med'}">${TRANS[slide.transition.kind] ?? '<p:fade/>'}</p:transition>` : '';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sld ${NS}><p:cSld>${bgXml(c.th)}<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>${backPic}${body}${footer}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>${tr}</p:sld>`;
}

const themeXml = (th: DeckTheme, name: string): string => {
  const c = (h: string) => `<a:srgbClr val="${hex6(h, th)}"/>`;
  const font = fontOf(th, 'body');
  const fill = '<a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst>';
  const ln = '<a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="28575"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst>';
  const ef = '<a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>';
  const bg = '<a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst>';
  const s = th.series;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="${esc(name)}"><a:themeElements><a:clrScheme name="${esc(name)}"><a:dk1>${c(th.text)}</a:dk1><a:lt1>${c(th.bg.kind === 'solid' ? th.bg.color : th.bg.from)}</a:lt1><a:dk2>${c(th.text2)}</a:dk2><a:lt2>${c(th.surface)}</a:lt2><a:accent1>${c(th.accent)}</a:accent1><a:accent2>${c(s[1] ?? th.accent)}</a:accent2><a:accent3>${c(s[2] ?? th.accent)}</a:accent3><a:accent4>${c(s[3] ?? th.accent)}</a:accent4><a:accent5>${c(s[4] ?? th.accent)}</a:accent5><a:accent6>${c(s[5] ?? th.accent)}</a:accent6><a:hlink>${c(th.accent)}</a:hlink><a:folHlink>${c(th.text3)}</a:folHlink></a:clrScheme><a:fontScheme name="${esc(name)}"><a:majorFont><a:latin typeface="${esc(fontOf(th, 'title'))}"/><a:ea typeface=""/><a:cs typeface="${esc(fontOf(th, 'title'))}"/></a:majorFont><a:minorFont><a:latin typeface="${esc(font)}"/><a:ea typeface=""/><a:cs typeface="${esc(font)}"/></a:minorFont></a:fontScheme><a:fmtScheme name="${esc(name)}">${fill}${ln}${ef}${bg}</a:fmtScheme></a:themeElements></a:theme>`;
};

const ct = (slides: number, media: string[], notes: boolean, noted: number[]): string => {
  const exts = [...new Set(media)].map((x) => `<Default Extension="${x}" ContentType="image/${x}"/>`).join('');
  const sl = Array.from({ length: slides }, (_, i) => `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`).join('');
  const ns = notes ? noted.map((i) => `<Override PartName="/ppt/notesSlides/notesSlide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml"/>`).join('') + '<Override PartName="/ppt/notesMasters/notesMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesMaster+xml"/><Override PartName="/ppt/theme/theme2.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>' : '';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${exts}<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>${sl}${ns}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`;
};

const rels = (items: string[]) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items.join('')}</Relationships>`;
const EMPTY_TREE = '<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree>';

/** Builds the .pptx file for a deck. Text, shapes, pictures and tables are real PowerPoint objects; flowcharts/charts/apps are pictures only when supplied in `pictures`. */
export function presentationToPptx(pres: Presentation, o: PptxOptions): Uint8Array {
  const th = o.theme;
  const files: { name: string; data: Uint8Array }[] = [];
  const add = (name: string, text: string) => files.push({ name, data: enc.encode(text) });
  const media: { name: string; data: Uint8Array }[] = [];
  const notes = pres.slides.some((s) => s.notes?.trim());
  add('_rels/.rels', rels([`<Relationship Id="rId1" Type="${REL}/officeDocument" Target="ppt/presentation.xml"/>`, '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>']));
  add('docProps/core.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(pres.name)}</dc:title><dc:creator>DadePira</dc:creator></cp:coreProperties>`);
  const slideRels: string[] = [];
  pres.slides.forEach((slide, i) => {
    const c: Ctx = { th, media, rels: [], nextId: 1, pictures: o.pictures ?? new Map(), fa: !!o.fa };
    add(`ppt/slides/slide${i + 1}.xml`, slideXml(c, slide, pres, i));
    const r = [`<Relationship Id="rId1" Type="${REL}/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>`, ...c.rels];
    if (slide.notes?.trim()) r.push(`<Relationship Id="rId${c.rels.length + 2}" Type="${REL}/notesSlide" Target="../notesSlides/notesSlide${i + 1}.xml"/>`);
    add(`ppt/slides/_rels/slide${i + 1}.xml.rels`, rels(r));
    if (slide.notes?.trim()) {
      const paras = (slide.notes ?? '').split(/\r?\n/).map((t) => `<a:p><a:r><a:rPr lang="${RTL.test(t) ? 'fa-IR' : 'en-US'}" dirty="0"/><a:t>${esc(t)}</a:t></a:r></a:p>`).join('');
      add(`ppt/notesSlides/notesSlide${i + 1}.xml`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:notes ${NS}><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/><p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr><p:spPr/></p:sp><p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>${paras || '<a:p><a:endParaRPr lang="en-US"/></a:p>'}</p:txBody></p:sp></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>`);
      add(`ppt/notesSlides/_rels/notesSlide${i + 1}.xml.rels`, rels([`<Relationship Id="rId1" Type="${REL}/notesMaster" Target="../notesMasters/notesMaster1.xml"/>`, `<Relationship Id="rId2" Type="${REL}/slide" Target="../slides/slide${i + 1}.xml"/>`]));
    }
    slideRels.push(`<Relationship Id="rId${i + 10}" Type="${REL}/slide" Target="slides/slide${i + 1}.xml"/>`);
  });
  if (notes) {
    add('ppt/notesMasters/notesMaster1.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:notesMaster ${NS}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg>${EMPTY_TREE}</p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/></p:notesMaster>`);
    add('ppt/notesMasters/_rels/notesMaster1.xml.rels', rels([`<Relationship Id="rId1" Type="${REL}/theme" Target="../theme/theme2.xml"/>`]));
    add('ppt/theme/theme2.xml', themeXml(th, 'Notes'));
  }
  add('ppt/slideMasters/slideMaster1.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sldMaster ${NS}><p:cSld>${bgXml(th)}${EMPTY_TREE}</p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle><a:lvl1pPr><a:defRPr sz="4400"/></a:lvl1pPr></p:titleStyle><p:bodyStyle><a:lvl1pPr><a:defRPr sz="2800"/></a:lvl1pPr></p:bodyStyle><p:otherStyle><a:lvl1pPr><a:defRPr sz="1800"/></a:lvl1pPr></p:otherStyle></p:txStyles></p:sldMaster>`);
  add('ppt/slideMasters/_rels/slideMaster1.xml.rels', rels([`<Relationship Id="rId1" Type="${REL}/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>`, `<Relationship Id="rId2" Type="${REL}/theme" Target="../theme/theme1.xml"/>`]));
  add('ppt/slideLayouts/slideLayout1.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sldLayout ${NS} type="blank" preserve="1"><p:cSld name="Blank">${EMPTY_TREE}</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`);
  add('ppt/slideLayouts/_rels/slideLayout1.xml.rels', rels([`<Relationship Id="rId1" Type="${REL}/slideMaster" Target="../slideMasters/slideMaster1.xml"/>`]));
  add('ppt/theme/theme1.xml', themeXml(th, th.name || 'DadePira'));
  const prelRels = [`<Relationship Id="rId1" Type="${REL}/slideMaster" Target="slideMasters/slideMaster1.xml"/>`, ...(notes ? [`<Relationship Id="rId2" Type="${REL}/notesMaster" Target="notesMasters/notesMaster1.xml"/>`] : []), ...slideRels];
  add('ppt/_rels/presentation.xml.rels', rels(prelRels));
  add('ppt/presentation.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:presentation ${NS} saveSubsetFonts="1"${RTL.test(pres.name) ? ' rtl="1"' : ''}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>${notes ? '<p:notesMasterIdLst><p:notesMasterId r:id="rId2"/></p:notesMasterIdLst>' : ''}<p:sldIdLst>${pres.slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 10}"/>`).join('')}</p:sldIdLst><p:sldSz cx="${CX}" cy="${CY}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`);
  const exts = media.map((m) => m.name.split('.').pop()!);
  files.unshift({ name: '[Content_Types].xml', data: enc.encode(ct(pres.slides.length, exts, notes, pres.slides.flatMap((x, i) => (x.notes?.trim() ? [i] : [])))) });
  return zipStore([...files, ...media]);
}
