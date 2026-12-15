import { isTitle } from './deckThemes';
import { textEl } from './slides';
import type { Slide, SlideText } from './types';

export interface OutlineRow {
  slide: number;
  title: string;
  /** the main text box of the slide, one bullet per line */
  body: string;
  titleId: string | null;
  bodyId: string | null;
  /** how many other text boxes the slide has that the outline does not show (columns, captions…) */
  hidden: number;
}

const texts = (s: Slide): SlideText[] => s.elements.filter((e): e is SlideText => e.kind === 'text');

/** The text box that holds the slide's main text: a bulleted body first, then any body, then a subtitle. */
function pickBody(s: Slide): SlideText | null {
  const t = texts(s).filter((e) => !isTitle(e));
  return t.find((e) => e.role === 'body' && e.list) ?? t.find((e) => e.role === 'body') ?? t.find((e) => e.role === 'subtitle') ?? t.find((e) => !e.role && e.size >= 28 && e.text.trim() !== '') ?? null;
}

export function outlineOf(slides: Slide[]): OutlineRow[] {
  return slides.map((s, i) => {
    const title = texts(s).find((e) => isTitle(e)) ?? null;
    const body = pickBody(s);
    const shown = (title ? 1 : 0) + (body ? 1 : 0);
    return { slide: i, title: title?.text ?? '', body: body?.text ?? '', titleId: title?.id ?? null, bodyId: body?.id ?? null, hidden: Math.max(0, texts(s).length - shown) };
  });
}

function setText(s: Slide, id: string, text: string): Slide {
  return { ...s, elements: s.elements.map((e) => (e.id === id && e.kind === 'text' ? { ...e, text } : e)) };
}

/** Change the slide's title; a slide without a title box gets one at the top (only when something is typed). */
export function setOutlineTitle(s: Slide, text: string): Slide {
  const row = outlineOf([s])[0];
  if (row.titleId) return setText(s, row.titleId, text);
  if (text.trim() === '') return s;
  const el = textEl({ x: 120, y: 80, w: 1680, h: 140 }, text, { size: 76, bold: true, role: 'title' });
  return { ...s, elements: [el, ...s.elements] };
}

/** Change the slide's main text; a slide without one gets a bulleted box under the title (only when something is typed). */
export function setOutlineBody(s: Slide, text: string): Slide {
  const row = outlineOf([s])[0];
  if (row.bodyId) return setText(s, row.bodyId, text);
  if (text.trim() === '') return s;
  const el = textEl({ x: 120, y: 260, w: 1680, h: 700 }, text, { size: 44, role: 'body', list: 'bullet' });
  return { ...s, elements: [...s.elements, el] };
}
