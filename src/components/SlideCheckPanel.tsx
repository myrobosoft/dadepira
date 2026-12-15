import { useMemo } from 'react';
import { checkDeck, LIMITS } from '../core/slideCheck';
import type { IssueKind, SlideIssue } from '../core/slideCheck';
import type { DeckTheme, Presentation } from '../core/types';
import { Modal } from './ui';
import { useSx } from './sheet/sxText';

/** Plain-language text of one issue (both languages). */
export function issueText(s: (en: string, fa: string) => string, i: SlideIssue): { what: string; fix: string } {
  const n = i.n ?? 0;
  const T: Record<IssueKind, { what: string; fix: string }> = {
    smallText: { what: s(`Text is small (${n}); the back row may not read it.`, `متن ریز است (${n})؛ ردیف عقب نمی‌خواند.`), fix: s(`Make it at least ${LIMITS.minBody}, or cut words.`, `حداقل ${LIMITS.minBody} کنید یا کلمه‌ها را کم کنید.`) },
    tooManyLines: { what: s(`${n} lines on one slide.`, `${n} خط روی یک اسلاید.`), fix: s(`Keep to ${LIMITS.maxLines} or split into two slides.`, `حداکثر ${LIMITS.maxLines} خط، یا اسلاید را دو بخش کنید.`) },
    longItem: { what: s(`A bullet has ${n} words; people read it instead of listening.`, `یک نکته ${n} کلمه است؛ مخاطب می‌خواند و گوش نمی‌دهد.`), fix: s('Shorten to a few words and say the rest aloud.', 'کوتاهش کنید و بقیه را بگویید.') },
    tooMuchText: { what: s(`${n} words on the slide.`, `${n} کلمه روی اسلاید.`), fix: s(`Aim for under ${LIMITS.maxSlideWords}; move detail to notes or a handout.`, `کمتر از ${LIMITS.maxSlideWords} کلمه؛ جزئیات را در یادداشت یا جزوه بگذارید.`) },
    lowContrast: { what: s(`Text colour is hard to see on the background (contrast ${n}:1).`, `رنگ متن روی زمینه کم‌دیده است (کنتراست ${n}:1).`), fix: s('Use a darker or lighter colour.', 'رنگ تیره‌تر یا روشن‌تر انتخاب کنید.') },
    noTitle: { what: s('This slide has no title.', 'این اسلاید عنوان ندارد.'), fix: s('Add a title that states the main point.', 'عنوانی بگذارید که نتیجهٔ اصلی را بگوید.') },
    wordTitle: { what: s('The title is just a topic.', 'عنوان فقط نام موضوع است.'), fix: s('Write the point instead, e.g. “Sales grew 12%”.', 'نتیجه را بنویسید، مثلاً «فروش ۱۲٪ رشد کرد».') },
    longTitle: { what: s(`The title has ${n} words; it reads like a paragraph.`, `عنوان ${n} کلمه است؛ مثل یک پاراگراف است.`), fix: s('Shorten it to one clear sentence.', 'به یک جملهٔ روشن کوتاهش کنید.') },
    noAlt: { what: s('This picture, chart or flowchart has no description.', 'این تصویر، نمودار یا فلوچارت توضیح ندارد.'), fix: s('Add alt text for people who cannot see it.', 'برای کسانی که نمی‌بینند متن جایگزین بنویسید.') },
    badAlt: { what: s('The picture description looks like a file name.', 'توضیح تصویر شبیه نام فایل است.'), fix: s('Describe what the picture shows instead.', 'به‌جایش بنویسید تصویر چه چیزی را نشان می‌دهد.') },
    offSlide: { what: s('Part of this item is outside the slide.', 'بخشی از این مورد بیرون از اسلاید است.'), fix: s('Move or resize it.', 'جابه‌جا یا کوچکش کنید.') },
  };
  return T[i.kind];
}

export function useDeckIssues(pres: Pick<Presentation, 'slides'> | null, themes: DeckTheme[]): SlideIssue[] {
  return useMemo(() => (pres ? checkDeck(pres, themes) : []), [pres, themes]);
}

/** List of slide problems; clicking one jumps to the slide and selects the element. */
export function SlideCheckPanel({ issues, onGo, onClose }: { issues: SlideIssue[]; onGo: (slide: number, elId: string | null) => void; onClose: () => void }) {
  const s = useSx();
  const bySlide = new Map<number, SlideIssue[]>();
  for (const i of issues) bySlide.set(i.slide, [...(bySlide.get(i.slide) ?? []), i]);
  return (
    <Modal title={s('Slide check', 'بررسی اسلایدها')} onClose={onClose}>
      <div data-testid="slide-check">
        {issues.length === 0 ? (
          <p className="hint" data-testid="check-ok">{s('No problems found. These are only simple rules of thumb, so read your slides once more as a viewer would.', 'مشکلی پیدا نشد. این‌ها فقط قاعده‌های سرانگشتی ساده‌اند؛ یک بار هم از دید مخاطب اسلایدها را بخوانید.')}</p>
        ) : (
          <>
            <p className="hint">{s('Suggestions only; nothing is blocked. Click one to go to it.', 'فقط پیشنهاد است و چیزی مسدود نمی‌شود. روی هر مورد بزنید تا به آن بروید.')}</p>
            {[...bySlide.entries()].map(([sl, list]) => (
              <section key={sl} className="check-slide">
                <h4>{s(`Slide ${sl + 1}`, `اسلاید ${sl + 1}`)}</h4>
                {list.map((it, k) => {
                  const m = issueText(s, it);
                  return (
                    <button key={k} className={`check-item ${it.level}`} data-testid="check-item" data-kind={it.kind} onClick={() => onGo(it.slide, it.elId)}>
                      <span aria-hidden="true">{it.level === 'warn' ? '⚠' : '💡'}</span>
                      <span dir="auto"><b>{m.what}</b> {m.fix}</span>
                    </button>
                  );
                })}
              </section>
            ))}
          </>
        )}
      </div>
    </Modal>
  );
}
