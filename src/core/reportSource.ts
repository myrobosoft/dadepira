/** The small line under a chart or table put into a report: where the numbers come from, which filters were on, and the date. */
export interface SourceInfo {
  /** name of the dashboard the item was taken from */
  dashboard: string;
  /** tables the item's query reads */
  tables: string[];
  /** active dashboard filters, already written as short text ("day: Last 30 days") */
  filters: string[];
  /** the day the numbers were taken (today) */
  date: Date;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function sourceText(i: SourceInfo, lang: 'fa' | 'en'): string {
  const fa = lang === 'fa';
  const day = i.date.toLocaleDateString(fa ? 'fa-IR' : 'en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' });
  const parts = [`${fa ? 'منبع' : 'Source'}: ${i.dashboard}${i.tables.length ? ` (${i.tables.join(fa ? '، ' : ', ')})` : ''}`];
  if (i.filters.length) parts.push(`${fa ? 'فیلتر' : 'Filters'}: ${i.filters.join(fa ? '؛ ' : '; ')}`);
  parts.push(`${fa ? 'تاریخ داده' : 'Data as of'}: ${day}`);
  return parts.join(fa ? ' — ' : ' — ');
}

/** The same line as a small grey italic paragraph for the report editor. */
export function sourceHtml(i: SourceInfo, lang: 'fa' | 'en'): string {
  return `<p class="dd-src" style="color:#6b7280;font-size:0.85em"><em>${esc(sourceText(i, lang))}</em></p>`;
}
