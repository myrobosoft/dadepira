// OKR template: objectives, key results (start → target), check-ins (the current value over time) and a dashboard.
// Progress of a key result = (current − start) ÷ (target − start), so "lower is better" results (target below start) work too.
// An objective's progress is the average (or the weighted average) of its key results. Run through:  npx tsx scripts/make-samples.ts
import { higherBetter, statusRules } from './cfRules';
import { uid } from '../../src/core/ids';
import type { Cell, GridRect, Table, Widget, WidgetType } from '../../src/core/types';
import { clearHistories } from '../../src/store/history';
import { addTables, newDashboard, newQuery, updateDashboard, updateQuery } from '../../src/store/actions';
import { getState, setState } from '../../src/store/store';

type Lang = 'en' | 'fa';

export interface OkrNames {
  objectives: string; krs: string; checkins: string; settings: string;
  objective: string; owner: string; description: string; kr: string; unit: string; start: string; target: string; weight: string;
  periodNo: string; period: string; value: string; note: string; settingName: string; settingValue: string;
}

const TX = {
  en: {
    objectives: 'Objectives', krs: 'Key results', checkins: 'Check-ins', settings: 'OKR settings',
    objective: 'Objective', owner: 'Owner', description: 'Description', kr: 'Key result', unit: 'Unit', start: 'Start', target: 'Target', weight: 'Weight',
    periodNo: 'Check-in no', period: 'Check-in', value: 'Value', note: 'Note', settingName: 'Setting', settingValue: 'Value',
    capText: 'Limit each key result’s progress to 0–100% (1 = yes, 0 = no)',
    owners: ['Sara', 'Ali', 'Mina'],
    objs: ['Delight our customers', 'Grow revenue', 'Ship a reliable product'],
    descs: ['People love using it and tell others', 'Healthy, repeatable growth this quarter', 'Fewer surprises for users and for us'],
    krsList: [
      ['Net promoter score', 'points'], ['First response time', 'hours'], ['Monthly churn', '%'],
      ['Monthly recurring revenue', 'k$'], ['New paying customers', 'count'], ['Win rate', '%'],
      ['Releases shipped', 'count'], ['Open critical bugs', 'count'], ['Uptime', '%'],
    ],
    wk: 'W',
  },
  fa: {
    objectives: 'اهداف', krs: 'نتایج کلیدی', checkins: 'ثبت پیشرفت', settings: 'تنظیمات OKR',
    objective: 'هدف', owner: 'مسئول', description: 'توضیح', kr: 'نتیجهٔ کلیدی', unit: 'واحد', start: 'شروع', target: 'هدف عددی', weight: 'وزن',
    periodNo: 'شمارهٔ ثبت', period: 'ثبت', value: 'مقدار', note: 'یادداشت', settingName: 'تنظیم', settingValue: 'مقدار',
    capText: 'پیشرفت هر نتیجهٔ کلیدی بین ۰ تا ۱۰۰٪ محدود شود (۱ = بله، ۰ = خیر)',
    owners: ['سارا', 'علی', 'مینا'],
    objs: ['مشتریان را خشنود کنیم', 'درآمد را رشد دهیم', 'محصولی قابل‌اتکا تحویل دهیم'],
    descs: ['مردم از آن لذت ببرند و به دیگران بگویند', 'رشد سالم و تکرارشدنی در این فصل', 'غافلگیری کمتر برای کاربران و برای خودمان'],
    krsList: [
      ['امتیاز توصیه‌گری (NPS)', 'امتیاز'], ['زمان اولین پاسخ', 'ساعت'], ['ریزش ماهانه', '٪'],
      ['درآمد تکرارشوندهٔ ماهانه', 'هزار دلار'], ['مشتری پرداخت‌کنندهٔ جدید', 'تعداد'], ['نرخ برد فروش', '٪'],
      ['نسخهٔ منتشرشده', 'تعداد'], ['باگ بحرانی باز', 'تعداد'], ['در دسترس بودن', '٪'],
    ],
    wk: 'هفته ',
  },
} as const;

const pad = (n: number) => String(n).padStart(2, '0');
function rng(seed: number): () => number { let s = seed; return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; }

/** start, target, weight, and how far along it is at the last check-in (0–1.2, above 1 = beyond the target) */
const SHAPE: [number, number, number, number][] = [
  [40, 60, 3, 0.55], [24, 4, 2, 0.8], [8, 5, 2, 0.35],
  [100, 160, 3, 0.62], [0, 50, 2, 0.3], [15, 25, 1, 1.15],
  [0, 6, 1, 0.5], [20, 0, 2, 0.9], [98.5, 99.9, 1, 0.7],
];

export function buildOkrTables(lang: Lang, checkins = 8): { tables: Table[]; names: OkrNames } {
  const T = TX[lang];
  const names: OkrNames = { objectives: T.objectives, krs: T.krs, checkins: T.checkins, settings: T.settings, objective: T.objective, owner: T.owner, description: T.description, kr: T.kr, unit: T.unit, start: T.start, target: T.target, weight: T.weight, periodNo: T.periodNo, period: T.period, value: T.value, note: T.note, settingName: T.settingName, settingValue: T.settingValue };
  const objectives: Table = {
    name: T.objectives,
    columns: [{ name: T.objective, type: 'text' }, { name: T.owner, type: 'text' }, { name: T.description, type: 'text' }],
    rows: T.objs.map((o, i) => [o, T.owners[i], T.descs[i]] as Cell[]),
  };
  const krs: Table = {
    name: T.krs,
    columns: [{ name: T.objective, type: 'text' }, { name: T.kr, type: 'text' }, { name: T.unit, type: 'text' }, { name: T.start, type: 'real' }, { name: T.target, type: 'real' }, { name: T.weight, type: 'real' }, { name: T.owner, type: 'text' }],
    rows: T.krsList.map((k, i) => [T.objs[Math.floor(i / 3)], k[0], k[1], SHAPE[i][0], SHAPE[i][1], SHAPE[i][2], T.owners[Math.floor(i / 3)]] as Cell[]),
  };
  const r = rng(20261121);
  const rows: Cell[][] = [];
  T.krsList.forEach((k, i) => {
    const [st, tg, , end] = SHAPE[i];
    for (let c = 1; c <= checkins; c++) {
      const frac = (end * c) / checkins + (r() - 0.5) * 0.08;
      const v = Math.round((st + (tg - st) * Math.max(0, frac)) * 10) / 10;
      rows.push([k[0], c, `${T.wk}${pad(c)}`, tg >= 1 && Number.isInteger(st) && Number.isInteger(tg) && k[1] !== '%' && k[1] !== '٪' ? Math.round(v) : v, c === checkins && i === 4 ? (lang === 'en' ? 'Two deals slipped to next week' : 'دو قرارداد به هفتهٔ بعد رفت') : null]);
    }
  });
  const checks: Table = {
    name: T.checkins,
    columns: [{ name: T.kr, type: 'text' }, { name: T.periodNo, type: 'integer' }, { name: T.period, type: 'text' }, { name: T.value, type: 'real' }, { name: T.note, type: 'text' }],
    rows,
  };
  const settings: Table = { name: T.settings, columns: [{ name: T.settingName, type: 'text' }, { name: T.settingValue, type: 'integer' }], rows: [[T.capText, 1]] };
  return { tables: [objectives, krs, checks, settings], names };
}

const qi = (s: string) => `"${s.replace(/"/g, '""')}"`;

export function okrQueries(n: OkrNames, tr: Record<string, string>): { key: string; name: string; sql: string }[] {
  const [O, K, C, S] = [n.objectives, n.krs, n.checkins, n.settings].map(qi);
  const [obj, owner, kr, unit, start, target, weight, periodNo, period, value, sv] = [n.objective, n.owner, n.kr, n.unit, n.start, n.target, n.weight, n.periodNo, n.period, n.value, n.settingValue].map(qi);
  const CAP = `COALESCE((SELECT ${sv} FROM ${S} LIMIT 1), 1)`;
  // progress of a key result from its start, target and current value; limited to 0–100 when the setting says so
  const PROG = `CASE WHEN tg = st THEN NULL WHEN ${CAP} = 1 THEN MIN(100.0, MAX(0.0, 100.0 * (cu - st) / (tg - st))) ELSE 100.0 * (cu - st) / (tg - st) END`;
  const kb = `SELECT k.${obj} AS ob, k.${kr} AS kr, k.${unit} AS un, k.${start} AS st, k.${target} AS tg, k.${weight} AS w, k.${owner} AS ow,
      COALESCE((SELECT c.${value} FROM ${C} c WHERE c.${kr} = k.${kr} ORDER BY c.${periodNo} DESC LIMIT 1), k.${start}) AS cu,
      k.rowid AS rid FROM ${K} k`;
  const kp = `SELECT ob, kr, un, st, tg, w, ow, cu, rid, ${PROG} AS pr FROM (${kb})`;
  const STATUS = (x: string) => `CASE WHEN ${x} IS NULL THEN '${tr.stNone}' WHEN ${x} >= 70 THEN '${tr.stGreen}' WHEN ${x} >= 40 THEN '${tr.stYellow}' ELSE '${tr.stRed}' END`;
  return [
    {
      key: 'qKr', name: tr.qKr,
      sql: `SELECT ob AS ${obj}, kr AS ${kr}, un AS ${unit}, st AS ${start}, tg AS ${target}, cu AS ${qi(tr.current)}, ROUND(pr, 1) AS ${qi(tr.progress)}, w AS ${weight}, ow AS ${owner}, ${STATUS('pr')} AS ${qi(tr.status)}
FROM (${kp}) ORDER BY rid`,
    },
    {
      key: 'qObjective', name: tr.qObjective,
      sql: `SELECT o.${obj}, o.${owner}, COUNT(x.kr) AS ${qi(tr.krCount)}, ROUND(AVG(x.pr), 1) AS ${qi(tr.simple)}, ROUND(SUM(x.w * x.pr) / NULLIF(SUM(CASE WHEN x.pr IS NOT NULL THEN x.w END), 0), 1) AS ${qi(tr.weighted)},
  ${STATUS('AVG(x.pr)')} AS ${qi(tr.status)}
FROM ${O} o LEFT JOIN (${kp}) x ON x.ob = o.${obj} GROUP BY o.${obj} ORDER BY o.rowid`,
    },
    {
      key: 'qTotal', name: tr.qTotal,
      sql: `SELECT ROUND((SELECT AVG(a) FROM (SELECT AVG(pr) AS a FROM (${kp}) GROUP BY ob)), 1) AS ${qi(tr.totalSimple)},
  ROUND((SELECT SUM(w * pr) / NULLIF(SUM(CASE WHEN pr IS NOT NULL THEN w END), 0) FROM (${kp})), 1) AS ${qi(tr.totalWeighted)}`,
    },
    {
      key: 'qTrend', name: tr.qTrend,
      sql: `WITH per AS (
  SELECT p.pn AS pn, p.lb AS lb, k.${obj} AS ob, k.${weight} AS w, k.${start} AS st, k.${target} AS tg,
    COALESCE((SELECT c.${value} FROM ${C} c WHERE c.${kr} = k.${kr} AND c.${periodNo} <= p.pn ORDER BY c.${periodNo} DESC LIMIT 1), k.${start}) AS cu
  FROM (SELECT ${periodNo} AS pn, MIN(${period}) AS lb FROM ${C} GROUP BY ${periodNo}) p CROSS JOIN ${K} k
), pr AS (SELECT pn, lb, ob, w, ${PROG} AS pr FROM per)
SELECT lb AS ${qi(n.period)}, ROUND(AVG(oa), 1) AS ${qi(tr.simple)}, ROUND(SUM(sw) / NULLIF(SUM(ww), 0), 1) AS ${qi(tr.weighted)}
FROM (SELECT pn, lb, ob, AVG(pr) AS oa, SUM(w * pr) AS sw, SUM(CASE WHEN pr IS NOT NULL THEN w END) AS ww FROM pr GROUP BY pn, ob)
GROUP BY pn ORDER BY pn`,
    },
  ];
}

const TR = {
  en: {
    qKr: 'Key result progress', qObjective: 'Objective progress', qTotal: 'Overall progress', qTrend: 'Progress by check-in',
    stNone: '⚪ No target', stGreen: '🟢 On track', stYellow: '🟡 At risk', stRed: '🔴 Off track',
    current: 'Current', progress: 'Progress %', status: 'Status', krCount: 'Key results', simple: 'Average %', weighted: 'Weighted %',
    totalSimple: 'Overall (average) %', totalWeighted: 'Overall (weighted) %',
    dash: 'OKR dashboard', wKr: 'Key results – progress %', wObj: 'Objectives – progress %', wTrend: 'Progress by check-in', wStatus: 'Objectives by status',
    wTable: 'Key results', wObjTable: 'Objectives', noteTitle: 'How to read this',
    note: 'Progress of a key result = (current − start) ÷ (target − start), so results where lower is better work too. An objective is the average (or weighted average) of its key results. 🟢 ≥ 70%, 🟡 ≥ 40%, 🔴 below. Add values with the “Check-in” button on the Data page.',
  },
  fa: {
    qKr: 'پیشرفت نتایج کلیدی', qObjective: 'پیشرفت اهداف', qTotal: 'پیشرفت کل', qTrend: 'پیشرفت به تفکیک ثبت',
    stNone: '⚪ بدون هدف', stGreen: '🟢 در مسیر', stYellow: '🟡 در خطر', stRed: '🔴 عقب',
    current: 'مقدار فعلی', progress: 'پیشرفت ٪', status: 'وضعیت', krCount: 'نتایج کلیدی', simple: 'میانگین ٪', weighted: 'وزنی ٪',
    totalSimple: 'کل (میانگین) ٪', totalWeighted: 'کل (وزنی) ٪',
    dash: 'داشبورد OKR', wKr: 'نتایج کلیدی – پیشرفت ٪', wObj: 'اهداف – پیشرفت ٪', wTrend: 'پیشرفت به تفکیک ثبت', wStatus: 'اهداف بر اساس وضعیت',
    wTable: 'نتایج کلیدی', wObjTable: 'اهداف', noteTitle: 'راهنمای خواندن',
    note: 'پیشرفت هر نتیجهٔ کلیدی = (مقدار فعلی − شروع) ÷ (هدف − شروع)؛ پس نتایجی که «کمتر بهتر است» هم درست کار می‌کنند. پیشرفت هر هدف میانگین (یا میانگین وزنی) نتایج کلیدی آن است. 🟢 ≥ ۷۰٪، 🟡 ≥ ۴۰٪، 🔴 کمتر. مقدارها را با دکمهٔ «ثبت پیشرفت» در صفحهٔ داده وارد کنید.',
  },
} as const;

export function loadOkrSample(): void {
  const lang = getState().lang as Lang;
  const tr = TR[lang];
  const { tables, names } = buildOkrTables(lang);
  const added = addTables(tables);
  const real: OkrNames = { ...names, objectives: added[0], krs: added[1], checkins: added[2], settings: added[3] };
  const defs = okrQueries(real, tr);
  const id: Record<string, string> = {};
  for (const d of defs) { id[d.key] = newQuery(d.name); updateQuery(id[d.key], (x) => ({ ...x, manualSql: d.sql })); }
  const W = (type: WidgetType, title: string, queryId: string, x: string, y: string[], rect: GridRect, extra: Partial<Widget> = {}): Widget => ({
    id: uid('w'), type, title, queryId, x, y, agg: 'sum', stacked: false, sort: 'none', limit: 0, rect, ...extra,
  });
  const dashId = newDashboard(tr.dash);
  const widgets: Widget[] = [
    W('gauge', tr.weighted, id.qTotal, '', [tr.totalWeighted], { x: 0, y: 0, w: 3, h: 4 }, { target: 100, rules: higherBetter('', 40, 70) }),
    W('gauge', tr.simple, id.qTotal, '', [tr.totalSimple], { x: 3, y: 0, w: 3, h: 4 }, { target: 100, rules: higherBetter('', 40, 70) }),
    W('pie', tr.wStatus, id.qObjective, tr.status, [names.objective], { x: 6, y: 0, w: 6, h: 4 }, { agg: 'count' }),
    W('bar', tr.wObj, id.qObjective, names.objective, [tr.weighted], { x: 0, y: 4, w: 6, h: 5 }),
    W('line', tr.wTrend, id.qTrend, names.period, [tr.simple, tr.weighted], { x: 6, y: 4, w: 6, h: 5 }),
    W('bar', tr.wKr, id.qKr, names.kr, [tr.progress], { x: 0, y: 9, w: 12, h: 5 }),
    W('table', tr.wTable, id.qKr, '', [], { x: 0, y: 14, w: 12, h: 6 }, { rules: [...statusRules(tr.status), ...higherBetter(tr.progress, 40, 70)] }),
    W('table', tr.wObjTable, id.qObjective, '', [], { x: 0, y: 20, w: 12, h: 4 }, { rules: [...statusRules(tr.status), ...higherBetter(tr.weighted, 40, 70), ...higherBetter(tr.simple, 40, 70)] }),
    W('note', tr.noteTitle, id.qKr, '', [], { x: 0, y: 24, w: 12, h: 4 }, { text: tr.note }),
  ];
  updateDashboard(dashId, (d) => ({ ...d, widgets }));
  clearHistories();
  setState({ view: 'dashboard' });
}
