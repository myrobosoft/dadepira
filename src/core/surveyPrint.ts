// A printable paper form generated from the questionnaire definition: numbered questions, tick boxes, the option codes
// that are typed during data entry, and a form-number box.
import { optionsOf, scaleRange } from './survey';
import type { Survey, SurveyQuestion } from './survey';

const esc = (x: string) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export interface PrintOptions {
  lang: 'fa' | 'en';
  /** print the option numbers (codes) next to the tick boxes */
  codes: boolean;
}

const TXT = {
  en: { formNo: 'Form no.', date: 'Date', one: 'Tick one answer', many: 'Tick all that apply', scale: (a: number, b: number) => `Circle or tick a number from ${a} to ${b}`, nps: 'How likely are you to recommend us? (0 = not at all, 10 = extremely)', num: 'Write a number', text: 'Write your answer', thanks: 'Thank you for your time.' },
  fa: { formNo: 'شمارهٔ فرم', date: 'تاریخ', one: 'یک گزینه را علامت بزنید', many: 'همهٔ موارد مرتبط را علامت بزنید', scale: (a: number, b: number) => `عددی از ${a} تا ${b} را علامت بزنید`, nps: 'با چه احتمالی ما را به دیگران پیشنهاد می‌کنید؟ (۰ = اصلاً، ۱۰ = حتماً)', num: 'یک عدد بنویسید', text: 'پاسخ خود را بنویسید', thanks: 'از وقتی که گذاشتید سپاسگزاریم.' },
};

function questionBody(q: SurveyQuestion, o: PrintOptions): string {
  const T = TXT[o.lang];
  if (q.type === 'single' || q.type === 'multi' || q.type === 'ordinal') {
    const opts = optionsOf(q);
    const long = opts.some((x) => x.length > 22) || opts.length > 5;
    const items = opts.map((x, i) => `<li><span class="box"></span>${o.codes ? `<span class="code">${i + 1}</span>` : ''}<span>${esc(x)}</span></li>`).join('');
    return `<div class="hint">${q.type === 'multi' ? T.many : T.one}</div><ul class="opts${long ? ' col' : ''}">${items}</ul>`;
  }
  if (q.type === 'likert' || q.type === 'nps') {
    const [lo, hi] = q.type === 'nps' ? [0, 10] : scaleRange(q);
    const cells: string[] = [];
    for (let v = lo; v <= hi && cells.length < 12; v++) cells.push(`<div class="cell"><span class="n">${v}</span><span class="box"></span></div>`);
    const a = q.anchors ?? ['', ''];
    return `<div class="hint">${q.type === 'nps' ? '' : T.scale(lo, hi)}</div><div class="scale">${cells.join('')}</div>${a[0] || a[1] ? `<div class="anch"><span>${esc(a[0])}</span><span>${esc(a[1])}</span></div>` : ''}`;
  }
  if (q.type === 'number') return `<div class="hint">${T.num}</div><div class="line short"></div>`;
  if (q.type === 'text') return `<div class="hint">${T.text}</div><div class="line"></div><div class="line"></div><div class="line"></div>`;
  return '';
}

/** A complete HTML document (A4, print-ready) for the questionnaire. */
export function surveyPrintHtml(sv: Survey, o: PrintOptions): string {
  const T = TXT[o.lang];
  const dir = o.lang === 'fa' ? 'rtl' : 'ltr';
  let n = 0;
  const blocks = sv.questions
    .filter((q) => q.type !== 'skip')
    .map((q) => { n++; return `<section class="q"><div class="qt"><b>${n}.</b> ${esc(q.label)}</div>${questionBody(q, o)}</section>`; })
    .join('\n');
  return `<!doctype html><html lang="${o.lang}" dir="${dir}"><head><meta charset="utf-8"><title>${esc(sv.name)}</title><style>
@page { size: A4; margin: 14mm; }
* { box-sizing: border-box; }
body { font-family: Tahoma, "Segoe UI", Vazirmatn, Arial, sans-serif; font-size: 12.5pt; color: #111; margin: 0; line-height: 1.5; }
header { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; border-bottom: 2px solid #111; padding-bottom: 8px; margin-bottom: 14px; }
h1 { font-size: 18pt; margin: 0 0 4px; }
.intro { font-size: 11pt; color: #333; white-space: pre-wrap; }
.meta { display: flex; flex-direction: column; gap: 6px; min-width: 150px; font-size: 10.5pt; }
.meta .field { border: 1.5px solid #111; border-radius: 4px; min-height: 26px; padding: 2px 8px; }
.q { break-inside: avoid; margin: 0 0 14px; padding-bottom: 10px; border-bottom: 1px dashed #bbb; }
.qt { font-size: 12.5pt; margin-bottom: 4px; }
.hint { font-size: 9.5pt; color: #555; margin-bottom: 5px; }
.opts { list-style: none; padding: 0; margin: 0; display: flex; flex-wrap: wrap; gap: 6px 22px; }
.opts.col { flex-direction: column; gap: 5px; }
.opts li { display: flex; align-items: center; gap: 6px; }
.box { display: inline-block; width: 15px; height: 15px; border: 1.5px solid #111; border-radius: 3px; flex: none; }
.code { font-size: 8.5pt; color: #666; min-width: 12px; text-align: center; }
.scale { display: flex; gap: 8px; flex-wrap: wrap; }
.cell { display: flex; flex-direction: column; align-items: center; gap: 2px; min-width: 30px; }
.cell .n { font-size: 10pt; }
.cell .box { width: 20px; height: 20px; border-radius: 50%; }
.anch { display: flex; justify-content: space-between; font-size: 9.5pt; color: #444; margin-top: 3px; }
.line { border-bottom: 1px solid #555; height: 24px; margin-top: 4px; }
.line.short { width: 40%; }
footer { text-align: center; font-size: 10pt; color: #555; margin-top: 10px; }
</style></head><body>
<header><div><h1>${esc(sv.name)}</h1>${sv.intro ? `<div class="intro">${esc(sv.intro)}</div>` : ''}</div>
<div class="meta"><div>${T.formNo}</div><div class="field"></div><div>${T.date}</div><div class="field"></div></div></header>
${blocks}
<footer>${T.thanks}</footer>
</body></html>`;
}
