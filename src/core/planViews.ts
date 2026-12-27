// The monthly forecast-and-actual view of a plan as a dashboard, a presentation and an app.
// Dashboard and app read live queries over the plan table; the presentation is a picture of one month, like the report.
import { defaultStyle, emptyApp, newBlock } from './appPage';
import { uid } from './ids';
import { imageEl, tableEl } from './slideRich';
import { makeSlide } from './slides';
import type { Slide, SlideEl } from './types';
import { monthName, monthlyFigures, monthlyMonths, monthlySummary, needsExplaining } from './monthlyReport';
import { findPlanTables } from './planItem';
import { hasMoney } from './planMoney';
import { qi, emptyQuery } from './sqlBuilder';
import { barChartImg } from './surveyReport';
import type { AppDef, Block, Dashboard, QueryDef, Table, Widget } from './types';

const words = (lang: string) => {
  const fa = lang === 'fa';
  const s = (en: string, f: string) => (fa ? f : en);
  return {
    s,
    month: s('Month', 'ماه'), period: s('Period', 'دوره'), item: s('Item', 'قلم'), unit: s('Unit', 'واحد'),
    fq: s('Forecast quantity', 'پیش‌بینی مقدار'), fm: s('Forecast amount', 'پیش‌بینی مبلغ'), aq: s('Actual quantity', 'عملکرد مقدار'), am: s('Actual amount', 'عملکرد مبلغ'),
    pq: s('Quantity %', 'درصد مقدار'), pm: s('Amount %', 'درصد مبلغ'), cum: s('to date', 'تجمعی'),
    oq: s('Overall quantity %', 'درصد کل مقدار'), om: s('Overall amount %', 'درصد کل مبلغ'),
    qMonth: s('Forecast and actual, month', 'پیش‌بینی و عملکرد ماه'), qCum: s('Forecast and actual, to date', 'پیش‌بینی و عملکرد تجمعی'),
    qAll: s('Overall percent, month', 'درصد کل ماه'), qTrend: s('Overall percent, trend', 'روند درصد کل'), qApp: s('Forecast and actual (app)', 'پیش‌بینی و عملکرد (اپ)'),
    title: s('Forecast and actual', 'پیش‌بینی و عملکرد'),
  };
};

/**
 * SQL over the first plan table: one row per item and month with the month's figures and the figures up to that month,
 * counted as the monthly report counts them. Months after the last result are not listed.
 */
function planSql(tables: Table[], lang: string) {
  const f = findPlanTables(tables);
  const plan = f.plan[0];
  if (!plan) return null;
  const w = words(lang);
  const money = hasMoney(plan);
  const col = (i: number) => `p.${qi(plan.columns[i].name)}`;
  const zero = f.settings[0] ? `COALESCE((SELECT ${qi(f.settings[0].columns[1].name)} FROM ${qi(f.settings[0].name)} LIMIT 1), 1)` : '1';
  const done = `(CASE WHEN ${col(4)} = 0 AND ${zero} = 0 THEN NULL ELSE ${col(4)} END)`;
  const rw = plan.columns.length >= 6 ? `COALESCE(${col(5)}, 1)` : '1';
  const counted = `CASE WHEN ${done} IS NOT NULL AND ${col(3)} IS NOT NULL THEN`;
  const items = f.items[0];
  const join = items ? ` LEFT JOIN ${qi(items.name)} i ON i.${qi(items.columns[0].name)} = x.it` : '';
  const unit = items ? `i.${qi(items.columns[1].name)}` : "''";
  const weight = items ? `COALESCE(i.${qi(items.columns[2].name)}, 1)` : '1';
  const base = `WITH m AS (
  SELECT ${col(0)} AS it, ${col(1)} AS mn, MAX(${col(2)}) AS mo, MIN(p.rowid) AS pos,
    SUM(${col(3)}) AS fq, SUM(${done}) AS aq, SUM(${counted} ${col(3)} END) AS cf, SUM(${counted} ${done} END) AS ca,
    SUM(${counted} ${col(3)} * ${rw} END) AS wf, SUM(${counted} ${done} * ${rw} END) AS wa${money ? `,
    SUM(${col(6)}) AS fm, SUM(${col(7)}) AS am, SUM(CASE WHEN ${col(7)} IS NOT NULL THEN ${col(6)} END) AS cfm` : ''}
  FROM ${qi(plan.name)} p WHERE ${col(0)} IS NOT NULL AND ${col(1)} IS NOT NULL GROUP BY ${col(0)}, ${col(1)}
), c AS (
  SELECT *, SUM(cf) OVER t AS tf, SUM(ca) OVER t AS ta, 100.0 * SUM(wa) OVER t / NULLIF(SUM(wf) OVER t, 0) AS tp${money ? `,
    SUM(cfm) OVER t AS tfm, SUM(am) OVER t AS tam` : ''}, MIN(pos) OVER (PARTITION BY it) AS ord
  FROM m WINDOW t AS (PARTITION BY it ORDER BY mn)
)`;
  const upTo = `x.mn <= COALESCE((SELECT MAX(mn) FROM m WHERE aq IS NOT NULL), 999)`;
  const pct = (a: string, b: string) => `ROUND(100.0 * ${a} / NULLIF(${b}, 0), 1)`;
  const head = `x.mo AS ${qi(w.month)}, x.it AS ${qi(w.item)}, ${unit} AS ${qi(w.unit)}`;
  const monthCols = (tag: string) => [
    `x.fq AS ${qi(w.fq + tag)}`, ...(money ? [`x.fm AS ${qi(w.fm + tag)}`] : []), `x.aq AS ${qi(w.aq + tag)}`, ...(money ? [`x.am AS ${qi(w.am + tag)}`] : []),
    `${pct('x.aq', 'x.fq')} AS ${qi(w.pq + tag)}`, ...(money ? [`${pct('x.am', 'x.fm')} AS ${qi(w.pm + tag)}`] : []),
  ].join(', ');
  const cumCols = (tag: string) => [
    `x.tf AS ${qi(w.fq + tag)}`, ...(money ? [`x.tfm AS ${qi(w.fm + tag)}`] : []), `x.ta AS ${qi(w.aq + tag)}`, ...(money ? [`x.tam AS ${qi(w.am + tag)}`] : []),
    `ROUND(x.tp, 1) AS ${qi(w.pq + tag)}`, ...(money ? [`${pct('x.tam', 'x.tfm')} AS ${qi(w.pm + tag)}`] : []),
  ].join(', ');
  const rows = (cols: string) => `${base}\nSELECT ${head}, ${cols} FROM c x${join} WHERE ${upTo} ORDER BY x.mn, x.ord`;
  const overall = (name: string) => `${base}\nSELECT x.mo AS ${qi(name)}, ROUND(SUM(${weight} * x.tp) / NULLIF(SUM(CASE WHEN x.tp IS NOT NULL THEN ${weight} END), 0), 1) AS ${qi(w.oq)}${money ? `,\n  ${pct('SUM(x.tam)', 'SUM(x.tfm)')} AS ${qi(w.om)}` : ''}\nFROM c x${join} WHERE ${upTo} GROUP BY x.mn, x.mo ORDER BY x.mn`;
  const cumTag = ` (${w.cum})`;
  return { w, money, month: rows(monthCols('')), toDate: rows(cumCols('')), both: rows(`${monthCols('')}, ${cumCols(cumTag)}`), overall: overall(w.month), trend: overall(w.period), cumTag };
}

const query = (name: string, sql: string): QueryDef => ({ ...emptyQuery(uid('q'), name), manualSql: sql });

/** A dashboard with a month filter (starting on `month`), the two tables and the charts. Null without a plan table. */
export function planDashboard(tables: Table[], month: number, lang: string): { queries: QueryDef[]; dashboard: Dashboard } | null {
  const q = planSql(tables, lang);
  if (!q) return null;
  const { w, money } = q;
  const made = { month: query(w.qMonth, q.month), toDate: query(w.qCum, q.toDate), all: query(w.qAll, q.overall), trend: query(w.qTrend, q.trend) };
  const label = String(findPlanTables(tables).plan[0].rows.find((r) => r[1] === month)?.[2] ?? month);
  const W = (type: Widget['type'], title: string, src: QueryDef, x: string, y: string[], rect: Widget['rect'], more: Partial<Widget> = {}): Widget => ({
    id: uid('w'), type, title, queryId: src.id, x, y, agg: 'avg', stacked: false, sort: 'none', limit: 0, rect, ...more,
  });
  const half = money ? 6 : 12;
  const widgets: Widget[] = [
    W('kpi', w.s('Quantity to date', 'درصد مقدار تا این ماه'), made.all, '', [w.oq], { x: 0, y: 0, w: half, h: 3 }),
    ...(money ? [W('kpi', w.s('Amount to date', 'درصد مبلغ تا این ماه'), made.all, '', [w.om], { x: 6, y: 0, w: 6, h: 3 })] : []),
    W('table', w.s('This month', 'این ماه'), made.month, '', [], { x: 0, y: 3, w: 12, h: 5 }),
    W('table', w.s('To date', 'از ابتدا تا این ماه'), made.toDate, '', [], { x: 0, y: 8, w: 12, h: 5 }),
    W('bar', w.s('Percent achieved to date, by item', 'درصد تحقق تا این ماه، به تفکیک قلم'), made.toDate, w.item, [w.pq, ...(money ? [w.pm] : [])], { x: 0, y: 13, w: 6, h: 5 }),
    W('line', w.s('Overall percent, month by month', 'درصد کل، ماه به ماه'), made.trend, w.period, [w.oq, ...(money ? [w.om] : [])], { x: 6, y: 13, w: 6, h: 5 }),
  ];
  return { queries: Object.values(made), dashboard: { id: uid('dash'), name: w.title, widgets, filters: [{ id: uid('flt'), column: w.month, values: [label] }] } };
}

/** An app over one query: pick a month (the newest to begin with) and see forecast beside actual. */
export function planApp(tables: Table[], lang: 'fa' | 'en', title: string): { queries: QueryDef[]; app: AppDef } | null {
  const q = planSql(tables, lang);
  if (!q) return null;
  const { w, money, cumTag } = q;
  const src = query(w.qApp, q.both);
  const app = emptyApp(uid('app'), w.title, lang, 'static', { id: 's1', kind: 'query', ref: src.id, name: src.name });
  const mk = (type: Block['type'], p: Block['p']) => { const b = newBlock(type, 's1', lang); b.p = { ...b.p, ...p }; return b; };
  const six = [w.fq, ...(money ? [w.fm] : []), w.aq, ...(money ? [w.am] : []), w.pq, ...(money ? [w.pm] : [])];
  const list = (cols: string[]) => mk('records', { layout: 'table', cols: [w.item, w.unit, ...cols], pageSize: 100, canExport: true, titleCol: w.item });
  app.page = {
    header: [mk('heading', { text: `${title} — ${w.title}`, level: 'h1' })],
    body: [
      mk('filter', { col: w.month, label: w.month, start: 'last' }),
      mk('filter', { col: w.item, label: w.item }),
      mk('heading', { text: w.s('This month', 'این ماه'), level: 'h2' }),
      list(six),
      mk('heading', { text: w.s('To date', 'از ابتدا تا این ماه'), level: 'h2' }),
      list(six.map((c) => c + cumTag)),
    ],
    footer: [mk('text', { text: w.s('Made with DadePira', 'ساخته‌شده با داده‌پیرا'), align: 'center', size: 's' })],
    style: { ...defaultStyle(), width: 'wide' },
  };
  return { queries: [src], app };
}

/**
 * A live app over the plan table itself: the chosen month is filtered in and a click on a row opens a small form
 * for the results. It runs inside DadePira, so what is typed goes straight into the table.
 */
export function planEntryApp(tables: Table[], month: number, lang: 'fa' | 'en', title: string): AppDef | null {
  const plan = findPlanTables(tables).plan[0];
  if (!plan) return null;
  const w = words(lang);
  const [item, , period, forecast, actual] = plan.columns.map((c) => c.name);
  const money = hasMoney(plan) ? [plan.columns[6].name, plan.columns[7].name] : [];
  const label = String(plan.rows.find((r) => r[1] === month)?.[2] ?? '');
  const name = w.s('Enter results', 'ورود عملکرد');
  const app = emptyApp(uid('app'), name, lang, 'live', { id: 's1', kind: 'table', ref: plan.name, name: plan.name });
  const mk = (type: Block['type'], p: Block['p']) => { const b = newBlock(type, 's1', lang); b.p = { ...b.p, ...p }; return b; };
  const cols = [item, period, forecast, actual, ...money];
  app.page = {
    header: [mk('heading', { text: `${title} — ${name}`, level: 'h1' })],
    body: [
      mk('filter', { col: period, label: period, start: 'value', startValue: label }),
      mk('filter', { col: item, label: item }),
      mk('text', { text: w.s('Press a row, type the result and save.', 'روی هر ردیف بزنید، عملکرد را بنویسید و ذخیره کنید.') }),
      mk('records', { layout: 'table', cols: [item, forecast, actual, ...money], detailCols: cols, editCols: money.length ? [actual, money[1]] : [actual], pageSize: 100, detail: 'fields', titleCol: item }),
    ],
    footer: [mk('text', { text: w.s('Made with DadePira', 'ساخته‌شده با داده‌پیرا'), align: 'center', size: 's' })],
    style: { ...defaultStyle(), printBtn: false },
  };
  return app;
}

const ROWS_PER_SLIDE = 8;

/** Slides of one month: title, summary, the two tables, a chart and causes with actions. */
export function monthlyDeck(tables: Table[], month: number, lang: string, title: string): Slide[] {
  const w = words(lang);
  const fa = lang === 'fa';
  const nf = new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US', { maximumFractionDigits: 1 });
  const n = (x: number | null) => (x === null ? '—' : nf.format(x));
  const pc = (x: number | null) => (x === null ? '—' : fa ? `${n(x)}٪` : `${n(x)}%`);
  const name = monthName(monthlyMonths(tables).months.find((m) => m.no === month)?.label ?? String(month));
  const { plans } = monthlyFigures(tables, month);
  const slides: Slide[] = [makeSlide('title', { title: w.s(`Monthly report — ${name}`, `گزارش ماهانه — ${name}`), subtitle: title, body: '' }, 'plain')];
  const content = (heading: string, el: SlideEl) => {
    const s = makeSlide('content', { title: heading, subtitle: '', body: '' }, 'plain');
    s.elements[1] = el;
    slides.push(s);
  };
  const chunks = <T,>(a: T[], size: number) => Array.from({ length: Math.ceil(a.length / size) }, (_, k) => a.slice(k * size, (k + 1) * size));
  const tableSlides = (heading: string, head: string[], rows: string[][], size = 28) => {
    for (const part of chunks(rows, ROWS_PER_SLIDE)) content(heading, tableEl({ x: 80, y: 260, w: 1760, h: Math.min(740, 80 * (part.length + 1)) }, [head, ...part], { size }));
  };
  for (const part of chunks(monthlySummary(tables, month, lang), 5)) {
    const s = makeSlide('content', { title: w.s('Summary', 'خلاصه'), subtitle: '', body: part.join('\n') }, 'plain');
    s.elements[1] = { ...s.elements[1], size: 34, list: 'bullet' } as SlideEl;
    slides.push(s);
  }
  for (const pl of plans) {
    const money = pl.items.some((i) => i.money);
    const prefix = plans.length > 1 ? `${pl.table} — ` : '';
    const head = [w.item, w.unit, w.fq, ...(money ? [w.fm] : []), w.aq, ...(money ? [w.am] : []), w.pq, ...(money ? [w.pm] : [])];
    const amount = (x: string) => (money ? [x] : []);
    tableSlides(prefix + w.s(`This month (${name})`, `این ماه (${name})`), head, pl.items.map((i) => [
      i.item, i.unit, n(i.plan), ...amount(n(i.money?.budget ?? null)), n(i.actual), ...amount(n(i.money?.cost ?? null)),
      pc(i.pct), ...amount(pc(i.money && i.money.cost !== null && i.money.budget > 0 ? (100 * i.money.cost) / i.money.budget : null)),
    ]));
    tableSlides(prefix + w.s(`To date (end of ${name})`, `از ابتدا تا پایان ${name}`), head, pl.items.map((i) => [
      i.item, i.unit, n(i.cumPlan), ...amount(n(i.money?.cumBudget ?? null)), n(i.cumActual), ...amount(n(i.money?.cumCost ?? null)),
      pc(i.cumPct), ...amount(pc(i.money?.pct ?? null)),
    ]));
    const bars = pl.items.filter((i) => i.cumPct !== null).map((i) => ({ label: i.item, pct: i.cumPct! }));
    for (const part of chunks(bars, ROWS_PER_SLIDE)) {
      const svg = barChartImg(part, { rtl: fa, fmt: (x) => n(x), alt: w.s('Percent of forecast to date', 'درصد تحقق تا این ماه') });
      const src = /src="([^"]+)"/.exec(svg)![1];
      content(prefix + w.s('Percent achieved to date (quantity)', 'درصد تحقق تا این ماه (مقدار)'), imageEl({ x: 240, y: 270, w: 1440, h: 720 }, src, { alt: w.title }));
    }
    const behind = pl.items.filter(needsExplaining);
    if (behind.length) tableSlides(prefix + w.s('Causes and corrective actions', 'علت‌ها و اقدام‌های اصلاحی'),
      [w.item, w.pq, ...(money ? [w.pm] : []), w.s('Cause', 'علت'), w.s('Action', 'اقدام'), w.s('Owner and date', 'مسئول و مهلت')],
      behind.map((i) => [i.item, pc(i.cumPct), ...(money ? [pc(i.money?.pct ?? null)] : []), '', '', '']), 30);
  }
  return slides;
}
