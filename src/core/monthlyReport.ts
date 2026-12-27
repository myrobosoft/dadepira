// The monthly report: one chosen month of the plan-vs-actual (and budget / income) tables as a ready-to-print report.
// Percentages follow the plan template and "Behind plan": to-date = results over the plan of the months that have a result
// (record weights applied); the overall figure is the average of the items' to-date percentages, weighted by item weight.
import { GREEN_FROM, YELLOW_FROM } from './behindPlan';
import { findBudgetTables } from './budgetActual';
import { findPlanTables } from './planItem';
import { hasMoney } from './planMoney';
import { esc } from './reportInsert';
import { barChartImg } from './surveyReport';
import type { Table } from './types';

export type Status = 'green' | 'yellow' | 'red' | 'missing' | 'noPlan';
/** pct = cost / budget over the months that have a cost; null without a budget */
export interface ItemMoney { budget: number; cost: number | null; cumBudget: number; cumCost: number; pct: number | null }
export interface ItemFigures {
  money: ItemMoney | null;
  item: string; unit: string; weight: number;
  plan: number | null; actual: number | null; pct: number | null; status: Status;
  cumPlan: number | null; cumActual: number | null; cumPct: number | null; cumStatus: Status;
}
export interface PlanFigures { table: string; items: ItemFigures[]; overall: number | null; trend: { no: number; label: string; pct: number }[] }
export interface MoneyRow { category: string; target: number | null; actual: number | null; cumTarget: number; cumActual: number; missing: number }
export interface MoneyFigures { table: string; targetName: string; actualName: string; rows: MoneyRow[]; total: MoneyRow }
export interface Month { no: number; label: string }

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Month numbers of all plan and budget tables, and the latest month that has any result. */
export function monthlyMonths(tables: Table[]): { months: Month[]; latest: number | null } {
  const m = new Map<number, string>();
  let latest: number | null = null;
  const see = (no: unknown, label: unknown, actual: unknown) => {
    if (!num(no)) return;
    if (!m.has(no)) m.set(no, String(label ?? no));
    if (num(actual) && (latest === null || no > latest)) latest = no;
  };
  for (const t of findPlanTables(tables).plan) for (const r of t.rows) see(r[1], r[2], r[4]);
  for (const t of findBudgetTables(tables)) for (const r of t.rows) see(r[2], r[3], r[5]);
  const months = [...m].sort((a, b) => a[0] - b[0]).map(([no, label]) => ({ no, label }));
  return { months, latest: latest ?? months[0]?.no ?? null };
}

const statusOf = (pct: number | null, plan: number | null): Status =>
  pct !== null ? (pct >= GREEN_FROM ? 'green' : pct >= YELLOW_FROM ? 'yellow' : 'red') : plan !== null && plan > 0 ? 'missing' : 'noPlan';

function planFigures(tables: Table[], month: number): PlanFigures[] {
  const f = findPlanTables(tables);
  const zeroCounts = !f.settings.length || f.settings[0].rows[0]?.[1] !== 0;
  const info = new Map<string, { unit: string; weight: number }>();
  for (const t of f.items) for (const r of t.rows) info.set(String(r[0]), { unit: String(r[1] ?? ''), weight: num(r[2]) ? r[2] : 1 });
  const result = (a: unknown) => (num(a) && (a !== 0 || zeroCounts) ? a : null);

  return f.plan.map((t) => {
    const byItem = new Map<string, Table['rows']>();
    for (const r of t.rows) if (typeof r[0] === 'string' && num(r[1])) byItem.set(r[0], [...(byItem.get(r[0]) ?? []), r]);

    /** results / plan of the reported months up to `upTo` */
    const toDate = (rows: Table['rows'], upTo: number) => {
      let plan = 0, done = 0, rawPlan = 0, rawActual = 0, n = 0;
      for (const r of rows) {
        const a = result(r[4]);
        if ((r[1] as number) > upTo || a === null || !num(r[3])) continue;
        const w = num(r[5]) ? r[5] : 1;
        plan += r[3] * w; done += a * w; rawPlan += r[3]; rawActual += a; n++;
      }
      return { pct: plan > 0 ? (100 * done) / plan : null, plan: n ? rawPlan : null, actual: n ? rawActual : null };
    };
    const overallAt = (upTo: number) => {
      let sum = 0, weights = 0;
      for (const [name, rows] of byItem) {
        const { pct } = toDate(rows, upTo);
        const w = info.get(name)?.weight ?? 1;
        if (pct !== null) { sum += w * pct; weights += w; }
      }
      return weights > 0 ? sum / weights : null;
    };

    const items = [...byItem].map(([item, rows]): ItemFigures => {
      const own = rows.filter((r) => r[1] === month);
      const plans = own.map((r) => r[3]).filter(num);
      const done = own.map((r) => result(r[4])).filter(num);
      const plan = plans.length ? plans.reduce((a, b) => a + b, 0) : null;
      const actual = done.length ? done.reduce((a, b) => a + b, 0) : null;
      const pct = actual !== null && plan !== null && plan > 0 ? (100 * actual) / plan : null;
      const cum = toDate(rows, month);
      const plannedSoFar = rows.reduce((a, r) => a + ((r[1] as number) <= month && num(r[3]) ? r[3] : 0), 0);
      let money: ItemMoney | null = null;
      if (hasMoney(t)) {
        const spent = rows.filter((r) => (r[1] as number) <= month && num(r[7]));
        const total = (xs: Table['rows'], col: number) => xs.reduce((a, r) => a + (num(r[col]) ? (r[col] as number) : 0), 0);
        const cumBudget = total(spent, 6), cumCost = total(spent, 7);
        money = { budget: total(own, 6), cost: own.some((r) => num(r[7])) ? total(own, 7) : null, cumBudget, cumCost, pct: cumBudget > 0 ? (100 * cumCost) / cumBudget : null };
      }
      return {
        money, item, unit: info.get(item)?.unit ?? '', weight: info.get(item)?.weight ?? 1,
        plan, actual, pct, status: actual === null ? statusOf(null, plan) : statusOf(pct, null),
        cumPlan: cum.plan, cumActual: cum.actual, cumPct: cum.pct, cumStatus: statusOf(cum.pct, cum.actual === null ? plannedSoFar : null),
      };
    });

    const trend: PlanFigures['trend'] = [];
    const labels = new Map<number, string>();
    for (const r of t.rows) if (num(r[1]) && r[1] <= month && result(r[4]) !== null) labels.set(r[1], String(r[2] ?? r[1]));
    for (const [no, label] of [...labels].sort((a, b) => a[0] - b[0])) {
      const pct = overallAt(no);
      if (pct !== null) trend.push({ no, label, pct });
    }
    return { table: t.name, items, overall: overallAt(month), trend };
  });
}

/** Money is compared only on lines that have an actual, so a month not entered yet does not look like saving. */
function moneyFigures(tables: Table[], month: number): MoneyFigures[] {
  return findBudgetTables(tables).map((t) => {
    const empty = (category: string): MoneyRow => ({ category, target: null, actual: null, cumTarget: 0, cumActual: 0, missing: 0 });
    const rows = new Map<string, MoneyRow>();
    const total = empty('');
    for (const r of t.rows) {
      const no = r[2];
      if (!num(no) || no > month) continue;
      const category = String(r[0] ?? '');
      if (!rows.has(category)) rows.set(category, empty(category));
      for (const x of [rows.get(category)!, total]) {
        const target = num(r[4]) ? r[4] : 0;
        if (!num(r[5])) { if (no === month) x.missing++; continue; }
        x.cumTarget += target; x.cumActual += r[5];
        if (no === month) { x.target = (x.target ?? 0) + target; x.actual = (x.actual ?? 0) + r[5]; }
      }
    }
    return { table: t.name, targetName: t.columns[4].name, actualName: t.columns[5].name, rows: [...rows.values()], total };
  });
}

export function monthlyFigures(tables: Table[], month: number): { plans: PlanFigures[]; budgets: MoneyFigures[] } {
  return { plans: planFigures(tables, month), budgets: moneyFigures(tables, month) };
}

/** "08 آبان" → "آبان" (the number in front only keeps the months in order). */
export const monthName = (label: string) => label.replace(/^\s*[0-9۰-۹]+\s*[-.)]?\s*(?=\D)/, '');

/** spending more than this share of the budget is called out (the mirror of "green from 95 % of the plan") */
export const OVER_FROM = 200 - GREEN_FROM;
const overBudget = (i: ItemFigures) => !!i.money && (i.money.pct !== null ? i.money.pct > OVER_FROM : i.money.cumCost > 0);

/** items that belong in the "causes and actions" table */
export const needsExplaining = (i: ItemFigures) => i.cumStatus === 'red' || i.cumStatus === 'yellow' || i.status === 'red' || i.status === 'missing' || overBudget(i);

const COLORS: Record<Status, string> = { green: '#2e8b57', yellow: '#c98a00', red: '#c0392b', missing: '#888888', noPlan: '#888888' };

/** The report's summary as plain sentences. */
export function monthlySummary(tables: Table[], month: number, lang: string): string[] {
  const fa = lang === 'fa';
  const s = (en: string, f: string) => (fa ? f : en);
  const nf = new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US', { maximumFractionDigits: 1 });
  const n = (x: number | null) => (x === null ? '—' : nf.format(x));
  const pc = (x: number | null) => (x === null ? '—' : s(`${n(x)}%`, `${n(x)}٪`));
  const list = (xs: string[]) => xs.join(s(', ', '، '));
  const name = monthName(monthlyMonths(tables).months.find((m) => m.no === month)?.label ?? String(month));
  const { plans, budgets } = monthlyFigures(tables, month);
  const bullets: string[] = [];
  for (const pl of plans) {
    const prefix = plans.length > 1 ? `${pl.table}: ` : '';
    const of = (st: Status) => pl.items.filter((i) => i.cumStatus === st).map((i) => i.item);
    if (pl.overall !== null) bullets.push(prefix + s(`Overall, ${pc(pl.overall)} of the plan up to the end of ${name} is done (weighted).`, `از برنامهٔ تا پایان ${name} در مجموع ${pc(pl.overall)} انجام شده است (با وزن قلم‌ها).`));
    else bullets.push(prefix + s('No result has been entered yet.', 'هنوز هیچ عملکردی ثبت نشده است.'));
    if (of('green').length) bullets.push(prefix + s(`On track: ${list(of('green'))}.`, `مطابق برنامه: ${list(of('green'))}.`));
    if (of('yellow').length) bullets.push(prefix + s(`Slightly behind: ${list(of('yellow'))}.`, `کمی عقب: ${list(of('yellow'))}.`));
    if (of('red').length) bullets.push(prefix + s(`Clearly behind (below ${n(YELLOW_FROM)}%): ${list(of('red'))}.`, `عقب (زیر ${n(YELLOW_FROM)}٪): ${list(of('red'))}.`));
    const lost = pl.items.filter((i) => i.status === 'missing').map((i) => i.item);
    const spent = pl.items.filter((i) => i.money);
    if (spent.length) {
      const budget = spent.reduce((a, i) => a + i.money!.cumBudget, 0), cost = spent.reduce((a, i) => a + i.money!.cumCost, 0);
      if (budget > 0 || cost > 0) bullets.push(prefix + s(`Spent ${n(cost)} against a budget of ${n(budget)}${budget > 0 ? ` (${pc((100 * cost) / budget)})` : ''}.`, `هزینه ${n(cost)} در برابر بودجهٔ ${n(budget)}${budget > 0 ? ` (${pc((100 * cost) / budget)})` : ''}.`));
      const over = spent.filter((i) => i.money!.pct !== null && i.money!.pct > OVER_FROM).map((i) => i.item);
      if (over.length) bullets.push(prefix + s(`Spending above the budget: ${list(over)}.`, `هزینه بیشتر از بودجه: ${list(over)}.`));
      const unplanned = spent.filter((i) => i.money!.pct === null && i.money!.cumCost > 0).map((i) => i.item);
      if (unplanned.length) bullets.push(prefix + s(`Spending without a budget: ${list(unplanned)}.`, `هزینه بدون بودجه: ${list(unplanned)}.`));
    }
    if (lost.length) bullets.push(prefix + s(`No result for this month: ${list(lost)}. Months without a result are left out of the percentages.`, `عملکرد این ماه ثبت نشده: ${list(lost)}. ماه‌های ثبت‌نشده در درصدها حساب نشده‌اند.`));
  }
  for (const b of budgets) {
    const t = b.total;
    bullets.push(t.cumTarget > 0
      ? s(`${b.table}: up to ${name}, ${b.actualName} is ${n(t.cumActual)} against ${b.targetName} ${n(t.cumTarget)} (${pc((100 * t.cumActual) / t.cumTarget)}).`, `${b.table}: تا پایان ${name}، ${b.actualName} ${n(t.cumActual)} در برابر ${b.targetName} ${n(t.cumTarget)} است (${pc((100 * t.cumActual) / t.cumTarget)}).`)
      : s(`${b.table}: no amount has been entered yet.`, `${b.table}: هنوز مبلغی ثبت نشده است.`));
    if (t.missing) bullets.push(s(`${b.table}: ${n(t.missing)} line(s) have no amount for this month.`, `${b.table}: برای ${n(t.missing)} سطر، مبلغ این ماه ثبت نشده است.`));
  }
  return bullets;
}

export function monthlyReportHtml(tables: Table[], month: number, lang: string, title: string, date = new Date()): string {
  const fa = lang === 'fa';
  const s = (en: string, f: string) => (fa ? f : en);
  const nf = new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US', { maximumFractionDigits: 1 });
  const n = (x: number | null) => (x === null ? '—' : nf.format(x));
  const pc = (x: number | null) => (x === null ? '—' : s(`${n(x)}%`, `${n(x)}٪`));
  const STATUS: Record<Status, string> = {
    green: s('🟢 on track', '🟢 مطابق برنامه'), yellow: s('🟡 slightly behind', '🟡 کمی عقب'), red: s('🔴 behind', '🔴 عقب'),
    missing: s('⚪ not reported', '⚪ ثبت نشده'), noPlan: s('— no plan', '— برنامه‌ای ندارد'),
  };
  const table = (head: string[], body: string[][]) => `<table><tbody><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr>${body.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table><p><br></p>`;
  const h = (level: 1 | 2 | 3, x: string) => `<h${level}>${esc(x)}</h${level}>`;
  const p = (x: string) => `<p>${x}</p>`;

  const months = monthlyMonths(tables).months;
  const name = monthName(months.find((m) => m.no === month)?.label ?? String(month));
  const { plans, budgets } = monthlyFigures(tables, month);
  const out: string[] = [`<div dir="${fa ? 'rtl' : 'ltr'}">`];
  out.push(h(1, s(`Monthly report — ${name}`, `گزارش ماهانه — ${name}`)));
  out.push(p(esc(`${title} · ${s('prepared on', 'تاریخ تهیه')} ${date.toLocaleDateString(fa ? 'fa-IR' : 'en-GB')}`)));

  // ------------------------------------------------------------ summary in sentences
  out.push(h(2, s('Summary', 'خلاصه')));
  out.push(`<ul>${monthlySummary(tables, month, lang).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`);

  // ------------------------------------------------------------ plan vs actual: forecast beside actual, quantity and amount
  for (const pl of plans) {
    const money = pl.items.some((i) => i.money);
    const perGroup = money ? 2 : 1;
    const groups = [s('Forecast', 'پیش‌بینی'), s('Actual', 'عملکرد'), s('Achieved', 'درصد تحقق')];
    const sides = [s('Quantity', 'مقدار'), s('Amount', 'مبلغ')];
    const head = money
      ? `<tr><th rowspan="2">${esc(s('Item', 'قلم'))}</th><th rowspan="2">${esc(s('Unit', 'واحد'))}</th>${groups.map((g) => `<th colspan="2">${esc(g)}</th>`).join('')}<th rowspan="2">${esc(s('Status', 'وضعیت'))}</th></tr><tr>${groups.map(() => sides.map((x) => `<th>${esc(x)}</th>`).join('')).join('')}</tr>`
      : `<tr>${[s('Item', 'قلم'), s('Unit', 'واحد'), ...groups, s('Status', 'وضعیت')].map((x) => `<th>${esc(x)}</th>`).join('')}</tr>`;
    /** one value per group for the quantity, and one for the amount when the plan has money */
    const pair = (quantity: string, amount: string) => [quantity, amount].slice(0, perGroup);
    const block = (rows: string[][]) => `<table style="width:100%"><tbody>${head}${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table><p><br></p>`;
    const used = (cost: number | null, budget: number) => (cost !== null && budget > 0 ? (100 * cost) / budget : null);
    // quantities have different units, so the total line adds up money only
    const total = (budget: number, cost: number | null, work: number | null) => [`<b>${esc(s('Total', 'جمع'))}</b>`, '', '—', n(budget), '—', n(cost), pc(work), pc(used(cost, budget)), ''];
    const sum = (k: 'budget' | 'cost' | 'cumBudget' | 'cumCost') => pl.items.reduce((a, i) => a + (i.money?.[k] ?? 0), 0);
    const anyCost = pl.items.some((i) => i.money && i.money.cost !== null);
    const anyCum = pl.items.some((i) => i.money && (i.money.cumCost > 0 || i.money.cumBudget > 0));

    out.push(h(2, plans.length > 1 ? pl.table : s('Forecast and actual', 'پیش‌بینی و عملکرد')));
    out.push(h(3, s(`This month (${name})`, `این ماه (${name})`)));
    out.push(block([
      ...pl.items.map((i) => [esc(i.item), esc(i.unit), ...pair(n(i.plan), n(i.money?.budget ?? null)), ...pair(n(i.actual), n(i.money?.cost ?? null)), ...pair(pc(i.pct), pc(i.money ? used(i.money.cost, i.money.budget) : null)), STATUS[i.status]]),
      ...(money ? [total(sum('budget'), anyCost ? sum('cost') : null, null)] : []),
    ]));
    out.push(h(3, s(`To date (up to the end of ${name})`, `از ابتدا تا پایان ${name}`)));
    out.push(block([
      ...pl.items.map((i) => [esc(i.item), esc(i.unit), ...pair(n(i.cumPlan), n(i.money ? i.money.cumBudget : null)), ...pair(n(i.cumActual), n(i.money ? i.money.cumCost : null)), ...pair(pc(i.cumPct), pc(i.money?.pct ?? null)), STATUS[i.cumStatus]]),
      ...(money ? [total(sum('cumBudget'), anyCum ? sum('cumCost') : null, pl.overall)] : []),
    ]));
    if (money) out.push(p(esc(s('“To date” counts, for each column pair, only the months whose result (quantity) or cost (amount) has been entered. The status is that of the quantity.', 'در «از ابتدا»، برای مقدار فقط ماه‌هایی حساب شده‌اند که عملکردشان ثبت شده، و برای مبلغ فقط ماه‌هایی که هزینه‌شان ثبت شده است. ستون وضعیت بر اساس مقدار است.'))));
    const bars = pl.items.filter((i) => i.cumPct !== null).map((i) => ({ label: i.item, pct: i.cumPct!, color: COLORS[i.cumStatus] }));
    if (bars.length) out.push(h(3, s('Percent of plan to date', 'درصد انجام برنامه تا این ماه')), barChartImg(bars, { rtl: fa, fmt: (x) => n(x), alt: s('Percent of plan to date by item', 'درصد انجام برنامه به تفکیک قلم') }));
    if (pl.trend.length > 1) out.push(h(3, s('Overall percent, month by month', 'درصد کل، ماه به ماه')), barChartImg(pl.trend.map((x) => ({ label: monthName(x.label), pct: x.pct })), { rtl: fa, fmt: (x) => n(x), alt: s('Overall percent by month', 'درصد کل به تفکیک ماه') }));
  }

  // ------------------------------------------------------------ money
  for (const b of budgets) {
    out.push(h(2, b.table));
    const row = (r: MoneyRow, label: string) => [label, n(r.target), n(r.actual), n(r.cumTarget), n(r.cumActual), pc(r.cumTarget > 0 ? (100 * r.cumActual) / r.cumTarget : null)];
    out.push(table([s('Category', 'دسته'), `${b.targetName} ${s('(month)', '(این ماه)')}`, `${b.actualName} ${s('(month)', '(این ماه)')}`, `${b.targetName} ${s('(to date)', '(تا این ماه)')}`, `${b.actualName} ${s('(to date)', '(تا این ماه)')}`, s('Percent', 'درصد')],
      [...b.rows.map((r) => row(r, esc(r.category))), row(b.total, `<b>${s('Total', 'جمع')}</b>`)]));
    out.push(p(esc(s('Only lines that have an actual amount are compared.', 'فقط سطرهایی مقایسه شده‌اند که عملکرد آن‌ها ثبت شده است.'))));
  }

  // ------------------------------------------------------------ causes and actions, to be filled in by the writer
  const behind = plans.flatMap((pl) => pl.items.filter(needsExplaining));
  out.push(`<h2 data-part="causes">${esc(s('Causes and corrective actions', 'علت‌ها و اقدام‌های اصلاحی'))}</h2>`);
  if (behind.length) {
    // the three blank columns get most of the width: that is where people write
    const head = [s('Item', 'قلم'), s('To date', 'تا این ماه'), s('This month', 'این ماه'), s('Cause', 'علت'), s('Action', 'اقدام'), s('Owner and date', 'مسئول و مهلت')];
    const widths = ['18%', '9%', '9%', '26%', '26%', '12%'];
    out.push(`<table style="width:100%"><tbody><tr>${head.map((x, k) => `<th style="width:${widths[k]}">${esc(x)}</th>`).join('')}</tr>${behind.map((i) => `<tr>${[esc(i.item), pc(i.cumPct), pc(i.pct), '<br>', '<br>', '<br>'].map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table><p><br></p>`);
  } else {
    out.push(p(esc(plans.length ? s('No item is behind. Notes:', 'قلم عقب‌مانده‌ای نیست. توضیحات:') : s('Notes:', 'توضیحات:'))), p('<br>'));
  }
  out.push('</div>');
  return out.join('');
}
