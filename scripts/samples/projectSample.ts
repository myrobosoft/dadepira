// Project tasks template: tasks with phase, owner, dates, progress and effort; "as of" date in a small info table.
// Planned % = share of the task's time window that has passed on the as-of date; project numbers are weighted by effort.
// Run through:  npx tsx scripts/make-samples.ts
import { statusRules } from './cfRules';
import { uid } from '../../src/core/ids';
import type { Cell, GridRect, Table, Widget, WidgetType } from '../../src/core/types';
import { clearHistories } from '../../src/store/history';
import { addTables, newDashboard, newQuery, updateDashboard, updateQuery } from '../../src/store/actions';
import { getState, setState } from '../../src/store/store';

type Lang = 'en' | 'fa';
export interface ProjNames { tasks: string; info: string; task: string; phase: string; owner: string; start: string; due: string; progress: string; effort: string; blocked: string; infoName: string; infoValue: string }

const TX = {
  en: {
    tasks: 'Tasks', info: 'Project info', task: 'Task', phase: 'Phase', owner: 'Owner', start: 'Start', due: 'Due', progress: 'Progress %', effort: 'Effort (h)', blocked: 'Blocked (1/0)',
    infoName: 'Setting', infoValue: 'Value', asof: 'As-of date (YYYY-MM-DD)',
    owners: ['Sara', 'Ali', 'Mina'], phases: ['Plan', 'Build', 'Launch'],
    list: ['Gather requirements', 'Write the plan', 'Approve budget', 'Design screens', 'Build backend', 'Build frontend', 'Integrate payments', 'Test everything', 'Train support team', 'Prepare launch notes', 'Go live', 'Review after launch'],
  },
  fa: {
    tasks: 'وظایف', info: 'اطلاعات پروژه', task: 'وظیفه', phase: 'مرحله', owner: 'مسئول', start: 'شروع', due: 'سررسید', progress: 'پیشرفت ٪', effort: 'تلاش (ساعت)', blocked: 'مسدود (۱/۰)',
    infoName: 'تنظیم', infoValue: 'مقدار', asof: 'تاریخ بررسی (YYYY-MM-DD)',
    owners: ['سارا', 'علی', 'مینا'], phases: ['برنامه‌ریزی', 'ساخت', 'عرضه'],
    list: ['جمع‌آوری نیازمندی‌ها', 'نوشتن برنامه', 'تأیید بودجه', 'طراحی صفحه‌ها', 'ساخت بک‌اند', 'ساخت فرانت‌اند', 'اتصال پرداخت', 'آزمون همه‌چیز', 'آموزش تیم پشتیبانی', 'آماده‌سازی یادداشت عرضه', 'راه‌اندازی', 'بازبینی پس از عرضه'],
  },
} as const;

// phase, owner, start, due, progress, effort, blocked
const ROWS: [number, number, string, string, number, number, number][] = [
  [0, 0, '2026-10-01', '2026-10-10', 100, 24, 0], [0, 0, '2026-10-08', '2026-10-20', 100, 16, 0], [0, 1, '2026-10-15', '2026-10-25', 100, 8, 0],
  [1, 2, '2026-10-20', '2026-11-05', 100, 40, 0], [1, 1, '2026-10-26', '2026-11-30', 70, 120, 0], [1, 2, '2026-11-02', '2026-12-05', 45, 100, 0],
  [1, 1, '2026-11-09', '2026-11-18', 40, 30, 1], [1, 0, '2026-11-23', '2026-12-15', 0, 60, 0],
  [2, 0, '2026-12-08', '2026-12-18', 0, 20, 0], [2, 2, '2026-12-10', '2026-12-20', 0, 10, 0], [2, 1, '2026-12-21', '2026-12-22', 0, 12, 0], [2, 0, '2027-01-05', '2027-01-15', 0, 16, 0],
];

export function buildProjectTables(lang: Lang): { tables: Table[]; names: ProjNames } {
  const T = TX[lang];
  const names: ProjNames = { tasks: T.tasks, info: T.info, task: T.task, phase: T.phase, owner: T.owner, start: T.start, due: T.due, progress: T.progress, effort: T.effort, blocked: T.blocked, infoName: T.infoName, infoValue: T.infoValue };
  const tasks: Table = {
    name: T.tasks,
    columns: [{ name: T.task, type: 'text' }, { name: T.phase, type: 'text' }, { name: T.owner, type: 'text' }, { name: T.start, type: 'date' }, { name: T.due, type: 'date' }, { name: T.progress, type: 'real' }, { name: T.effort, type: 'real' }, { name: T.blocked, type: 'integer' }],
    rows: ROWS.map((r, i) => [T.list[i], T.phases[r[0]], T.owners[r[1]], r[2], r[3], r[4], r[5], r[6]] as Cell[]),
  };
  const info: Table = { name: T.info, columns: [{ name: T.infoName, type: 'text' }, { name: T.infoValue, type: 'text' }], rows: [[T.asof, '2026-11-20']] };
  return { tables: [tasks, info], names };
}

const qi = (s: string) => `"${s.replace(/"/g, '""')}"`;

export function projectQueries(n: ProjNames, tr: Record<string, string>): { key: string; name: string; sql: string }[] {
  const [TK, IN] = [n.tasks, n.info].map(qi);
  const [task, phase, owner, start, due, progress, effort, blocked, iv] = [n.task, n.phase, n.owner, n.start, n.due, n.progress, n.effort, n.blocked, n.infoValue].map(qi);
  const ASOF = `(SELECT ${iv} FROM ${IN} LIMIT 1)`;
  const base = `SELECT t.${task} AS tk, t.${phase} AS ph, t.${owner} AS ow, t.${start} AS st, t.${due} AS du, MIN(100.0, MAX(0.0, COALESCE(t.${progress}, 0))) AS pr, COALESCE(t.${effort}, 0) AS ef, COALESCE(t.${blocked}, 0) AS bl,
  CASE WHEN ${ASOF} <= t.${start} THEN 0.0 WHEN ${ASOF} >= t.${due} THEN 100.0 ELSE 100.0 * (julianday(${ASOF}) - julianday(t.${start})) / (julianday(t.${due}) - julianday(t.${start})) END AS pl, t.rowid AS rid
FROM ${TK} t`;
  const FLAG = `CASE WHEN pr >= 100 THEN '${tr.fDone}' WHEN bl = 1 THEN '${tr.fBlocked}' WHEN ${ASOF} > du THEN '${tr.fOverdue}' WHEN pr = 0 AND ${ASOF} < st THEN '${tr.fWaiting}' WHEN pr < pl - 15 THEN '${tr.fBehind}' ELSE '${tr.fOn}' END`;
  return [
    {
      key: 'qTask', name: tr.qTask,
      sql: `SELECT tk AS ${task}, ph AS ${phase}, ow AS ${owner}, st AS ${start}, du AS ${due}, ROUND(pr, 1) AS ${progress}, ROUND(pl, 1) AS ${qi(tr.planned)}, ROUND(pr - pl, 1) AS ${qi(tr.variance)}, ef AS ${effort}, ${FLAG} AS ${qi(tr.flag)}
FROM (${base}) ORDER BY rid`,
    },
    {
      key: 'qGantt', name: tr.qGantt,
      sql: `SELECT tk AS ${task}, CAST(julianday(st) - 2440587.5 AS INTEGER) AS ${qi(tr.startDay)}, CAST(julianday(du) - 2440587.5 AS INTEGER) AS ${qi(tr.endDay)}, ROUND(pr, 1) AS ${progress}, CAST(julianday(${ASOF}) - 2440587.5 AS INTEGER) AS ${qi(tr.todayDay)}
FROM (${base}) ORDER BY rid`,
    },
    {
      key: 'qPhase', name: tr.qPhase,
      sql: `SELECT ph AS ${phase}, COUNT(*) AS ${qi(tr.tasks)}, ROUND(SUM(ef * pr) / NULLIF(SUM(ef), 0), 1) AS ${qi(tr.actualPct)}, ROUND(SUM(ef * pl) / NULLIF(SUM(ef), 0), 1) AS ${qi(tr.planned)}
FROM (${base}) GROUP BY ph ORDER BY MIN(rid)`,
    },
    {
      key: 'qOwner', name: tr.qOwner,
      sql: `SELECT ow AS ${owner}, COUNT(*) AS ${qi(tr.tasks)}, SUM(CASE WHEN pr < 100 THEN 1 ELSE 0 END) AS ${qi(tr.open)}, ROUND(SUM(ef * (100 - pr) / 100.0), 1) AS ${qi(tr.remaining)}, SUM(CASE WHEN pr < 100 AND ${ASOF} > du THEN 1 ELSE 0 END) AS ${qi(tr.overdue)}
FROM (${base}) GROUP BY ow ORDER BY MIN(rid)`,
    },
    {
      key: 'qTotal', name: tr.qTotal,
      sql: `SELECT ROUND(SUM(ef * pr) / NULLIF(SUM(ef), 0), 1) AS ${qi(tr.actualPct)}, ROUND(SUM(ef * pl) / NULLIF(SUM(ef), 0), 1) AS ${qi(tr.planned)},
  SUM(CASE WHEN pr >= 100 THEN 1 ELSE 0 END) AS ${qi(tr.done)}, SUM(CASE WHEN pr < 100 AND ${ASOF} > du THEN 1 ELSE 0 END) AS ${qi(tr.overdue)}, SUM(CASE WHEN pr < 100 AND bl = 1 THEN 1 ELSE 0 END) AS ${qi(tr.blockedN)}
FROM (${base})`,
    },
  ];
}

const TR = {
  en: {
    qTask: 'Task status', qGantt: 'Timeline (Gantt)', startDay: 'Start day', endDay: 'End day', todayDay: 'Today day', wGantt: 'Timeline', qPhase: 'Progress by phase', qOwner: 'Workload by owner', qTotal: 'Project total',
    fDone: '✔ Done', fBlocked: '⛔ Blocked', fOverdue: '🔴 Overdue', fWaiting: '⚪ Not started', fBehind: '🟡 Behind', fOn: '🟢 On track',
    planned: 'Planned %', actualPct: 'Actual %', variance: 'Actual − planned', flag: 'Status', tasks: 'Tasks', open: 'Open', remaining: 'Hours left', overdue: 'Overdue', done: 'Done', blockedN: 'Blocked',
    dash: 'Project dashboard', wPhase: 'Progress by phase', wFlag: 'Tasks by status', wOwner: 'Hours left by owner', wTable: 'Tasks', wOwnerTable: 'Workload', noteTitle: 'How to read this',
    note: 'Actual % is the progress you type per task. Planned % is how much of the task’s time window has passed on the as-of date (set it in “Project info”). Project and phase numbers are weighted by effort. 🟡 = more than 15 points behind plan, 🔴 = past due and not finished (a blocked task past its due date also counts as overdue), ⛔ = Blocked is 1.',
  },
  fa: {
    qTask: 'وضعیت وظایف', qGantt: 'خط زمانی (گانت)', startDay: 'روز شروع', endDay: 'روز پایان', todayDay: 'روز امروز', wGantt: 'خط زمانی', qPhase: 'پیشرفت مراحل', qOwner: 'بار کاری مسئولان', qTotal: 'جمع پروژه',
    fDone: '✔ انجام‌شده', fBlocked: '⛔ مسدود', fOverdue: '🔴 عقب‌افتاده', fWaiting: '⚪ شروع‌نشده', fBehind: '🟡 کند', fOn: '🟢 در مسیر',
    planned: 'برنامه ٪', actualPct: 'واقعی ٪', variance: 'واقعی − برنامه', flag: 'وضعیت', tasks: 'وظایف', open: 'باز', remaining: 'ساعت باقی', overdue: 'عقب‌افتاده', done: 'انجام‌شده', blockedN: 'مسدود',
    dash: 'داشبورد پروژه', wPhase: 'پیشرفت مراحل', wFlag: 'وظایف بر اساس وضعیت', wOwner: 'ساعت باقی به تفکیک مسئول', wTable: 'وظایف', wOwnerTable: 'بار کاری', noteTitle: 'راهنمای خواندن',
    note: '«واقعی ٪» همان پیشرفتی است که برای هر وظیفه می‌نویسید. «برنامه ٪» یعنی چه بخشی از بازهٔ زمانی وظیفه تا تاریخ بررسی گذشته است (تاریخ را در «اطلاعات پروژه» بگذارید). عددهای پروژه و مرحله با وزن «تلاش» محاسبه می‌شوند. 🟡 = بیش از ۱۵ واحد عقب‌تر از برنامه، 🔴 = از سررسید گذشته و ناتمام (وظیفهٔ مسدودِ گذشته از سررسید هم در «عقب‌افتاده» شمرده می‌شود)، ⛔ = ستون مسدود برابر ۱.',
  },
} as const;

export function loadProjectSample(): void {
  const lang = getState().lang as Lang;
  const tr = TR[lang];
  const { tables, names } = buildProjectTables(lang);
  const added = addTables(tables);
  const real: ProjNames = { ...names, tasks: added[0], info: added[1] };
  const defs = projectQueries(real, tr);
  const id: Record<string, string> = {};
  for (const d of defs) { id[d.key] = newQuery(d.name); updateQuery(id[d.key], (x) => ({ ...x, manualSql: d.sql })); }
  const W = (type: WidgetType, title: string, queryId: string, x: string, y: string[], rect: GridRect, extra: Partial<Widget> = {}): Widget => ({
    id: uid('w'), type, title, queryId, x, y, agg: 'sum', stacked: false, sort: 'none', limit: 0, rect, ...extra,
  });
  const dashId = newDashboard(tr.dash);
  const widgets: Widget[] = [
    W('gauge', tr.actualPct, id.qTotal, '', [tr.actualPct], { x: 0, y: 0, w: 3, h: 4 }, { target: 100 }),
    W('gauge', tr.planned, id.qTotal, '', [tr.planned], { x: 3, y: 0, w: 3, h: 4 }, { target: 100 }),
    W('kpi', tr.overdue, id.qTotal, '', [tr.overdue], { x: 6, y: 0, w: 2, h: 4 }, { rules: [{ col: '', op: 'gt', v: '0', tone: 'bad' }, { col: '', op: 'eq', v: '0', tone: 'good' }] }),
    W('kpi', tr.blockedN, id.qTotal, '', [tr.blockedN], { x: 8, y: 0, w: 2, h: 4 }, { rules: [{ col: '', op: 'gt', v: '0', tone: 'warn' }] }),
    W('kpi', tr.done, id.qTotal, '', [tr.done], { x: 10, y: 0, w: 2, h: 4 }),
    W('bar', tr.wPhase, id.qPhase, names.phase, [tr.actualPct, tr.planned], { x: 0, y: 4, w: 6, h: 5 }),
    W('pie', tr.wFlag, id.qTask, tr.flag, [names.task], { x: 6, y: 4, w: 6, h: 5 }, { agg: 'count' }),
    W('gantt', tr.wGantt, id.qGantt, names.task, [tr.startDay, tr.endDay, names.progress, tr.todayDay], { x: 0, y: 9, w: 12, h: 8 }, { rules: [{ col: '', op: 'ge', v: '100', tone: 'good' }, { col: '', op: 'lt', v: '30', tone: 'bad' }, { col: '', op: 'lt', v: '70', tone: 'warn' }] }),
    W('table', tr.wTable, id.qTask, '', [], { x: 0, y: 17, w: 12, h: 7 }, { rules: [...statusRules(tr.flag), { col: tr.variance, op: 'lt', v: '-15', tone: 'bad' }, { col: tr.variance, op: 'lt', v: '0', tone: 'warn' }] }),
    W('bar', tr.wOwner, id.qOwner, names.owner, [tr.remaining], { x: 0, y: 24, w: 5, h: 5 }),
    W('table', tr.wOwnerTable, id.qOwner, '', [], { x: 5, y: 24, w: 7, h: 5 }, { rules: [{ col: tr.overdue, op: 'gt', v: '0', tone: 'bad' }] }),
    W('note', tr.noteTitle, id.qTask, '', [], { x: 0, y: 29, w: 12, h: 4 }, { text: tr.note }),
  ];
  updateDashboard(dashId, (d) => ({ ...d, widgets }));
  clearHistories();
  setState({ view: 'dashboard' });
}
