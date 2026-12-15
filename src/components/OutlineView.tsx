import { useMemo } from 'react';
import { moveItem, makeSlide } from '../core/slides';
import { titleAdvice } from '../core/slideCheck';
import { outlineOf, setOutlineBody, setOutlineTitle } from '../core/outline';
import type { Presentation, Slide } from '../core/types';
import { Icon } from './Icon';
import { useSx } from './sheet/sxText';

/** Text-only view of a deck: one row per slide (title and main text). Good for writing the story first and for re-ordering. */
export function OutlineView({ pres, current, onChange, onOpen }: { pres: Presentation; current: number; onChange: (fn: (p: Presentation) => Presentation) => void; onOpen: (i: number) => void }) {
  const s = useSx();
  const rows = useMemo(() => outlineOf(pres.slides), [pres.slides]);
  const edit = (i: number, fn: (sl: Slide) => Slide) => onChange((p) => ({ ...p, slides: p.slides.map((sl, k) => (k === i ? fn(sl) : sl)) }));
  const move = (from: number, to: number) => { if (to >= 0 && to < pres.slides.length) onChange((p) => ({ ...p, slides: moveItem(p.slides, from, to) })); };
  const addAfter = (i: number) => onChange((p) => {
    const sl = makeSlide('content', { title: '', subtitle: '', body: '' }, p.slides[i]?.theme ?? 'plain');
    return { ...p, slides: [...p.slides.slice(0, i + 1), sl, ...p.slides.slice(i + 1)] };
  });
  const del = (i: number) => onChange((p) => (p.slides.length > 1 ? { ...p, slides: p.slides.filter((_, k) => k !== i) } : p));

  return (
    <div className="outline" data-testid="outline-view">
      <p className="hint">{s('Write the story here: one title per slide that states the point, and a few short bullets under it. Pictures, charts and layout are not shown.', 'روایت را اینجا بنویسید: برای هر اسلاید یک عنوان که نتیجه را بگوید و چند نکتهٔ کوتاه زیرش. تصویر، نمودار و چیدمان اینجا نمایش داده نمی‌شود.')}</p>
      {rows.map((r) => (
        <div key={pres.slides[r.slide].id} className={`outline-row${r.slide === current ? ' active' : ''}`} data-testid="outline-row">
          <button className="outline-n" onClick={() => onOpen(r.slide)} title={s('Open this slide', 'باز کردن این اسلاید')} aria-label={s(`Open slide ${r.slide + 1}`, `باز کردن اسلاید ${r.slide + 1}`)}>{r.slide + 1}</button>
          <div className="outline-fields">
            <input className="input outline-title" data-testid="outline-title" dir="auto" value={r.title} placeholder={s('Title (the main point)', 'عنوان (نتیجهٔ اصلی)')} aria-label={s(`Title of slide ${r.slide + 1}`, `عنوان اسلاید ${r.slide + 1}`)} onChange={(e) => edit(r.slide, (sl) => setOutlineTitle(sl, e.target.value))} />
            {(() => {
              const a = r.slide > 0 && r.slide < rows.length - 1 ? titleAdvice(r.title) : null;
              return a && <span className="hint" data-testid="outline-advice">{a === 'label' ? s('Just a topic. Try the point: “Sales grew 12% in Q4”.', 'فقط نام موضوع است. نتیجه را بنویسید: «فروش در فصل ۴ ، ۱۲٪ رشد کرد».') : s('Long for a title; one short sentence reads better.', 'برای عنوان بلند است؛ یک جملهٔ کوتاه بهتر خوانده می‌شود.')}</span>;
            })()}
            <textarea className="input outline-body" data-testid="outline-body" dir="auto" rows={Math.min(8, Math.max(2, r.body.split('\n').length))} value={r.body} placeholder={s('Short points, one per line', 'نکته‌های کوتاه، هر کدام در یک خط')} aria-label={s(`Text of slide ${r.slide + 1}`, `متن اسلاید ${r.slide + 1}`)} onChange={(e) => edit(r.slide, (sl) => setOutlineBody(sl, e.target.value))} />
            {r.hidden > 0 && <span className="hint">{s(`+${r.hidden} more text box(es) on this slide, not shown here`, `+${r.hidden} کادر متن دیگر در این اسلاید که اینجا نشان داده نمی‌شود`)}</span>}
          </div>
          <div className="outline-actions">
            <button className="btn ghost icon-only sm" data-testid="outline-up" disabled={r.slide === 0} onClick={() => move(r.slide, r.slide - 1)} aria-label={s('Move up', 'بالا')} title={s('Move up', 'بالا')}><Icon name="chevronUp" size={14} /></button>
            <button className="btn ghost icon-only sm" data-testid="outline-down" disabled={r.slide === rows.length - 1} onClick={() => move(r.slide, r.slide + 1)} aria-label={s('Move down', 'پایین')} title={s('Move down', 'پایین')}><Icon name="chevronDown" size={14} /></button>
            <button className="btn ghost icon-only sm" data-testid="outline-add" onClick={() => addAfter(r.slide)} aria-label={s('Add slide after', 'افزودن اسلاید بعد از این')} title={s('Add slide after', 'افزودن اسلاید بعد از این')}><Icon name="plus" size={14} /></button>
            <button className="btn ghost icon-only sm" data-testid="outline-del" disabled={rows.length <= 1} onClick={() => del(r.slide)} aria-label={s('Delete slide', 'حذف اسلاید')} title={s('Delete slide', 'حذف اسلاید')}><Icon name="trash" size={14} /></button>
          </div>
        </div>
      ))}
    </div>
  );
}
