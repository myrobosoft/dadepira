import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Workbook } from '../src/core/sheet';
import { blankDecision, solveDecision, decisionSheets, decisionTables, decisionCharts, decisionReportHtml } from '../src/core/mcdm';

const mk = () => {
  const d = blankDecision('Pump choice');
  d.alts = ['P1', 'P2', 'P3', 'P4'];
  d.crit = [{ name: 'Cost', dir: 'cost' }, { name: 'Flow', dir: 'benefit' }, { name: 'Eff', dir: 'benefit' }];
  d.X = [[250, 16, 12], [200, 16, 8], [300, 32, 16], [275, 32, 8]];
  d.weighting = { ...d.weighting, method: 'manual', manual: [0.5, 0.3, 0.2] };
  d.methods = ['saw', 'topsis', 'vikor', 'promethee', 'electre'];
  return d;
};

test('Excel sheets: live formulas reproduce SAW, TOPSIS and VIKOR', () => {
  const d = mk(), res = solveDecision(d, { monteCarlo: true, sweeps: true });
  assert.ok(res.ok);
  const sheets = decisionSheets(d, res, 'en', (p) => p + Math.random());
  const wb = new Workbook(sheets);
  const idx = (n: string) => sheets.findIndex((s) => s.name === n);
  const n = d.crit.length;
  for (let i = 0; i < 4; i++) {
    const saw = wb.get(idx('SAW'), 2 + i, 1 + n) as number;
    assert.ok(Math.abs(saw - res.results.saw!.score[i]) < 1e-9, 'saw ' + i);
    assert.equal(wb.get(idx('SAW'), 2 + i, 2 + n), res.results.saw!.rank[i]);
    const top = wb.get(idx('TOPSIS'), 2 + i, 3 + n) as number;
    assert.ok(Math.abs(top - res.results.topsis!.score[i]) < 1e-9, 'topsis ' + i);
    assert.equal(wb.get(idx('TOPSIS'), 2 + i, 4 + n), res.results.topsis!.rank[i]);
    const q = wb.get(idx('VIKOR'), 3 + i, 3 + n) as number;
    assert.ok(Math.abs(q - res.results.vikor!.score[i]) < 1e-9, 'vikor ' + i);
    assert.equal(wb.get(idx('VIKOR'), 3 + i, 4 + n), res.results.vikor!.rank[i]);
  }
});

test('tables, charts and report', () => {
  const d = mk(), res = solveDecision(d, { monteCarlo: true, sweeps: true });
  const t = decisionTables(d, res, 'fa');
  assert.equal(t.length, 3);
  assert.equal(t[0].rows.length, 4);
  const ch = decisionCharts(d, res, 'en')!;
  for (const s of [ch.ranking, ch.weights, ch.radar, ch.rankProb!, ...ch.sweep.map((x) => x.svg)]) { assert.ok(s.startsWith('<svg') && s.endsWith('</svg>')); assert.ok(!s.includes('NaN')); }
  for (const lang of ['en', 'fa'] as const) {
    const h = decisionReportHtml(d, res, lang);
    assert.ok(h.includes('Pump choice') && h.includes('<table') && h.includes('<img'));
    assert.ok(!h.includes('NaN') && !h.includes('undefined'));
  }
});

import { DECISION_TEMPLATES } from '../src/core/mcdm';
test('every template solves without errors in both languages', () => {
  assert.equal(DECISION_TEMPLATES.length, 10);
  for (const t of DECISION_TEMPLATES) for (const l of ['en', 'fa'] as const) {
    const d = t.build(l), res = solveDecision(d, { monteCarlo: true, sweeps: true });
    assert.ok(res.ok, `${t.id}/${l}: ${JSON.stringify(res.issues)}`);
    assert.equal(res.rows.length, d.alts.length);
    assert.ok(Math.abs(res.weights!.w.reduce((a, b) => a + b, 0) - 1) < 1e-9);
    assert.ok(decisionReportHtml(d, res, l).length > 500);
  }
});

import { parseProject, serializeProject } from '../src/core/storage';
test('decisions survive save → open; old files without decisions still open', () => {
  const d = DECISION_TEMPLATES[0].build('fa');
  const snap = { name: 'p', tables: [], relations: [], queries: [], layout: {}, dashboards: [], presentations: [], reports: [], forms: [], apps: [], themes: [], sheets: [], decisions: [d] };
  const back = parseProject(serializeProject(snap));
  assert.equal(back.decisions?.length, 1);
  assert.deepEqual(back.decisions![0].X, d.X);
  assert.equal(solveDecision(back.decisions![0]).ok, true);
  const old = parseProject(serializeProject({ ...snap, decisions: [] }));
  assert.deepEqual(old.decisions, []);
});

import { readFileSync } from 'node:fs';
test('shipped sample project (decisions-lab) opens and every decision solves', () => {
  for (const dir of ['english', 'farsi']) {
    const p = parseProject(readFileSync(new URL(`../samples/${dir}/decisions-lab.dadepira.json`, import.meta.url), 'utf8'));
    assert.equal(p.decisions?.length, 4, dir);
    for (const dd of p.decisions!) { const r = solveDecision(dd, { monteCarlo: true }); assert.ok(r.ok, `${dir}/${dd.name}: ${JSON.stringify(r.issues)}`); }
    assert.ok(p.decisions![0].source && p.tables.some((t) => t.name === p.decisions![0].source!.table));
    assert.equal(p.reports.length, 1);
    assert.ok(p.decisions![1].fuzzy);
  }
});

import { refreshFromSource } from '../src/core/mcdm';
test('refreshFromSource keeps types and weights by name, follows table edits', () => {
  const d = normalizeDecisionForTest();
  function normalizeDecisionForTest() {
    const x = DECISION_TEMPLATES[0].build('en');
    const tb = { name: 'Mats', columns: [{ name: 'Material' }, { name: 'Strength' }, { name: 'Cost' }, { name: 'Extra' }], rows: [['A', 300, 5, 1], ['B', 250, 3, 2], ['C', 400, 9, 3]] as unknown[][] };
    x.source = { table: 'Mats', altCol: 'Material', critCols: ['Strength', 'Cost'] };
    x.alts = ['A', 'B', 'C']; x.crit = [{ name: 'Strength', dir: 'benefit' }, { name: 'Cost', dir: 'cost' }]; x.X = [[300, 5], [250, 3], [400, 9]];
    x.weighting = { ...x.weighting, method: 'manual', manual: [0.7, 0.3] };
    (x as unknown as { tb: unknown }).tb = tb;
    return x;
  }
  const tb = (d as unknown as { tb: { rows: unknown[][] } & Record<string, unknown> }).tb as { name: string; columns: { name: string }[]; rows: unknown[][] };
  assert.equal(refreshFromSource(d, [tb])!.changed, false);
  tb.rows.push(['D', 320, 4, 4]); tb.rows[0][1] = 310;
  const r = refreshFromSource(d, [tb])!;
  assert.ok(r.changed);
  assert.deepEqual(r.next.alts, ['A', 'B', 'C', 'D']);
  assert.deepEqual(r.next.crit.map((c) => c.dir), ['benefit', 'cost']);
  assert.deepEqual(r.next.weighting.manual, [0.7, 0.3]);
  assert.equal(r.next.X[0][0], 310);
  assert.equal(refreshFromSource(d, []), null);
  assert.ok(solveDecision(r.next).ok);
});

import { ahpWeights, kendallW, computeWeights } from '../src/core/mcdm';
test('group AHP: identical experts = single AHP; expert weights; Kendall W', () => {
  const A = [[1, 3, 5], [1 / 3, 1, 2], [1 / 5, 1 / 2, 1]];
  const B = A.map((r) => r.map((v) => 1 / v)); // exactly the opposite opinion
  const d = DECISION_TEMPLATES[0].build('en');
  d.crit = d.crit.slice(0, 3); d.X = d.X.map((r) => r.slice(0, 3));
  d.weighting = { ...d.weighting, method: 'ahp-group', experts: [{ name: 'E1', weight: 1, ahp: A }, { name: 'E2', weight: 1, ahp: A }] };
  const same = computeWeights(d);
  const single = ahpWeights(A);
  same.w.forEach((v, i) => assert.ok(Math.abs(v - single.w[i]) < 1e-9));
  assert.ok(Math.abs(same.agreement! - 1) < 1e-12);
  assert.equal(same.experts!.length, 2);
  // opposite experts: weights flatten, Kendall W = 0, warning issued
  d.weighting = { ...d.weighting, experts: [{ name: 'E1', weight: 1, ahp: A }, { name: 'E2', weight: 1, ahp: B }] };
  const opp = computeWeights(d);
  assert.ok(Math.abs(opp.agreement!) < 1e-12);
  assert.ok(opp.warnings.some((x) => /disagree/.test(x)));
  opp.w.forEach((v) => assert.ok(Math.abs(v - 1 / 3) < 1e-6));
  // an expert with weight 0 does not count
  d.weighting = { ...d.weighting, experts: [{ name: 'E1', weight: 1, ahp: A }, { name: 'E2', weight: 0, ahp: B }] };
  computeWeights(d).w.forEach((v, i) => assert.ok(Math.abs(v - single.w[i]) < 1e-9));
  // fewer than two experts → equal weights with a message
  d.weighting = { ...d.weighting, experts: [{ name: 'E1', weight: 1, ahp: A }] };
  const one = computeWeights(d);
  assert.equal(one.method, 'equal'); assert.ok(one.warnings.length);
  assert.equal(kendallW([[3, 2, 1], [3, 2, 1], [3, 2, 1]]), 1);
  // the whole decision solves and report mentions the experts
  d.weighting = { ...d.weighting, experts: [{ name: 'E1', weight: 2, ahp: A }, { name: 'E2', weight: 1, ahp: A }] };
  const res = solveDecision(d, { monteCarlo: true, sweeps: true });
  assert.ok(res.ok);
  assert.ok(decisionReportHtml(d, res, 'en').includes('Group AHP with 2 experts'));
  const sh = decisionSheets(d, res, 'en');
  assert.ok(sh.find((x) => x.name === 'Weights')!.data.flat().some((c) => String(c).includes('Kendall')));
});

import { expertSurveyFor, expertsFromTable, parseSaaty } from '../src/core/mcdm';
test('expert survey: definition, parsing Saaty answers, import into group AHP', () => {
  const d = DECISION_TEMPLATES.find((t) => t.id === 'contractor')!.build('fa');
  const def = expertSurveyFor(d, 'fa');
  const n = d.crit.length;
  assert.equal(def.table.columns.length, 2 + (n * (n - 1)) / 2);
  assert.equal(def.questions.filter((q) => q.type === 'single').length, (n * (n - 1)) / 2);
  assert.ok(def.questions.every((q) => q.type !== 'single' || q.options!.includes('1/9') && q.options!.includes('9')));
  assert.equal(parseSaaty('۱/۳'), 1 / 3); assert.equal(parseSaaty(' 5 '), 5); assert.equal(parseSaaty('0.5'), 0.5);
  assert.equal(parseSaaty('10'), null); assert.equal(parseSaaty('abc'), null); assert.equal(parseSaaty(''), null);
  // two experts answer (the second leaves one empty and writes one invalid answer)
  const cols = def.table.columns.map((c) => c.name);
  const row = (id: string, w: number | null, f: (k: number) => string | null) => [id, w, ...cols.slice(2).map((_, k) => f(k))];
  const rows = [row('E1', 2, () => '3'), row('E2', null, (k) => (k === 0 ? null : k === 1 ? 'x' : '1/2')), row('', null, () => null)];
  const imp = expertsFromTable(d, { columns: def.table.columns, rows: rows as never }, 'fa');
  assert.equal(imp.experts.length, 2);
  assert.equal(imp.experts[0].weight, 2); assert.equal(imp.experts[1].weight, 1);
  assert.equal(imp.experts[0].ahp[0][1], 3); assert.equal(imp.experts[0].ahp[1][0], 1 / 3);
  assert.equal(imp.experts[1].ahp[0][1], 1); // empty → equal
  assert.ok(imp.issues.some((x) => x.includes('نامعتبر')) && imp.issues.some((x) => x.includes('بی‌پاسخ')));
  d.weighting = { ...d.weighting, method: 'ahp-group', experts: imp.experts };
  assert.ok(solveDecision(d).ok);
  // English table names also work, wrong table gives a clear message
  assert.ok(expertsFromTable(d, { columns: [{ name: 'a' }], rows: [] }, 'en').issues[0].includes('No pairwise'));
});

test('Excel: WASPAS, PROMETHEE II and entropy weights are live formulas matching the library', () => {
  const d = mk();
  d.methods = ['saw', 'waspas', 'topsis', 'vikor', 'promethee', 'electre'];
  d.weighting = { ...d.weighting, method: 'entropy' };
  d.params.lambda = 0.3;
  const res = solveDecision(d);
  assert.ok(res.ok);
  const sheets = decisionSheets(d, res, 'en', (p) => p + Math.random());
  const wb = new Workbook(sheets);
  const at = (n: string) => sheets.findIndex((s) => s.name === n);
  const n = d.crit.length, m = 4;
  assert.ok(['WASPAS', 'PROMETHEE', 'Entropy'].every((x) => at(x) >= 0));
  for (let j = 0; j < n; j++) assert.ok(Math.abs((wb.get(at('Matrix'), 2, 1 + j) as number) - res.weights!.w[j]) < 1e-9, 'entropy w ' + j);
  for (let i = 0; i < m; i++) {
    assert.ok(Math.abs((wb.get(at('WASPAS'), 3 + i, 3 + 2 * n) as number) - res.results.waspas!.score[i]) < 1e-9, 'waspas ' + i);
    assert.equal(wb.get(at('WASPAS'), 3 + i, 4 + 2 * n), res.results.waspas!.rank[i]);
    assert.ok(Math.abs((wb.get(at('PROMETHEE'), 4 + i, 1 + 2 * n) as number) - res.results.promethee!.score[i]) < 1e-9, 'promethee ' + i);
    assert.equal(wb.get(at('PROMETHEE'), 4 + i, 2 + 2 * n), res.results.promethee!.rank[i]);
    // the older sheets still follow the live weights
    assert.ok(Math.abs((wb.get(at('TOPSIS'), 2 + i, 3 + n) as number) - res.results.topsis!.score[i]) < 1e-9, 'topsis ' + i);
  }
  // custom preference functions are not translated (values only), no PROMETHEE sheet
  const d2 = mk(); d2.methods = ['promethee']; d2.params.prefs = [{ kind: 'usual' }, { kind: 'usual' }, { kind: 'usual' }] as never;
  assert.equal(decisionSheets(d2, solveDecision(d2), 'en').some((s) => s.name === 'PROMETHEE'), false);
});

test('Excel: ELECTRE I live formulas match the library (default and fixed thresholds); calc mode written to the workbook', () => {
  for (const fixed of [false, true]) {
    const d = mk(); d.methods = ['electre', 'topsis'];
    if (fixed) { d.params.c = 0.6; d.params.d = 0.7; }
    const res = solveDecision(d);
    assert.ok(res.ok);
    const sheets = decisionSheets(d, res, 'en', (p) => p + Math.random());
    const wb = new Workbook(sheets);
    const ei = sheets.findIndex((s) => s.name === 'ELECTRE');
    assert.ok(ei >= 0);
    const ex = res.results.electre!.extra as { concordance: number[][]; discordance: number[][]; outranking: number[][]; cBar: number; dBar: number };
    const m = 4, s0 = 3, cS = s0 + m + 1, dS = cS + m + 2, eS = dS + m + 2, thr = eS + m + 2, sc = thr + 3;
    for (let i = 0; i < m; i++) for (let k = 0; k < m; k++) if (i !== k) {
      assert.ok(Math.abs((wb.get(ei, cS + 1 + i, 1 + k) as number) - ex.concordance[i][k]) < 1e-9, `C ${i},${k}`);
      assert.ok(Math.abs((wb.get(ei, dS + 1 + i, 1 + k) as number) - ex.discordance[i][k]) < 1e-9, `D ${i},${k}`);
      assert.equal(wb.get(ei, eS + 1 + i, 1 + k), ex.outranking[i][k], `E ${i},${k}`);
    }
    assert.ok(Math.abs((wb.get(ei, thr, 1) as number) - ex.cBar) < 1e-9);
    assert.ok(Math.abs((wb.get(ei, thr + 1, 1) as number) - ex.dBar) < 1e-9);
    for (let i = 0; i < m; i++) { assert.ok(Math.abs((wb.get(ei, sc + 1 + i, 3) as number) - res.results.electre!.score[i]) < 1e-9); assert.equal(wb.get(ei, sc + 1 + i, 4), res.results.electre!.rank[i]); }
  }
});

import { unzip, workbookToXlsx } from '../src/core/xlsx';
test('xlsx calc mode: manual / auto / untouched', async () => {
  const d = mk(); const res = solveDecision(d); const sh = decisionSheets(d, res, 'en');
  const xml = async (o?: { calc?: 'auto' | 'manual' }) => { const b = workbookToXlsx(sh, new Workbook(sh), o); const f = await unzip(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); return new TextDecoder().decode(f.get('xl/workbook.xml')!); };
  assert.ok((await xml({ calc: 'manual' })).includes('calcMode="manual"'));
  const a = await xml({ calc: 'auto' });
  assert.ok(a.includes('calcMode="auto"') && a.includes('fullCalcOnLoad="1"'));
  assert.ok(!(await xml()).includes('calcPr'));
});
