// Scan-readable ("OMR") paper forms: one deterministic layout, in millimetres on A4 pages, shared by the printer and
// by the scan reader. Every page carries four corner marks (the top-left one is larger, so the page orientation is
// known) and a QR code that names the form: survey, layout version, page and serial number.
import { optionsOf, scaleRange } from './survey';
import type { Survey, SurveyQuestion } from './survey';
import { qrEncode } from './qr';

export const PAGE_W = 210;
export const PAGE_H = 297;
/**
 * Page marks: centre and side length. The first four are the corners in order top-left (big), top-right, bottom-right,
 * bottom-left (older forms have only these); the last two sit in the middle of the left and right edges, so a page with
 * a folded or torn-off mark can still be placed from the others.
 */
export const FIDUCIALS: { x: number; y: number; s: number }[] = [
  { x: 11, y: 11, s: 9 },
  { x: 199, y: 11, s: 6 },
  { x: 199, y: 286, s: 6 },
  { x: 11, y: 286, s: 6 },
  { x: 11, y: 148.5, s: 6 },
  { x: 199, y: 148.5, s: 6 },
];
/** The four corner marks that every form (old and new) has. */
export const CORNER_MARKS = FIDUCIALS.slice(0, 4);
/** QR code: top-left corner and side length of the symbol itself (the quiet zone lies outside). */
export const QR_BOX = { x: 22, y: 19, side: 26, version: 3, quiet: 4 };
export const BOX_SIZE = 5;
/** Distance from a scale box up to the centre of the number printed above it. */
export const RING_DY = 6.2;
/** Side of the area inside a tick box that is looked at (clear of the printed border). */
export const BOX_INNER = 3.2;
const BODY_TOP = 56;
const BODY_BOTTOM = 276;
const LEFT = 20;
const RIGHT = 190;

export interface OmrBox { q: string; code: number; page: number; cx: number; cy: number; /** scale boxes only: centre of the printed number above the box (a circle drawn around it counts as a mark) */ ring?: { x: number; y: number } }
export interface OmrText { page: number; x: number; y: number; text: string; pt: number; anchor: 'start' | 'middle' | 'end'; bold?: boolean; muted?: boolean }
/** A write-in area (millimetres on its page): the reader cuts it out of the scan so the typist sees the handwriting. */
export interface OmrArea { q: string; page: number; x: number; y: number; w: number; h: number }
export interface OmrLine { page: number; x1: number; y1: number; x2: number; y2: number }
export interface OmrLayout {
  lang: 'fa' | 'en';
  pages: number;
  boxes: OmrBox[];
  texts: OmrText[];
  lines: OmrLine[];
  /** Write-in areas of number and text questions. */
  areas: OmrArea[];
  /** Questions whose answers the reader fills in. */
  readable: string[];
  /** Questions that must still be typed by hand (numbers, free text). */
  manual: string[];
  /** Fingerprint of the box positions: changes whenever a printed form would no longer match the current questionnaire. */
  hash: string;
  /** Question → page(s) it lives on. */
  pageOf: Record<string, number>;
  overflow: boolean;
}

export function fnv(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
}

const charW = (pt: number) => pt * 0.2;
const widthOf = (text: string, pt: number) => [...text].reduce((a, ch) => a + (ch === ' ' ? 0.55 : /[؀-ۿ]/.test(ch) ? 0.9 : 1) * charW(pt), 0);

function wrap(text: string, pt: number, maxW: number): string[] {
  const out: string[] = [];
  let cur = '';
  for (const w of text.split(/\s+/).filter(Boolean)) {
    const next = cur ? cur + ' ' + w : w;
    if (cur && widthOf(next, pt) > maxW) { out.push(cur); cur = w; } else cur = next;
  }
  if (cur) out.push(cur);
  return out.length ? out : [''];
}

const T = {
  en: { one: 'Tick one answer', many: 'Tick all that apply', scale: (a: number, b: number) => `Tick one number from ${a} to ${b}`, nps: '0 = not at all likely, 10 = extremely likely', num: 'Write a number (typed in later)', text: 'Write your answer (typed in later)', page: 'Page', of: 'of', no: 'Form no.', tickHow: 'Mark each box clearly: tick ✓, cross ✗, fill ■, or draw a circle round it' },
  fa: { one: 'یک گزینه را علامت بزنید', many: 'همهٔ موارد مرتبط را علامت بزنید', scale: (a: number, b: number) => `یک عدد از ${a} تا ${b} را علامت بزنید`, nps: '۰ = اصلاً، ۱۰ = حتماً', num: 'یک عدد بنویسید (بعداً تایپ می‌شود)', text: 'پاسخ خود را بنویسید (بعداً تایپ می‌شود)', page: 'صفحه', of: 'از', no: 'شمارهٔ فرم', tickHow: 'خانه را روشن علامت بزنید: تیک ✓، ضربدر ✗، پُر کردن ■ یا دور آن دایره بکشید' },
};
export const omrTexts = T;

/** Questions that appear on the form (the serial-number column is printed by the system instead). */
export function omrQuestions(sv: Survey): SurveyQuestion[] {
  return sv.questions.filter((q) => q.type !== 'skip' && q.col !== sv.idCol);
}

const tickable = (q: SurveyQuestion) => q.type === 'single' || q.type === 'ordinal' || q.type === 'multi' || q.type === 'likert' || q.type === 'nps';

export function omrLayout(sv: Survey, lang: 'fa' | 'en'): OmrLayout {
  const t = T[lang];
  const rtl = lang === 'fa';
  const mx = (x: number) => (rtl ? PAGE_W - x : x);
  const side: 'start' | 'end' = rtl ? 'end' : 'start';
  const boxes: OmrBox[] = [], texts: OmrText[] = [], lines: OmrLine[] = [], areas: OmrArea[] = [];
  const readable: string[] = [], manual: string[] = [];
  const pageOf: Record<string, number> = {};
  let page = 1, y = BODY_TOP, overflow = false;
  const fmtN = (n: number) => (rtl ? String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]) : String(n));
  const room = (h: number) => { if (y + h > BODY_BOTTOM && y > BODY_TOP) { page++; y = BODY_TOP; } if (y + h > BODY_BOTTOM + 6) overflow = true; };
  const txt = (x: number, yy: number, text: string, pt: number, anchor: 'start' | 'middle' | 'end', o: { bold?: boolean; muted?: boolean } = {}) => texts.push({ page, x, y: yy, text, pt, anchor, ...o });

  let n = 0;
  for (const q of omrQuestions(sv)) {
    n++;
    const qLines = wrap(`${fmtN(n)}. ${q.label}`, 10.5, RIGHT - LEFT);
    const titleH = qLines.length * 5;
    const isTick = tickable(q);
    let optH = 0;
    let rows: { code: number; label: string; w: number }[][] = [];
    let cells: number[] = [];
    if (q.type === 'single' || q.type === 'ordinal' || q.type === 'multi') {
      const opts = optionsOf(q);
      const items = opts.map((o, i) => ({ code: i + 1, label: o, w: BOX_SIZE + 2 + widthOf(o, 10) + 7 }));
      let row: typeof items = [], rw = 0;
      for (const it of items) { if (row.length && rw + it.w > RIGHT - LEFT) { rows.push(row); row = []; rw = 0; } row.push(it); rw += it.w; }
      if (row.length) rows.push(row);
      optH = rows.length * 7.5;
    } else if (q.type === 'likert' || q.type === 'nps') {
      const [lo, hi] = q.type === 'nps' ? [0, 10] : scaleRange(q);
      if (hi - lo + 1 > 12) { /* too wide to print: left for manual entry */ } else { for (let v = lo; v <= hi; v++) cells.push(v); optH = 13 + (q.anchors && (q.anchors[0] || q.anchors[1]) ? 5 : 0); }
    } else if (q.type === 'number') optH = 9;
    else if (q.type === 'text') optH = 24;
    const readableQ = isTick && (rows.length > 0 || cells.length > 0);
    const hintPt = 8;
    const h = titleH + 4.5 + optH + 5;
    room(h);
    pageOf[q.id] = page;
    // title
    qLines.forEach((l, i) => txt(mx(LEFT), y + 4 + i * 5, l, 10.5, side, { bold: i === 0 }));
    y += titleH;
    const hint = q.type === 'multi' ? t.many : q.type === 'single' || q.type === 'ordinal' ? t.one : q.type === 'likert' ? t.scale(...(scaleRange(q) as [number, number])) : q.type === 'nps' ? t.nps : q.type === 'number' ? t.num : q.type === 'text' ? t.text : '';
    if (hint) txt(mx(LEFT), y + 2.5, hint, hintPt, side, { muted: true });
    y += 4.5;
    if (rows.length) {
      for (const row of rows) {
        let x = LEFT;
        for (const it of row) {
          boxes.push({ q: q.id, code: it.code, page, cx: mx(x + BOX_SIZE / 2), cy: y + 3.2 });
          txt(mx(x + BOX_SIZE + 2), y + 4.9, it.label, 10, side);
          x += it.w;
        }
        y += 7.5;
      }
    } else if (cells.length) {
      const cw = Math.min(14, (RIGHT - LEFT) / cells.length);
      cells.forEach((v, i) => {
        const cx = LEFT + cw * i + cw / 2;
        txt(mx(cx), y + 3.2, fmtN(v), 9.5, 'middle');
        boxes.push({ q: q.id, code: v, page, cx: mx(cx), cy: y + 8.2, ring: { x: mx(cx), y: y + 8.2 - RING_DY } });
      });
      y += 13;
      if (q.anchors && (q.anchors[0] || q.anchors[1])) {
        txt(mx(LEFT), y + 2.5, q.anchors[0], 8, side, { muted: true });
        txt(mx(LEFT + cw * cells.length), y + 2.5, q.anchors[1], 8, rtl ? 'start' : 'end', { muted: true });
        y += 5;
      }
    } else if (q.type === 'number') {
      lines.push({ page, x1: LEFT, y1: y + 7, x2: LEFT + 60, y2: y + 7 }); areas.push({ q: q.id, page, x: rtl ? PAGE_W - (LEFT + 60) : LEFT, y, w: 60, h: 8.5 }); y += 9;
    } else if (q.type === 'text') {
      for (let i = 0; i < 3; i++) lines.push({ page, x1: LEFT, y1: y + 7 + i * 7.5, x2: RIGHT, y2: y + 7 + i * 7.5 });
      areas.push({ q: q.id, page, x: rtl ? PAGE_W - RIGHT : LEFT, y, w: RIGHT - LEFT, h: 22.5 });
      y += 24;
    }
    if (readableQ) readable.push(q.id); else manual.push(q.id);
    y += 5;
  }
  const pages = page;
  const geo = boxes.map((b) => `${b.q}|${b.code}|${b.page}|${Math.round(b.cx * 10)}|${Math.round(b.cy * 10)}`).join(';');
  // The fingerprint also covers the answer options: if they are reordered or renamed after printing, the numbers on old forms would mean something else.
  const sem = omrQuestions(sv).map((q) => `${q.id}|${q.type}|${(q.type === 'single' || q.type === 'ordinal' || q.type === 'multi' ? optionsOf(q) : []).join('¦')}`).join(';');
  return { lang, pages, boxes, texts, lines, areas, readable, manual, hash: fnv(`${lang}:${geo}#${sem}`), pageOf, overflow };
}

// ------------------------------------------------------------------ QR payload

export interface OmrPayload { sv: string; layout: string; page: number; serial: number }
export const surveyKey = (sv: Survey) => fnv(sv.id);

export function payloadText(sv: Survey, layout: OmrLayout, page: number, serial: number): string {
  return `D1;${surveyKey(sv)};${layout.hash};${page};${serial}`;
}
export function parsePayload(text: string): OmrPayload | null {
  const m = /^D1;([0-9a-f]{8});([0-9a-f]{8});(\d{1,2});(\d{1,9})$/.exec(text);
  return m ? { sv: m[1], layout: m[2], page: Number(m[3]), serial: Number(m[4]) } : null;
}

// ------------------------------------------------------------------ printing

const esc = (x: string) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** One A4 page as an SVG (millimetre units) for the given form number. */
function pageParts(sv: Survey, layout: OmrLayout, page: number, serial: number) {
  const t = T[layout.lang];
  const rtl = layout.lang === 'fa';
  const mx = (x: number) => (rtl ? PAGE_W - x : x);
  // Layout anchors are physical (end = right edge); with direction=rtl SVG reads start/end the other way round.
  const anchorAttr = (a: string) => (a === 'middle' ? 'middle' : rtl ? (a === 'start' ? 'end' : 'start') : a);
  const side = anchorAttr(rtl ? 'end' : 'start');
  const hxx = rtl ? PAGE_W - 22 : QR_BOX.x + QR_BOX.side + 8;
  // what is the same on every copy
  const fixed: string[] = [];
  for (const f of FIDUCIALS) fixed.push(`<rect x="${f.x - f.s / 2}" y="${f.y - f.s / 2}" width="${f.s}" height="${f.s}" fill="#000"/>`);
  fixed.push(`<text x="${hxx}" y="26" font-size="${(15 * 0.3528).toFixed(2)}" font-weight="700" text-anchor="${side}">${esc(sv.name)}</text>`);
  if (sv.intro) wrap(sv.intro, 9, 120).slice(0, 3).forEach((l, i) => fixed.push(`<text x="${hxx}" y="${32 + i * 4.6}" font-size="${(9 * 0.3528).toFixed(2)}" fill="#333" text-anchor="${side}">${esc(l)}</text>`));
  fixed.push(`<text x="${hxx}" y="51" font-size="${(7.5 * 0.3528).toFixed(2)}" fill="#666" text-anchor="${side}">${esc(t.tickHow)}</text>`);
  fixed.push(`<line x1="20" y1="54" x2="190" y2="54" stroke="#999" stroke-width="0.25"/>`);
  for (const l of layout.lines) if (l.page === page) fixed.push(`<line x1="${mx(l.x1)}" y1="${l.y1}" x2="${mx(l.x2)}" y2="${l.y2}" stroke="#555" stroke-width="0.25"/>`);
  for (const x of layout.texts) if (x.page === page) fixed.push(`<text x="${x.x.toFixed(2)}" y="${x.y.toFixed(2)}" font-size="${(x.pt * 0.3528).toFixed(2)}" text-anchor="${anchorAttr(x.anchor)}"${x.bold ? ' font-weight="700"' : ''}${x.muted ? ' fill="#555"' : ''}>${esc(x.text)}</text>`);
  for (const b of layout.boxes) if (b.page === page) {
    const lik = sv.questions.find((q) => q.id === b.q)?.type;
    const rx = lik === 'likert' || lik === 'nps' ? 2.5 : 0.6;
    fixed.push(`<rect data-q="${esc(b.q)}" data-code="${b.code}" x="${(b.cx - BOX_SIZE / 2).toFixed(2)}" y="${(b.cy - BOX_SIZE / 2).toFixed(2)}" width="${BOX_SIZE}" height="${BOX_SIZE}" rx="${rx}" fill="none" stroke="#000" stroke-width="0.45"/>`);
  }
  // what differs per copy: the QR code and the form number
  const dyn: string[] = [];
  const qr = qrEncode(payloadText(sv, layout, page, serial), QR_BOX.version);
  const mod = QR_BOX.side / qr.size;
  let path = '';
  for (let r = 0; r < qr.size; r++) {
    let c = 0;
    while (c < qr.size) {
      if (!qr.modules[r][c]) { c++; continue; }
      let e = c; while (e < qr.size && qr.modules[r][e]) e++;
      path += `M${c} ${r}h${e - c}v1h-${e - c}z`;
      c = e;
    }
  }
  dyn.push(`<path transform="translate(${QR_BOX.x} ${QR_BOX.y}) scale(${mod.toFixed(4)})" d="${path}" fill="#000"/>`);
  dyn.push(`<text x="${hxx}" y="46" font-size="${(9 * 0.3528).toFixed(2)}" fill="#333" text-anchor="${side}">${esc(`${t.no}: ${serial}`)}   ·   ${esc(`${t.page} ${page} ${t.of} ${layout.pages}`)}</text>`);
  return { fixed: fixed.join(''), dyn: dyn.join(''), rtl };
}

const svgOpen = (rtl: boolean) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${PAGE_W} ${PAGE_H}" width="${PAGE_W}mm" height="${PAGE_H}mm" font-family="Vazirmatn, Tahoma, 'Segoe UI', Arial, sans-serif" ${rtl ? 'direction="rtl" ' : ''}style="display:block;background:#fff">`;

/** One A4 page as an SVG (millimetre units) for the given form number. */
export function omrPageSvg(sv: Survey, layout: OmrLayout, page: number, serial: number): string {
  const p = pageParts(sv, layout, page, serial);
  return `${svgOpen(p.rtl)}${p.fixed}${p.dyn}</svg>`;
}

export interface OmrPrintJob { surveyId: string; lang: 'fa' | 'en'; from: number; count: number }

/** Print-ready HTML: for each serial number, one SVG page per layout page. */
export function omrPrintHtml(sv: Survey, job: OmrPrintJob): string {
  const layout = omrLayout(sv, job.lang);
  const pages: string[] = [];
  let defs = '';
  if (job.count > 1) {
    // Many copies: the parts that never change are written once and referenced, which keeps the document small.
    for (let p = 1; p <= layout.pages; p++) defs += `<g id="omr-st-${p}">${pageParts(sv, layout, p, job.from).fixed}</g>`;
    for (let k = 0; k < job.count; k++) for (let p = 1; p <= layout.pages; p++) {
      const parts = pageParts(sv, layout, p, job.from + k);
      pages.push(`<div class="pg">${svgOpen(parts.rtl)}<use href="#omr-st-${p}"/>${parts.dyn}</svg></div>`);
    }
  } else for (let p = 1; p <= layout.pages; p++) pages.push(`<div class="pg">${omrPageSvg(sv, layout, p, job.from)}</div>`);
  return `<!doctype html><html lang="${job.lang}"><head><meta charset="utf-8"><title>${esc(sv.name)}</title><style>
@page { size: 210mm 297mm; margin: 0; }
html, body { margin: 0; padding: 0; background: #fff; }
.pg { width: 210mm; height: 297mm; overflow: hidden; page-break-after: always; break-after: page; }
.pg:last-child { page-break-after: auto; break-after: auto; }
@media screen { body { background: #888; } .pg { margin: 8px auto; box-shadow: 0 1px 6px #0006; } }
</style></head><body>${defs ? `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>${defs}</defs></svg>` : ''}${pages.join('')}</body></html>`;
}
