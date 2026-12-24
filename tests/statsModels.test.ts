import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { brantTest, chi2Sf, glmFit, multinomialFit, nbFit, normalP2, ordinalFit } from '../src/core/statsModels';

const ref = JSON.parse(readFileSync(new URL('./fixtures/statsModels.json', import.meta.url), 'utf8'));
function good<T extends object>(r: T | { error: string }): T { if ('error' in r) throw new Error(r.error); return r; }
const close = (a: number, b: number, tol: number, what: string) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: ${a} vs ${b}`);

test('normal and chi-square tails match SciPy', () => {
  close(normalP2(1.96), 0.04999579, 1e-6, 'z=1.96');
  close(normalP2(0), 1, 1e-7, 'z=0');
  close(normalP2(3.3), 0.00096703, 1e-5, 'z=3.3');
  close(chi2Sf(3.84, 1), 0.050043521, 1e-6, 'chi2(1)');
  close(chi2Sf(10, 5), 0.075235246, 1e-6, 'chi2(5)');
  close(chi2Sf(40, 12), 7.2e-5, 0.02, 'chi2(12)');
});

test('Poisson regression equals scikit-learn / independent IRLS (coefficients, standard errors, deviance, log-likelihood)', () => {
  const r = good(glmFit(ref.pois.X, ref.pois.y, { family: 'poisson' }));
  r.coefs.forEach((c, j) => { close(c.est, ref.pois.b[j], 1e-6, 'b' + j); close(c.se, ref.pois.se[j], 1e-6, 'se' + j); });
  close(r.deviance, ref.pois.dev, 1e-6, 'deviance');
  close(r.logLik, ref.pois.ll, 1e-6, 'logLik');
  assert.ok(r.converged);
  assert.ok(r.nullDeviance > r.deviance);
  assert.ok(r.dispersion > 0.6 && r.dispersion < 1.5, 'data are truly Poisson, so no overdispersion');
  assert.equal(r.coefs[0].name, '(Intercept)');
});

test('Poisson rate model with an exposure offset', () => {
  const r = good(glmFit(ref.poisoff.X, ref.poisoff.y, { family: 'poisson', offset: ref.poisoff.off }));
  r.coefs.forEach((c, j) => { close(c.est, ref.poisoff.b[j], 1e-6, 'b' + j); close(c.se, ref.poisoff.se[j], 1e-6, 'se' + j); });
  close(r.deviance, ref.poisoff.dev, 1e-6, 'deviance');
});

test('logistic regression (0/1) equals scikit-learn without penalty', () => {
  const r = good(glmFit(ref.logit.X, ref.logit.y, { family: 'binomial' }));
  r.coefs.forEach((c, j) => { close(c.est, ref.logit.b[j], 1e-5, 'b' + j); close(c.se, ref.logit.se[j], 1e-5, 'se' + j); });
  close(r.logLik, ref.logit.ll, 1e-6, 'logLik');
  assert.ok(r.pseudoR2 > 0 && r.pseudoR2 < 1);
  close(r.coefs[1].ratio, Math.exp(ref.logit.b[1]), 1e-5, 'odds ratio');
  assert.ok(r.coefs[1].lo < r.coefs[1].ratio && r.coefs[1].ratio < r.coefs[1].hi);
});

test('binomial regression with a number of trials per row', () => {
  const r = good(glmFit(ref.trials.X, ref.trials.k, { family: 'binomial', trials: ref.trials.m }));
  r.coefs.forEach((c, j) => { close(c.est, ref.trials.b[j], 1e-6, 'b' + j); close(c.se, ref.trials.se[j], 1e-6, 'se' + j); });
});

test('multinomial logistic regression equals scikit-learn (reference class = first label)', () => {
  const r = good(multinomialFit(ref.multi.X, ref.multi.labels));
  assert.deepEqual(r.classes, ['a', 'b', 'c']);
  const flat = r.blocks.flatMap((b) => b.coefs.map((c) => c.est));
  flat.forEach((v, j) => close(v, ref.multi.b[j], 2e-3, 'b' + j));
  close(r.logLik, ref.multi.ll, 1e-6, 'logLik');
  close(r.accuracy, ref.multi.acc, 1e-9, 'accuracy');
  assert.ok(r.converged && r.pseudoR2 > 0);
  r.probs.forEach((p) => close(p.reduce((a, b) => a + b, 0), 1, 1e-9, 'row sums to 1'));
});

test('bad input gives an error, not a crash', () => {
  assert.ok('error' in glmFit([[1]], [1], { family: 'poisson' }));
  assert.ok('error' in glmFit([[1], [2], [3]], [-1, 2, 3], { family: 'poisson' }));
  assert.ok('error' in glmFit([[1], [2], [3], [4]], [0, 2, 1, 1], { family: 'binomial' }));
  assert.ok('error' in multinomialFit([[1], [2], [3], [4]], ['a', 'b', 'a', 'b']));
  // the same column twice: singular
  const X = Array.from({ length: 20 }, (_, i) => [i, i]);
  assert.ok('error' in glmFit(X, X.map((_, i) => i % 5), { family: 'poisson' }));
});

test('ordinal (proportional-odds) logistic regression equals an independent scipy optimisation', () => {
  const o = JSON.parse(readFileSync(new URL('./fixtures/ordinal.json', import.meta.url), 'utf8'));
  const r = good(ordinalFit(o.X, o.y, ['0', '1', '2', '3'], ['x1', 'x2']));
  assert.ok(r.converged);
  r.thresholds.forEach((t, k) => { close(t.est, o.th[k], 1e-4, 'theta' + k); close(t.se, o.se[k], 2e-3, 'se theta' + k); });
  r.coefs.forEach((c, j) => { close(c.est, o.b[j], 1e-4, 'b' + j); close(c.se, o.se[3 + j], 2e-3, 'se b' + j); });
  close(r.logLik, o.ll, 1e-6, 'logLik');
  assert.ok(r.coefs[0].ratio > 1 && r.coefs[1].ratio < 1);
  assert.ok('error' in ordinalFit(o.X, o.y, ['0', '1'], ['x1', 'x2']));
});

test('negative-binomial regression equals an independent scipy maximum likelihood (θ, coefficients, standard errors, log-likelihood)', () => {
  const o = JSON.parse(readFileSync(new URL('./fixtures/nbinom.json', import.meta.url), 'utf8'));
  const r = nbFit(o.X, o.y, { names: ['x1', 'x2'] });
  if ('error' in r) throw new Error(r.error);
  assert.ok(r.converged);
  r.coefs.forEach((c, j) => { close(c.est, o.b[j], 1e-4, 'b' + j); close(c.se, o.se[j], 1e-4, 'se' + j); });
  close(r.theta, o.th, 1e-3, 'theta');
  close(r.logLik, o.ll, 1e-6, 'logLik');
  close(r.poissonLogLik, o.llp, 1e-4, 'poisson logLik');
  assert.ok(r.aic < r.poissonAic, 'overdispersed data: NB beats Poisson');
  assert.ok(!r.poissonLike);
  assert.ok('error' in nbFit(o.X, o.y.map((v: number, i: number) => (i === 0 ? 1.5 : v))), 'non-integer counts refused');
});

test('negative-binomial regression on Poisson-like counts reports θ at its limit and the same fit as Poisson', () => {
  let seed = 9;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const X = Array.from({ length: 200 }, () => [rnd() * 2]);
  const y = X.map((r) => { const L = Math.exp(0.3 + 0.8 * r[0]); let k = 0, p = 1; const e = Math.exp(-L); p = rnd(); let c = e, cum = e; while (p > cum && k < 200) { k++; c *= L / k; cum += c; } return k; });
  const nb = nbFit(X, y);
  const po = glmFit(X, y, { family: 'poisson' });
  if ('error' in nb || 'error' in po) throw new Error('fit failed');
  assert.ok(nb.theta > 50, 'θ is large for Poisson data');
  close(nb.coefs[1].est, po.coefs[1].est, 0.05, 'slope close to Poisson');
});

test('Brant test of proportional odds equals an independent numpy implementation (data that follow it, and data that do not)', () => {
  const fx = JSON.parse(readFileSync(new URL('./fixtures/brant.json', import.meta.url), 'utf8')) as Record<string, { X: number[][]; rank: number[]; K: number; ref: { omnibus: [number, number, number]; vars: [number, number, number][] } }>;
  for (const name of ['po', 'nonpo']) {
    const d = fx[name];
    const order = Array.from({ length: d.K }, (_, i) => `c${i}`);
    const r = brantTest(d.X, d.rank.map((k) => `c${k}`), order, ['x1', 'x2', 'x3']);
    if ('error' in r) throw new Error(r.error);
    close(r.omnibus.chi2, d.ref.omnibus[0], 1e-5, `${name} omnibus`);
    assert.equal(r.omnibus.df, d.ref.omnibus[1]);
    d.ref.vars.forEach((v, i) => { close(r.vars[i].chi2, v[0], 1e-5, `${name} x${i + 1}`); assert.equal(r.vars[i].df, v[1]); });
  }
  const po = fx.po, non = fx.nonpo;
  const ord = ['c0', 'c1', 'c2', 'c3'];
  const a = brantTest(po.X, po.rank.map((k) => `c${k}`), ord);
  const b = brantTest(non.X, non.rank.map((k) => `c${k}`), ord);
  if ('error' in a || 'error' in b) throw new Error('fit');
  assert.ok(a.omnibus.p > 0.05, 'proportional data are not rejected');
  assert.ok(b.omnibus.p < 0.001 && b.vars[0].p < 0.001, 'non-proportional data are rejected, and x1 is the one');
  assert.ok('error' in brantTest([[1], [2]], ['a', 'b'], ['a', 'b']), 'two categories: no test');
});
