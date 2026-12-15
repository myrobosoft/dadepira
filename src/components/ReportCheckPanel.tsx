import { REPORT_LIMITS } from '../core/reportCheck';
import type { ReportIssue, ReportIssueKind } from '../core/reportCheck';
import { Modal } from './ui';
import { useSx } from './sheet/sxText';

/** Plain-language text of one report issue (both languages). */
export function reportIssueText(s: (en: string, fa: string) => string, i: ReportIssue): { what: string; fix: string } {
  const n = i.n ?? 0;
  const T: Record<ReportIssueKind, { what: string; fix: string }> = {
    noHeadings: { what: s(`${n} words with almost no headings.`, `${n} کلمه، تقریباً بدون عنوان.`), fix: s('Split it into sections with headings so readers can find their way.', 'آن را به بخش‌هایی با عنوان تقسیم کنید تا خواننده راهش را پیدا کند.') },
    noSummary: { what: s('The report has no summary at the start.', 'گزارش در ابتدا خلاصه ندارد.'), fix: s('Add a short “Summary” with the main result and what to do; many readers read only that.', 'یک «خلاصه» کوتاه با نتیجهٔ اصلی و کار پیشنهادی اضافه کنید؛ خیلی‌ها فقط همان را می‌خوانند.') },
    longSummary: { what: s(`The summary has ${n} words.`, `خلاصه ${n} کلمه است.`), fix: s(`Keep it under ${REPORT_LIMITS.maxSummary} words (about half a page); move detail to the sections.`, `کمتر از ${REPORT_LIMITS.maxSummary} کلمه (حدود نیم صفحه)؛ جزئیات را به بخش‌ها ببرید.`) },
    topicHeading: { what: s('The heading is just a topic.', 'عنوان فقط نام موضوع است.'), fix: s('State the finding instead, e.g. “Sales grew 12% in Q4”.', 'نتیجه را بنویسید، مثلاً «فروش در فصل چهارم ۱۲٪ رشد کرد».') },
    longHeading: { what: s(`The heading has ${n} words; it reads like a paragraph.`, `عنوان ${n} کلمه است؛ مثل یک پاراگراف است.`), fix: s('Shorten it to one clear sentence.', 'به یک جملهٔ روشن کوتاهش کنید.') },
    longParagraph: { what: s(`A paragraph has ${n} words.`, `یک پاراگراف ${n} کلمه است.`), fix: s(`Aim for under ${REPORT_LIMITS.maxParagraph}; one idea per paragraph.`, `کمتر از ${REPORT_LIMITS.maxParagraph}؛ در هر پاراگراف یک فکر.`) },
    veryLongParagraph: { what: s(`A paragraph has ${n} words; it is hard to scan.`, `یک پاراگراف ${n} کلمه است؛ مرورش سخت است.`), fix: s('Split it, or turn parts into a list or table.', 'آن را تقسیم کنید یا بخشی را به فهرست یا جدول تبدیل کنید.') },
    noAlt: { what: s('A picture or chart has no description.', 'یک تصویر یا نمودار توضیح ندارد.'), fix: s('Add alt text for people who cannot see it.', 'برای کسانی که نمی‌بینند متن جایگزین بنویسید.') },
    badAlt: { what: s('A picture description looks like a file name.', 'توضیح یک تصویر شبیه نام فایل است.'), fix: s('Describe what the picture shows instead.', 'به‌جایش بنویسید تصویر چه چیزی را نشان می‌دهد.') },
  };
  return T[i.kind];
}

/** List of report problems; clicking one with text scrolls to it in the editor. */
export function ReportCheckPanel({ issues, onGo, onClose }: { issues: ReportIssue[]; onGo: (snippet: string) => void; onClose: () => void }) {
  const s = useSx();
  return (
    <Modal title={s('Report check', 'بررسی گزارش')} onClose={onClose}>
      <div data-testid="report-check">
        {issues.length === 0 ? (
          <p className="hint" data-testid="check-ok">{s('No problems found. These are only simple rules of thumb, so read your report once more as a reader would.', 'مشکلی پیدا نشد. این‌ها فقط قاعده‌های سرانگشتی ساده‌اند؛ یک بار هم از دید خواننده گزارش را بخوانید.')}</p>
        ) : (
          <>
            <p className="hint">{s('Suggestions only; nothing is blocked. Click one to go to it.', 'فقط پیشنهاد است و چیزی مسدود نمی‌شود. روی هر مورد بزنید تا به آن بروید.')}</p>
            {issues.map((it, k) => {
              const m = reportIssueText(s, it);
              return (
                <button key={k} className={`check-item ${it.level}`} data-testid="check-item" data-kind={it.kind} disabled={!it.snippet} onClick={() => onGo(it.snippet)}>
                  <span aria-hidden="true">{it.level === 'warn' ? '⚠' : '💡'}</span>
                  <span dir="auto"><b>{m.what}</b> {m.fix}{it.snippet && <> <i className="check-snip">«{it.snippet}»</i></>}</span>
                </button>
              );
            })}
          </>
        )}
      </div>
    </Modal>
  );
}
