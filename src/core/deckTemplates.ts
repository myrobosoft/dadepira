import { chartEl, makeSlide, shapeEl, textEl } from './slides';
import { tableEl } from './slideRich';
import type { Slide, SlideEl, SlideTheme } from './types';

export interface DeckTemplate { id: string; en: string; fa: string; descEn: string; descFa: string; theme: SlideTheme }
export const DECK_TEMPLATES: DeckTemplate[] = [
  { id: 'report', en: 'Report', fa: 'گزارش', descEn: 'Title, agenda, findings, chart, table, thanks', descFa: 'عنوان، فهرست، یافته‌ها، نمودار، جدول، پایان', theme: 'plain' },
  { id: 'status', en: 'Project status', fa: 'وضعیت پروژه', descEn: 'Summary, progress table, risks, next steps', descFa: 'خلاصه، جدول پیشرفت، ریسک‌ها، گام‌های بعدی', theme: 'soft' },
  { id: 'pitch', en: 'Proposal / pitch', fa: 'پیشنهاد / ارائهٔ فروش', descEn: 'Problem, solution, numbers, offer, next step', descFa: 'مسئله، راه‌حل، اعداد، پیشنهاد، گام بعد', theme: 'dividend' },
  { id: 'data', en: 'Data story', fa: 'روایت داده', descEn: 'Question, two charts, conclusion', descFa: 'پرسش، دو نمودار، نتیجه', theme: 'minimal' },
];

const L = 120, W = 1680;
const bar = (): SlideEl => { const b = shapeEl({ x: 0, y: 0, w: 1920, h: 16 }, 'rect'); return b; };
const side = (): SlideEl => shapeEl({ x: 0, y: 0, w: 18, h: 1080 }, 'rect');

/** A ready deck: theme, the slides with sample text in the right language, and the master items. */
export function buildDeck(id: string, fa: boolean, dashboard?: { dashboardId: string | null; widgetId: string | null }[]): { slides: Slide[]; master: SlideEl[]; theme: SlideTheme } {
  const tpl = DECK_TEMPLATES.find((x) => x.id === id) ?? DECK_TEMPLATES[0];
  const x = (en: string, f: string) => (fa ? f : en);
  const mk = (layout: Parameters<typeof makeSlide>[0], title: string, subtitle = '', body = '') => makeSlide(layout, { title, subtitle, body }, tpl.theme);
  const chart = (i: number) => chartEl({ x: L, y: 240, w: id === 'data' ? 810 : W, h: 760 }, dashboard?.[i]?.dashboardId ?? null, dashboard?.[i]?.widgetId ?? null);
  const slides: Slide[] = [];
  let master: SlideEl[] = [];
  if (id === 'report') {
    master = [bar()];
    slides.push(mk('title', x('Report title', 'عنوان گزارش'), x('Author · date', 'نویسنده · تاریخ')));
    slides.push(mk('content', x('Agenda', 'فهرست مطالب'), '', x('Background\nKey findings\nDetails\nNext steps', 'زمینه\nیافته‌های کلیدی\nجزئیات\nگام‌های بعدی')));
    slides[1].elements[1] = { ...slides[1].elements[1], list: 'number' } as SlideEl;
    slides.push(mk('twoCol', x('Key findings', 'یافته‌های کلیدی'), '', x('First point\nSecond point\nThird point', 'نکتهٔ اول\nنکتهٔ دوم\nنکتهٔ سوم')));
    const c = mk('chart', x('Trend', 'روند')); c.elements[1] = chart(0); slides.push(c);
    slides.push(mk('table', x('Details', 'جزئیات')));
    slides.push(mk('section', x('Thank you', 'سپاس'), x('Questions?', 'پرسش و پاسخ')));
  } else if (id === 'status') {
    master = [side(), textEl({ x: 1500, y: 28, w: 340, h: 50 }, x('Status report', 'گزارش وضعیت'), { size: 28, color: 'muted', align: 'end' })];
    slides.push(mk('title', x('Project name — status', 'نام پروژه — وضعیت'), x('Reporting period', 'دورهٔ گزارش')));
    slides.push(mk('twoCol', x('Summary', 'خلاصه'), '', x('Done this period\nOn track\nNeeds attention', 'انجام‌شده در این دوره\nطبق برنامه\nنیازمند توجه')));
    const t = mk('table', x('Progress', 'پیشرفت'));
    t.elements[1] = tableEl({ x: L, y: 270, w: W, h: 520 }, [[x('Task', 'کار'), x('Owner', 'مسئول'), x('Plan %', 'برنامه ٪'), x('Actual %', 'واقعی ٪'), x('Status', 'وضعیت')], [x('Task 1', 'کار ۱'), '', '100', '100', '✓'], [x('Task 2', 'کار ۲'), '', '60', '50', '!'], [x('Task 3', 'کار ۳'), '', '20', '20', '✓']], { size: 36 });
    slides.push(t);
    slides.push(mk('content', x('Risks and issues', 'ریسک‌ها و مشکلات'), '', x('Risk 1 — mitigation\nRisk 2 — mitigation', 'ریسک ۱ — اقدام کاهشی\nریسک ۲ — اقدام کاهشی')));
    slides.push(mk('content', x('Next steps', 'گام‌های بعدی'), '', x('Action — owner — date\nAction — owner — date', 'اقدام — مسئول — تاریخ\nاقدام — مسئول — تاریخ')));
  } else if (id === 'pitch') {
    master = [side()];
    slides.push(mk('title', x('Proposal title', 'عنوان پیشنهاد'), x('Prepared for …', 'تهیه‌شده برای …')));
    slides.push(mk('content', x('The problem', 'مسئله'), '', x('What hurts today\nWho is affected\nWhat it costs', 'چه چیزی امروز مشکل دارد\nچه کسانی تأثیر می‌پذیرند\nچه هزینه‌ای دارد')));
    slides.push(mk('imageText', x('Our solution', 'راه‌حل ما'), x('Picture', 'تصویر'), x('How it works\nWhy it is better\nWhat changes', 'چگونه کار می‌کند\nچرا بهتر است\nچه چیزی تغییر می‌کند')));
    const c = mk('chart', x('The numbers', 'اعداد')); c.elements[1] = chart(0); slides.push(c);
    slides.push(mk('quote', '', x('— a customer', '— یکی از مشتریان'), x('“A short quote that proves it works.”', '«نقل‌قول کوتاهی که اثربخشی را نشان می‌دهد.»')));
    slides.push(mk('section', x('Next step', 'گام بعد'), x('Contact · date', 'تماس · تاریخ')));
  } else {
    master = [bar()];
    slides.push(mk('title', x('What does the data say?', 'داده چه می‌گوید؟'), x('A short story in numbers', 'روایتی کوتاه با اعداد')));
    slides.push(mk('quote', '', '', x('The question we asked', 'پرسشی که پرسیدیم')));
    const c = mk('chart', x('Finding 1', 'یافتهٔ ۱')); c.elements[1] = chart(0); slides.push(c);
    const two = mk('twoCol', x('Two views', 'دو نگاه'), '', ''); two.elements.splice(1, 2, chart(0), { ...chart(1), rect: { x: L + 870, y: 240, w: 810, h: 760 } } as SlideEl); slides.push(two);
    slides.push(mk('content', x('Conclusion', 'نتیجه'), '', x('What we learned\nWhat we recommend', 'چه آموختیم\nچه پیشنهاد می‌کنیم')));
  }
  return { slides, master, theme: tpl.theme };
}
