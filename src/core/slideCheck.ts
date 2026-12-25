import { contrastRatio, isTitle, resolveTheme } from './deckThemes';
import { slideTheme } from './slideBg';
import type { DeckTheme, Presentation, Slide, SlideEl, SlideText } from './types';
import { SLIDE_H, SLIDE_W } from './types';

export type IssueKind = 'smallText' | 'tooManyLines' | 'longItem' | 'tooMuchText' | 'lowContrast' | 'noTitle' | 'wordTitle' | 'longTitle' | 'noAlt' | 'badAlt' | 'offSlide';

export interface SlideIssue {
  slide: number;
  /** the element the problem is about (null = the slide as a whole) */
  elId: string | null;
  kind: IssueKind;
  /** warn: hard to read or cut off; tip: a suggestion */
  level: 'warn' | 'tip';
  /** numbers the message shows (size, words, lines, ratio) */
  n?: number;
}

/** Limits (slide units: the slide is 1920 × 1080). Kept in one place so the messages and the checks agree. */
export const LIMITS = { minBody: 28, minTable: 22, maxLines: 6, maxItemWords: 18, maxSlideWords: 80, contrast: 4.5, contrastLarge: 3, largeSize: 48 } as const;

/** "IMG_0042", "photo 3", "scan.jpg": a file name is not a description. */
export function looksLikeFileName(a: string): boolean {
  return /\.(png|jpe?g|gif|webp|svg|bmp|heic)$/i.test(a) || /^(img|dsc|image|photo|picture|screenshot|scan|pic)[\s_.-]*\d*$/i.test(a) || /^[\d_\s.-]+$/.test(a);
}

/** Titles that are fine as they are: they name a standard part of a talk, not a finding. */
const STRUCTURAL = /^(agenda|contents?|outline|questions?|q\s*&\s*a|thank\s*you|thanks|the\s*end|references?|appendix|فهرست|آژندا|پرسش(\s*و\s*پاسخ)?|سپاس|تشکر|ممنون|منابع|پیوست)\b/i;

/**
 * Is a slide title a bare topic ("Sales", "Q4 results") instead of a point ("Sales grew 12% in Q4")?
 * 'label': one or two words; 'long': more than 14 words (a paragraph, not a headline); null: fine.
 */
export function titleAdvice(title: string): 'label' | 'long' | null {
  const t = title.trim();
  if (!t || STRUCTURAL.test(t)) return null;
  const n = t.split(/\s+/).length;
  return n <= 2 ? 'label' : n > 14 ? 'long' : null;
}

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
const lines = (s: string) => s.split('\n').map((l) => l.trim()).filter(Boolean);

function textColor(th: DeckTheme, c: SlideText['color']): string {
  return c === 'muted' ? th.text3 : c === 'accent' ? th.accent : th.text;
}

/** Problems a viewer in the back row would notice on one slide. Nothing is blocked: these are warnings and tips. */
export function checkSlide(slide: Slide, index: number, customThemes: DeckTheme[] = [], total: number = Infinity): SlideIssue[] {
  const out: SlideIssue[] = [];
  const add = (kind: IssueKind, level: SlideIssue['level'], elId: string | null, n?: number) => out.push({ slide: index, elId, kind, level, n });
  const th = slideTheme(resolveTheme(slide.theme, customThemes), slide.bg);
  const bgEnds = th.bg.kind === 'solid' ? [th.bg.color] : [th.bg.from, th.bg.to];
  const texts = slide.elements.filter((e): e is SlideText => e.kind === 'text' && e.text.trim() !== '');
  let bodyWords = 0;

  for (const el of texts) {
    const title = isTitle(el);
    if (!title) bodyWords += words(el.text);
    if (!title && el.size < LIMITS.minBody) add('smallText', el.size < 22 ? 'warn' : 'tip', el.id, Math.round(el.size));
    const ls = lines(el.text);
    if (!title && ls.length > LIMITS.maxLines && (el.list || ls.length > LIMITS.maxLines + 2)) add('tooManyLines', 'warn', el.id, ls.length);
    if (!title && el.list) {
      const longest = Math.max(...ls.map(words));
      if (longest > LIMITS.maxItemWords) add('longItem', 'tip', el.id, longest);
    }
    const large = el.size >= LIMITS.largeSize || (el.bold && el.size >= 36);
    const need = large ? LIMITS.contrastLarge : LIMITS.contrast;
    const ratio = Math.min(...bgEnds.map((b) => contrastRatio(el.colorHex ?? textColor(th, el.color), b)));
    if (ratio < need) add('lowContrast', 'warn', el.id, Math.round(ratio * 10) / 10);
  }
  if (bodyWords > LIMITS.maxSlideWords) add('tooMuchText', 'warn', null, bodyWords);

  const titles = texts.filter(isTitle);
  const content = slide.elements.filter((e) => !(e.kind === 'text' && isTitle(e)));
  if (titles.length === 0 && slide.elements.length > 0) add('noTitle', 'tip', null);
  else if (index > 0 && content.length > 0) {
    const t = titles[0];
    const advice = t ? titleAdvice(t.text) : null;
    if (t && advice === 'label' && index < total - 1) add('wordTitle', 'tip', t.id, words(t.text));
    else if (t && advice === 'long') add('longTitle', 'tip', t.id, words(t.text));
  }

  for (const el of slide.elements as SlideEl[]) {
    if (el.kind === 'image') {
      const a = el.alt?.trim() ?? '';
      if (!a) add('noAlt', 'tip', el.id);
      else if (looksLikeFileName(a)) add('badAlt', 'tip', el.id);
    }
    if ((el.kind === 'chart' || el.kind === 'diagram') && !el.alt?.trim()) add('noAlt', 'tip', el.id);
    if (el.kind === 'table' && el.size < LIMITS.minTable) add('smallText', 'warn', el.id, Math.round(el.size));
    const r = el.rect;
    if (r.x < -8 || r.y < -8 || r.x + r.w > SLIDE_W + 8 || r.y + r.h > SLIDE_H + 8) add('offSlide', 'warn', el.id);
  }
  return out;
}

export function checkDeck(pres: Pick<Presentation, 'slides'>, customThemes: DeckTheme[] = []): SlideIssue[] {
  return pres.slides.flatMap((s, i) => checkSlide(s, i, customThemes, pres.slides.length));
}
