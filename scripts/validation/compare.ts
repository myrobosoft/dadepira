// Compares the statistics engine with the SciPy references in tests/fixtures/statRefs.json.
// Used by tests/statsValidation.test.ts and by `npx tsx scripts/validation/compare.ts` (prints a report).
import fs from 'node:fs';
import { S, T } from '../../src/vendor/analystCore.js';

export interface Row { scenario: string; test: string; field: string; engine: number; scipy: number; err: number; ok: boolean; note?: string }

const close = (e: number, r: number, tol: number) => Math.abs(e - r) <= tol * Math.max(1, Math.abs(r));

export function compareAll(file = new URL('../../tests/fixtures/statRefs.json', import.meta.url).pathname): Row[] {
  const refs = JSON.parse(fs.readFileSync(file, 'utf8'));
  const rows: Row[] = [];
  const add = (scenario: string, test: string, field: string, engine: number, scipy: number, tol: number, note?: string) => {
    rows.push({ scenario, test, field, engine, scipy, err: Math.abs(engine - scipy), ok: Number.isFinite(engine) && close(engine, scipy, tol), note });
  };
  for (const [sc, c] of Object.entries<any>(refs.cases)) {
    const { a, b, c: c3 } = c.data; const R = c.ref; const n = Math.min(a.length, b.length);
    const st = T.student(a, b); add(sc, 'student', 't', st.t, R.student.t, 1e-9); add(sc, 'student', 'df', st.df, R.student.df, 1e-9); add(sc, 'student', 'p', st.p, R.student.p, 1e-6); add(sc, 'student', 'ci.lo', st.ci[0], R.student.ci[0], 1e-6); add(sc, 'student', 'ci.hi', st.ci[1], R.student.ci[1], 1e-6);
    const we = T.welch(a, b); add(sc, 'welch', 't', we.t, R.welch.t, 1e-9); add(sc, 'welch', 'df', we.df, R.welch.df, 1e-9); add(sc, 'welch', 'p', we.p, R.welch.p, 1e-6); add(sc, 'welch', 'ci.lo', we.ci[0], R.welch.ci[0], 1e-6); add(sc, 'welch', 'ci.hi', we.ci[1], R.welch.ci[1], 1e-6);
    const pa = T.paired(a.slice(0, n), b.slice(0, n)); add(sc, 'paired', 't', pa.t, R.paired.t, 1e-9); add(sc, 'paired', 'p', pa.p, R.paired.p, 1e-6); add(sc, 'paired', 'ci.lo', pa.ci[0], R.paired.ci[0], 1e-6);
    const o1 = T.oneSample(a, 5); add(sc, 'oneSample', 't', o1.t, R.oneSample.t, 1e-9); add(sc, 'oneSample', 'p', o1.p, R.oneSample.p, 1e-6);
    const an = T.anova([a, b, c3]); add(sc, 'anova', 'F', an.F, R.anova.F, 1e-9); add(sc, 'anova', 'p', an.p, R.anova.p, 1e-6);
    const kw = T.kruskal([a, b, c3]); add(sc, 'kruskal', 'H', kw.H, R.kruskal.H, 1e-9); add(sc, 'kruskal', 'p', kw.p, R.kruskal.p, 1e-6);
    const mw = T.mannWhitney(a, b); add(sc, 'mannWhitney', 'U1', mw.U1 ?? mw.U, R.mannWhitney.U1, 1e-9);
    add(sc, 'mannWhitney', 'p', mw.p, mw.exact && R.mannWhitney.p_exact != null ? R.mannWhitney.p_exact : R.mannWhitney.p_asym, mw.exact && R.mannWhitney.p_exact != null ? 1e-6 : 1e-3, mw.exact ? 'exact' : 'normal approx.');
    if (R.wilcoxon) { const w = T.wilcoxon(a.slice(0, n), b.slice(0, n)); add(sc, 'wilcoxon', 'W', w.W, R.wilcoxon.W, 1e-9); add(sc, 'wilcoxon', 'p', w.p, R.wilcoxon.p, w.exact ? 1e-6 : 5e-3, w.exact ? 'exact' : 'normal approx.'); }
    const pe = T.pearson(a.slice(0, n), b.slice(0, n)); add(sc, 'pearson', 'r', pe.r, R.pearson.r, 1e-9); add(sc, 'pearson', 'p', pe.p, R.pearson.p, 1e-6); add(sc, 'pearson', 'ci.lo', pe.ci[0], R.pearson.ci[0], 1e-6);
    const sp = T.spearman(a.slice(0, n), b.slice(0, n)); add(sc, 'spearman', 'r', sp.r, R.spearman.r, 1e-9); add(sc, 'spearman', 'p', sp.p, R.spearman.p, 5e-3, 't approximation');
    const lv = T.levene([a, b, c3]); add(sc, 'levene', 'F', lv.F, R.levene.F, 1e-9); add(sc, 'levene', 'p', lv.p, R.levene.p, 1e-6);
    const lr = T.linreg(a.slice(0, n), b.slice(0, n)); add(sc, 'linreg', 'slope', lr.slope, R.linreg.slope, 1e-9); add(sc, 'linreg', 'intercept', lr.intercept, R.linreg.intercept, 1e-9); add(sc, 'linreg', 'seSlope', lr.seSlope, R.linreg.seSlope, 1e-9); add(sc, 'linreg', 'p', lr.pSlope, R.linreg.pSlope, 1e-6);
    const ks = T.ksTest(a, b); add(sc, 'ks', 'D', ks.D, R.ks.D, 1e-9); add(sc, 'ks', 'p', ks.p, R.ks.p, ks.exact ? 1e-6 : 2e-2, ks.exact ? 'exact' : 'asymptotic');
    const sw = T.shapiro(a.concat(b)); add(sc, 'shapiro', 'W', sw.W, R.shapiro.W, 1e-4); add(sc, 'shapiro', 'p', sw.p, R.shapiro.p, 5e-3);
    if (R.dagostino) { const dp = T.dagostinoPearson(a.concat(b)); add(sc, 'dagostino', 'K2', dp.K2, R.dagostino.K2, 1e-6); add(sc, 'dagostino', 'p', dp.p, R.dagostino.p, 1e-6); }
    const tk = T.tukeyHSD([a, b, c3], ['a', 'b', 'c']); tk.forEach((r: any, i: number) => add(sc, 'tukeyHSD', `p(${r.a}-${r.b})`, r.p, R.tukey.p[i], 5e-4));
    const m = R.friedman.m; const M = Array.from({ length: m }, (_, i) => [a[i], b[i], c3[i]]); const fr = T.friedman(M); add(sc, 'friedman', 'chi2', fr.chi2, R.friedman.chi2, 1e-9); add(sc, 'friedman', 'p', fr.p, R.friedman.p, 1e-6);
    add(sc, 'cohenD', 'd', T.cohenD(a, b).d, R.cohenD.d, 1e-9);
    const mk = T.mannKendall(a); add(sc, 'mannKendall', 'tau(a)', mk.tau, R.kendall.tau_a, 1e-9, 'engine = tau-a'); add(sc, 'mannKendall', 'p', mk.p, R.kendall.p, 5e-2, 'normal approx. vs exact');
  }
  for (const [k, c] of Object.entries<any>(refs.contingency)) {
    if (c.ref.chi2) { const x = T.chi2(c.table); add(k, 'chi2', 'chi2', x.chi2, c.ref.chi2.chi2, 1e-9); add(k, 'chi2', 'df', x.df, c.ref.chi2.df, 0); add(k, 'chi2', 'p', x.p, c.ref.chi2.p, 1e-6); }
    if (c.ref.fisher) { const f = T.fisher(c.table); add(k, 'fisher', 'p', f.p, c.ref.fisher.p, 1e-6); add(k, 'fisher', 'OR', f.or, c.ref.fisher.OR, 1e-9); }
  }
  for (const m of refs.mcnemar) { const r = T.mcnemar(m.b, m.c); add(`b=${m.b},c=${m.c}`, 'mcnemar', 'p', r.p, m.p, 1e-9); }
  for (const [k, c] of Object.entries<any>(refs.regression)) {
    const R = c.ref;
    if (k.startsWith('mreg')) {
      const m = T.mreg(c.X, c.y);
      R.beta.forEach((v: number, i: number) => { add(k, 'mreg', `beta${i}`, m.beta[i], v, 1e-8); add(k, 'mreg', `se${i}`, m.se[i], R.se[i], 1e-8); add(k, 'mreg', `p${i}`, m.p[i], R.p[i], 1e-6); });
      add(k, 'mreg', 'r2', m.r2, R.r2, 1e-9); add(k, 'mreg', 'F', m.F, R.F, 1e-8); add(k, 'mreg', 'pF', m.pF, R.pF, 1e-6);
    } else {
      const m = T.logit(c.X, c.y);
      R.beta.forEach((v: number, i: number) => { add(k, 'logit', `beta${i}`, m.beta[i], v, 1e-6); add(k, 'logit', `se${i}`, m.se[i], R.se[i], 1e-6); add(k, 'logit', `p${i}`, m.p[i], R.p[i], 1e-5); });
      add(k, 'logit', 'loglik', m.loglik, R.loglik, 1e-8); add(k, 'logit', 'LR', m.lr, R.lr, 1e-6); add(k, 'logit', 'LR p', m.lrP, R.lrP, 1e-6);
    }
  }
  const A = refs.advanced;
  { const r = A.anova2.ref, m = T.anova2(A.anova2.y, A.anova2.fa, A.anova2.fb);
    for (const k of ['A', 'B', 'AB']) { add('2-way', 'anova2', `${k}.F`, m[k].F, r[k].F, 1e-8); add('2-way', 'anova2', `${k}.p`, m[k].p, r[k].p, 1e-6); add('2-way', 'anova2', `${k}.ss`, m[k].ss, r[k].ss, 1e-8); }
    add('2-way', 'anova2', 'mse', m.mse, r.mse, 1e-9); }
  { const r = A.rmAnova.ref, m = T.rmAnova(A.rmAnova.M); add('rm', 'rmAnova', 'F', m.F, r.F, 1e-9); add('rm', 'rmAnova', 'p', m.p, r.p, 1e-6); add('rm', 'rmAnova', 'epsilon(GG)', m.eps, r.eps, 1e-8); add('rm', 'rmAnova', 'p(GG)', m.pGG, r.pGG, 1e-5); }
  for (const [k, c] of Object.entries<any>(A.survival)) {
    const km = T.km(c.time, c.event); c.km.pts.forEach((q: any) => { const e = km.pts.find((x: any) => x.t === q.t); add(k, 'km', `S(${q.t})`, e ? e.s : NaN, q.s, 1e-9); });
    if (c.km.median != null) add(k, 'km', 'median', km.median, c.km.median, 0);
    const g = [0, 1].map((v) => ({ time: c.time.filter((_: any, i: number) => c.group[i] === v), event: c.event.filter((_: any, i: number) => c.group[i] === v) }));
    const lr = T.logrank(g); add(k, 'logrank', 'chi2', lr.chi2, c.logrank.chi2, 1e-8); add(k, 'logrank', 'p', lr.p, c.logrank.p, 1e-6);
    const cx = T.cox(c.time, c.event, c.x); const R = k === 'ties' ? c.coxEfron : c.cox; const meth = k === 'ties' ? 'Efron' : 'Breslow = Efron (no ties)';
    R.beta.forEach((v: number, i: number) => { add(k, 'cox', `beta${i}`, cx.beta[i], v, 1e-5, meth); add(k, 'cox', `se${i}`, cx.se[i], R.se[i], 1e-5, meth); add(k, 'cox', `p${i}`, cx.p[i], R.p[i], 1e-4, meth); });
    add(k, 'cox', 'logLik', cx.ll, R.ll, 1e-7, meth); add(k, 'cox', 'LR', cx.lr, R.lr, 1e-5, meth);
  }
  void S;
  return rows;
}

if (process.argv[1] && /compare\.ts$/.test(process.argv[1])) {
  const rows = compareAll();
  const bad = rows.filter((r) => !r.ok);
  console.log(`${rows.length} comparisons, ${bad.length} outside tolerance`);
  for (const r of bad) console.log(`  ${r.scenario.padEnd(8)} ${r.test.padEnd(12)} ${r.field.padEnd(12)} engine=${r.engine.toPrecision(7)} scipy=${r.scipy.toPrecision(7)} err=${r.err.toExponential(2)} ${r.note ?? ''}`);
}
