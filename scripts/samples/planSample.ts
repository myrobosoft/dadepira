// "Plan vs actual" template: a yearly plan per item (count, amount, hours, person-hours…), monthly actuals entered later,
// progress per item (monthly, cumulative, yearly) and a total in two styles: simple average of the percentages, and weighted.
// Run through:  npx tsx scripts/make-samples.ts
import { higherBetter, statusRules } from './cfRules';
import { uid } from '../../src/core/ids';
import { monthlyBudgets } from '../../src/core/planMoney';
import type { Cell, GridRect, Table, Widget, WidgetType } from '../../src/core/types';
import { clearHistories } from '../../src/store/history';
import { addTables, newDashboard, newQuery, updateDashboard, updateQuery } from '../../src/store/actions';
import { getState, setState } from '../../src/store/store';

type Lang = 'en' | 'fa';

export interface PlanNames { settings: string; settingName: string; settingValue: string; monthLabels: string[]; items: string; plan: string; item: string; unit: string; weight: string; budget: string; monthNo: string; month: string; planCol: string; actual: string; recWeight: string; budgetCol: string; cost: string }

const TX = {
  en: {
    settings: 'Plan settings', settingName: 'Setting', settingValue: 'Value', zeroText: 'Count a zero result as reported (1 = yes, 0 = no, treat as not reported)',
    items: 'Plan items', plan: 'Plan and actual', item: 'Item', unit: 'Unit', weight: 'Weight', budget: 'Budget', monthNo: 'Month no', month: 'Month', planCol: 'Plan', actual: 'Actual', recWeight: 'Record weight', cost: 'Cost',
    months: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
    units: { count: 'count', amount: 'million', hours: 'hours', pdh: 'person-hours' },
    names: ['Items sold', 'Sales amount', 'Working hours', 'Training person-hours', 'New customers'],
  },
  fa: {
    settings: 'تنظیمات برنامه', settingName: 'تنظیم', settingValue: 'مقدار', zeroText: 'عملکرد صفر هم ثبت‌شده حساب شود (۱ = بله، ۰ = خیر، ثبت‌نشده فرض شود)',
    items: 'اقلام برنامه', plan: 'برنامه و عملکرد', item: 'قلم', unit: 'واحد', weight: 'وزن', budget: 'بودجه', monthNo: 'شمارهٔ ماه', month: 'ماه', planCol: 'برنامه', actual: 'عملکرد', recWeight: 'وزن ثبت', cost: 'هزینه',
    months: ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'],
    units: { count: 'تعداد', amount: 'میلیون ریال', hours: 'ساعت', pdh: 'نفر-ساعت' },
    names: ['قلم جنس فروخته‌شده', 'مبلغ فروش', 'ساعت کار', 'نفر-ساعت آموزش', 'مشتری جدید'],
  },
} as const;

const pad = (n: number) => String(n).padStart(2, '0');

/** Deterministic pseudo-random in [0,1) so the sample is the same every time. */
function rng(seed: number): () => number { let s = seed; return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; }

/** The two tables: items (unit + weight) and plan/actual rows (one per item and month). Actuals are filled up to `reported` months. */
export function buildPlanTables(lang: Lang, reported = 8): { items: Table; plan: Table; settings: Table; names: PlanNames } {
  const T = TX[lang];
  const names: PlanNames = { settings: T.settings, settingName: T.settingName, settingValue: T.settingValue, monthLabels: T.months.map((m, i) => `${pad(i + 1)} ${m}`), budget: T.budget, items: T.items, plan: T.plan, item: T.item, unit: T.unit, weight: T.weight, monthNo: T.monthNo, month: T.month, planCol: T.planCol, actual: T.actual, recWeight: T.recWeight, budgetCol: T.budget, cost: T.cost };
  // yearly target, seasonality (sums to 1), weight
  const defs: { budget: number; name: string; unit: string; target: number; weight: number; season: number[]; integer: boolean }[] = [
    { budget: 60000, name: T.names[0], unit: T.units.count, target: 120, weight: 3, season: [4, 5, 7, 9, 10, 10, 9, 8, 10, 11, 9, 8], integer: true },
    { budget: 150000, name: T.names[1], unit: T.units.amount, target: 200, weight: 5, season: [5, 6, 7, 8, 9, 9, 9, 9, 9, 10, 10, 9], integer: false },
    { budget: 40000, name: T.names[2], unit: T.units.hours, target: 400, weight: 2, season: [8, 8, 8, 8, 9, 9, 9, 9, 8, 8, 8, 8], integer: true },
    { budget: 25000, name: T.names[3], unit: T.units.pdh, target: 500, weight: 1, season: [0, 8, 10, 12, 12, 8, 6, 12, 14, 10, 8, 0], integer: true },
    { budget: 90000, name: T.names[4], unit: T.units.count, target: 24, weight: 2, season: [6, 6, 8, 8, 8, 8, 8, 9, 9, 10, 10, 10], integer: true },
  ];
  const r = rng(20261120);
  const spend = rng(20261227); // separate, so the quantities stay as they were
  const items: Table = {
    name: T.items,
    columns: [{ name: T.item, type: 'text' }, { name: T.unit, type: 'text' }, { name: T.weight, type: 'real' }, { name: T.budget, type: 'real' }],
    rows: defs.map((d) => [d.name, d.unit, d.weight, d.budget] as Cell[]),
  };
  const rows: Cell[][] = [];
  for (const d of defs) {
    const tot = d.season.reduce((a, b) => a + b, 0);
    let left = d.target;
    const money = monthlyBudgets(d.budget, d.season);
    d.season.forEach((w, i) => {
      const last = i === 11;
      let p = d.integer ? Math.round((d.target * w) / tot) : Math.round(((d.target * w) / tot) * 10) / 10;
      if (last) p = Math.round(left * 10) / 10; // plans add up to the yearly target exactly
      left -= p;
      const done = i < reported;
      const a = done && p > 0 ? Math.max(0, d.integer ? Math.round(p * (0.7 + r() * 0.6)) : Math.round(p * (0.7 + r() * 0.6) * 10) / 10) : null;
      // record weight: 1 = counts fully; a few shaky reports count half
      const rw = done && a !== null && d.name === T.names[1] && (i === 2 || i === 5) ? 0.5 : 1;
      const cost = done ? Math.round(money[i] * (0.8 + spend() * 0.4)) : null;
      rows.push([d.name, i + 1, `${pad(i + 1)} ${T.months[i]}`, p, a, rw, money[i], cost]);
    });
  }
  const plan: Table = {
    name: T.plan,
    columns: [{ name: T.item, type: 'text' }, { name: T.monthNo, type: 'integer' }, { name: T.month, type: 'text' }, { name: T.planCol, type: 'real' }, { name: T.actual, type: 'real' }, { name: T.recWeight, type: 'real' }, { name: T.budget, type: 'real' }, { name: T.cost, type: 'real' }],
    rows,
  };
  const settings: Table = { name: T.settings, columns: [{ name: T.settingName, type: 'text' }, { name: T.settingValue, type: 'integer' }], rows: [[T.zeroText, 1]] };
  return { items, plan, settings, names };
}

const qi = (s: string) => `"${s.replace(/"/g, '""')}"`;
const PCT = (num: string, den: string) => `CASE WHEN ${num} IS NULL OR ${den} IS NULL OR ${den} = 0 THEN NULL ELSE ROUND(100.0 * ${num} / ${den}, 1) END`;

/** One column per month (the month labels are the column names), each the value of that month for the item. No totals: items have different units. */
function monthCols(n: PlanNames, valueExpr: string): string {
  return Array.from({ length: 12 }, (_, i) => `SUM(CASE WHEN p.${qi(n.monthNo)} = ${i + 1} THEN ${valueExpr} END) AS ${qi(n.monthLabels[i])}`).join(', ');
}

/** The queries behind the dashboard. They are plain SQL, visible and editable in the Queries section. */
export function planQueries(n: PlanNames, tr: Record<string, string>): { key: string; name: string; sql: string }[] {
  const I = qi(n.items), P = qi(n.plan);
  const budget = qi(n.budget);
  const [item, unit, weight, monthNo, month, plan, actual, rweight] = [n.item, n.unit, n.weight, n.monthNo, n.month, n.planCol, n.actual, n.recWeight].map(qi);
  // every record (item × month) has its own weight (empty = 1, 0 = the record is left out): it scales how much that month's plan and result count in the cumulative / year / total figures
  const RW = `COALESCE(p.${rweight}, 1)`;
  // a zero result counts as reported or not, depending on the row in the settings table (1 = counts, 0 = treated as not reported)
  const S = qi(n.settings), SV = qi(n.settingValue);
  const RA = `(CASE WHEN p.${actual} IS NULL THEN NULL WHEN p.${actual} = 0 AND COALESCE((SELECT ${SV} FROM ${S} LIMIT 1), 1) = 0 THEN NULL ELSE p.${actual} END)`;
  const base = `SELECT p.${item} AS it, p.${monthNo} AS mn, p.${month} AS mo, p.${plan} AS pl, ${RA} AS ac, i.${weight} AS w, i.${unit} AS un, ${RW} AS rw,
      SUM(p.${plan} * ${RW}) OVER (PARTITION BY p.${item} ORDER BY p.${monthNo}) AS cp,
      SUM(${RA} * ${RW}) OVER (PARTITION BY p.${item} ORDER BY p.${monthNo}) AS ca
    FROM ${P} p JOIN ${I} i ON i.${item} = p.${item}`;
  const A = qi(tr.actual), PL = qi(tr.plan);
  return [
    {
      key: 'qMonth', name: tr.qMonth,
      sql: `SELECT it AS ${item}, mo AS ${month}, pl AS ${PL}, ac AS ${A}, rw AS ${rweight}, ${PCT('ac', 'pl')} AS ${qi(tr.pctMonth)},
  CASE WHEN ac IS NULL THEN NULL ELSE ${PCT('ca', 'cp')} END AS ${qi(tr.pctCum)}
FROM (${base}) ORDER BY it, mn`,
    },
    {
      key: 'qItem', name: tr.qItem,
      sql: `SELECT i.${item}, i.${unit}, i.${weight}, SUM(p.${plan}) AS ${qi(tr.yearPlan)}, SUM(${RA}) AS ${qi(tr.doneToDate)},
  SUM(CASE WHEN ${RA} IS NOT NULL THEN p.${plan} END) AS ${qi(tr.planToDate)},
  ${PCT(`SUM(${RA} * ${RW})`, `SUM(p.${plan} * ${RW})`)} AS ${qi(tr.pctYear)},
  ${PCT(`SUM(${RA} * ${RW})`, `SUM(CASE WHEN ${RA} IS NOT NULL THEN p.${plan} * ${RW} END)`)} AS ${qi(tr.pctTrack)},
  CASE WHEN SUM(${RA} * ${RW}) IS NULL OR SUM(CASE WHEN ${RA} IS NOT NULL THEN p.${plan} * ${RW} END) = 0 THEN '${tr.stNone}'
       WHEN 100.0 * SUM(${RA} * ${RW}) / SUM(CASE WHEN ${RA} IS NOT NULL THEN p.${plan} * ${RW} END) >= 95 THEN '${tr.stGreen}'
       WHEN 100.0 * SUM(${RA} * ${RW}) / SUM(CASE WHEN ${RA} IS NOT NULL THEN p.${plan} * ${RW} END) >= 80 THEN '${tr.stYellow}'
       ELSE '${tr.stRed}' END AS ${qi(tr.status)}, i.${budget}
FROM ${I} i JOIN ${P} p ON p.${item} = i.${item} GROUP BY i.${item} ORDER BY i.rowid`,
    },
    {
      key: 'qTotalMonth', name: tr.qTotalMonth,
      sql: `SELECT mo AS ${month},
  ROUND(AVG(CASE WHEN ac IS NOT NULL AND pl > 0 THEN 100.0 * ac / pl END), 1) AS ${qi(tr.simpleMonth)},
  ROUND(100.0 * SUM(CASE WHEN ac IS NOT NULL AND pl > 0 THEN w * rw * ac / pl END) / NULLIF(SUM(CASE WHEN ac IS NOT NULL AND pl > 0 THEN w * rw END), 0), 1) AS ${qi(tr.weightedMonth)},
  ROUND(AVG(CASE WHEN ac IS NOT NULL AND cp > 0 THEN 100.0 * ca / cp END), 1) AS ${qi(tr.simpleCum)},
  ROUND(100.0 * SUM(CASE WHEN ac IS NOT NULL AND cp > 0 THEN w * ca / cp END) / NULLIF(SUM(CASE WHEN ac IS NOT NULL AND cp > 0 THEN w END), 0), 1) AS ${qi(tr.weightedCum)}
FROM (${base}) GROUP BY mn, mo ORDER BY mn`,
    },
    {
      key: 'qTotalYear', name: tr.qTotalYear,
      sql: `SELECT ROUND(AVG(py), 1) AS ${qi(tr.simpleYear)},
  ROUND(SUM(w * py) / NULLIF(SUM(CASE WHEN py IS NOT NULL THEN w END), 0), 1) AS ${qi(tr.weightedYear)},
  ROUND(AVG(pt), 1) AS ${qi(tr.simpleTrack)},
  ROUND(SUM(w * pt) / NULLIF(SUM(CASE WHEN pt IS NOT NULL THEN w END), 0), 1) AS ${qi(tr.weightedTrack)}
FROM (SELECT i.${weight} AS w,
  100.0 * COALESCE(SUM(${RA} * ${RW}), 0) / NULLIF(SUM(p.${plan} * ${RW}), 0) AS py,
  100.0 * SUM(${RA} * ${RW}) / NULLIF(SUM(CASE WHEN ${RA} IS NOT NULL THEN p.${plan} * ${RW} END), 0) AS pt
  FROM ${I} i JOIN ${P} p ON p.${item} = i.${item} GROUP BY i.${item})`,
    },
    {
      key: 'qMatrixActual', name: tr.qMatrixActual,
      sql: `SELECT i.${item}, ${monthCols(n, 'p.' + actual)} FROM ${I} i JOIN ${P} p ON p.${item} = i.${item} GROUP BY i.${item} ORDER BY i.rowid`,
    },
    {
      key: 'qMatrixPlan', name: tr.qMatrixPlan,
      sql: `SELECT i.${item}, ${monthCols(n, 'p.' + plan)} FROM ${I} i JOIN ${P} p ON p.${item} = i.${item} GROUP BY i.${item} ORDER BY i.rowid`,
    },
    {
      // money beside work: budget and cost of the months that have a cost, and the work done, per item
      key: 'qMoney', name: tr.qMoney,
      sql: `SELECT i.${item}, i.${unit}, SUM(p.${qi(n.budgetCol)}) AS ${qi(tr.yearBudget)},
  SUM(CASE WHEN p.${qi(n.cost)} IS NOT NULL THEN p.${qi(n.budgetCol)} END) AS ${qi(tr.budgetToDate)}, SUM(p.${qi(n.cost)}) AS ${qi(tr.costToDate)},
  ${PCT(`SUM(p.${qi(n.cost)})`, `SUM(CASE WHEN p.${qi(n.cost)} IS NOT NULL THEN p.${qi(n.budgetCol)} END)`)} AS ${qi(tr.pctBudget)},
  ${PCT(`SUM(${RA} * ${RW})`, `SUM(CASE WHEN ${RA} IS NOT NULL THEN p.${plan} * ${RW} END)`)} AS ${qi(tr.pctTrack)}
FROM ${I} i JOIN ${P} p ON p.${item} = i.${item} GROUP BY i.${item} ORDER BY i.rowid`,
    },
    {
      key: 'qUnit', name: tr.qUnit,
      sql: `SELECT i.${unit}, SUM(p.${plan}) AS ${PL}, SUM(${RA}) AS ${A}, ${PCT(`SUM(${RA} * ${RW})`, `SUM(p.${plan} * ${RW})`)} AS ${qi(tr.pctYear)}
FROM ${I} i JOIN ${P} p ON p.${item} = i.${item} GROUP BY i.${unit} ORDER BY i.${unit}`,
    },
  ];
}

const TR = {
  en: {
    dash: 'Plan vs actual', actual: 'Actual', plan: 'Plan', qMonth: 'Plan vs actual by month', qItem: 'Progress by item', qTotalMonth: 'Totals by month', qTotalYear: 'Year totals', qUnit: 'Totals by unit', qMoney: 'Budget and cost by item', yearBudget: 'Year budget', budgetToDate: 'Budget to date', costToDate: 'Cost to date', pctBudget: 'Budget used %', qMatrixActual: 'Actual by item and month', qMatrixPlan: 'Plan by item and month',
    pctMonth: 'Month %', pctCum: 'Cumulative %', yearPlan: 'Year plan', doneToDate: 'Done to date', planToDate: 'Plan to date', pctYear: 'Year progress %', pctTrack: 'On track % (vs plan to date)', status: 'Status', stGreen: '🟢 On track', stYellow: '🟡 Slightly behind', stRed: '🔴 Behind', stNone: '⚪ No data yet', wStatus: 'Items by status',
    simpleMonth: 'Average of % (month)', weightedMonth: 'Weighted (month)', simpleCum: 'Average of % (cumulative)', weightedCum: 'Weighted (cumulative)',
    simpleYear: 'Average of % (year)', weightedYear: 'Weighted (year)', simpleTrack: 'Average of % (on track)', weightedTrack: 'Weighted (on track)',
    kSimple: 'Total (average of %)', kWeighted: 'Total (weighted)', kTrackS: 'On track (average of %)', kTrackW: 'On track (weighted)',
    wMonth: 'Overall % by month (cumulative)', wItems: 'Year progress by item', wHeat: 'Month % by item', wMatrix: 'Actual by item and month', wTable: 'Item summary', wUnit: 'Totals by unit (same unit only)',
    noteTitle: 'How to use',
    note: 'Each item has its own unit; money is in the columns Budget (0 or more) and Cost. The quickest way to fill a year is Data ▸ Design ▸ Year grid. Enter yearly plans per month in the table “Plan and actual”, column Plan, and each month’s result in column Actual. Add items in “Plan items” (unit and weight) and rows for the new item in “Plan and actual”. Progress = Actual ÷ Plan. Empty Actual means “not reported yet”; whether an Actual of 0 counts as reported is set in the table “Plan settings” (1 = counts, 0 = treated as not reported). “Year progress” divides by the whole year’s plan; “On track” divides by the plan of the months already reported. Status: 🟢 from 95% of the plan to date, 🟡 from 80%, 🔴 below. Totals across items with different units are never summed: use the average of percentages (each item counts equally) or the weighted total (items count by their weight). Totals by unit are shown separately and only add items with the same unit. Each record (item × month) also has a “Record weight” (empty = 1): 0.5 counts that month half in the percentages, 0 leaves it out; item weights decide how items count in the totals.',
  },
  fa: {
    dash: 'برنامه و عملکرد', actual: 'عملکرد', plan: 'برنامه', qMonth: 'برنامه و عملکرد ماهانه', qItem: 'پیشرفت هر قلم', qTotalMonth: 'جمع ماهانه', qTotalYear: 'جمع سالانه', qUnit: 'جمع بر حسب واحد', qMoney: 'بودجه و هزینهٔ هر قلم', yearBudget: 'بودجهٔ سال', budgetToDate: 'بودجه تا امروز', costToDate: 'هزینه تا امروز', pctBudget: 'درصد مصرف بودجه', qMatrixActual: 'عملکرد هر قلم در هر ماه', qMatrixPlan: 'برنامهٔ هر قلم در هر ماه',
    pctMonth: 'درصد ماه', pctCum: 'درصد تجمعی', yearPlan: 'برنامهٔ سال', doneToDate: 'انجام‌شده تا امروز', planToDate: 'برنامه تا امروز', pctYear: 'درصد پیشرفت سال', pctTrack: 'درصد نسبت به برنامهٔ تا امروز', status: 'وضعیت', stGreen: '🟢 در مسیر', stYellow: '🟡 کمی عقب', stRed: '🔴 عقب', stNone: '⚪ هنوز داده‌ای نیست', wStatus: 'اقلام بر حسب وضعیت',
    simpleMonth: 'میانگین درصدها (ماه)', weightedMonth: 'وزنی (ماه)', simpleCum: 'میانگین درصدها (تجمعی)', weightedCum: 'وزنی (تجمعی)',
    simpleYear: 'میانگین درصدها (سال)', weightedYear: 'وزنی (سال)', simpleTrack: 'میانگین درصدها (نسبت به برنامهٔ تا امروز)', weightedTrack: 'وزنی (نسبت به برنامهٔ تا امروز)',
    kSimple: 'جمع کل (میانگین درصدها)', kWeighted: 'جمع کل (وزنی)', kTrackS: 'در مسیر (میانگین درصدها)', kTrackW: 'در مسیر (وزنی)',
    wMonth: 'درصد کل به تفکیک ماه (تجمعی)', wItems: 'پیشرفت سالانهٔ هر قلم', wHeat: 'درصد ماهانهٔ هر قلم', wMatrix: 'عملکرد هر قلم در هر ماه', wTable: 'خلاصهٔ اقلام', wUnit: 'جمع بر حسب واحد (فقط واحد یکسان)',
    noteTitle: 'راهنمای استفاده',
    note: 'هر قلم واحد خودش را دارد؛ مبلغ‌ها در ستون‌های «بودجه» (صفر یا بیشتر) و «هزینه» است. سریع‌ترین راه پر کردن یک سال: داده ▸ طراحی ▸ جدول سالانه. برنامهٔ ماهانهٔ هر قلم را در جدول «برنامه و عملکرد» ستون «برنامه» و نتیجهٔ هر ماه را در ستون «عملکرد» وارد کنید. قلم تازه را در «اقلام برنامه» (واحد و وزن) و ردیف‌های ماهانه‌اش را در «برنامه و عملکرد» اضافه کنید. پیشرفت = عملکرد ÷ برنامه. عملکرد خالی یعنی «هنوز ثبت نشده»؛ اینکه عملکرد ۰ ثبت‌شده حساب شود یا نه در جدول «تنظیمات برنامه» تعیین می‌شود (۱ = حساب شود، ۰ = ثبت‌نشده فرض شود). «پیشرفت سال» به کل برنامهٔ سال تقسیم می‌شود و «نسبت به برنامهٔ تا امروز» به برنامهٔ ماه‌هایی که عملکردشان ثبت شده. وضعیت: 🟢 از ۹۵٪ برنامهٔ تا امروز، 🟡 از ۸۰٪، 🔴 کمتر. جمع اقلامی که واحدشان فرق دارد هرگز مستقیم جمع نمی‌شود: یا میانگین درصدها (هر قلم هم‌وزن) یا جمع وزنی (هر قلم به اندازهٔ وزنش). جمع بر حسب واحد جدا آمده و فقط اقلام هم‌واحد را جمع می‌کند. هر ثبت (قلم × ماه) یک «وزن ثبت» هم دارد (خالی = ۱): ۰٫۵ آن ماه را نیمه حساب می‌کند و ۰ آن را از درصدها بیرون می‌گذارد؛ وزن قلم‌ها تعیین می‌کند هر قلم در جمع کل چقدر حساب شود.',
  },
} as const;

/** Loads the plan-vs-actual project parts into the current project. */
export function loadPlanSample(): void {
  const lang = getState().lang as Lang;
  const tr = TR[lang];
  const { items, plan, settings, names } = buildPlanTables(lang);
  const added = addTables([items, plan, settings]);
  const real: PlanNames = { ...names, items: added[0], plan: added[1], settings: added[2] };
  const defs = planQueries(real, tr);
  const id: Record<string, string> = {};
  for (const d of defs) { id[d.key] = newQuery(d.name); updateQuery(id[d.key], (x) => ({ ...x, manualSql: d.sql })); }
  const W = (type: WidgetType, title: string, queryId: string, x: string, y: string[], rect: GridRect, extra: Partial<Widget> = {}): Widget => ({
    id: uid('w'), type, title, queryId, x, y, agg: 'sum', stacked: false, sort: 'none', limit: 0, rect, ...extra,
  });
  const dashId = newDashboard(tr.dash);
  const widgets: Widget[] = [
    W('gauge', tr.kWeighted, id.qTotalYear, '', [tr.weightedYear], { x: 0, y: 0, w: 3, h: 4 }, { target: 100 }),
    W('gauge', tr.kSimple, id.qTotalYear, '', [tr.simpleYear], { x: 3, y: 0, w: 3, h: 4 }, { target: 100 }),
    W('kpi', tr.kTrackW, id.qTotalYear, '', [tr.weightedTrack], { x: 6, y: 0, w: 3, h: 4 }, { rules: higherBetter('', 80, 95) }),
    W('kpi', tr.kTrackS, id.qTotalYear, '', [tr.simpleTrack], { x: 9, y: 0, w: 3, h: 4 }, { rules: higherBetter('', 80, 95) }),
    W('line', tr.wMonth, id.qTotalMonth, names.month, [tr.simpleCum, tr.weightedCum], { x: 0, y: 4, w: 6, h: 5 }),
    W('bar', tr.wItems, id.qItem, names.item, [tr.pctYear], { x: 6, y: 4, w: 6, h: 5 }),
    W('heatmap', tr.wHeat, id.qMonth, names.month, [tr.pctMonth], { x: 0, y: 9, w: 12, h: 5 }, { z: names.item, agg: 'avg' }),
    W('table', tr.qMatrixActual, id.qMatrixActual, '', [], { x: 0, y: 14, w: 12, h: 4 }),
    W('table', tr.qMatrixPlan, id.qMatrixPlan, '', [], { x: 0, y: 18, w: 12, h: 4 }),
    W('table', tr.wTable, id.qItem, '', [], { x: 0, y: 22, w: 12, h: 5 }, { rules: [...statusRules(tr.status), ...higherBetter(tr.pctTrack, 80, 95)] }),
    W('pie', tr.wStatus, id.qItem, tr.status, [names.item], { x: 0, y: 27, w: 5, h: 5 }, { agg: 'count' }),
    W('table', tr.wUnit, id.qUnit, '', [], { x: 5, y: 27, w: 7, h: 5 }),
    W('table', tr.qMoney, id.qMoney, '', [], { x: 0, y: 32, w: 12, h: 4 }),
    W('note', tr.noteTitle, id.qItem, '', [], { x: 0, y: 36, w: 12, h: 4 }, { text: tr.note }),
  ];
  updateDashboard(dashId, (d) => ({ ...d, widgets }));
  clearHistories();
  setState({ view: 'dashboard' });
}
