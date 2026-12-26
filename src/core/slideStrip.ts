// The row of element buttons under the slide on a phone: a name for every element, and previous / next.
import type { SlideEl } from './types';

const NAMES: Record<SlideEl['kind'], [string, string]> = { text: ['Text', 'متن'], chart: ['Chart', 'نمودار'], app: ['App', 'برنامه'], diagram: ['Flowchart', 'فلوچارت'], shape: ['Shape', 'شکل'], image: ['Picture', 'تصویر'], table: ['Table', 'جدول'] };
const MAX = 14;

function ownText(el: SlideEl): string {
  const t = el.kind === 'text' ? el.text : el.kind === 'shape' ? el.shape.text ?? '' : '';
  const line = t.trim().split('\n')[0];
  return line.length > MAX ? `${line.slice(0, MAX).trimEnd()}…` : line;
}

export function elementChips(els: SlideEl[], fa: boolean): { id: string; kind: SlideEl['kind']; label: string }[] {
  const name = (e: SlideEl) => NAMES[e.kind][fa ? 1 : 0];
  const total: Record<string, number> = {};
  for (const e of els) if (!ownText(e)) total[e.kind] = (total[e.kind] ?? 0) + 1;
  const seen: Record<string, number> = {};
  return els.map((e) => {
    const own = ownText(e);
    if (own) return { id: e.id, kind: e.kind, label: own };
    const n = (seen[e.kind] = (seen[e.kind] ?? 0) + 1);
    return { id: e.id, kind: e.kind, label: total[e.kind] > 1 ? `${name(e)} ${fa ? n.toLocaleString('fa-IR') : n}` : name(e) };
  });
}

/** The next (+1) or previous (-1) stop: null is the whole slide, then every element in drawing order. */
export function stepElement(els: SlideEl[], selected: string | null, dir: 1 | -1): string | null {
  const stops: (string | null)[] = [null, ...els.map((e) => e.id)];
  const i = Math.max(0, stops.indexOf(selected));
  return stops[(i + dir + stops.length) % stops.length];
}
