// Builds a ready-made dashboard from the published tables of a survey.
import { emptyQuery } from './sqlBuilder';
import { uid } from './ids';
import { findFreeSpot } from './gridLayout';
import { optionsOf, scaleRange } from './survey';
import type { Survey } from './survey';
import { multiColumn, npsColumn, npsGroupColumn, npsGroups, weightColumn } from './surveyIo';
import type { ResultLabels } from './surveyIo';
import type { Dashboard, QueryDef, Table, Widget, WidgetType } from './types';

const qi = (s: string) => `"${s.replace(/"/g, '""')}"`;
const ql = (s: string) => `'${s.replace(/'/g, "''")}'`;

export interface SurveyDash {
  /** Queries the dashboard needs (matched by name when they exist already). */
  queries: QueryDef[];
  dashboard: Dashboard;
}

export function surveyDashboard(sv: Survey, results: Table, summary: Table, lab: ResultLabels, text: { respondents: string; score: string; nps: string; by: (q: string) => string; summary: string; dash: string }): SurveyDash {
  const base = sv.name;
  const mk = (name: string, sql: string): QueryDef => ({ ...emptyQuery(uid('q'), name), manualSql: sql });
  const qAll = mk(`${base} – ${results.name}`, `SELECT * FROM ${qi(results.name)}`);
  const qSum = mk(`${base} – ${summary.name}`, `SELECT * FROM ${qi(summary.name)}`);
  const queries: QueryDef[] = [qAll, qSum];
  const widgets: Widget[] = [];
  const add = (type: WidgetType, title: string, queryId: string, w: number, h: number, over: Partial<Widget> = {}) => {
    const rect = findFreeSpot(widgets, w, h);
    widgets.push({ id: uid('w'), type, title, queryId, x: '', y: [], agg: 'sum', stacked: false, sort: 'none', limit: 0, rect, ...over });
  };
  const has = (c: string) => results.columns.some((x) => x.name === c);
  const wcol = has(weightColumn(lab)) ? weightColumn(lab) : null;
  const sumCols = summary.columns.map((c) => c.name);
  const [cQ, , cO, cN] = sumCols;

  // headline numbers
  add('kpi', text.respondents, qAll.id, 3, 3, { y: [results.columns[0].name], agg: 'count' });
  if (has(lab.score)) add('kpi', text.score, qAll.id, 3, 3, { y: [lab.score], agg: 'avg', weight: wcol ?? undefined });
  const npsQ = sv.questions.find((q) => q.type === 'nps' && has(npsColumn(q)));
  if (npsQ) add('kpi', `${text.nps} — ${npsQ.label || npsQ.col}`, qAll.id, 3, 3, { y: [npsColumn(npsQ)], agg: 'avg', weight: wcol ?? undefined });
  if (has(lab.score)) add('gauge', text.score, qAll.id, 3, 3, { y: [lab.score], agg: 'avg', target: 100, weight: wcol ?? undefined });

  // one chart per question
  for (const q of sv.questions) {
    if (q.type === 'skip' || q.type === 'text' || q.type === 'number') continue;
    const label = q.label || q.col;
    if (!summary.rows.some((r) => r[0] === label)) continue;
    // single / ordinal / Likert questions read the results table, so the dashboard's filters apply; the categories keep the scale's order
    const live = (q.type === 'single' || q.type === 'ordinal' || q.type === 'likert') && has(label);
    const order = q.type === 'likert' ? (() => { const [a, b] = scaleRange(q); const o: string[] = []; for (let x = a; x <= b && o.length < 12; x++) o.push(String(x)); return o; })() : q.type === 'single' || q.type === 'ordinal' ? optionsOf(q) : [];
    const opts = live ? Math.max(order.length, 1) : summary.rows.filter((r) => r[0] === label && r[2] !== 'Σ' && r[2] !== 'NPS').length;
    if (live) {
      const type: WidgetType = q.type === 'single' ? (opts <= 4 ? 'pie' : opts > 6 ? 'bar' : 'column') : 'column';
      add(type, label, qAll.id, 6, 6, { x: label, y: [label], agg: 'count', weight: wcol ?? undefined, sort: q.type === 'single' && !order.length ? 'desc' : 'none', order: order.length ? order : undefined });
      continue;
    }
    if (q.type === 'nps' && has(npsGroupColumn(q))) {
      const g = npsGroups(lab);
      add('pie', label, qAll.id, 6, 6, { x: npsGroupColumn(q), y: [npsGroupColumn(q)], agg: 'count', weight: wcol ?? undefined, order: [g.detractor, g.passive, g.promoter] });
      continue;
    }
    const mopts = q.type === 'multi' ? optionsOf(q).filter((o) => has(multiColumn(q, o))) : [];
    if (mopts.length) {
      // unpivot the 0/1 option columns, keeping the categorical columns so the dashboard's filters still apply
      const keep = sv.questions.filter((x) => (x.type === 'single' || x.type === 'ordinal' || x.type === 'likert') && has(x.label || x.col)).map((x) => qi(x.label || x.col));
      const part = (o: string) => `SELECT ${[...keep, `${ql(o)} AS "Option"`, `${qi(multiColumn(q, o))} AS "Chosen"`, ...(wcol ? [`${qi(wcol)} AS "Weight"`] : [])].join(', ')} FROM ${qi(results.name)} WHERE ${qi(multiColumn(q, o))} IS NOT NULL`;
      const qm = mk(`${base} · ${label}`, mopts.map(part).join(' UNION ALL '));
      queries.push(qm);
      add(mopts.length > 4 ? 'bar' : 'column', label, qm.id, 6, 6, { x: 'Option', y: ['Chosen'], agg: 'sum', order: mopts, weight: wcol ? 'Weight' : undefined });
      continue;
    }
    const qq = mk(`${base} · ${label}`, `SELECT ${qi(cO)}, ${qi(cN)} FROM ${qi(summary.name)} WHERE ${qi(cQ)} = ${ql(label)} AND ${qi(cO)} NOT IN ('Σ', 'NPS')`);
    queries.push(qq);
    const type: WidgetType = q.type === 'multi' || opts > 6 ? 'bar' : q.type === 'nps' && opts <= 4 ? 'pie' : 'column';
    add(type, label, qq.id, 6, 6, { x: cO, y: [cN], agg: 'sum', sort: q.type === 'multi' ? 'desc' : 'none' });
  }
  // numbers (age…) as histograms
  for (const q of sv.questions) {
    if (q.type !== 'number') continue;
    const label = q.label || q.col;
    if (has(label)) add('histogram', label, qAll.id, 6, 5, { x: label, limit: 10 });
  }
  // the overall score by the first categorical questions
  if (has(lab.score)) {
    for (const q of sv.questions.filter((x) => x.type === 'single' && has(x.label || x.col)).slice(0, 2)) {
      add('pivot', text.by(q.label || q.col), qAll.id, 6, 5, { x: q.label || q.col, y: [lab.score], agg: 'avg', weight: wcol ?? undefined });
    }
  }
  add('table', text.summary, qSum.id, 12, 8);
  return { queries, dashboard: { id: uid('dash'), name: `${base} — ${text.dash}`, widgets, filters: [] } };
}
