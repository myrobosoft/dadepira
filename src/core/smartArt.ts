// "SmartArt" from text: a few lines of text become a process, cycle, pyramid, funnel, cards or timeline made of ordinary shapes.
import { contrastRatio } from './deckThemes';
import { shapeEl, textEl } from './slides';
import type { SlideEl, SlideRect, SlideShape } from './types';

export type SmartKind = 'process' | 'cycle' | 'pyramid' | 'funnel' | 'cards' | 'timeline';
export const SMART_KINDS: { id: SmartKind; en: string; fa: string; min: number; max: number }[] = [
  { id: 'process', en: 'Process (steps in a row)', fa: 'فرآیند (مرحله‌ها پشت‌سرهم)', min: 2, max: 6 },
  { id: 'cycle', en: 'Cycle (steps in a circle)', fa: 'چرخه (مرحله‌ها در دایره)', min: 3, max: 8 },
  { id: 'pyramid', en: 'Pyramid (levels)', fa: 'هرم (سطح‌ها)', min: 2, max: 6 },
  { id: 'funnel', en: 'Funnel (narrowing stages)', fa: 'قیف (مرحله‌های باریک‌شونده)', min: 2, max: 6 },
  { id: 'cards', en: 'Cards (grid of boxes)', fa: 'کارت‌ها (جدول جعبه‌ها)', min: 2, max: 8 },
  { id: 'timeline', en: 'Timeline (events on a line)', fa: 'خط زمان (رویدادها روی خط)', min: 2, max: 8 },
];

/** The lines of a text box → items (bullets / numbers stripped, blank lines dropped). */
export function smartItems(text: string, max = 8): string[] {
  return text.split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-*•–—]|\d+[.)]|[۰-۹]+[.)])\s*/, '').trim()).filter(Boolean).slice(0, max);
}

export interface SmartOpts { rtl?: boolean; accent?: string }

/** white or dark text, whichever reads better on the accent (shapes are drawn at ≥ 75 % opacity) */
function onAccent(accent: string | undefined): string {
  if (!accent) return '#ffffff';
  return contrastRatio('#ffffff', accent) >= contrastRatio('#14171c', accent) ? '#ffffff' : '#14171c';
}

function box(rect: SlideRect, type: SlideShape['shape']['type'], text: string, opts: SmartOpts, size: number, opacity = 1): SlideShape {
  const s = shapeEl({ x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.w), h: Math.round(rect.h) }, type);
  s.shape = { ...s.shape, fill: 'var(--accent)', stroke: 'none', strokeW: 0, opacity, text, textColor: onAccent(opts.accent), textSize: size, bold: true };
  return s;
}

const fit = (n: number, w: number, h: number, base: number) => Math.max(22, Math.min(base, Math.round(Math.min(w / Math.max(4, n * 0.55), h / 2.2))));

/** Shapes for the items, inside `r`. Items are shown in reading order (right to left when `rtl`). */
export function smartArt(kind: SmartKind, items: string[], r: SlideRect, opts: SmartOpts = {}): SlideEl[] {
  const def = SMART_KINDS.find((k) => k.id === kind)!;
  const list = items.slice(0, def.max);
  const n = list.length;
  if (n === 0) return [];
  const out: SlideEl[] = [];
  const longest = Math.max(...list.map((x) => x.length));
  const slot = (i: number, w: number, gap: number) => (opts.rtl ? r.x + r.w - (i + 1) * w - i * gap : r.x + i * (w + gap));

  if (kind === 'process') {
    const gap = 0;
    const w = r.w / n, h = Math.min(r.h, 260);
    const y = r.y + (r.h - h) / 2;
    list.forEach((t, i) => {
      const s = box({ x: slot(i, w, gap), y, w: w + (i < n - 1 ? 30 : 0), h }, 'chevron', t, opts, fit(longest, w * 0.7, h, 44), 1 - (i * 0.25) / Math.max(1, n - 1));
      if (opts.rtl) s.shape = { ...s.shape, rotate: 180 };
      out.push(s);
    });
    if (opts.rtl) out.forEach((e) => { /* chevrons point left; their text must stay upright */ if (e.kind === 'shape') e.shape = { ...e.shape, rotate: 0, type: 'arrowL' }; });
  } else if (kind === 'cards' || kind === 'timeline') {
    if (kind === 'cards') {
      const cols = n <= 3 ? n : n <= 4 ? 2 : n <= 6 ? 3 : 4;
      const rows = Math.ceil(n / cols), gap = 36;
      const w = (r.w - gap * (cols - 1)) / cols, h = Math.min(300, (r.h - gap * (rows - 1)) / rows);
      list.forEach((t, i) => {
        const col = i % cols, row = Math.floor(i / cols);
        const x = opts.rtl ? r.x + r.w - (col + 1) * w - col * gap : r.x + col * (w + gap);
        out.push(box({ x, y: r.y + row * (h + gap), w, h }, 'round', t, opts, fit(longest, w, h, 44)));
      });
    } else {
      const lineY = r.y + r.h / 2;
      const line = shapeEl({ x: r.x, y: lineY - 3, w: r.w, h: 6 }, 'rect');
      line.shape = { ...line.shape, fill: 'var(--text-3)', stroke: 'none', strokeW: 0 };
      out.push(line);
      const step = r.w / n;
      list.forEach((t, i) => {
        const cx = opts.rtl ? r.x + r.w - step * (i + 0.5) : r.x + step * (i + 0.5);
        const dot = shapeEl({ x: cx - 22, y: lineY - 22, w: 44, h: 44 }, 'ellipse');
        dot.shape = { ...dot.shape, fill: 'var(--accent)', stroke: 'none', strokeW: 0 };
        out.push(dot);
        const up = i % 2 === 0, h = 150, w = Math.min(step * 1.7, 420);
        out.push(textEl({ x: Math.round(cx - w / 2), y: Math.round(up ? lineY - 50 - h : lineY + 50), w: Math.round(w), h }, t, { size: fit(longest, w, h, 40), align: 'center', bold: true, color: 'text' }));
      });
    }
  } else if (kind === 'pyramid' || kind === 'funnel') {
    const gap = 10, h = (r.h - gap * (n - 1)) / n;
    list.forEach((t, i) => {
      // pyramid: the top level is narrow; funnel: the first stage is the widest
      const k = kind === 'pyramid' ? (i + 1) / n : 1 - i / n * 0.7;
      const w = Math.max(220, r.w * (kind === 'pyramid' ? 0.25 + 0.75 * k : k));
      const x = r.x + (r.w - w) / 2, y = r.y + i * (h + gap);
      out.push(box({ x, y, w, h }, kind === 'pyramid' && i === 0 ? 'triangle' : 'trapezoid', t, opts, fit(longest, w * 0.8, h, 42), 1 - (i * 0.25) / Math.max(1, n - 1)));
    });
    if (kind === 'funnel') out.forEach((e) => { if (e.kind === 'shape') e.shape = { ...e.shape, type: 'rect' }; });
  } else {
    // cycle: the steps sit on a circle, a small dot between neighbours shows the direction
    const d = Math.min(r.w, r.h), cx = r.x + r.w / 2, cy = r.y + r.h / 2, rad = d / 2 - 90;
    const bw = Math.min(340, Math.max(200, (2 * Math.PI * rad) / n * 0.95)), bh = 110;
    list.forEach((t, i) => {
      const a = (opts.rtl ? -1 : 1) * ((i / n) * 2 * Math.PI) - Math.PI / 2;
      out.push(box({ x: cx + rad * Math.cos(a) * 1.55 - bw / 2, y: cy + rad * Math.sin(a) - bh / 2, w: bw, h: bh }, 'round', t, opts, fit(longest, bw, bh, 36)));
      const b = a + (opts.rtl ? -1 : 1) * (Math.PI / n);
      const ar = shapeEl({ x: cx + rad * Math.cos(b) * 1.55 - 16, y: cy + rad * Math.sin(b) - 16, w: 32, h: 32 }, 'ellipse');
      ar.shape = { ...ar.shape, fill: 'var(--text-3)', stroke: 'none', strokeW: 0 };
      out.push(ar);
    });
  }
  return out;
}

const plain = (t: string) => t.replace(/\s+/g, ' ').trim();
/** Title of a slide: the title text, else the first text, else "" */
export function slideTitleOf(sl: { elements: SlideEl[] }): string {
  const t = sl.elements.find((e) => e.kind === 'text' && e.role === 'title') ?? sl.elements.find((e) => e.kind === 'text');
  return t && t.kind === 'text' ? plain(t.text).slice(0, 60) : '';
}

/**
 * An agenda slide for the deck: one button per slide (title + number) that jumps to that slide while presenting.
 * `offset` = how many slides will be inserted before them (the agenda itself), so the numbers and links stay right. Slides without a title are listed as "Slide N". Up to 8 entries (the first ones after `skip`), two columns when more than 4.
 */
export function agendaElements(slides: { elements: SlideEl[] }[], skip: Set<number>, heading: string, slideWord: string, rtl: boolean, offset = 0): SlideEl[] {
  const entries: { i: number; title: string }[] = [];
  slides.forEach((s, i) => { if (!skip.has(i) && entries.length < 8) entries.push({ i, title: slideTitleOf(s) || `${slideWord} ${i + 1 + offset}` }); });
  const out: SlideEl[] = [textEl({ x: 120, y: 80, w: 1680, h: 140 }, heading, { size: 76, bold: true, role: 'title' })];
  const cols = entries.length > 4 ? 2 : 1;
  const perCol = Math.ceil(entries.length / cols);
  const w = cols === 2 ? 810 : 1680, h = 100, gap = 24;
  entries.forEach((e, k) => {
    const col = Math.floor(k / perCol), row = k % perCol;
    const x = rtl ? 120 + (cols - 1 - col) * (w + 60) : 120 + col * (w + 60);
    const b = shapeEl({ x, y: 270 + row * (h + gap), w, h }, 'round');
    b.shape = { ...b.shape, fill: 'var(--accent)', stroke: 'none', strokeW: 0, text: `${e.i + 1 + offset}. ${e.title}`, textColor: '#ffffff', textSize: 40, bold: true };
    b.link = `#slide:${e.i + 1 + offset}`;
    out.push(b);
  });
  return out;
}
