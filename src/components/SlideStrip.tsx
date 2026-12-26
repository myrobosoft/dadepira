import { useEffect, useRef, useSyncExternalStore } from 'react';
import { elementChips, stepElement } from '../core/slideStrip';
import type { SlideEl } from '../core/types';
import { useSx } from './sheet/sxText';

const QUERY = '(max-width: 800px)';
const media = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(QUERY) : null);

/** True on a phone-sized screen, and follows rotation / resizing. */
export function useNarrow(): boolean {
  return useSyncExternalStore(
    (f) => {
      const m = media();
      m?.addEventListener('change', f);
      return () => m?.removeEventListener('change', f);
    },
    () => media()?.matches ?? false,
  );
}

/** One button for the whole slide and one for every element, so nothing has to be hit on the small slide itself. */
export function SlideStrip({ elements, selected, fa, onSelect, onAddText }: { elements: SlideEl[]; selected: string | null; fa: boolean; onSelect: (id: string | null) => void; onAddText: () => void }) {
  const s = useSx();
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => { row.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' }); }, [selected]);
  const chip = (id: string | null, label: string, testid: string) => (
    <button key={id ?? 'slide'} type="button" className={`btn sm${selected === id ? ' primary' : ''}`} aria-pressed={selected === id} data-testid={testid} onClick={() => onSelect(id)}><bdi>{label}</bdi></button>
  );
  return (
    <div className="slide-strip" data-testid="slide-strip" role="toolbar" aria-label={s('Elements of this slide', 'عنصرهای این اسلاید')}>
      <button type="button" className="btn sm" data-testid="strip-prev" aria-label={s('Previous element', 'عنصر قبلی')} onClick={() => onSelect(stepElement(elements, selected, -1))}>{fa ? '›' : '‹'}</button>
      <div className="slide-strip-row" ref={row}>
        {chip(null, s('Whole slide', 'کل اسلاید'), 'strip-slide')}
        {elementChips(elements, fa).map((c) => chip(c.id, c.label, `strip-${c.kind}`))}
        <button type="button" className="btn sm ghost" data-testid="strip-add-text" onClick={onAddText}>＋ {s('Text', 'متن')}</button>
      </div>
      <button type="button" className="btn sm" data-testid="strip-next" aria-label={s('Next element', 'عنصر بعدی')} onClick={() => onSelect(stepElement(elements, selected, 1))}>{fa ? '‹' : '›'}</button>
    </div>
  );
}
