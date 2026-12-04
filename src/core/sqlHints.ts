import type { Table } from './types';

function distance(a: string, b: string): number {
  a = a.toLowerCase();
  b = b.toLowerCase();
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

function closest(word: string, names: string[], max = 3): string[] {
  const w = word.toLowerCase();
  return [...new Set(names)]
    .map((n) => ({ n, d: n.toLowerCase().includes(w) || w.includes(n.toLowerCase()) ? 0 : distance(w, n) }))
    .filter((x) => x.d <= Math.max(2, Math.floor(word.length / 3)))
    .sort((a, b) => a.d - b.d)
    .slice(0, max)
    .map((x) => x.n);
}

/** A human hint for a raw SQLite error message (empty when there is nothing useful to add). */
export function explainSqlError(message: string, tables: Table[], fa: boolean): string {
  const L = (en: string, faText: string) => (fa ? faText : en);
  let m = /no such column: ([^\s]+)/i.exec(message);
  if (m) {
    const word = m[1].replace(/^.*\./, '').replace(/["`\[\]]/g, '');
    const sug = closest(word, tables.flatMap((t) => t.columns.map((c) => c.name)));
    return L(`The column “${word}” does not exist.`, `ستون «${word}» وجود ندارد.`) + (sug.length ? L(` Did you mean: ${sug.join(', ')}?`, ` منظورتان این است؟ ${sug.join('، ')}`) : '') + L(' Put names with spaces in double quotes: "Order date".', ' نام‌های دارای فاصله را در گیومهٔ دوتایی بنویسید: "Order date".');
  }
  m = /no such table: ([^\s]+)/i.exec(message);
  if (m) {
    const word = m[1].replace(/["`\[\]]/g, '');
    const sug = closest(word, tables.map((t) => t.name));
    return L(`The table “${word}” does not exist.`, `جدول «${word}» وجود ندارد.`) + (sug.length ? L(` Did you mean: ${sug.join(', ')}?`, ` منظورتان این است؟ ${sug.join('، ')}`) : L(` Tables: ${tables.map((t) => t.name).join(', ')}.`, ` جدول‌ها: ${tables.map((t) => t.name).join('، ')}.`));
  }
  m = /near "([^"]*)": syntax error/i.exec(message);
  if (m) return L(`Syntax error near “${m[1]}”. Check commas between fields, quotes, and the order SELECT … FROM … WHERE … GROUP BY … ORDER BY … LIMIT.`, `خطای نگارشی نزدیک «${m[1]}». ویرگول بین فیلدها، گیومه‌ها و ترتیب SELECT … FROM … WHERE … GROUP BY … ORDER BY … LIMIT را بررسی کنید.`);
  if (/ambiguous column name: ([^\s]+)/i.test(message)) {
    const w = /ambiguous column name: ([^\s]+)/i.exec(message)![1];
    return L(`“${w}” exists in more than one table. Write table.column, e.g. orders.${w.replace(/^.*\./, '')}.`, `«${w}» در بیش از یک جدول هست. به شکل جدول.ستون بنویسید.`);
  }
  if (/unrecognized token/i.test(message)) return L('A quote or bracket is probably not closed.', 'احتمالاً یک گیومه یا پرانتز بسته نشده است.');
  if (/misuse of aggregate|aggregate functions are not allowed/i.test(message)) return L('Aggregates (SUM, COUNT…) cannot be used in WHERE; use HAVING after GROUP BY.', 'تابع‌های تجمیعی (SUM، COUNT…) در WHERE مجاز نیستند؛ بعد از GROUP BY از HAVING استفاده کنید.');
  if (/incomplete input/i.test(message)) return L('The query ends too early (missing part or closing parenthesis).', 'کوئری ناتمام است (بخشی یا پرانتز بسته جا افتاده).');
  return '';
}
