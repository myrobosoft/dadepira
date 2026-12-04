// Budget vs actual template (expenses) and its income twin (targets): one row per line and month with Budget and Actual; empty Actual = month not reported yet.
// "To date" = months with an actual. Variance = budget to date − actual to date (positive = under budget).
// Forecast = actual to date + budget of the months not reported. Run through:  npx tsx scripts/make-samples.ts
import { higherBetter, lowerBetter, statusRules } from './cfRules';
import { uid } from '../../src/core/ids';
import type { Cell, GridRect, Table, Widget, WidgetType } from '../../src/core/types';
import { clearHistories } from '../../src/store/history';
import { addTables, newDashboard, newQuery, updateDashboard, updateQuery } from '../../src/store/actions';
import { getState, setState } from '../../src/store/store';

type Lang = 'en' | 'fa';
export type BudgetKind = 'expense' | 'income';
export interface BudgetNames { lines: string; cat: string; line: string; monthNo: string; month: string; budget: string; actual: string }

const TX = {
  en: {
    lines: 'Budget lines', cat: 'Category', line: 'Line', monthNo: 'Month no', month: 'Month', budget: 'Budget', actual: 'Actual',
    months: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
    list: [['People', 'Salaries'], ['People', 'Training'], ['Operations', 'Rent'], ['Operations', 'Software'], ['Marketing', 'Advertising'], ['Marketing', 'Events']],
  },
  fa: {
    lines: 'سطرهای بودجه', cat: 'دسته', line: 'سطر', monthNo: 'شمارهٔ ماه', month: 'ماه', budget: 'بودجه', actual: 'عملکرد',
    months: ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'],
    list: [['نیروی انسانی', 'حقوق'], ['نیروی انسانی', 'آموزش'], ['عملیات', 'اجاره'], ['عملیات', 'نرم‌افزار'], ['بازاریابی', 'تبلیغات'], ['بازاریابی', 'رویدادها']],
  },
} as const;

const TXI = {
  en: { ...TX.en, lines: 'Income lines', budget: 'Target', list: [['Product', 'Subscriptions'], ['Product', 'Licences'], ['Services', 'Consulting'], ['Services', 'Training courses']] },
  fa: { ...TX.fa, lines: 'سطرهای درآمد', budget: 'هدف', list: [['محصول', 'اشتراک'], ['محصول', 'مجوز'], ['خدمات', 'مشاوره'], ['خدمات', 'دورهٔ آموزشی']] },
} as const;
// monthly target, and how the actual behaves against it (ratio per month)
const BASE_I: [number, number[]][] = [
  [200, [0.9, 0.92, 0.95, 0.97, 1, 1.02, 1.04, 1.06, 1.08]], [60, [0, 0, 2.5, 0, 0, 2, 0, 0, 1.5]], [80, [1.2, 0.8, 1.1, 0.9, 1.3, 0.9, 1, 1, 1.2]], [40, [0.5, 0.5, 0.6, 0.6, 0.7, 0.7, 0.8, 0.8, 0.9]],
];

// monthly budget, and how the actual behaves against it (ratio per month)
const BASE: [number, number[]][] = [
  [100, [1, 1, 1, 1, 1.02, 1.02, 1.02, 1.02, 1.02]], [8, [0.5, 1.2, 0.3, 1.5, 0.8, 1, 0.4, 1.6, 0.9]], [30, [1, 1, 1, 1, 1, 1, 1, 1, 1]],
  [12, [0.9, 0.95, 1, 1.1, 1.15, 1.2, 1.25, 1.3, 1.35]], [20, [1.1, 1.25, 1.2, 1.3, 1.15, 1.4, 1.35, 1.2, 1.3]], [15, [0, 0, 2, 0, 0, 3, 0, 0, 2]],
];

export function buildBudgetTables(lang: Lang, reported = 9, kind: BudgetKind = 'expense'): { tables: Table[]; names: BudgetNames } {
  const T = kind === 'income' ? TXI[lang] : TX[lang];
  const BASE_K = kind === 'income' ? BASE_I : BASE;
  const names: BudgetNames = { lines: T.lines, cat: T.cat, line: T.line, monthNo: T.monthNo, month: T.month, budget: T.budget, actual: T.actual };
  const rows: Cell[][] = [];
  T.list.forEach((l, i) => {
    for (let m = 1; m <= 12; m++) {
      const b = BASE_K[i][0];
      rows.push([l[0], l[1], m, T.months[m - 1], b, m <= reported ? Math.round(b * BASE_K[i][1][m - 1] * 10) / 10 : null]);
    }
  });
  return {
    tables: [{ name: T.lines, columns: [{ name: T.cat, type: 'text' }, { name: T.line, type: 'text' }, { name: T.monthNo, type: 'integer' }, { name: T.month, type: 'text' }, { name: T.budget, type: 'real' }, { name: T.actual, type: 'real' }], rows }],
    names,
  };
}

const qi = (s: string) => `"${s.replace(/"/g, '""')}"`;

export function budgetQueries(n: BudgetNames, tr: Record<string, string>, kind: BudgetKind = 'expense'): { key: string; name: string; sql: string }[] {
  const inc = kind === 'income';
  const [L, cat, line, mn, mo, bu, ac] = [n.lines, n.cat, n.line, n.monthNo, n.month, n.budget, n.actual].map(qi);
  const STATUS = inc
    ? `CASE WHEN bt IS NULL OR bt = 0 THEN '${tr.stNone}' WHEN at < bt * 0.9 THEN '${tr.stRed}' WHEN at < bt THEN '${tr.stYellow}' ELSE '${tr.stGreen}' END`
    : `CASE WHEN bt IS NULL OR bt = 0 THEN '${tr.stNone}' WHEN at > bt * 1.1 THEN '${tr.stRed}' WHEN at > bt THEN '${tr.stYellow}' ELSE '${tr.stGreen}' END`;
  const nums = `ROUND(yb, 2) AS ${qi(tr.yearBudget)}, ROUND(bt, 2) AS ${qi(tr.budgetTd)}, ROUND(at, 2) AS ${qi(tr.actualTd)}, ${inc ? 'ROUND(at - bt, 2)' : 'ROUND(bt - at, 2)'} AS ${qi(tr.variance)},
  ROUND(100.0 * at / NULLIF(bt, 0), 1) AS ${qi(tr.used)}, ROUND(COALESCE(at, 0) + COALESCE(rb, 0), 2) AS ${qi(tr.forecast)}, ${inc ? 'ROUND(COALESCE(at, 0) + COALESCE(rb, 0) - yb, 2)' : 'ROUND(yb - COALESCE(at, 0) - COALESCE(rb, 0), 2)'} AS ${qi(tr.forecastVar)}, ${STATUS} AS ${qi(tr.status)}`;
  const sums = `SUM(${bu}) AS yb, SUM(CASE WHEN ${ac} IS NOT NULL THEN ${bu} END) AS bt, SUM(${ac}) AS at, SUM(CASE WHEN ${ac} IS NULL THEN ${bu} END) AS rb`;
  return [
    {
      key: 'qLine', name: tr.qLine,
      sql: `SELECT c AS ${cat}, g AS ${line}, ${nums}\nFROM (SELECT ${cat} AS c, ${line} AS g, MIN(rowid) AS r, ${sums} FROM ${L} GROUP BY ${cat}, ${line}) ORDER BY r`,
    },
    {
      key: 'qCategory', name: tr.qCategory,
      sql: `SELECT g AS ${cat}, ${nums}\nFROM (SELECT ${cat} AS g, MIN(rowid) AS r, ${sums} FROM ${L} GROUP BY ${cat}) ORDER BY r`,
    },
    {
      key: 'qMonth', name: tr.qMonth,
      sql: `SELECT ${mo}, ${mn} AS ${qi(tr.no)}, ROUND(b, 2) AS ${bu}, ROUND(a, 2) AS ${ac}, ROUND(cb, 2) AS ${qi(tr.cumBudget)}, CASE WHEN a IS NULL THEN NULL ELSE ROUND(ca, 2) END AS ${qi(tr.cumActual)}
FROM (SELECT ${mo}, ${mn}, SUM(${bu}) AS b, SUM(${ac}) AS a, SUM(SUM(${bu})) OVER (ORDER BY ${mn}) AS cb, SUM(SUM(${ac})) OVER (ORDER BY ${mn}) AS ca FROM ${L} GROUP BY ${mn}, ${mo}) ORDER BY ${mn}`,
    },
    {
      key: 'qTotal', name: tr.qTotal,
      sql: `SELECT ${nums}\nFROM (SELECT ${sums} FROM ${L})`,
    },
  ];
}

const TR = {
  en: {
    qLine: 'Budget by line', qCategory: 'Budget by category', qMonth: 'Budget by month', qTotal: 'Budget total', no: 'No',
    stNone: '⚪ No data', stGreen: '🟢 Within budget', stYellow: '🟡 Over (up to 10%)', stRed: '🔴 Over by more than 10%',
    yearBudget: 'Year budget', budgetTd: 'Budget to date', actualTd: 'Actual to date', variance: 'Variance (budget − actual)', used: 'Used %', forecast: 'Year forecast', forecastVar: 'Forecast variance', status: 'Status',
    cumBudget: 'Cumulative budget', cumActual: 'Cumulative actual',
    dash: 'Budget dashboard', wMonth: 'Cumulative budget vs actual', wCat: 'Budget vs actual by category', wUsed: 'Used % by line', wTable: 'Budget by line', wStatus: 'Lines by status', noteTitle: 'How to read this',
    note: 'Fill Budget for all twelve months and Actual month by month; an empty Actual means the month is not reported yet. “To date” only counts months that have an actual. Variance = budget to date − actual to date, so a positive number is under budget. Year forecast = actual to date + the budget of the months still to come. Statuses: 🟢 at or under budget, 🟡 over by up to 10%, 🔴 over by more than 10%. This template is for expenses; for income read the variance the other way round.',
  },
  fa: {
    qLine: 'بودجه به تفکیک سطر', qCategory: 'بودجه به تفکیک دسته', qMonth: 'بودجه به تفکیک ماه', qTotal: 'جمع بودجه', no: 'شماره',
    stNone: '⚪ بدون داده', stGreen: '🟢 در بودجه', stYellow: '🟡 بیشتر (تا ۱۰٪)', stRed: '🔴 بیش از ۱۰٪ بیشتر',
    yearBudget: 'بودجهٔ سال', budgetTd: 'بودجه تا امروز', actualTd: 'عملکرد تا امروز', variance: 'انحراف (بودجه − عملکرد)', used: 'مصرف ٪', forecast: 'پیش‌بینی سال', forecastVar: 'انحراف پیش‌بینی', status: 'وضعیت',
    cumBudget: 'بودجهٔ تجمعی', cumActual: 'عملکرد تجمعی',
    dash: 'داشبورد بودجه', wMonth: 'بودجه و عملکرد تجمعی', wCat: 'بودجه و عملکرد به تفکیک دسته', wUsed: 'مصرف ٪ هر سطر', wTable: 'بودجه به تفکیک سطر', wStatus: 'سطرها بر اساس وضعیت', noteTitle: 'راهنمای خواندن',
    note: 'بودجه را از اول برای ۱۲ ماه بنویسید و عملکرد را ماه به ماه؛ عملکرد خالی یعنی آن ماه هنوز ثبت نشده. «تا امروز» فقط ماه‌هایی را می‌شمارد که عملکرد دارند. انحراف = بودجهٔ تا امروز − عملکرد تا امروز؛ پس عدد مثبت یعنی کمتر از بودجه خرج شده. پیش‌بینی سال = عملکرد تا امروز + بودجهٔ ماه‌های باقی‌مانده. وضعیت: 🟢 برابر یا کمتر از بودجه، 🟡 تا ۱۰٪ بیشتر، 🔴 بیش از ۱۰٪ بیشتر. این قالب برای هزینه است؛ برای درآمد انحراف را برعکس بخوانید.',
  },
} as const;

const TRI = {
  en: {
    ...TR.en, qLine: 'Income by line', qCategory: 'Income by category', qMonth: 'Income by month', qTotal: 'Income total',
    stGreen: '🟢 On or above target', stYellow: '🟡 Below target (up to 10%)', stRed: '🔴 Below target by more than 10%',
    yearBudget: 'Year target', budgetTd: 'Target to date', actualTd: 'Actual to date', variance: 'Variance (actual − target)', used: 'Achieved %', forecast: 'Year forecast', forecastVar: 'Forecast variance (forecast − target)',
    cumBudget: 'Cumulative target', cumActual: 'Cumulative actual',
    dash: 'Income dashboard', wMonth: 'Cumulative target vs actual', wCat: 'Target vs actual by category', wUsed: 'Achieved % by line', wTable: 'Income by line',
    note: 'Fill Target for all twelve months and Actual month by month; an empty Actual means the month is not reported yet. “To date” only counts months that have an actual. Variance = actual to date − target to date, so a positive number is above target. Year forecast = actual to date + the target of the months still to come. Statuses: 🟢 at or above target, 🟡 below by up to 10%, 🔴 below by more than 10%. This template is for income; for expenses use “Budget vs actual”.',
  },
  fa: {
    ...TR.fa, qLine: 'درآمد به تفکیک سطر', qCategory: 'درآمد به تفکیک دسته', qMonth: 'درآمد به تفکیک ماه', qTotal: 'جمع درآمد',
    stGreen: '🟢 برابر یا بیشتر از هدف', stYellow: '🟡 کمتر از هدف (تا ۱۰٪)', stRed: '🔴 بیش از ۱۰٪ کمتر از هدف',
    yearBudget: 'هدف سال', budgetTd: 'هدف تا امروز', actualTd: 'عملکرد تا امروز', variance: 'انحراف (عملکرد − هدف)', used: 'تحقق ٪', forecast: 'پیش‌بینی سال', forecastVar: 'انحراف پیش‌بینی (پیش‌بینی − هدف)',
    cumBudget: 'هدف تجمعی', cumActual: 'عملکرد تجمعی',
    dash: 'داشبورد درآمد', wMonth: 'هدف و عملکرد تجمعی', wCat: 'هدف و عملکرد به تفکیک دسته', wUsed: 'تحقق ٪ هر سطر', wTable: 'درآمد به تفکیک سطر',
    note: 'هدف را از اول برای ۱۲ ماه بنویسید و عملکرد را ماه به ماه؛ عملکرد خالی یعنی آن ماه هنوز ثبت نشده. «تا امروز» فقط ماه‌هایی را می‌شمارد که عملکرد دارند. انحراف = عملکرد تا امروز − هدف تا امروز؛ پس عدد مثبت یعنی بالاتر از هدف. پیش‌بینی سال = عملکرد تا امروز + هدف ماه‌های باقی‌مانده. وضعیت: 🟢 برابر یا بیشتر از هدف، 🟡 تا ۱۰٪ کمتر، 🔴 بیش از ۱۰٪ کمتر. این قالب برای درآمد است؛ برای هزینه از «بودجه و عملکرد» استفاده کنید.',
  },
} as const;

function loadBudget(kind: BudgetKind): void {
  const inc = kind === 'income';
  const lang = getState().lang as Lang;
  const tr = inc ? TRI[lang] : TR[lang];
  const { tables, names } = buildBudgetTables(lang, 9, kind);
  const added = addTables(tables);
  const real: BudgetNames = { ...names, lines: added[0] };
  const defs = budgetQueries(real, tr, kind);
  const id: Record<string, string> = {};
  for (const d of defs) { id[d.key] = newQuery(d.name); updateQuery(id[d.key], (x) => ({ ...x, manualSql: d.sql })); }
  const W = (type: WidgetType, title: string, queryId: string, x: string, y: string[], rect: GridRect, extra: Partial<Widget> = {}): Widget => ({
    id: uid('w'), type, title, queryId, x, y, agg: 'sum', stacked: false, sort: 'none', limit: 0, rect, ...extra,
  });
  const dashId = newDashboard(tr.dash);
  const used = inc ? higherBetter('', 90, 100) : lowerBetter('', 100, 110);
  const widgets: Widget[] = [
    W('kpi', tr.yearBudget, id.qTotal, '', [tr.yearBudget], { x: 0, y: 0, w: 3, h: 4 }),
    W('kpi', tr.actualTd, id.qTotal, '', [tr.actualTd], { x: 3, y: 0, w: 3, h: 4 }),
    W('kpi', tr.variance, id.qTotal, '', [tr.variance], { x: 6, y: 0, w: 3, h: 4 }, { rules: [{ col: '', op: 'lt', v: '0', tone: 'bad' }, { col: '', op: 'ge', v: '0', tone: 'good' }] }),
    W('gauge', tr.used, id.qTotal, '', [tr.used], { x: 9, y: 0, w: 3, h: 4 }, { target: 100, rules: used }),
    W('line', tr.wMonth, id.qMonth, names.month, [tr.cumBudget, tr.cumActual], { x: 0, y: 4, w: 6, h: 5 }),
    W('bar', tr.wCat, id.qCategory, names.cat, [tr.budgetTd, tr.actualTd], { x: 6, y: 4, w: 6, h: 5 }),
    W('bar', tr.wUsed, id.qLine, names.line, [tr.used], { x: 0, y: 9, w: 6, h: 5 }),
    W('pie', tr.wStatus, id.qLine, tr.status, [names.line], { x: 6, y: 9, w: 6, h: 5 }, { agg: 'count' }),
    W('table', tr.wTable, id.qLine, '', [], { x: 0, y: 14, w: 12, h: 6 }, { rules: [...statusRules(tr.status), ...(inc ? higherBetter(tr.used, 90, 100) : lowerBetter(tr.used, 100, 110)), { col: tr.variance, op: 'lt', v: '0', tone: 'bad' }, { col: tr.forecastVar, op: 'lt', v: '0', tone: 'bad' }] }),
    W('note', tr.noteTitle, id.qTotal, '', [], { x: 0, y: 20, w: 12, h: 4 }, { text: tr.note }),
  ];
  updateDashboard(dashId, (d) => ({ ...d, widgets }));
  clearHistories();
  setState({ view: 'dashboard' });
}

export const loadBudgetSample = (): void => loadBudget('expense');
export const loadIncomeSample = (): void => loadBudget('income');
