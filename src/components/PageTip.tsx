import { useEffect, useState } from 'react';
import { useStore, type View } from '../store/store';
import { useSx } from './sheet/sxText';
import { Icon } from './Icon';
import { openGuide } from './GuideDialog';

const KEY = 'dd-tips';

/** First-visit hint for each page: one short line saying what the page is for and the first thing to do. Seen once, then gone. */
const TIPS: Record<View, [string, string]> = {
  data: ['Tables live here. Start with “Import” (Excel / CSV) or paste data, then check each column’s type.', 'جدول‌ها اینجاست. با «ورود» (اکسل / CSV) یا چسباندن داده شروع کنید و بعد نوع هر ستون را ببینید.'],
  sheets: ['A spreadsheet like Excel: type values and formulas (=SUM(A1:A5)). Tabs in the ribbon above hold formatting, charts and data tools.', 'یک صفحه‌گسترده مثل اکسل: مقدار و فرمول (=SUM(A1:A5)) بنویسید. تب‌های ریبون بالا قالب، نمودار و ابزار داده دارند.'],
  relations: ['Here you link tables (for example customers and orders) so queries can combine them.', 'اینجا جدول‌ها را به هم وصل می‌کنید (مثلاً مشتری و سفارش) تا کوئری‌ها بتوانند آن‌ها را ترکیب کنند.'],
  query: ['Pick a table, choose the fields you want, add filters — no SQL needed. The result can go to a dashboard or a report.', 'یک جدول انتخاب کنید، فیلدها را بردارید و فیلتر بگذارید؛ بدون نیاز به SQL. نتیجه را می‌شود در داشبورد یا گزارش به کار برد.'],
  dashboard: ['Add a widget (chart, number, pivot) from a query. Click a bar or slice to filter the others.', 'یک ویجت (نمودار، عدد، جدول محوری) از روی یک کوئری اضافه کنید. با کلیک روی ستون یا برش، بقیه فیلتر می‌شوند.'],
  present: ['Build slides from your data. The ribbon has the layout, themes and the “Show” button.', 'از روی داده‌هایتان اسلاید بسازید. ریبون چیدمان، تم و دکمهٔ «نمایش» را دارد.'],
  report: ['Write a document and insert tables, charts and analysis results straight from your data.', 'یک سند بنویسید و جدول، نمودار و نتیجهٔ تحلیل را مستقیم از داده‌ها در آن بگذارید.'],
  forms: ['Design a form, then switch to “Fill” to enter records into a table.', 'یک فرم طراحی کنید و بعد به «پر کردن» بروید تا رکوردها در جدول ثبت شوند.'],
  surveys: ['Create a questionnaire, collect answers and read the results with percents and charts.', 'یک پرسشنامه بسازید، پاسخ جمع کنید و نتیجه را با درصد و نمودار ببینید.'],
  analysis: ['Pick a table and what you want to know; the wizard suggests a suitable test and explains the result in plain words.', 'یک جدول و هدفتان را انتخاب کنید؛ راهنما آزمون مناسب را پیشنهاد می‌کند و نتیجه را ساده توضیح می‌دهد.'],
  decision: ['Compare options by several criteria with weights and see which one ranks first and why.', 'گزینه‌ها را با چند معیار و وزن مقایسه کنید و ببینید کدام رتبهٔ اول است و چرا.'],
  apps: ['Turn your data into a small app with forms, lists and charts that others can open.', 'داده‌هایتان را به یک اپ کوچک با فرم، فهرست و نمودار تبدیل کنید که دیگران بتوانند باز کنند.'],
};

function load(): { seen: string[]; off: boolean } {
  try {
    const j = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return { seen: Array.isArray(j.seen) ? j.seen.filter((x: unknown) => typeof x === 'string') : [], off: j.off === true };
  } catch {
    return { seen: [], off: false };
  }
}
function save(v: { seen: string[]; off: boolean }) {
  try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* private window: the tip just shows again next time */ }
}

export function PageTip() {
  const view = useStore((s) => s.view);
  const s = useSx();
  const [st, setSt] = useState(load);
  // automated browsers (tests) do not get tips unless asked to, so they never move the page under a click
  const quiet = typeof navigator !== 'undefined' && navigator.webdriver && !(() => { try { return localStorage.getItem('dd-tips-test') === '1'; } catch { return false; } })();
  useEffect(() => { setSt(load()); }, [view]);
  if (quiet || st.off || st.seen.includes(view)) return null;
  const done = () => { const n = { ...st, seen: [...st.seen, view] }; save(n); setSt(n); };
  const never = () => { const n = { ...st, off: true }; save(n); setSt(n); };
  const [en, fa] = TIPS[view];
  return (
    <div className="page-tip" role="note" data-testid="page-tip">
      <Icon name="help" size={16} />
      <span dir="auto">{s(en, fa)}</span>
      <span className="spacer" />
      <button type="button" className="btn sm" onClick={() => openGuide()}>{s('Guide', 'راهنما')}</button>
      <button type="button" className="btn sm" data-testid="page-tip-ok" onClick={done}>{s('Got it', 'فهمیدم')}</button>
      <button type="button" className="btn ghost sm" data-testid="page-tip-off" onClick={never}>{s('Hide all tips', 'نشان ندادن نکته‌ها')}</button>
    </div>
  );
}
