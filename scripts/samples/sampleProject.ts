// Builds the sample projects that ship in /samples (the app itself contains no sample content).
// Run:  npx tsx scripts/make-samples.ts
import { uid } from '../../src/core/ids';
import { makeSlide } from '../../src/core/slides';
import { newBlock } from '../../src/core/appPage';
import { detectQuestions } from '../../src/core/survey';
import type { BlockProps, BlockType, GridRect, Table, Widget, WidgetType } from '../../src/core/types';
import { clearHistories } from '../../src/store/history';
import { addTables, newApp, newDashboard, newForm, newPresentation, newQuery, newReport, newSurvey, updateApp, updateDashboard, updatePresentation, updateQuery, updateReport } from '../../src/store/actions';
import { getState, setState } from '../../src/store/store';
import { buildSampleData } from './sampleData';
import { sampleSurveyTable } from './surveySample';
import { st } from './sampleText';

/** Sales sample: three related tables, a dashboard, a presentation, a report, a form and an app. */
export function loadSample(): void {
  const lang = getState().lang;
  const { tables, relations } = buildSampleData(lang);
  const names = addTables(tables);
  const renamed = new Map(tables.map((t, i) => [t.name, names[i]]));
  setState((s) => ({
    relations: [
      ...s.relations,
      ...relations.map((r) => ({
        ...r,
        id: uid('rel'),
        fromTable: renamed.get(r.fromTable) ?? r.fromTable,
        toTable: renamed.get(r.toTable) ?? r.toTable,
      })),
    ],
  }));
  addSampleDashboard(tables, names);
  clearHistories(); // loading sample content is not a step to undo in the sections
}

/** A ready-made dashboard over the sample tables, built on visible (editable) manual-SQL queries. */
function addSampleDashboard(tables: Table[], names: string[]): void {
  const [cust, prod, ord] = names;
  const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const cc = tables[0].columns.map((c) => c.name);
  const pc = tables[1].columns.map((c) => c.name);
  const oc = tables[2].columns.map((c) => c.name);
  const [oId, oCust, oProd, oQty, oDate, oStatus] = oc;
  const join = `FROM ${q(ord)} o JOIN ${q(prod)} p ON o.${q(oProd)} = p.${q(pc[0])} JOIN ${q(cust)} c ON o.${q(oCust)} = c.${q(cc[0])}`;
  const defs: { key: string; sql: string }[] = [
    {
      key: 'sample.qSales',
      sql: `SELECT o.${q(oId)} AS ${q(st('sample.orders'))}, c.${q(cc[1])} AS ${q(cust)}, c.${q(cc[2])}, p.${q(pc[1])} AS ${q(prod)}, p.${q(pc[2])}, o.${q(oStatus)}, o.${q(oQty)}, o.${q(oDate)}, ROUND(o.${q(oQty)} * p.${q(pc[3])}, 2) AS ${q(st('sample.revenue'))} ${join} ORDER BY o.${q(oDate)} DESC`,
    },
    {
      key: 'sample.qScatter',
      sql: `SELECT p.${q(pc[1])} AS ${q(prod)}, p.${q(pc[2])}, p.${q(pc[3])} AS ${q(st('sample.price'))}, SUM(o.${q(oQty)}) AS ${q(st('sample.units'))} ${join} GROUP BY p.${q(pc[0])}`,
    },
  ];
  const ids = defs.map((d) => {
    const id = newQuery(st(d.key));
    updateQuery(id, (x) => ({ ...x, manualSql: d.sql }));
    return id;
  });
  const [sales, scat] = ids;
  const W = (type: WidgetType, title: string, queryId: string, x: string, y: string[], rect: GridRect, extra: Partial<Widget> = {}): Widget => ({
    id: uid('w'), type, title: st(title), queryId, x, y, agg: 'sum', stacked: false, sort: 'none', limit: 0, rect, ...extra,
  });
  const units = st('sample.units');
  const unitsTarget = Math.max(100, Math.round((tables[2].rows.reduce((a, r) => a + (Number(r[oc.indexOf(oQty)]) || 0), 0) * 1.25) / 100) * 100);
  const revenue = st('sample.revenue');
  const dashId = newDashboard(st('sample.dash'));
  const widgets: Widget[] = [
      W('kpi', 'sample.qRevenue', sales, '', [revenue], { x: 0, y: 0, w: 3, h: 2 }),
      W('pie', 'sample.qStatus', sales, oStatus, [st('sample.orders')], { x: 3, y: 0, w: 4, h: 5 }, { agg: 'count' }),
      W('bar', 'sample.qCategory', sales, pc[2], [revenue], { x: 7, y: 0, w: 5, h: 5 }, { sort: 'desc' }),
      W('column', 'sample.qCity', sales, cc[2], [oQty], { x: 0, y: 2, w: 3, h: 3 }, { sort: 'desc', limit: 6 }),
      W('scatter', 'sample.qScatter', scat, st('sample.price'), [units, prod], { x: 0, y: 5, w: 6, h: 5 }),
      W('table', 'sample.qRecent', sales, '', [], { x: 6, y: 5, w: 6, h: 5 }),
      W('pivot', 'sample.qPivot', sales, pc[2], [revenue], { x: 0, y: 10, w: 12, h: 4 }, { z: oStatus }),
      W('gauge', 'sample.qGauge', sales, '', [oQty], { x: 0, y: 14, w: 4, h: 4 }, { target: unitsTarget }),
      W('histogram', 'sample.qHist', sales, revenue, [], { x: 4, y: 14, w: 4, h: 4 }, { limit: 8 }),
      W('funnel', 'sample.qFunnel', sales, oStatus, [st('sample.orders')], { x: 8, y: 14, w: 4, h: 4 }, { agg: 'count', sort: 'desc' }),
      W('treemap', 'sample.qTreemap', sales, pc[2], [revenue], { x: 0, y: 18, w: 6, h: 5 }, { sort: 'desc' }),
      W('heatmap', 'sample.qHeat', sales, cc[2], [revenue], { x: 6, y: 18, w: 6, h: 5 }, { z: pc[2] }),
      W('note', 'sample.noteTitle', sales, '', [], { x: 0, y: 23, w: 12, h: 2 }, { text: st('sample.noteText') }),
  ];
  updateDashboard(dashId, (d) => ({ ...d, widgets }));
  const [, pie, bar] = widgets;
  const ph = { title: st('sample.sTitle'), subtitle: st('sample.sSub'), body: '' };
  const first = makeSlide('title', ph, 'ion');
  const slide2 = makeSlide('chart', { ...ph, title: st('sample.sStatus') }, 'ion');
  const slide3 = makeSlide('chart', { ...ph, title: st('sample.sCategory') }, 'ion');
  for (const [sl, w] of [[slide2, pie], [slide3, bar]] as const) {
    const c = sl.elements.find((e) => e.kind === 'chart');
    if (c && c.kind === 'chart') {
      c.dashboardId = dashId;
      c.widgetId = w.id;
    }
  }
  addSampleForm(cust, cc, ord, oc, q);
  const repId = newReport(st('sample.repName'));
  updateReport(repId, { html: `<h1>${st('sample.repTitle')}</h1><p>${st('sample.repIntro')}</p>` });
  const presId = newPresentation(st('sample.presName'), first);
  updatePresentation(presId, (p) => ({ ...p, slides: [...p.slides, slide2, slide3] }));
  setState({ view: 'dashboard' });
}

/** A customer card form over a "customers with order count and VIP flag" query (a yes/no column drives the checkbox). */
function addSampleForm(cust: string, cc: string[], ord: string, oc: string[], q: (s: string) => string): void {
  const vip = st('sample.vip');
  const cnt = st('sample.orders');
  const qid = newQuery(st('sample.qCard'));
  updateQuery(qid, (x) => ({
    ...x,
    manualSql: `SELECT c.${q(cc[0])}, c.${q(cc[1])}, c.${q(cc[2])}, COUNT(o.${q(oc[0])}) AS ${q(cnt)}, CASE WHEN COUNT(o.${q(oc[0])}) >= 16 THEN 1 ELSE 0 END AS ${q(vip)} FROM ${q(cust)} c LEFT JOIN ${q(ord)} o ON o.${q(oc[1])} = c.${q(cc[0])} GROUP BY c.${q(cc[0])} ORDER BY c.${q(cc[1])}`,
  }));
  const html =
    `<h1>${st('sample.formTitle')} #{{#}}</h1>` +
    `<p><strong>${cc[1]}:</strong> {{${cc[1]}}}</p>` +
    `<p><strong>${cc[2]}:</strong> {{${cc[2]}}}</p>` +
    `<p><strong>${cnt}:</strong> {{${cnt}}}</p>` +
    `<p>{{?${vip}}} ${st('sample.formVip')}</p>` +
    `<p><strong>${st('sample.formNote')}:</strong> ______________________________</p>`;
  const formId = newForm(st('sample.formName'), qid, html);
  const qn = getState().queries.find((q) => q.id === qid)?.name ?? '';
  const appId = newApp(st('sample.qApp'), 'static', { kind: 'query', ref: qid, name: qn });
  const cur = getState().apps.find((x) => x.id === appId)!;
  const mk = (type: BlockType, p: BlockProps) => {
    const bl = newBlock(type, 's1', getState().lang);
    bl.p = { ...bl.p, ...p };
    return bl;
  };
  updateApp(appId, {
    page: {
      ...cur.page,
      header: [mk('heading', { text: st('sample.appTitle'), level: 'h1' }), mk('text', { text: st('sample.appSub'), size: 's' })],
      body: [
        mk('search', {}),
        mk('filter', { col: cc[2] }),
        mk('stats', { op: 'count', label: st('sample.appCount') }),
        mk('records', { layout: 'list', titleCol: cc[1], subtitleCol: cc[2], cols: [cnt], detail: 'form', formId, sortCol: cc[1] }),
      ],
    },
  });
}


/** Survey sample: 140 made-up respondents with labelled scores, a reverse-worded item and verification rules. */
export function loadSurveySample(): void {
  const lang = getState().lang;
  const s = (e: string, f: string) => (lang === 'fa' ? f : e);
  const [name] = addTables([sampleSurveyTable(lang)]);
  const tb = getState().tables.find((x) => x.name === name);
  if (!tb) return;
  const questions = detectQuestions(tb, () => uid('q'));
  const byCol = (i: number) => questions[i];
  byCol(10).reverse = true;
  const [rid, sid, nid, tid] = [byCol(4), byCol(5), byCol(6), byCol(7)];
  newSurvey({
    name: s('Survey: ', 'نظرسنجی: ') + tb.name, table: tb.name, questions, excludeFailed: false,
    checks: [
      { id: uid('chk'), kind: 'attention', q: byCol(11).id, expected: s('Agree', 'موافقم') },
      { id: uid('chk'), kind: 'consistency', a: byCol(4).id, b: byCol(10).id, tol: 1 },
      { id: uid('chk'), kind: 'straight', qs: [rid.id, sid.id, nid.id, tid.id] },
    ],
  });
}
