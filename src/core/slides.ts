import { defaultShape } from './shapes';
import type { ShapeType } from './shapes';
import { uid } from './ids';
import { SLIDE_H, SLIDE_W } from './types';
import type { DashFilter, Presentation, Slide, SlideApp, SlideChart, SlideDiagram, SlideEl, SlideRect, SlideShape, SlideText, SlideTheme } from './types';

export type SlideLayout = 'title' | 'content' | 'chart' | 'blank' | 'section' | 'twoCol' | 'imageText' | 'table' | 'quote' | 'threeCol' | 'compare' | 'agenda' | 'bigNumber' | 'kpi3' | 'thanks' | 'titleOnly' | 'fullPicture';
export const SLIDE_LAYOUTS: SlideLayout[] = ['title', 'content', 'chart', 'blank', 'section', 'twoCol', 'imageText', 'table', 'quote', 'threeCol', 'compare', 'agenda', 'bigNumber', 'kpi3', 'thanks', 'titleOnly', 'fullPicture'];
/** Names of the layouts added after the first four (those use the translation table). */
export const LAYOUT_LABELS: Partial<Record<SlideLayout, [string, string]>> = {
  section: ['Section header', 'سرفصل بخش'], twoCol: ['Two columns', 'دو ستون'], imageText: ['Picture and text', 'تصویر و متن'], table: ['Title and table', 'عنوان و جدول'], quote: ['Quote', 'نقل‌قول'],
  threeCol: ['Three columns', 'سه ستون'], compare: ['Compare two', 'مقایسهٔ دو مورد'], agenda: ['Agenda', 'فهرست مطالب'], bigNumber: ['Big number', 'عدد بزرگ'], kpi3: ['Three key numbers', 'سه شاخص کلیدی'], thanks: ['Thank you', 'پایان / تشکر'], titleOnly: ['Title only', 'فقط عنوان'], fullPicture: ['Full-slide picture', 'تصویر تمام‌صفحه'],
};

const MARGIN = 120;
const MIN = 40;

export function textEl(rect: SlideRect, text: string, patch: Partial<SlideText> = {}): SlideText {
  return { id: uid('el'), kind: 'text', rect, text, size: 40, bold: false, italic: false, align: 'start', color: 'text', ...patch };
}

export function chartEl(rect: SlideRect, dashboardId: string | null = null, widgetId: string | null = null): SlideChart {
  return { id: uid('el'), kind: 'chart', rect, dashboardId, widgetId };
}

export function diagramEl(rect: SlideRect, code: string): SlideDiagram {
  return { id: uid('el'), kind: 'diagram', rect, code };
}

export function shapeEl(rect: SlideRect, type: ShapeType): SlideShape {
  return { id: uid('el'), kind: 'shape', rect, shape: defaultShape(type) };
}

export function appEl(rect: SlideRect, appId: string | null = null): SlideApp {
  return { id: uid('el'), kind: 'app', rect, appId };
}

/** The filters that apply to the charts of a slide, beyond the dashboard's own: deck first, then slide. */
export function slideFilters(deck: DashFilter[] | undefined, slide: Pick<Slide, 'filters'>): DashFilter[] {
  return [...(deck ?? []), ...(slide.filters ?? [])];
}

/** Ids of the saved queries that feed the charts of the given slides (to offer their columns in the filter dialog). */
export function deckQueryIds(pres: Pick<Presentation, 'slides'>, dashboards: { id: string; widgets: { id: string; queryId: string | null }[] }[], only?: Slide): string[] {
  const out = new Set<string>();
  for (const sl of only ? [only] : pres.slides) {
    for (const e of sl.elements) {
      if (e.kind !== 'chart') continue;
      const q = dashboards.find((d) => d.id === e.dashboardId)?.widgets.find((x) => x.id === e.widgetId)?.queryId;
      if (q) out.add(q);
    }
  }
  return [...out];
}

/** Builds a slide from a layout. `texts` are the placeholder strings (localised by the caller). */
export function makeSlide(layout: SlideLayout, texts: { title: string; subtitle: string; body: string }, theme: SlideTheme = 'plain'): Slide {
  const els: SlideEl[] = [];
  const W = SLIDE_W - MARGIN * 2;
  if (layout === 'title') {
    els.push(textEl({ x: MARGIN, y: 340, w: W, h: 190 }, texts.title, { size: 110, bold: true, align: 'center', role: 'title' }));
    els.push(textEl({ x: MARGIN, y: 560, w: W, h: 100 }, texts.subtitle, { size: 48, align: 'center', color: 'muted', role: 'subtitle' }));
  } else if (layout === 'content') {
    els.push(textEl({ x: MARGIN, y: 80, w: W, h: 140 }, texts.title, { size: 76, bold: true, role: 'title' }));
    els.push(textEl({ x: MARGIN, y: 260, w: W, h: 700 }, texts.body, { size: 46, role: 'body' }));
  } else if (layout === 'chart') {
    els.push(textEl({ x: MARGIN, y: 60, w: W, h: 120 }, texts.title, { size: 68, bold: true, role: 'title' }));
    els.push(chartEl({ x: MARGIN, y: 210, w: W, h: 780 }));
  }
  else if (layout === 'section') {
    els.push(shapeEl({ x: MARGIN, y: 470, w: 220, h: 12 }, 'rect'));
    els.push(textEl({ x: MARGIN, y: 500, w: W, h: 190 }, texts.title, { size: 96, bold: true, role: 'title' }));
    els.push(textEl({ x: MARGIN, y: 700, w: W, h: 100 }, texts.subtitle, { size: 44, color: 'muted', role: 'subtitle' }));
  } else if (layout === 'twoCol') {
    els.push(textEl({ x: MARGIN, y: 80, w: W, h: 140 }, texts.title, { size: 76, bold: true, role: 'title' }));
    els.push(textEl({ x: MARGIN, y: 260, w: 810, h: 700 }, texts.body, { size: 42, role: 'body', list: 'bullet' }));
    els.push(textEl({ x: MARGIN + 870, y: 260, w: 810, h: 700 }, texts.body, { size: 42, role: 'body', list: 'bullet' }));
  } else if (layout === 'imageText') {
    els.push(textEl({ x: MARGIN, y: 80, w: W, h: 140 }, texts.title, { size: 76, bold: true, role: 'title' }));
    els.push(textEl({ x: MARGIN, y: 260, w: 800, h: 700 }, texts.body, { size: 42, role: 'body', list: 'bullet' }));
    const ph = shapeEl({ x: MARGIN + 880, y: 260, w: 800, h: 700 }, 'rect');
    ph.shape = { ...ph.shape, fill: 'none', stroke: 'var(--text-3)', strokeW: 4, dash: 'dashed', text: texts.subtitle, textColor: 'var(--text-3)', textSize: 40 };
    els.push(ph);
  } else if (layout === 'table') {
    els.push(textEl({ x: MARGIN, y: 80, w: W, h: 140 }, texts.title, { size: 76, bold: true, role: 'title' }));
    els.push({ id: uid('el'), kind: 'table', rect: { x: MARGIN, y: 270, w: W, h: 520 }, cells: [['A', 'B', 'C'], ['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9']], header: true, zebra: true, size: 38 });
  } else if (layout === 'quote') {
    els.push(textEl({ x: MARGIN + 100, y: 250, w: W - 200, h: 440 }, texts.body, { size: 72, italic: true, align: 'center' }));
    els.push(textEl({ x: MARGIN + 100, y: 740, w: W - 200, h: 90 }, texts.subtitle, { size: 40, align: 'center', color: 'accent', role: 'subtitle' }));
  } else if (layout === 'threeCol') {
    els.push(textEl({ x: MARGIN, y: 80, w: W, h: 140 }, texts.title, { size: 76, bold: true, role: 'title' }));
    for (let i = 0; i < 3; i++) els.push(textEl({ x: MARGIN + i * 580, y: 260, w: 520, h: 700 }, texts.body, { size: 38, role: 'body', list: 'bullet' }));
  } else if (layout === 'compare') {
    els.push(textEl({ x: MARGIN, y: 80, w: W, h: 140 }, texts.title, { size: 76, bold: true, role: 'title' }));
    for (let i = 0; i < 2; i++) {
      const x = MARGIN + i * 870;
      els.push(textEl({ x, y: 250, w: 810, h: 100 }, texts.subtitle, { size: 50, bold: true, color: 'accent' }));
      els.push(shapeEl({ x, y: 355, w: 810, h: 6 }, 'rect'));
      els.push(textEl({ x, y: 390, w: 810, h: 570 }, texts.body, { size: 40, role: 'body', list: 'bullet' }));
    }
  } else if (layout === 'agenda') {
    els.push(textEl({ x: MARGIN, y: 80, w: W, h: 140 }, texts.title, { size: 76, bold: true, role: 'title' }));
    for (let i = 0; i < 5; i++) {
      const n = shapeEl({ x: MARGIN, y: 270 + i * 140, w: 90, h: 90 }, 'ellipse');
      n.shape = { ...n.shape, fill: 'var(--accent)', stroke: 'none', strokeW: 0, text: String(i + 1), textColor: '#ffffff', textSize: 44, bold: true };
      els.push(n);
      els.push(textEl({ x: MARGIN + 130, y: 270 + i * 140, w: W - 130, h: 90 }, texts.subtitle, { size: 46 }));
    }
  } else if (layout === 'bigNumber') {
    els.push(textEl({ x: MARGIN, y: 200, w: W, h: 340 }, '۱۲۳', { size: 260, bold: true, align: 'center', color: 'accent' }));
    els.push(textEl({ x: MARGIN, y: 580, w: W, h: 130 }, texts.title, { size: 70, bold: true, align: 'center', role: 'title' }));
    els.push(textEl({ x: MARGIN + 200, y: 730, w: W - 400, h: 110 }, texts.subtitle, { size: 42, align: 'center', color: 'muted', role: 'subtitle' }));
  } else if (layout === 'kpi3') {
    els.push(textEl({ x: MARGIN, y: 80, w: W, h: 140 }, texts.title, { size: 76, bold: true, role: 'title' }));
    for (let i = 0; i < 3; i++) {
      const x = MARGIN + i * 580;
      const card = shapeEl({ x, y: 290, w: 520, h: 520 }, 'round');
      card.shape = { ...card.shape, fill: 'var(--surface)', stroke: 'var(--border)', strokeW: 3 };
      els.push(card);
      els.push(textEl({ x: x + 20, y: 340, w: 480, h: 240 }, '۰۰۰', { size: 150, bold: true, align: 'center', color: 'accent' }));
      els.push(textEl({ x: x + 20, y: 600, w: 480, h: 160 }, texts.subtitle, { size: 40, align: 'center', color: 'muted' }));
    }
  } else if (layout === 'thanks') {
    els.push(textEl({ x: MARGIN, y: 330, w: W, h: 230 }, texts.title, { size: 140, bold: true, align: 'center', role: 'title' }));
    els.push(shapeEl({ x: SLIDE_W / 2 - 110, y: 600, w: 220, h: 12 }, 'rect'));
    els.push(textEl({ x: MARGIN, y: 650, w: W, h: 100 }, texts.subtitle, { size: 46, align: 'center', color: 'muted', role: 'subtitle' }));
  } else if (layout === 'titleOnly') {
    els.push(textEl({ x: MARGIN, y: 80, w: W, h: 140 }, texts.title, { size: 76, bold: true, role: 'title' }));
  } else if (layout === 'fullPicture') {
    const ph = shapeEl({ x: 0, y: 0, w: SLIDE_W, h: SLIDE_H }, 'rect');
    ph.shape = { ...ph.shape, fill: 'none', stroke: 'var(--text-3)', strokeW: 4, dash: 'dashed', text: texts.subtitle, textColor: 'var(--text-3)', textSize: 44 };
    els.push(ph);
  }
  return { id: uid('sl'), theme, elements: els, notes: '' };
}

export function clampSlideRect(r: SlideRect): SlideRect {
  const w = Math.min(SLIDE_W, Math.max(MIN, r.w));
  const h = Math.min(SLIDE_H, Math.max(MIN, r.h));
  return { x: Math.min(SLIDE_W - w, Math.max(0, r.x)), y: Math.min(SLIDE_H - h, Math.max(0, r.y)), w, h };
}

export function cloneSlide(s: Slide): Slide {
  return { ...s, id: uid('sl'), filters: s.filters?.map((f) => ({ ...f, id: uid('flt'), values: [...f.values] })), elements: s.elements.map((e) => ({ ...e, id: uid('el'), rect: { ...e.rect } })) };
}

export function moveItem<T>(items: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) return items;
  const out = items.slice();
  const [x] = out.splice(from, 1);
  out.splice(to, 0, x);
  return out;
}
