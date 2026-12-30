import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyze, analyzeSteps, suggestSpecs, tableVars } from '../src/core/advisor';
import type { Table } from '../src/core/types';

function rng(seed: number) { let s = seed; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function norm(r: () => number) { return Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r()); }

function mk(cols: string[], types: ('real' | 'text' | 'integer')[], rows: (number | string | null)[][]): Table {
  return { name: 't', columns: cols.map((name, i) => ({ name, type: types[i] })), rows };
}
const sp = (o: Partial<Parameters<typeof analyze>[1]>) => ({ predictors: [], repeated: [], lang: 'en' as const, ...o });

test('two normal groups → t-test family, cross-checks agree', () => {
  const r = rng(1); const rows: (number | string)[][] = [];
  for (let i = 0; i < 40; i++) rows.push([10 + norm(r), 'A']);
  for (let i = 0; i < 40; i++) rows.push([12 + norm(r), 'B']);
  const rep = analyze(mk(['y', 'g'], ['real', 'text'], rows), sp({ outcome: 'y', predictors: ['g'] }));
  assert.equal(rep.design, 'groups');
  assert.ok(/t-test/.test(rep.executed.find((s) => s.id === 'main')!.out!.summary));
  assert.equal(rep.verdict, 'ok');
  assert.ok(/differ/.test(rep.headline));
});

test('skewed small groups → roadmap revised to rank test', () => {
  const r = rng(2); const rows: (number | string)[][] = [];
  for (let i = 0; i < 15; i++) rows.push([Math.exp(norm(r) * 1.2), 'A']);
  for (let i = 0; i < 15; i++) rows.push([Math.exp(norm(r) * 1.2 + 1.2), 'B']);
  const rep = analyze(mk(['y', 'g'], ['real', 'text'], rows), sp({ outcome: 'y', predictors: ['g'] }));
  assert.ok(rep.roadmaps.length >= 2, 'revised');
  assert.ok(/Mann|Kruskal/.test(rep.executed.find((s) => s.id === 'main')!.out!.summary));
});

test('three groups ANOVA + post-hoc', () => {
  const r = rng(3); const rows: (number | string)[][] = [];
  for (const [g, m] of [['a', 0], ['b', 1.5], ['c', 3]] as [string, number][]) for (let i = 0; i < 30; i++) rows.push([m + norm(r), g]);
  const rep = analyze(mk(['y', 'g'], ['real', 'text'], rows), sp({ outcome: 'y', predictors: ['g'] }));
  assert.ok(rep.executed.some((s) => s.id === 'posthoc' && s.out!.tables?.length));
});

test('two numeric variables with an outlier → Spearman, robust cross-check', () => {
  const r = rng(4); const rows: number[][] = [];
  for (let i = 0; i < 40; i++) { const x = norm(r); rows.push([x, 0.8 * x + 0.5 * norm(r)]); }
  rows.push([8, -9]);
  const rep = analyze(mk(['x', 'y'], ['real', 'real'], rows), sp({ outcome: 'y', predictors: ['x'] }));
  assert.equal(rep.design, 'relation');
  assert.ok(rep.roadmaps.length >= 2);
  assert.ok(rep.executed.some((s) => s.id === 'correlation' && /ρ/.test(s.out!.summary)));
});

test('multiple regression: collinear predictor is dropped', () => {
  const r = rng(5); const rows: number[][] = [];
  for (let i = 0; i < 80; i++) { const a = norm(r); const b = norm(r); rows.push([2 * a - b + 0.3 * norm(r), a, b, a + 0.01 * norm(r)]); }
  const rep = analyze(mk(['y', 'a', 'b', 'a2'], ['real', 'real', 'real', 'real'], rows), sp({ outcome: 'y', predictors: ['a', 'b', 'a2'] }));
  assert.equal(rep.design, 'regression');
  assert.ok(rep.roadmaps.length >= 2, 'collinearity revision');
  assert.ok(/R²/.test(rep.headline) || /explains/.test(rep.headline));
});

test('logistic regression with too many predictors is reduced', () => {
  const r = rng(6); const rows: number[][] = [];
  for (let i = 0; i < 60; i++) { const x = norm(r); const z = [x, norm(r), norm(r), norm(r), norm(r), norm(r)]; rows.push([x + 0.6 * norm(r) > 1.1 ? 1 : 0, ...z]); }
  const cols = ['y', 'x1', 'x2', 'x3', 'x4', 'x5', 'x6'];
  const rep = analyze(mk(cols, cols.map(() => 'real'), rows), sp({ outcome: 'y', predictors: cols.slice(1) }));
  assert.equal(rep.design, 'logistic');
  assert.ok(rep.roadmaps.length >= 2);
  assert.ok(['ok', 'caution'].includes(rep.verdict));
});

test('contingency: small 2×2 → Fisher', () => {
  const rows: string[][] = [];
  const add = (a: string, b: string, n: number) => { for (let i = 0; i < n; i++) rows.push([a, b]); };
  add('y', 'p', 8); add('y', 'q', 2); add('n', 'p', 1); add('n', 'q', 6);
  const rep = analyze(mk(['a', 'b'], ['text', 'text'], rows), sp({ outcome: 'a', predictors: ['b'] }));
  assert.equal(rep.design, 'contingency');
  assert.ok(rep.executed.some((s) => /Fisher/.test(s.title)));
});

test('paired: skewed differences → Wilcoxon', () => {
  const r = rng(7); const rows: number[][] = [];
  for (let i = 0; i < 20; i++) { const a = 10 + norm(r); rows.push([a, a + 1 + Math.exp(norm(r) * 1.5)]); }
  const rep = analyze(mk(['a', 'b'], ['real', 'real'], rows), sp({ repeated: ['a', 'b'] }));
  assert.equal(rep.design, 'paired');
  assert.ok(rep.roadmaps.length >= 2);
});

test('repeated measures run end to end', () => {
  const r = rng(8); const rows: number[][] = [];
  for (let i = 0; i < 25; i++) { const s = norm(r); rows.push([s + norm(r) * 0.3, s + 0.8 + norm(r) * 0.3, s + 1.6 + norm(r) * 0.3]); }
  const rep = analyze(mk(['t1', 't2', 't3'], ['real', 'real', 'real'], rows), sp({ repeated: ['t1', 't2', 't3'] }));
  assert.equal(rep.design, 'repeated');
  assert.ok(/differ/.test(rep.headline));
});

test('survival with groups', () => {
  const r = rng(9); const rows: (number | string)[][] = [];
  for (let i = 0; i < 60; i++) { const g = i % 2 ? 'a' : 'b'; const t = -Math.log(r() + 1e-9) * (g === 'a' ? 10 : 5); rows.push([Math.min(t, 20), t < 20 ? 1 : 0, g]); }
  const rep = analyze(mk(['time', 'event', 'g'], ['real', 'real', 'text'], rows), sp({ time: 'time', event: 'event', predictors: ['g'] }));
  assert.equal(rep.design, 'survival');
  assert.ok(rep.headline.length > 0);
});

test('explore finds two clusters and returns labels', () => {
  const r = rng(10); const rows: number[][] = [];
  for (let i = 0; i < 40; i++) rows.push([norm(r) * 0.5, norm(r) * 0.5, norm(r) * 0.5]);
  for (let i = 0; i < 40; i++) rows.push([5 + norm(r) * 0.5, 5 + norm(r) * 0.5, 5 + norm(r) * 0.5]);
  const rep = analyze(mk(['a', 'b', 'c'], ['real', 'real', 'real'], rows), sp({}));
  assert.equal(rep.design, 'explore');
  assert.ok(rep.labels && rep.labels.values.length === 80);
  assert.ok(/2 stable clusters/.test(rep.headline), rep.headline);
});

test('step-by-step generator and suggestions; too-small data is reported, not thrown', () => {
  const t = mk(['y', 'g'], ['real', 'text'], [[1, 'a'], [2, 'b']]);
  const g = analyzeSteps(t, sp({ outcome: 'y', predictors: ['g'] }));
  let n = 0; for (;;) { const x = g.next(); if (x.done) { assert.equal(x.value.verdict, 'cannot'); break; } n++; }
  assert.ok(n >= 2);
  const r = rng(11); const rows: (number | string)[][] = [];
  for (let i = 0; i < 30; i++) rows.push([norm(r), norm(r), i % 2 ? 'x' : 'y']);
  const s = suggestSpecs(tableVars(mk(['a', 'b', 'c'], ['real', 'real', 'text'], rows)), 'fa');
  assert.ok(s.length >= 2);
});

test('counts: an opted-in Poisson outcome gets the Poisson plan; overdispersed counts are flagged, non-counts are refused', () => {
  const n = 120;
  const x = Array.from({ length: n }, (_, i) => (i % 12) / 4);
  let seed = 5;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const pois = (lam: number): number => { const L0 = Math.exp(-lam); let k = 0, p = 1; do { k++; p *= rnd(); } while (p > L0); return k - 1; };
  const y = x.map((v) => pois(Math.exp(0.2 + 0.6 * v)));
  const t = mk(['dose', 'events'], ['real', 'integer'], x.map((v, i) => [v, y[i]]));
  const r = analyze(t, { outcome: 'events', predictors: ['dose'], repeated: [], counts: true, lang: 'en' });
  assert.equal(r.design, 'poisson');
  assert.notEqual(r.verdict, 'cannot');
  assert.match(r.headline, /predictor/);
  const bad = analyze(mk(['dose', 'events'], ['real', 'real'], x.map((v, i) => [v, i % 2 ? y[i] + 0.5 : y[i]])), { outcome: 'events', predictors: ['dose'], repeated: [], counts: true, lang: 'en' });
  assert.equal(bad.verdict, 'cannot');
});

test('a three-category outcome with numeric predictors gets the multinomial plan', () => {
  const n = 150;
  let seed = 9;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const a = Array.from({ length: n }, () => rnd() * 4 - 2);
  const cls = a.map((v) => { const u = rnd(); return v + (u - 0.5) > 0.6 ? 'high' : v + (u - 0.5) < -0.6 ? 'low' : 'mid'; });
  const t = mk(['score', 'level'], ['real', 'text'], a.map((v, i) => [v, cls[i]]));
  const r = analyze(t, { outcome: 'level', predictors: ['score'], repeated: [], lang: 'en' });
  assert.equal(r.design, 'multinomial');
  assert.notEqual(r.verdict, 'cannot');
  assert.match(r.headline, /tell the categories apart|predictor/);
});

test('ordered categories: the ordinal option orders low < medium < high and fits a proportional-odds model', () => {
  let seed = 11;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const x = Array.from({ length: 150 }, () => rnd() * 6);
  const lv = x.map((v) => { const l = 0.8 * v - 2.4 + (rnd() + rnd() + rnd() - 1.5) * 2; return l < -0.8 ? 'low' : l < 0.9 ? 'medium' : 'high'; });
  const t = mk(['hours', 'level'], ['real', 'text'], x.map((v, i) => [v, lv[i]]));
  const r = analyze(t, { outcome: 'level', predictors: ['hours'], repeated: [], ordinal: true, lang: 'en' });
  assert.equal(r.design, 'ordinal');
  assert.notEqual(r.verdict, 'cannot');
  assert.match(JSON.stringify(r), /low < medium < high/);
  assert.match(r.headline, /predictor/);
  assert.equal(analyze(t, { outcome: 'level', predictors: ['hours'], repeated: [], lang: 'en' }).design, 'multinomial');
});

test('very spread counts: the Poisson plan adds a negative-binomial step and uses it when it fits clearly better; Poisson-like counts skip it', () => {
  const o = JSON.parse(readFileSync(new URL('./fixtures/nbinom.json', import.meta.url), 'utf8'));
  const t = mk(['a', 'b', 'events'], ['real', 'real', 'integer'], o.X.map((r: number[], i: number) => [r[0], r[1], o.y[i]]));
  const r = analyze(t, { outcome: 'events', predictors: ['a', 'b'], repeated: [], counts: true, lang: 'en' });
  assert.equal(r.design, 'poisson');
  const txt = JSON.stringify(r);
  assert.match(txt, /Negative-binomial model/);
  assert.match(txt, /Fits clearly better than Poisson/);
  assert.match(r.headline, /predictor/);
  let seed = 3;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const pois = (lam: number): number => { const L0 = Math.exp(-lam); let k = 0, p = 1; do { k++; p *= rnd(); } while (p > L0); return k - 1; };
  const x = Array.from({ length: 150 }, (_, i) => (i % 15) / 5);
  const plain = analyze(mk(['dose', 'events'], ['real', 'integer'], x.map((v) => [v, pois(Math.exp(0.2 + 0.5 * v))])), { outcome: 'events', predictors: ['dose'], repeated: [], counts: true, lang: 'en' });
  assert.match(JSON.stringify(plain), /Not needed: the counts are not more spread/);
});

test('ordinal plan checks proportional odds: data that follow it pass, data that do not get a warning naming the predictor', () => {
  const fx = JSON.parse(readFileSync(new URL('./fixtures/brant.json', import.meta.url), 'utf8')) as Record<string, { X: number[][]; rank: number[] }>;
  const run = (name: string) => {
    const d = fx[name];
    const t = mk(['x1', 'x2', 'x3', 'grade'], ['real', 'real', 'real', 'text'], d.X.map((r, i) => [r[0], r[1], r[2], `c${d.rank[i]}`]));
    return analyze(t, { outcome: 'grade', predictors: ['x1', 'x2', 'x3'], repeated: [], ordinal: true, lang: 'en' });
  };
  const ok = run('po');
  assert.match(JSON.stringify(ok), /Proportional-odds check/);
  assert.match(JSON.stringify(ok), /No sign that the odds ratios differ/);
  assert.equal(ok.verdict, 'ok');
  const bad = run('nonpo');
  assert.match(JSON.stringify(bad), /seem to differ between the steps \(mainly x1\)/);
  assert.equal(bad.verdict, 'caution');
  assert.match(bad.bullets.join(' '), /Proportional odds is doubtful for x1/);
});

test('count, several-category and ordered models: pure noise is rarely reported as an effect', () => {
  const claims = { poisson: 0, multinomial: 0, ordinal: 0 };
  for (let seed = 1; seed <= 60; seed++) {
    const r = rng(seed * 7919 + 11); for (let i = 0; i < 20; i++) r();
    const data = Array.from({ length: 80 }, () => [Math.floor(3 * Math.exp(1.3 * norm(r))), ['p', 'q', 's'][Math.floor(r() * 3)], 1 + Math.floor(r() * 5), norm(r), norm(r)]);
    for (const [kind, col, type, extra] of [['poisson', 0, 'integer', { counts: true }], ['multinomial', 1, 'text', {}], ['ordinal', 2, 'integer', { ordinal: true }]] as const) {
      const rep = analyze(mk(['y', 'a', 'b'], [type, 'real', 'real'], data.map((d) => [d[col], d[3], d[4]])), sp({ outcome: 'y', predictors: ['a', 'b'], ...extra }));
      assert.equal(rep.design, kind);
      if (/predictor\(s\)/.test(rep.headline)) claims[kind]++;
    }
  }
  // about 5 % is expected by chance; before the correction these were 19, 13 and 7 of 60 or so
  assert.ok(claims.poisson <= 9 && claims.multinomial <= 6 && claims.ordinal <= 6, JSON.stringify(claims));
});
