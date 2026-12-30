import { useMemo } from 'react';
import { projectHealth } from '../core/projectHealth';
import type { HealthItem, HealthKind } from '../core/projectHealth';
import { fixArabicLetters, setView } from '../store/actions';
import { useStore } from '../store/store';
import type { View } from '../store/store';
import { Modal } from './ui';
import { useSx } from './sheet/sxText';

/** Plain-language text of one item (both languages). */
export function healthText(s: (en: string, fa: string) => string, i: HealthItem): { what: string; fix: string } {
  const n = i.count;
  const T: Record<HealthKind, { what: string; fix: string }> = {
    sheetError: { what: s(`${n} cell(s) show an error.`, `${n} خانه خطا نشان می‌دهد.`), fix: s('Open the sheet and use Error checking; totals that include them are wrong.', 'برگه را باز کنید و «بررسی خطا» را بزنید؛ جمع‌هایی که شامل آن‌ها هستند درست نیستند.') },
    sheetBrokenRef: { what: s(`${n} formula(s) point at a deleted cell or sheet.`, `${n} فرمول به خانه یا برگهٔ حذف‌شده اشاره می‌کند.`), fix: s('Rewrite the reference.', 'ارجاع را دوباره بنویسید.') },
    sheetTextNum: { what: s(`${n} number(s) are stored as text.`, `${n} عدد به‌صورت متن ذخیره شده است.`), fix: s('They are skipped by SUM and charts; convert them with Error checking.', 'SUM و نمودارها آن‌ها را نمی‌بینند؛ با «بررسی خطا» تبدیلشان کنید.') },
    sheetFormulaText: { what: s(`${n} formula(s) were typed as text.`, `${n} فرمول به‌صورت متن وارد شده است.`), fix: s('They show the formula instead of a result.', 'به‌جای نتیجه خود فرمول دیده می‌شود.') },
    sheetInconsistent: { what: s(`${n} formula(s) differ from their neighbours.`, `${n} فرمول با همسایه‌هایش فرق دارد.`), fix: s('Check they are meant to differ.', 'ببینید عمدی است یا نه.') },
    sheetHardcoded: { what: s(`${n} typed number(s) sit among formulas.`, `${n} عدد دستی میان فرمول‌ها نشسته است.`), fix: s('They will not update when the data changes.', 'با عوض شدن داده به‌روز نمی‌شوند.') },
    tableDesign: { what: s(`${n} value(s) break this table's own rules.`, `${n} مقدار قواعد خودِ این جدول را نقض می‌کند.`), fix: s('Open the table design to see which.', 'طراحی جدول را باز کنید تا ببینید کدام.') },
    tableDuplicates: { what: s(`${n} row(s) are exact copies of another row.`, `${n} ردیف نسخهٔ عیناً تکراری ردیف دیگری است.`), fix: s('Counts and totals may be inflated; remove them if they are not real.', 'شمارش و جمع‌ها ممکن است زیاد درآیند؛ اگر واقعی نیستند حذفشان کنید.') },
    arabicLetters: { what: s(`${n} cell(s) use the Arabic ي / ك.`, `${n} خانه «ي» یا «ك» عربی دارد.`), fix: s('“علي” and “علی” are counted and searched as two words; the button below changes them all.', '«علي» و «علی» دو کلمهٔ جدا شمرده و جست‌وجو می‌شوند؛ دکمهٔ پایین همه را درست می‌کند.') },
    orphans: { what: s(`${n} row(s) refer to something that does not exist.`, `${n} ردیف به چیزی اشاره می‌کند که وجود ندارد.`), fix: s('Fix the value or add the missing parent row.', 'مقدار را درست کنید یا ردیف اصلی را اضافه کنید.') },
    queryMissingTable: { what: s('This query reads a table that no longer exists.', 'این پرسمان جدولی را می‌خواند که دیگر وجود ندارد.'), fix: s('Charts built on it show nothing; pick another table.', 'نمودارهای وابسته به آن خالی‌اند؛ جدول دیگری انتخاب کنید.') },
    widgetMissingQuery: { what: s(`${n} chart(s) use a deleted query.`, `${n} نمودار از پرسمانِ حذف‌شده استفاده می‌کند.`), fix: s('Edit them and choose a query.', 'ویرایششان کنید و پرسمان انتخاب کنید.') },
  };
  return T[i.kind];
}

const VIEW: Record<HealthItem['area'], View> = { sheets: 'sheets', data: 'data', relations: 'relations', query: 'query', dashboard: 'dashboard' };

/** One list of everything that may make the project's numbers wrong. Read-only. */
export function ProjectHealthDialog({ onClose }: { onClose: () => void }) {
  const s = useSx();
  const lang = useStore((x) => x.lang);
  const sheets = useStore((x) => x.sheets);
  const tables = useStore((x) => x.tables);
  const relations = useStore((x) => x.relations);
  const queries = useStore((x) => x.queries);
  const dashboards = useStore((x) => x.dashboards);
  const items = useMemo(() => projectHealth({ sheets, tables, relations, queries, dashboards }, lang === 'fa'), [sheets, tables, relations, queries, dashboards, lang]);
  const areaName = (a: HealthItem['area']) => ({ sheets: s('Sheet', 'برگه'), data: s('Table', 'جدول'), relations: s('Relation', 'رابطه'), query: s('Query', 'پرسمان'), dashboard: s('Dashboard', 'داشبورد') })[a];
  return (
    <Modal title={s('Project check', 'بررسی پروژه')} onClose={onClose}>
      <div data-testid="health">
        {items.length === 0 ? (
          <p className="hint" data-testid="check-ok">{s('No problems found in sheets, tables, relations, queries or dashboards. These are only simple checks, so look at your key numbers once yourself.', 'در برگه‌ها، جدول‌ها، رابطه‌ها، پرسمان‌ها و داشبوردها مشکلی پیدا نشد. این‌ها فقط بررسی‌های ساده‌اند؛ عددهای مهم را یک بار خودتان هم ببینید.')}</p>
        ) : (
          <>
            <p className="hint">{s('Read-only: nothing is changed. Click one to go to that part.', 'فقط خواندنی است و چیزی عوض نمی‌شود. روی هر مورد بزنید تا به آن بخش بروید.')}</p>
            {items.some((it) => it.kind === 'arabicLetters') && (
              <p><button type="button" className="btn" data-testid="fix-letters" onClick={() => fixArabicLetters()}>{s('Change ي / ك to Persian ی / ک everywhere', 'تبدیل «ي» و «ك» عربی به فارسی در همه‌جا')}</button></p>
            )}
            {items.map((it, k) => {
              const m = healthText(s, it);
              return (
                <button key={k} className={`check-item ${it.level}`} data-testid="check-item" data-kind={it.kind} onClick={() => { setView(VIEW[it.area]); onClose(); }}>
                  <span aria-hidden="true">{it.level === 'warn' ? '⚠' : '💡'}</span>
                  <span dir="auto"><b>{areaName(it.area)} «{it.where}»:</b> {m.what} {m.fix}{it.example && <> <i className="check-snip">{it.example}</i></>}</span>
                </button>
              );
            })}
          </>
        )}
      </div>
    </Modal>
  );
}
