// "Decisions lab": one project that shows the multi-criteria decision page — a supplier table to import from, and four decisions
// that use different weighting methods (AHP, BWM + fuzzy, entropy, CRITIC) plus a report built from the first one.
//   npx tsx scripts/make-samples.ts
import { addTables, appendToActiveReport } from '../../src/store/actions';
import { DECISION_TEMPLATES, blankDecision, decisionReportHtml, normalizeDecision, solveDecision, templateById } from '../../src/core/mcdm';
import type { DecisionDef } from '../../src/core/mcdm';
import type { Table } from '../../src/core/types';
import { getState, setState } from '../../src/store/store';

export function loadDecisionLab(): void {
  const lang = getState().lang as 'en' | 'fa';
  const fa = lang === 'fa';
  const T = (en: string, f: string) => (fa ? f : en);

  // a plain data table: the decision "Supplier choice (from table)" is built from it and remembers where it came from
  const sup: Table = {
    name: T('Supplier offers', 'پیشنهادهای تأمین‌کنندگان'),
    columns: [T('Supplier', 'تأمین‌کننده'), T('Unit price ($)', 'قیمت واحد ($)'), T('Defects (ppm)', 'نقص (ppm)'), T('On-time (%)', 'تحویل به‌موقع (٪)'), T('Lead time (days)', 'زمان تأمین (روز)'), T('Risk (1-9)', 'ریسک (۱–۹)')].map((name, i) => ({ name, type: i === 0 ? 'text' : 'real' })),
    rows: [['A', 12.5, 800, 94, 21, 4], ['B', 11.2, 1500, 88, 30, 6], ['C', 13.8, 300, 98, 14, 3], ['D', 12, 1000, 91, 25, 5], ['E', 12.9, 450, 96, 18, 4]].map((r) => [T(`Supplier ${r[0]}`, `تأمین‌کننده ${r[0]}`), ...r.slice(1)]) as Table['rows'],
  };
  addTables([sup]);

  const list: DecisionDef[] = [];

  // 1. from the table, AHP weights (price ≫ others), all six methods
  const d1 = blankDecision(T('Supplier choice (from table, AHP)', 'انتخاب تأمین‌کننده (از جدول، AHP)'));
  d1.note = T('Alternatives and numbers come from the table "Supplier offers" (Matrix → Import from a data table). Weights by pairwise comparison.', 'گزینه‌ها و اعداد از جدول «پیشنهادهای تأمین‌کنندگان» آمده‌اند (ماتریس ← ورود از جدول داده). وزن‌ها با مقایسهٔ زوجی.');
  d1.alts = sup.rows.map((r) => String(r[0]));
  d1.crit = sup.columns.slice(1).map((c, j) => ({ name: c.name, dir: j === 2 ? 'benefit' : 'cost' }));
  d1.X = sup.rows.map((r) => r.slice(1).map((v) => Number(v)));
  d1.source = { table: sup.name, altCol: sup.columns[0].name, critCols: sup.columns.slice(1).map((c) => c.name) };
  d1.weighting = { ...d1.weighting, method: 'ahp', ahp: [[1, 2, 3, 3, 4], [1 / 2, 1, 2, 2, 3], [1 / 3, 1 / 2, 1, 1, 2], [1 / 3, 1 / 2, 1, 1, 2], [1 / 4, 1 / 3, 1 / 2, 1 / 2, 1]] };
  d1.methods = ['saw', 'waspas', 'topsis', 'vikor', 'promethee', 'electre'];
  list.push(normalizeDecision(d1));

  // 2. contractor: BWM weights + a fuzzy (linguistic) cross-check
  const d2 = templateById('contractor')!.build(lang);
  d2.name = T('Contractor selection (BWM + fuzzy)', 'انتخاب پیمانکار (BWM + فازی)');
  d2.weighting = { ...d2.weighting, method: 'bwm', bwm: { best: 0, worst: 3, bo: [1, 3, 2, 5, 3], ow: [8, 3, 4, 1, 3] } };
  const lv = ['L', 'M', 'H', 'VH'];
  d2.fuzzy = { ratings: d2.alts.map((_, i) => d2.crit.map((_, j) => lv[(i * 2 + j * 3) % 4])), importance: ['VH', 'M', 'H', 'L', 'H'] };
  list.push(normalizeDecision(d2));

  // 3. materials: weights from the data itself (entropy)
  const d3 = templateById('material')!.build(lang);
  d3.name = T('Material selection (entropy weights)', 'انتخاب مواد (وزن آنتروپی)');
  d3.weighting = { ...d3.weighting, method: 'entropy' };
  list.push(normalizeDecision(d3));

  // 4. maintenance priorities: CRITIC weights
  const d4 = templateById('maintenance')!.build(lang);
  d4.name = T('Maintenance priorities (CRITIC weights)', 'اولویت نگهداری (وزن CRITIC)');
  d4.weighting = { ...d4.weighting, method: 'critic' };
  list.push(normalizeDecision(d4));

  setState({ decisions: list, activeDecisionId: list[0].id });
  const res = solveDecision(list[0], { monteCarlo: true, sweeps: true });
  if (res.ok) appendToActiveReport(decisionReportHtml(list[0], res, lang), list[0].name);
}

export const DECISION_TEMPLATE_COUNT = DECISION_TEMPLATES.length;
