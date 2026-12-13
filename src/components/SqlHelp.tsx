// A searchable reference of the SQL functions available in the query editor; clicking one inserts it at the caret.
import { useMemo, useState } from 'react';
import { useStore } from '../store/store';
import { Modal } from './ui';

export interface Item {
  sig: string;
  en: string;
  fa: string;
  /** text inserted at the caret (default: sig) */
  ins?: string;
}
export interface Group {
  id: string;
  en: string;
  fa: string;
  items: Item[];
}

export const GROUPS: Group[] = [
  {
    id: 'mcdm',
    en: 'Multi-criteria decisions',
    fa: 'تصمیم‌گیری چندمعیاره',
    items: [
      { sig: "MCDM_RANK(method, table, altCol, critCols, types, weights, alt)", en: 'rank of an alternative; method saw/waspas/topsis/vikor/promethee/electre; weights equal/entropy/critic or numbers', fa: 'رتبهٔ یک گزینه؛ روش saw/waspas/topsis/vikor/promethee/electre؛ وزن equal/entropy/critic یا عددها', ins: "MCDM_RANK('topsis', 'T', 'name', 'price,quality', 'cost,benefit', 'equal', name)" },
      { sig: "MCDM_SCORE(method, table, altCol, critCols, types, weights, alt)", en: 'score of an alternative (same arguments)', fa: 'امتیاز یک گزینه (همان آرگومان‌ها)', ins: "MCDM_SCORE('topsis', 'T', 'name', 'price,quality', 'cost,benefit', '0.6,0.4', name)" },
      { sig: "DECISION_RANK(decisionName, alt)", en: 'rank of an alternative in a saved decision', fa: 'رتبهٔ یک گزینه در تصمیم ذخیره‌شده', ins: "DECISION_RANK('Supplier choice', name)" },
      { sig: "TREE_EMV(treeName)", en: 'expected value of a saved decision tree', fa: 'امید ریاضی یک درخت تصمیم ذخیره‌شده', ins: "TREE_EMV('Plant size')" },
      { sig: "TREE_BEST(treeName)", en: 'best first choice of a saved decision tree', fa: 'بهترین انتخاب اول یک درخت تصمیم ذخیره‌شده', ins: "TREE_BEST('Plant size')" },
      { sig: "TREE_EVPI(treeName)", en: 'value of perfect information of a saved tree', fa: 'ارزش اطلاعات کامل یک درخت ذخیره‌شده', ins: "TREE_EVPI('Plant size')" },
      { sig: "TREE_STAT(treeName, stat)", en: 'risk profile of a tree: mean, sd, min, max, worst, best, loss', fa: 'نیمرخ ریسک درخت: mean, sd, min, max, worst, best, loss', ins: "TREE_STAT('Plant size', 'loss')" },
      { sig: "TREE_NODE(treeName, node)", en: 'rolled-back value of a node of a saved tree', fa: 'مقدار برگشتی یک گره از درخت ذخیره‌شده', ins: "TREE_NODE('Plant size', 'Large plant')" },
      { sig: "DECISION_SCORE(decisionName, alt)", en: 'score in a saved decision (main method)', fa: 'امتیاز در تصمیم ذخیره‌شده (روش اصلی)', ins: "DECISION_SCORE('Supplier choice', name)" },
    ],
  },
  {
    id: 'cond',
    en: 'Conditional',
    fa: 'شرطی',
    items: [
      { sig: 'IF(cond, a, b)', en: 'a when cond is true, otherwise b', fa: 'اگر شرط درست بود a وگرنه b', ins: 'IF(col > 0, 1, 0)' },
      { sig: 'IFS(c1, r1, c2, r2, …, default)', en: 'first matching condition', fa: 'اولین شرطی که برقرار است', ins: "IFS(col >= 90, 'A', col >= 75, 'B', 'C')" },
      { sig: 'SWITCH(x, v1, r1, v2, r2, …, default)', en: 'compare x with values', fa: 'مقایسهٔ x با چند مقدار', ins: "SWITCH(col, 'A', 1, 'B', 2, 0)" },
      { sig: 'SUMIF(cond, expr)', en: 'sum where cond is true', fa: 'جمع فقط ردیف‌هایی که شرط دارند', ins: 'SUMIF(col > 100, col)' },
      { sig: 'COUNTIF(cond [, expr])', en: 'count where cond is true', fa: 'شمارش ردیف‌هایی که شرط دارند', ins: 'COUNTIF(col > 100)' },
      { sig: 'AVGIF(cond, expr)', en: 'average where cond is true', fa: 'میانگین با شرط', ins: 'AVGIF(col > 0, col)' },
      { sig: 'MINIF(cond, expr) / MAXIF(…)', en: 'min / max where cond is true', fa: 'کمینه / بیشینه با شرط', ins: 'MAXIF(col > 0, col)' },
      { sig: 'ISBLANK(x)', en: 'NULL or empty text', fa: 'خالی یا NULL', ins: 'ISBLANK(col)' },
      { sig: 'ISNUMBER(x)', en: 'x is a number', fa: 'x عدد است', ins: 'ISNUMBER(col)' },
      { sig: 'IFBLANK(x, default)', en: 'default for blank x', fa: 'مقدار پیش‌فرض برای خالی', ins: "IFBLANK(col, '-')" },
      { sig: 'CASE WHEN cond THEN a ELSE b END', en: 'standard SQL form', fa: 'شکل استاندارد SQL', ins: 'CASE WHEN col > 0 THEN 1 ELSE 0 END' },
      { sig: 'COALESCE(a, b, …)', en: 'first non-NULL', fa: 'اولین مقدار غیر NULL', ins: 'COALESCE(col, 0)' },
      { sig: 'NULLIF(a, b)', en: 'NULL when a = b', fa: 'اگر a=b باشد NULL', ins: "NULLIF(col, '')" },
    ],
  },
  {
    id: 'agg',
    en: 'Aggregate',
    fa: 'تجمیعی',
    items: [
      { sig: 'COUNT(*) / COUNT(DISTINCT x)', en: 'row count / distinct count', fa: 'تعداد ردیف / مقادیر یکتا', ins: 'COUNT(DISTINCT col)' },
      { sig: 'SUM(x) · AVG(x) · MIN(x) · MAX(x)', en: 'basic aggregates', fa: 'جمع، میانگین، کمینه، بیشینه', ins: 'SUM(col)' },
      { sig: 'MEDIAN(x)', en: 'median (with GROUP BY; not with OVER)', fa: 'میانه (با GROUP BY؛ با OVER نه)', ins: 'MEDIAN(col)' },
      { sig: 'STDDEV(x) · STDDEV_POP(x)', en: 'standard deviation (sample / population)', fa: 'انحراف معیار (نمونه / جامعه)', ins: 'STDDEV(col)' },
      { sig: 'VARIANCE(x) · VAR_POP(x)', en: 'variance (sample / population)', fa: 'واریانس (نمونه / جامعه)', ins: 'VARIANCE(col)' },
      { sig: 'PERCENTILE(x, p)', en: 'percentile, p between 0 and 1 (0.9 = 90th)', fa: 'صدک؛ p بین ۰ و ۱ (۰٫۹ = صدک ۹۰)', ins: 'PERCENTILE(col, 0.9)' },
      { sig: "GROUP_CONCAT(x, ', ')", en: 'join values into text', fa: 'چسباندن مقدارها به یک متن', ins: "GROUP_CONCAT(col, ', ')" },
    ],
  },
  {
    id: 'text',
    en: 'Text & number',
    fa: 'متن و عدد',
    items: [
      { sig: 'UPPER(x) · LOWER(x) · TRIM(x)', en: 'case and spaces', fa: 'حروف و فاصله', ins: 'TRIM(col)' },
      { sig: 'SUBSTR(x, start, len)', en: 'part of a text (1-based)', fa: 'بخشی از متن', ins: 'SUBSTR(col, 1, 3)' },
      { sig: 'REPLACE(x, from, to)', en: 'replace text', fa: 'جایگزینی متن', ins: "REPLACE(col, 'a', 'b')" },
      { sig: 'LENGTH(x) · INSTR(x, y)', en: 'length / position', fa: 'طول / جایگاه', ins: 'LENGTH(col)' },
      { sig: "a || ' ' || b", en: 'join texts', fa: 'ترکیب متن‌ها', ins: "a || ' ' || b" },
      { sig: 'ROUND(x, 2) · ABS(x)', en: 'rounding / absolute value', fa: 'گرد کردن / قدر مطلق', ins: 'ROUND(col, 2)' },
      { sig: 'CAST(x AS INTEGER | REAL | TEXT)', en: 'convert type', fa: 'تبدیل نوع', ins: 'CAST(col AS INTEGER)' },
    ],
  },
  {
    id: 'date',
    en: 'Dates',
    fa: 'تاریخ',
    items: [
      { sig: 'JALALI(date)', en: 'Jalali date text 1405/01/15 from a Gregorian date', fa: 'تاریخ شمسی (۱۴۰۵/۰۱/۱۵) از تاریخ میلادی', ins: 'JALALI(col)' },
      { sig: 'GREGORIAN(date)', en: 'Gregorian 2026-04-04 from a Jalali date', fa: 'تاریخ میلادی از تاریخ شمسی', ins: 'GREGORIAN(col)' },
      { sig: 'JYEAR(d) · JMONTH(d) · JDAY(d)', en: 'Jalali year / month / day (either calendar as input)', fa: 'سال / ماه / روز شمسی (ورودی هر دو تقویم)', ins: 'JMONTH(col)' },
      { sig: "strftime('%Y-%m', date_col)", en: 'Gregorian year-month of a date column', fa: 'سال-ماه میلادی', ins: "strftime('%Y-%m', col)" },
      { sig: "date('now') · date(x, '-7 day')", en: 'today / date arithmetic', fa: 'امروز / محاسبهٔ تاریخ', ins: "date('now')" },
      { sig: "julianday(a) - julianday(b)", en: 'days between two dates', fa: 'تعداد روز بین دو تاریخ', ins: 'julianday(a) - julianday(b)' },
      { sig: "jdate_col >= '1405/01/01'", en: 'Jalali columns compare as text; any valid form (1405-1-1, ۱۴۰۵.۱.۱) is accepted', fa: 'ستون شمسی با متن مقایسه می‌شود؛ هر شکل معتبر (۱۴۰۵-۱-۱) پذیرفته است', ins: "col >= '1405/01/01'" },
      { sig: 'SUBSTR(jdate_col, 1, 7)', en: 'Jalali year/month (1405/03)', fa: 'سال/ماه شمسی', ins: 'SUBSTR(col, 1, 7)' },
    ],
  },
];

export function SqlHelp({ onInsert, onClose }: { onInsert: (text: string) => void; onClose: () => void }) {
  const fa = useStore((s) => s.lang) === 'fa';
  const allFns = useStore((s) => s.functions);
  const custom = useMemo(() => allFns.filter((f) => !f.kind || f.kind === 'fn'), [allFns]);
  const [q, setQ] = useState('');
  const groups = useMemo<Group[]>(() => {
    const g = [...GROUPS];
    if (custom.length)
      g.push({ id: 'js', en: 'Custom (JavaScript)', fa: 'سفارشی (جاوااسکریپت)', items: custom.map((f) => ({ sig: `${f.name}(…)`, en: f.desc || 'custom function', fa: f.desc || 'تابع سفارشی', ins: `${f.name}(col)` })) });
    const needle = q.trim().toLowerCase();
    return needle ? g.map((x) => ({ ...x, items: x.items.filter((i) => `${i.sig} ${i.en} ${i.fa}`.toLowerCase().includes(needle)) })).filter((x) => x.items.length) : g;
  }, [custom, q]);
  return (
    <Modal wide title={fa ? 'راهنمای توابع SQL' : 'SQL function reference'} onClose={onClose} footer={<button className="btn" onClick={onClose}>{fa ? 'بستن' : 'Close'}</button>}>
      <input className="input" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={fa ? 'جستجو… (مثلاً sum یا شرط)' : 'Search… (e.g. sum, if)'} data-testid="sqlhelp-search" style={{ width: '100%', marginBottom: 8 }} />
      <div className="sqlhelp" data-testid="sqlhelp">
        {groups.map((g) => (
          <section key={g.id}>
            <h4>{fa ? g.fa : g.en}</h4>
            {g.items.map((i) => (
              <button key={i.sig} type="button" className="sqlhelp-item" onClick={() => { onInsert(i.ins ?? i.sig); onClose(); }} title={fa ? 'درج در ویرایشگر' : 'Insert into the editor'}>
                <code dir="ltr">{i.sig}</code>
                <span>{fa ? i.fa : i.en}</span>
              </button>
            ))}
          </section>
        ))}
        {groups.length === 0 && <div className="muted">{fa ? 'موردی پیدا نشد.' : 'Nothing found.'}</div>}
      </div>
    </Modal>
  );
}
