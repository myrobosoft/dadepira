// Risk register template: probability × impact (1–5 each) = score; level 🔴 high (≥15), 🟡 medium (8–14), 🟢 low (<8); closed risks are ⚪ and left out of the open counts.
// Each risk also has a target probability/impact (what you expect after the mitigation). Run through:  npx tsx scripts/make-samples.ts
import { statusRules } from './cfRules';
import { uid } from '../../src/core/ids';
import type { Cell, GridRect, Table, Widget, WidgetType } from '../../src/core/types';
import { clearHistories } from '../../src/store/history';
import { addTables, newDashboard, newQuery, updateDashboard, updateQuery } from '../../src/store/actions';
import { getState, setState } from '../../src/store/store';

type Lang = 'en' | 'fa';
export interface RiskNames { risks: string; id: string; risk: string; category: string; owner: string; prob: string; impact: string; tProb: string; tImpact: string; status: string; mitigation: string; stOpen: string; stMit: string; stClosed: string }

const TX = {
  en: {
    risks: 'Risk register', id: 'ID', risk: 'Risk', category: 'Category', owner: 'Owner', prob: 'Probability (1-5)', impact: 'Impact (1-5)', tProb: 'Target probability', tImpact: 'Target impact', status: 'Status', mitigation: 'Mitigation',
    stOpen: 'Open', stMit: 'Mitigating', stClosed: 'Closed',
    list: [
      ['Key developer leaves', 'People', 'Sara', 4, 4, 2, 3, 'm', 'Document the code, pair on critical parts'],
      ['Supplier delivers late', 'Supply', 'Ali', 3, 4, 2, 3, 'm', 'Second supplier, order buffer stock'],
      ['Budget cut next quarter', 'Finance', 'Reza', 2, 5, 2, 4, 'o', 'Agree a minimum scope with sponsors'],
      ['Data loss on the main server', 'Technology', 'Mina', 2, 5, 1, 5, 'm', 'Daily offline backup, restore test'],
      ['Security breach', 'Technology', 'Mina', 3, 5, 2, 4, 'o', 'Penetration test, two-factor for all'],
      ['Requirements keep changing', 'Project', 'Sara', 5, 3, 3, 3, 'o', 'Change-control meeting every week'],
      ['New regulation', 'Legal', 'Reza', 2, 3, 2, 2, 'o', 'Quarterly review with legal advisor'],
      ['Office flood', 'Facilities', 'Ali', 1, 3, 1, 3, 'c', 'Moved to the first floor'],
      ['Customer pays late', 'Finance', 'Reza', 4, 2, 3, 2, 'm', 'Advance payment of 30%'],
    ],
  },
  fa: {
    risks: 'ثبت ریسک‌ها', id: 'شناسه', risk: 'ریسک', category: 'دسته', owner: 'مسئول', prob: 'احتمال (۱ تا ۵)', impact: 'اثر (۱ تا ۵)', tProb: 'احتمال هدف', tImpact: 'اثر هدف', status: 'وضعیت', mitigation: 'اقدام کنترلی',
    stOpen: 'باز', stMit: 'در حال کنترل', stClosed: 'بسته',
    list: [
      ['خروج برنامه‌نویس کلیدی', 'نیروی انسانی', 'سارا', 4, 4, 2, 3, 'm', 'مستندسازی کد و کار دونفره روی بخش‌های حساس'],
      ['تأخیر تأمین‌کننده', 'تأمین', 'علی', 3, 4, 2, 3, 'm', 'تأمین‌کنندهٔ دوم و ذخیرهٔ اطمینان'],
      ['کاهش بودجهٔ فصل بعد', 'مالی', 'رضا', 2, 5, 2, 4, 'o', 'توافق روی حداقل دامنهٔ کار با حامیان'],
      ['از دست رفتن داده‌های سرور اصلی', 'فناوری', 'مینا', 2, 5, 1, 5, 'm', 'پشتیبان روزانهٔ آفلاین و آزمون بازیابی'],
      ['نفوذ امنیتی', 'فناوری', 'مینا', 3, 5, 2, 4, 'o', 'آزمون نفوذ و احراز هویت دومرحله‌ای برای همه'],
      ['تغییر مداوم نیازمندی‌ها', 'پروژه', 'سارا', 5, 3, 3, 3, 'o', 'جلسهٔ هفتگی کنترل تغییرات'],
      ['مقررات جدید', 'حقوقی', 'رضا', 2, 3, 2, 2, 'o', 'مرور فصلی با مشاور حقوقی'],
      ['سیل در دفتر', 'تأسیسات', 'علی', 1, 3, 1, 3, 'c', 'انتقال به طبقهٔ اول'],
      ['تأخیر مشتری در پرداخت', 'مالی', 'رضا', 4, 2, 3, 2, 'm', 'پیش‌پرداخت ۳۰٪'],
    ],
  },
} as const;

export function buildRiskTables(lang: Lang): { tables: Table[]; names: RiskNames } {
  const T = TX[lang];
  const names: RiskNames = { risks: T.risks, id: T.id, risk: T.risk, category: T.category, owner: T.owner, prob: T.prob, impact: T.impact, tProb: T.tProb, tImpact: T.tImpact, status: T.status, mitigation: T.mitigation, stOpen: T.stOpen, stMit: T.stMit, stClosed: T.stClosed };
  const st = { o: T.stOpen, m: T.stMit, c: T.stClosed } as Record<string, string>;
  const rows: Cell[][] = T.list.map((l, i) => [`R${i + 1}`, l[0], l[1], l[2], l[3], l[4], l[5], l[6], st[l[7]], l[8]]);
  const col = (name: string, type: 'text' | 'integer') => ({ name, type });
  return {
    tables: [{ name: T.risks, columns: [col(T.id, 'text'), col(T.risk, 'text'), col(T.category, 'text'), col(T.owner, 'text'), col(T.prob, 'integer'), col(T.impact, 'integer'), col(T.tProb, 'integer'), col(T.tImpact, 'integer'), col(T.status, 'text'), col(T.mitigation, 'text')], rows }],
    names,
  };
}

const qi = (s: string) => `"${s.replace(/"/g, '""')}"`;

export function riskQueries(n: RiskNames, tr: Record<string, string>): { key: string; name: string; sql: string }[] {
  const [R, id, risk, cat, own, p, i, tp, ti, st, mit, closed] = [n.risks, n.id, n.risk, n.category, n.owner, n.prob, n.impact, n.tProb, n.tImpact, n.status, n.mitigation, n.stClosed].map(qi);
  const lit = (s: string) => `'${s.replace(/'/g, "''")}'`;
  const LEVEL = `CASE WHEN ${st} = ${lit(n.stClosed)} THEN ${lit(tr.lvClosed)} WHEN ${p} * ${i} >= 15 THEN ${lit(tr.lvHigh)} WHEN ${p} * ${i} >= 8 THEN ${lit(tr.lvMed)} ELSE ${lit(tr.lvLow)} END`;
  void closed;
  const OPEN = `${st} <> ${lit(n.stClosed)}`;
  return [
    {
      key: 'qRisk', name: tr.qRisk,
      sql: `SELECT ${id}, ${risk}, ${cat}, ${own}, ${p}, ${i}, ${p} * ${i} AS ${qi(tr.score)}, ${LEVEL} AS ${qi(tr.level)}, ${tp} * ${ti} AS ${qi(tr.target)}, ${p} * ${i} - ${tp} * ${ti} AS ${qi(tr.gap)}, ${st}, ${mit}\nFROM ${R} ORDER BY CASE WHEN ${OPEN} THEN 0 ELSE 1 END, ${p} * ${i} DESC, ${id}`,
    },
    {
      key: 'qTop', name: tr.qTop,
      sql: `SELECT ${risk}, ${p} * ${i} AS ${qi(tr.score)}\nFROM ${R} WHERE ${OPEN} ORDER BY ${p} * ${i} DESC, ${id} LIMIT 8`,
    },
    {
      key: 'qMatrix', name: tr.qMatrix,
      sql: `WITH n(v) AS (VALUES (1), (2), (3), (4), (5))
SELECT a.v AS ${p}, b.v AS ${i}, NULLIF(COUNT(r.${id}), 0) AS ${qi(tr.riskCount)}
FROM n a CROSS JOIN n b LEFT JOIN ${R} r ON r.${p} = a.v AND r.${i} = b.v AND r.${st} <> ${lit(n.stClosed)}
GROUP BY a.v, b.v ORDER BY a.v, b.v`,
    },
    {
      key: 'qLevel', name: tr.qLevel,
      sql: `SELECT ${LEVEL} AS ${qi(tr.level)}, ${id}\nFROM ${R} WHERE ${OPEN} ORDER BY ${p} * ${i} DESC`,
    },
    {
      key: 'qCategory', name: tr.qCategory,
      sql: `SELECT ${cat}, COUNT(*) AS ${qi(tr.openN)}, SUM(${p} * ${i}) AS ${qi(tr.score)}, SUM(${tp} * ${ti}) AS ${qi(tr.target)}, MAX(${p} * ${i}) AS ${qi(tr.maxScore)}\nFROM ${R} WHERE ${OPEN} GROUP BY ${cat} ORDER BY SUM(${p} * ${i}) DESC`,
    },
    {
      key: 'qOwner', name: tr.qOwner,
      sql: `SELECT ${own}, COUNT(*) AS ${qi(tr.openN)}, SUM(CASE WHEN ${p} * ${i} >= 15 THEN 1 ELSE 0 END) AS ${qi(tr.highN)}, SUM(${p} * ${i}) AS ${qi(tr.score)}\nFROM ${R} WHERE ${OPEN} GROUP BY ${own} ORDER BY SUM(${p} * ${i}) DESC`,
    },
    {
      key: 'qTotal', name: tr.qTotal,
      sql: `SELECT SUM(CASE WHEN ${OPEN} THEN 1 ELSE 0 END) AS ${qi(tr.openN)},
  SUM(CASE WHEN ${OPEN} AND ${p} * ${i} >= 15 THEN 1 ELSE 0 END) AS ${qi(tr.highN)},
  SUM(CASE WHEN ${OPEN} AND ${p} * ${i} >= 8 AND ${p} * ${i} < 15 THEN 1 ELSE 0 END) AS ${qi(tr.medN)},
  SUM(CASE WHEN ${OPEN} AND ${p} * ${i} < 8 THEN 1 ELSE 0 END) AS ${qi(tr.lowN)},
  SUM(CASE WHEN ${OPEN} THEN 0 ELSE 1 END) AS ${qi(tr.closedN)},
  ROUND(AVG(CASE WHEN ${OPEN} THEN ${p} * ${i} END), 1) AS ${qi(tr.avgScore)},
  COALESCE(SUM(CASE WHEN ${OPEN} THEN ${p} * ${i} END), 0) AS ${qi(tr.score)},
  COALESCE(SUM(CASE WHEN ${OPEN} THEN ${tp} * ${ti} END), 0) AS ${qi(tr.target)},
  ROUND(100.0 * (SUM(CASE WHEN ${OPEN} THEN ${p} * ${i} END) - SUM(CASE WHEN ${OPEN} THEN ${tp} * ${ti} END)) / NULLIF(SUM(CASE WHEN ${OPEN} THEN ${p} * ${i} END), 0), 1) AS ${qi(tr.reduction)}
FROM ${R}`,
    },
  ];
}

const TR = {
  en: {
    qRisk: 'Risks', qTop: 'Top risks', qLevel: 'Open risks by level', qMatrix: 'Risk matrix', qCategory: 'Risks by category', qOwner: 'Risks by owner', qTotal: 'Risk total',
    lvHigh: '🔴 High', lvMed: '🟡 Medium', lvLow: '🟢 Low', lvClosed: '⚪ Closed',
    score: 'Score', level: 'Level', target: 'Target score', gap: 'To reduce', openN: 'Open risks', highN: 'High', medN: 'Medium', lowN: 'Low', closedN: 'Closed', avgScore: 'Average score', maxScore: 'Highest score', reduction: 'Expected reduction %', riskCount: 'Risks',
    dash: 'Risk dashboard', wTop: 'Top risks by score', wLevel: 'Open risks by level', wMatrix: 'Risk matrix (probability × impact)', wCat: 'Current vs target score by category', wOwner: 'Open risks by owner', wTable: 'Risk register', noteTitle: 'How to read this',
    note: 'Score = probability × impact, both from 1 to 5. 🔴 High = 15 or more, 🟡 Medium = 8 to 14, 🟢 Low = below 8. A risk with status “Closed” is ⚪ and is not counted anywhere. Target probability and impact are what you expect once the mitigation works; “Expected reduction %” compares the total target score with the total current score. Keep the probability and impact up to date as the situation changes.',
  },
  fa: {
    qRisk: 'ریسک‌ها', qTop: 'مهم‌ترین ریسک‌ها', qLevel: 'ریسک‌های باز بر اساس سطح', qMatrix: 'ماتریس ریسک', qCategory: 'ریسک‌ها به تفکیک دسته', qOwner: 'ریسک‌ها به تفکیک مسئول', qTotal: 'جمع ریسک‌ها',
    lvHigh: '🔴 زیاد', lvMed: '🟡 متوسط', lvLow: '🟢 کم', lvClosed: '⚪ بسته',
    score: 'امتیاز', level: 'سطح', target: 'امتیاز هدف', gap: 'مقدار کاهش لازم', openN: 'ریسک‌های باز', highN: 'زیاد', medN: 'متوسط', lowN: 'کم', closedN: 'بسته', avgScore: 'میانگین امتیاز', maxScore: 'بیشترین امتیاز', reduction: 'کاهش مورد انتظار ٪', riskCount: 'ریسک‌ها',
    dash: 'داشبورد ریسک', wTop: 'مهم‌ترین ریسک‌ها بر اساس امتیاز', wLevel: 'ریسک‌های باز بر اساس سطح', wMatrix: 'ماتریس ریسک (احتمال × اثر)', wCat: 'امتیاز فعلی و هدف به تفکیک دسته', wOwner: 'ریسک‌های باز هر مسئول', wTable: 'ثبت ریسک‌ها', noteTitle: 'راهنمای خواندن',
    note: 'امتیاز = احتمال × اثر که هرکدام از ۱ تا ۵ هستند. 🔴 زیاد = ۱۵ و بیشتر، 🟡 متوسط = ۸ تا ۱۴، 🟢 کم = کمتر از ۸. ریسکی که وضعیتش «بسته» باشد ⚪ است و در هیچ شمارشی نمی‌آید. احتمال و اثر هدف همان چیزی است که پس از اثر کردن اقدام کنترلی انتظار دارید؛ «کاهش مورد انتظار ٪» جمع امتیاز هدف را با جمع امتیاز فعلی مقایسه می‌کند. با تغییر وضعیت، احتمال و اثر را به‌روز نگه دارید.',
  },
} as const;

export function loadRiskSample(): void {
  const lang = getState().lang as Lang;
  const tr = TR[lang];
  const { tables, names } = buildRiskTables(lang);
  const added = addTables(tables);
  const real: RiskNames = { ...names, risks: added[0] };
  const defs = riskQueries(real, tr);
  const id: Record<string, string> = {};
  for (const d of defs) { id[d.key] = newQuery(d.name); updateQuery(id[d.key], (x) => ({ ...x, manualSql: d.sql })); }
  const W = (type: WidgetType, title: string, queryId: string, x: string, y: string[], rect: GridRect, extra: Partial<Widget> = {}): Widget => ({
    id: uid('w'), type, title, queryId, x, y, agg: 'sum', stacked: false, sort: 'none', limit: 0, rect, ...extra,
  });
  const dashId = newDashboard(tr.dash);
  const score = [{ col: '', op: 'ge', v: '15', tone: 'bad' }, { col: '', op: 'ge', v: '8', tone: 'warn' }, { col: '', op: 'lt', v: '8', tone: 'good' }] as Widget['rules'];
  const widgets: Widget[] = [
    W('kpi', tr.openN, id.qTotal, '', [tr.openN], { x: 0, y: 0, w: 2, h: 4 }),
    W('kpi', tr.highN, id.qTotal, '', [tr.highN], { x: 2, y: 0, w: 2, h: 4 }, { rules: [{ col: '', op: 'gt', v: '0', tone: 'bad' }, { col: '', op: 'eq', v: '0', tone: 'good' }] }),
    W('kpi', tr.medN, id.qTotal, '', [tr.medN], { x: 4, y: 0, w: 2, h: 4 }, { rules: [{ col: '', op: 'gt', v: '0', tone: 'warn' }] }),
    W('kpi', tr.lowN, id.qTotal, '', [tr.lowN], { x: 6, y: 0, w: 2, h: 4 }, { rules: [{ col: '', op: 'gt', v: '0', tone: 'good' }] }),
    W('kpi', tr.avgScore, id.qTotal, '', [tr.avgScore], { x: 8, y: 0, w: 2, h: 4 }, { rules: score }),
    W('kpi', tr.reduction, id.qTotal, '', [tr.reduction], { x: 10, y: 0, w: 2, h: 4 }),
    W('bar', tr.wTop, id.qTop, real.risk, [tr.score], { x: 0, y: 4, w: 6, h: 6 }, { rules: score }),
    W('pie', tr.wLevel, id.qLevel, tr.level, [real.id], { x: 6, y: 4, w: 6, h: 6 }, { agg: 'count' }),
    W('heatmap', tr.wMatrix, id.qMatrix, real.prob, [tr.riskCount], { x: 0, y: 10, w: 6, h: 6 }, { z: real.impact, agg: 'sum' }),
    W('bar', tr.wCat, id.qCategory, real.category, [tr.score, tr.target], { x: 6, y: 10, w: 6, h: 6 }),
    W('bar', tr.wOwner, id.qOwner, real.owner, [tr.openN], { x: 0, y: 16, w: 6, h: 5 }),
    W('table', tr.wTable, id.qRisk, '', [], { x: 0, y: 21, w: 12, h: 8 }, { rules: [...statusRules(tr.level), { col: tr.score, op: 'ge', v: '15', tone: 'bad' }, { col: tr.score, op: 'ge', v: '8', tone: 'warn' }] }),
    W('note', tr.noteTitle, id.qTotal, '', [], { x: 6, y: 16, w: 6, h: 5 }, { text: tr.note }),
  ];
  updateDashboard(dashId, (d) => ({ ...d, widgets }));
  clearHistories();
  setState({ view: 'dashboard' });
}
