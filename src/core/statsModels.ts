// Generalised linear models (Poisson and binomial, canonical links) and multinomial logistic regression.
// Plain TypeScript, no dependencies. Checked against scikit-learn / SciPy in tests/statsModels.test.ts.

export type Matrix = number[][];

/** Inverse of a symmetric positive-definite matrix (Gauss-Jordan with partial pivoting); null when singular. */
export function invert(a: Matrix): Matrix | null {
  const n = a.length;
  const m = a.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
    if (Math.abs(m[p][c]) < 1e-12) return null;
    [m[c], m[p]] = [m[p], m[c]];
    const d = m[c][c];
    for (let j = 0; j < 2 * n; j++) m[c][j] /= d;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = m[r][c];
      if (f === 0) continue;
      for (let j = 0; j < 2 * n; j++) m[r][j] -= f * m[c][j];
    }
  }
  return m.map((r) => r.slice(n));
}

function erfc(x: number): number {
  // Numerical Recipes erfcc (fractional error < 1.2e-7) refined by one series/continued-fraction step is overkill here; use the W. J. Cody-style rational form via exp
  const z = Math.abs(x);
  const t = 1 / (1 + 0.5 * z);
  const r = t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
  return x >= 0 ? r : 2 - r;
}
/** two-sided p-value of a standard normal statistic */
export function normalP2(z: number): number { return erfc(Math.abs(z) / Math.SQRT2); }
/** upper tail of the chi-square distribution (regularised incomplete gamma) */
export function chi2Sf(x: number, k: number): number {
  if (x <= 0) return 1;
  const a = k / 2, xx = x / 2;
  const lg = lgamma(a);
  if (xx < a + 1) {
    let sum = 1 / a, term = sum;
    for (let n = 1; n < 500; n++) { term *= xx / (a + n); sum += term; if (Math.abs(term) < Math.abs(sum) * 1e-15) break; }
    return Math.max(0, Math.min(1, 1 - sum * Math.exp(-xx + a * Math.log(xx) - lg)));
  }
  let b = xx + 1 - a, c = 1 / 1e-300, d = 1 / b, h = d;
  for (let i = 1; i < 500; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300;
    c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-15) break;
  }
  return Math.max(0, Math.min(1, Math.exp(-xx + a * Math.log(xx) - lg) * h));
}
function lgamma(z: number): number {
  const g = 7, c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (z < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * z))) - lgamma(1 - z);
  z -= 1;
  let x = c[0];
  for (let i = 1; i < g + 2; i++) x += c[i] / (z + i);
  const t = z + g + 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
}

export interface Coef { name: string; est: number; se: number; z: number; p: number; ratio: number; lo: number; hi: number }

export interface GlmResult {
  family: 'poisson' | 'binomial';
  coefs: Coef[];
  n: number;
  /** residual and null deviance */
  deviance: number;
  nullDeviance: number;
  df: number;
  aic: number;
  logLik: number;
  /** Pearson chi-square / residual df: clearly above 1 means more spread than a Poisson/binomial model allows */
  dispersion: number;
  iterations: number;
  converged: boolean;
  /** McFadden pseudo R² */
  pseudoR2: number;
  fitted: number[];
}

export interface GlmOptions {
  family: 'poisson' | 'binomial';
  /** add an intercept column (default true) */
  intercept?: boolean;
  names?: string[];
  /** log-exposure for Poisson rates (e.g. log of person-years) */
  offset?: number[];
  /** binomial: number of trials per row (default 1, so y is 0/1) */
  trials?: number[];
  maxIter?: number;
}

function ylogy(y: number, mu: number): number { return y > 0 ? y * Math.log(y / mu) : 0; }

/** Fits a Poisson (log link) or binomial (logit link) GLM by iteratively reweighted least squares. */
export function glmFit(X: Matrix, y: number[], o: GlmOptions): GlmResult | { error: string } {
  const n = y.length;
  if (n === 0 || X.length !== n) return { error: 'empty' };
  const intercept = o.intercept !== false;
  const A = X.map((r) => (intercept ? [1, ...r] : [...r]));
  const p = A[0].length;
  if (n <= p) return { error: 'too few rows' };
  const names = [...(intercept ? ['(Intercept)'] : []), ...(o.names ?? X[0].map((_, j) => `x${j + 1}`))];
  const m = o.trials ?? y.map(() => 1);
  const off = o.offset ?? y.map(() => 0);
  const pois = o.family === 'poisson';
  if (pois && y.some((v) => v < 0 || !Number.isFinite(v))) return { error: 'negative counts' };
  if (!pois && y.some((v, i) => v < 0 || v > m[i])) return { error: 'bad proportions' };
  // start values
  const ybar = pois ? Math.max(y.reduce((a, b) => a + b, 0) / n, 0.1) : 0;
  let mu = y.map((v, i) => (pois ? (v + ybar) / 2 : (v + 0.5) / (m[i] + 1) * m[i]));
  let eta = mu.map((v, i) => (pois ? Math.log(v) : Math.log((v / m[i]) / (1 - v / m[i]))) );
  let beta: number[] = new Array(p).fill(0);
  let dev = Infinity;
  let it = 0;
  let converged = false;
  let cov: Matrix | null = null;
  const maxIter = o.maxIter ?? 50;
  for (it = 1; it <= maxIter; it++) {
    const w: number[] = [], z: number[] = [];
    for (let i = 0; i < n; i++) {
      if (pois) { w[i] = mu[i]; z[i] = eta[i] - off[i] + (y[i] - mu[i]) / mu[i]; }
      else { const pr = mu[i] / m[i]; w[i] = m[i] * pr * (1 - pr); z[i] = eta[i] + (y[i] - mu[i]) / Math.max(w[i], 1e-12); }
    }
    const XtWX: Matrix = Array.from({ length: p }, () => new Array(p).fill(0));
    const XtWz: number[] = new Array(p).fill(0);
    for (let i = 0; i < n; i++) {
      const wi = w[i];
      for (let a = 0; a < p; a++) {
        XtWz[a] += A[i][a] * wi * z[i];
        for (let b = a; b < p; b++) XtWX[a][b] += A[i][a] * wi * A[i][b];
      }
    }
    for (let a = 0; a < p; a++) for (let b = 0; b < a; b++) XtWX[a][b] = XtWX[b][a];
    const inv = invert(XtWX);
    if (!inv) return { error: 'singular' };
    cov = inv;
    beta = inv.map((row) => row.reduce((s, v, j) => s + v * XtWz[j], 0));
    eta = A.map((r, i) => r.reduce((s, v, j) => s + v * beta[j], 0) + (pois ? off[i] : 0));
    mu = eta.map((e, i) => {
      if (pois) return Math.exp(Math.min(e, 700));
      return m[i] / (1 + Math.exp(-e));
    });
    let d = 0;
    for (let i = 0; i < n; i++) {
      if (pois) d += 2 * (ylogy(y[i], mu[i]) - (y[i] - mu[i]));
      else d += 2 * (ylogy(y[i], mu[i]) + ylogy(m[i] - y[i], m[i] - mu[i]));
    }
    if (Math.abs(d - dev) / (Math.abs(d) + 0.1) < 1e-10) { dev = d; converged = true; break; }
    dev = d;
    if (!Number.isFinite(dev)) return { error: 'diverged' };
  }
  if (!cov) return { error: 'singular' };
  // null model
  let nullDev: number, llNull: number;
  const sy = y.reduce((a, b) => a + b, 0);
  if (pois) {
    const sOff = off.reduce((a, b) => a + Math.exp(b), 0);
    const mu0 = off.map((b) => (sy / sOff) * Math.exp(b));
    nullDev = 0;
    for (let i = 0; i < n; i++) nullDev += 2 * (ylogy(y[i], mu0[i]) - (y[i] - mu0[i]));
  } else {
    const sm = m.reduce((a, b) => a + b, 0);
    const pr = sy / sm;
    nullDev = 0;
    for (let i = 0; i < n; i++) nullDev += 2 * (ylogy(y[i], pr * m[i]) + ylogy(m[i] - y[i], (1 - pr) * m[i]));
  }
  // log-likelihoods (saturated terms included, as in standard software)
  const ll = (muV: number[]): number => {
    let s = 0;
    for (let i = 0; i < n; i++) {
      if (pois) s += y[i] * Math.log(Math.max(muV[i], 1e-300)) - muV[i] - lgamma(y[i] + 1);
      else {
        const pr = muV[i] / m[i];
        s += lgamma(m[i] + 1) - lgamma(y[i] + 1) - lgamma(m[i] - y[i] + 1) + (y[i] > 0 ? y[i] * Math.log(pr) : 0) + (m[i] - y[i] > 0 ? (m[i] - y[i]) * Math.log(1 - pr) : 0);
      }
    }
    return s;
  };
  const logLik = ll(mu);
  llNull = logLik - (nullDev - dev) / 2;
  const coefs: Coef[] = beta.map((b, j) => {
    const se = Math.sqrt(Math.max(cov![j][j], 0));
    const zv = b / se;
    return { name: names[j], est: b, se, z: zv, p: normalP2(zv), ratio: Math.exp(b), lo: Math.exp(b - 1.959963984540054 * se), hi: Math.exp(b + 1.959963984540054 * se) };
  });
  let pear = 0;
  for (let i = 0; i < n; i++) pear += pois ? (y[i] - mu[i]) ** 2 / mu[i] : (y[i] - mu[i]) ** 2 / (m[i] * (mu[i] / m[i]) * (1 - mu[i] / m[i]));
  const df = n - p;
  return { family: o.family, coefs, n, deviance: dev, nullDeviance: nullDev, df, aic: -2 * logLik + 2 * p, logLik, dispersion: pear / df, iterations: it, converged, pseudoR2: 1 - logLik / llNull, fitted: mu };
}

// ---------------------------------------------------------------- multinomial logistic regression

export interface MultinomialResult {
  /** class labels; the first one is the reference */
  classes: string[];
  /** one block of coefficients per non-reference class */
  blocks: { cls: string; coefs: Coef[] }[];
  n: number;
  logLik: number;
  nullLogLik: number;
  aic: number;
  pseudoR2: number;
  iterations: number;
  converged: boolean;
  /** predicted class probabilities per row */
  probs: number[][];
  /** share of rows whose most probable class is the observed one */
  accuracy: number;
}

/** Multinomial (softmax) regression without penalty: Newton-Raphson on the full Hessian. Class 0 (first label) is the reference. */
export function multinomialFit(X: Matrix, labels: string[], opts: { names?: string[]; maxIter?: number } = {}): MultinomialResult | { error: string } {
  const n = labels.length;
  const classes = [...new Set(labels)].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const K = classes.length;
  if (K < 3) return { error: 'needs at least three classes' };
  const A = X.map((r) => [1, ...r]);
  const p = A[0].length;
  if (n <= p * (K - 1)) return { error: 'too few rows' };
  const yi = labels.map((l) => classes.indexOf(l));
  const names = ['(Intercept)', ...(opts.names ?? X[0].map((_, j) => `x${j + 1}`))];
  const q = p * (K - 1);
  let B: number[] = new Array(q).fill(0);
  const probsOf = (b: number[]): number[][] => A.map((r) => {
    const eta = [0];
    for (let k = 1; k < K; k++) { let s = 0; for (let j = 0; j < p; j++) s += r[j] * b[(k - 1) * p + j]; eta.push(s); }
    const mx = Math.max(...eta);
    const e = eta.map((v) => Math.exp(v - mx));
    const t = e.reduce((a, c) => a + c, 0);
    return e.map((v) => v / t);
  });
  const llOf = (pr: number[][]): number => pr.reduce((s, r, i) => s + Math.log(Math.max(r[yi[i]], 1e-300)), 0);
  let pr = probsOf(B);
  let ll = llOf(pr);
  let converged = false;
  let it = 0;
  let cov: Matrix | null = null;
  for (it = 1; it <= (opts.maxIter ?? 100); it++) {
    const g: number[] = new Array(q).fill(0);
    const H: Matrix = Array.from({ length: q }, () => new Array(q).fill(0));
    for (let i = 0; i < n; i++) {
      for (let k = 1; k < K; k++) {
        const rk = (yi[i] === k ? 1 : 0) - pr[i][k];
        for (let a = 0; a < p; a++) g[(k - 1) * p + a] += rk * A[i][a];
        for (let l = 1; l < K; l++) {
          const w = pr[i][k] * ((k === l ? 1 : 0) - pr[i][l]);
          if (w === 0) continue;
          for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) H[(k - 1) * p + a][(l - 1) * p + b] += w * A[i][a] * A[i][b];
        }
      }
    }
    const inv = invert(H);
    if (!inv) return { error: 'singular (a class may be perfectly separated)' };
    cov = inv;
    const step = inv.map((row) => row.reduce((s, v, j) => s + v * g[j], 0));
    // step halving keeps the likelihood from getting worse
    let t = 1;
    let nb = B.map((v, j) => v + step[j]);
    let npr = probsOf(nb);
    let nll = llOf(npr);
    while (nll < ll - 1e-12 && t > 1e-4) { t /= 2; nb = B.map((v, j) => v + t * step[j]); npr = probsOf(nb); nll = llOf(npr); }
    const done = Math.abs(nll - ll) < 1e-10;
    B = nb; pr = npr; ll = nll;
    if (done) { converged = true; break; }
  }
  if (!cov) return { error: 'singular' };
  const counts = classes.map((_, k) => yi.filter((v) => v === k).length);
  const nullLogLik = counts.reduce((s, c) => s + (c > 0 ? c * Math.log(c / n) : 0), 0);
  const blocks = classes.slice(1).map((cls, k0) => ({
    cls,
    coefs: names.map((nm, j) => {
      const idx = k0 * p + j;
      const b = B[idx];
      const se = Math.sqrt(Math.max(cov![idx][idx], 0));
      const z = b / se;
      return { name: nm, est: b, se, z, p: normalP2(z), ratio: Math.exp(b), lo: Math.exp(b - 1.959963984540054 * se), hi: Math.exp(b + 1.959963984540054 * se) };
    }),
  }));
  const acc = pr.filter((r, i) => r.indexOf(Math.max(...r)) === yi[i]).length / n;
  return { classes, blocks, n, logLik: ll, nullLogLik, aic: -2 * ll + 2 * q, pseudoR2: 1 - ll / nullLogLik, iterations: it, converged, probs: pr, accuracy: acc };
}

// ---------------------------------------------------------------- ordinal (proportional-odds) logistic regression

export interface OrdinalResult {
  /** categories from lowest to highest */
  levels: string[];
  /** slope coefficients (a positive one pushes towards the higher categories); ratio = odds ratio */
  coefs: Coef[];
  /** K-1 cut-points */
  thresholds: { name: string; est: number; se: number }[];
  n: number;
  logLik: number;
  nullLogLik: number;
  aic: number;
  pseudoR2: number;
  iterations: number;
  converged: boolean;
}

const sig = (z: number): number => 1 / (1 + Math.exp(-z));

/**
 * Proportional-odds model: P(y ≤ k) = logistic(θ_k − xβ). Newton's method on the log-likelihood (analytic gradient, Hessian from
 * differences of the gradient). `ordered` lists the categories from lowest to highest.
 */
export function ordinalFit(X: Matrix, labels: string[], ordered: string[], names?: string[], maxIter = 100): OrdinalResult | { error: string } {
  const n = labels.length;
  const K = ordered.length;
  if (K < 3) return { error: 'needs at least three ordered categories' };
  const p = X[0]?.length ?? 0;
  if (p < 1) return { error: 'no predictor' };
  const yi = labels.map((l) => ordered.indexOf(l));
  if (yi.some((v) => v < 0)) return { error: 'unknown category' };
  if (n <= p + K - 1) return { error: 'too few rows' };
  if (new Set(yi).size < K) return { error: 'a category has no rows' };
  const q = K - 1 + p;
  const eta = (b: number[]): number[] => X.map((r) => r.reduce((s, v, j) => s + v * b[K - 1 + j], 0));
  const cuts = (b: number[], i: number, e: number[]): [number, number] => {
    const c = yi[i];
    return [c === 0 ? 0 : sig(b[c - 1] - e[i]), c === K - 1 ? 1 : sig(b[c] - e[i])];
  };
  const llOf = (b: number[]): number => {
    for (let k = 1; k < K - 1; k++) if (!(b[k] > b[k - 1])) return -Infinity;
    const e = eta(b);
    let s = 0;
    for (let i = 0; i < n; i++) { const [lo, hi] = cuts(b, i, e); s += Math.log(Math.max(hi - lo, 1e-300)); }
    return s;
  };
  const grad = (b: number[]): number[] => {
    const e = eta(b);
    const g = new Array(q).fill(0);
    for (let i = 0; i < n; i++) {
      const c = yi[i];
      const [lo, hi] = cuts(b, i, e);
      const pr = Math.max(hi - lo, 1e-300);
      const fHi = c === K - 1 ? 0 : hi * (1 - hi);
      const fLo = c === 0 ? 0 : lo * (1 - lo);
      if (c < K - 1) g[c] += fHi / pr;
      if (c > 0) g[c - 1] -= fLo / pr;
      for (let j = 0; j < p; j++) g[K - 1 + j] -= X[i][j] * (fHi - fLo) / pr;
    }
    return g;
  };
  const hess = (b: number[]): Matrix => {
    const H: Matrix = Array.from({ length: q }, () => new Array(q).fill(0));
    for (let a = 0; a < q; a++) {
      const h = 1e-5 * Math.max(1, Math.abs(b[a]));
      const bp = [...b]; bp[a] += h;
      const bm = [...b]; bm[a] -= h;
      const gp = grad(bp), gm = grad(bm);
      for (let c = 0; c < q; c++) H[c][a] = (gp[c] - gm[c]) / (2 * h);
    }
    return H.map((r, i) => r.map((v, j) => (v + H[j][i]) / 2));
  };
  // start: thresholds from the cumulative shares, slopes 0
  const share = ordered.map((_, k) => yi.filter((v) => v <= k).length / n);
  let b = [...share.slice(0, K - 1).map((s) => Math.log(s / (1 - s))), ...new Array(p).fill(0)];
  for (let k = 1; k < K - 1; k++) if (b[k] <= b[k - 1]) b[k] = b[k - 1] + 0.1;
  let ll = llOf(b);
  let converged = false;
  let it = 0;
  let info: Matrix | null = null;
  for (it = 1; it <= maxIter; it++) {
    const g = grad(b);
    const H = hess(b);
    const inv = invert(H.map((r) => r.map((v) => -v)));
    if (!inv) return { error: 'singular (a predictor may separate the categories perfectly)' };
    info = inv;
    const step = inv.map((row) => row.reduce((s, v, j) => s + v * g[j], 0));
    let t = 1;
    let nb = b.map((v, j) => v + step[j]);
    let nll = llOf(nb);
    while (!(nll >= ll - 1e-12) && t > 1e-6) { t /= 2; nb = b.map((v, j) => v + t * step[j]); nll = llOf(nb); }
    const done = Math.abs(nll - ll) < 1e-11 && Math.max(...step.map(Math.abs)) * t < 1e-7;
    b = nb; ll = nll;
    if (done) { converged = true; break; }
  }
  const cov = invert(hess(b).map((r) => r.map((v) => -v))) ?? info;
  if (!cov) return { error: 'singular' };
  const counts = ordered.map((_, k) => yi.filter((v) => v === k).length);
  const nullLogLik = counts.reduce((s, c) => s + c * Math.log(c / n), 0);
  const nm = names ?? X[0].map((_, j) => `x${j + 1}`);
  const coefs: Coef[] = nm.map((name, j) => {
    const idx = K - 1 + j;
    const est = b[idx];
    const se = Math.sqrt(Math.max(cov[idx][idx], 0));
    const z = est / se;
    return { name, est, se, z, p: normalP2(z), ratio: Math.exp(est), lo: Math.exp(est - 1.959963984540054 * se), hi: Math.exp(est + 1.959963984540054 * se) };
  });
  return {
    levels: ordered, coefs,
    thresholds: ordered.slice(0, K - 1).map((l, k) => ({ name: `${l}|${ordered[k + 1]}`, est: b[k], se: Math.sqrt(Math.max(cov[k][k], 0)) })),
    n, logLik: ll, nullLogLik, aic: -2 * ll + 2 * q, pseudoR2: 1 - ll / nullLogLik, iterations: it, converged,
  };
}

// ---------------------------------------------------------------- negative-binomial regression (overdispersed counts)

export interface NbResult {
  coefs: Coef[];
  /** size parameter θ: variance = μ + μ²/θ. Large θ means "like Poisson". */
  theta: number;
  n: number;
  logLik: number;
  /** AIC counts θ as a parameter */
  aic: number;
  /** log-likelihood and AIC of the plain Poisson model on the same data, to compare */
  poissonLogLik: number;
  poissonAic: number;
  /** the data is not more spread than Poisson: θ ran to its upper limit */
  poissonLike: boolean;
  iterations: number;
  converged: boolean;
}

const nbLogLik = (y: number[], mu: number[], th: number): number => {
  let s = 0;
  for (let i = 0; i < y.length; i++) {
    s += lgamma(y[i] + th) - lgamma(th) - lgamma(y[i] + 1) + th * Math.log(th / (th + mu[i])) + (y[i] > 0 ? y[i] * Math.log(mu[i] / (th + mu[i])) : 0);
  }
  return s;
};

/** Negative-binomial (NB2, log link) by alternating IRLS for the coefficients and a 1-D search for θ; standard errors with θ fixed (as R's glm.nb). */
export function nbFit(X: Matrix, y: number[], o: { names?: string[]; maxIter?: number } = {}): NbResult | { error: string } {
  const n = y.length;
  if (n === 0 || X.length !== n) return { error: 'empty' };
  if (y.some((v) => v < 0 || !Number.isInteger(v) || !Number.isFinite(v))) return { error: 'counts must be whole numbers, zero or more' };
  const A = X.map((r) => [1, ...r]);
  const p = A[0].length;
  if (n <= p) return { error: 'too few rows' };
  const pois = glmFit(X, y, { family: 'poisson', names: o.names });
  if ('error' in pois) return { error: pois.error };
  const LO = Math.log(1e-3), HI = Math.log(1e6);
  let mu = pois.fitted.map((v) => Math.max(v, 1e-8));
  let beta = pois.coefs.map((c) => c.est);
  let th = 1;
  const bestTheta = (m: number[]): number => {
    let a = LO, b = HI;
    const g = (1 + Math.sqrt(5)) / 2;
    let c = b - (b - a) / g, d = a + (b - a) / g;
    let fc = nbLogLik(y, m, Math.exp(c)), fd = nbLogLik(y, m, Math.exp(d));
    for (let i = 0; i < 90; i++) {
      if (fc > fd) { b = d; d = c; fd = fc; c = b - (b - a) / g; fc = nbLogLik(y, m, Math.exp(c)); }
      else { a = c; c = d; fc = fd; d = a + (b - a) / g; fd = nbLogLik(y, m, Math.exp(d)); }
    }
    const t = Math.exp((a + b) / 2);
    // the likelihood may still rise at the upper limit: then the counts are Poisson-like
    return nbLogLik(y, m, Math.exp(HI)) >= nbLogLik(y, m, t) - 1e-9 ? Math.exp(HI) : t;
  };
  th = bestTheta(mu);
  let ll = nbLogLik(y, mu, th);
  const maxIter = o.maxIter ?? 100;
  let converged = false;
  let it = 0;
  let cov: Matrix | null = null;
  for (it = 1; it <= maxIter; it++) {
    const eta = A.map((r) => r.reduce((s, v, j) => s + v * beta[j], 0));
    const w = mu.map((m) => m / (1 + m / th));
    const z = eta.map((e, i) => e + (y[i] - mu[i]) / mu[i]);
    const XtWX: Matrix = Array.from({ length: p }, () => new Array(p).fill(0));
    const XtWz: number[] = new Array(p).fill(0);
    for (let i = 0; i < n; i++) for (let a = 0; a < p; a++) { XtWz[a] += A[i][a] * w[i] * z[i]; for (let b = a; b < p; b++) XtWX[a][b] += A[i][a] * w[i] * A[i][b]; }
    for (let a = 0; a < p; a++) for (let b = 0; b < a; b++) XtWX[a][b] = XtWX[b][a];
    const inv = invert(XtWX);
    if (!inv) return { error: 'singular' };
    cov = inv;
    beta = inv.map((row) => row.reduce((s, v, j) => s + v * XtWz[j], 0));
    mu = A.map((r) => Math.max(Math.exp(Math.min(r.reduce((s, v, j) => s + v * beta[j], 0), 700)), 1e-8));
    th = bestTheta(mu);
    const nll = nbLogLik(y, mu, th);
    if (!Number.isFinite(nll)) return { error: 'diverged' };
    const done = Math.abs(nll - ll) < 1e-10 * (Math.abs(nll) + 1);
    ll = nll;
    if (done) { converged = true; break; }
  }
  // covariance at the final estimates (θ fixed)
  const wF = mu.map((m) => m / (1 + m / th));
  const info: Matrix = Array.from({ length: p }, () => new Array(p).fill(0));
  for (let i = 0; i < n; i++) for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) info[a][b] += A[i][a] * wF[i] * A[i][b];
  cov = invert(info) ?? cov;
  if (!cov) return { error: 'singular' };
  const nm = ['(Intercept)', ...(o.names ?? X[0].map((_, j) => `x${j + 1}`))];
  const coefs: Coef[] = beta.map((est, j) => {
    const se = Math.sqrt(Math.max(cov![j][j], 0));
    const zz = est / se;
    return { name: nm[j], est, se, z: zz, p: normalP2(zz), ratio: Math.exp(est), lo: Math.exp(est - 1.959963984540054 * se), hi: Math.exp(est + 1.959963984540054 * se) };
  });
  return { coefs, theta: th, n, logLik: ll, aic: -2 * ll + 2 * (p + 1), poissonLogLik: pois.logLik, poissonAic: pois.aic, poissonLike: th >= Math.exp(HI) * 0.999, iterations: it, converged };
}

export interface BrantResult {
  /** all predictors together */
  omnibus: { chi2: number; df: number; p: number };
  /** one test per predictor: does its slope differ between the cut-points? */
  vars: { name: string; chi2: number; df: number; p: number }[];
}

/**
 * Brant test of the proportional-odds assumption: the K−1 binary logistic fits (y ≤ k) should have the same slopes.
 * Wald test on the differences of the slopes, with the joint covariance of the fits
 * Cov(b_j, b_k) = (X'W_jX)⁻¹ X'diag(π_j(1−π_k))X (X'W_kX)⁻¹ for j < k (π = cumulative probabilities).
 */
export function brantTest(X: Matrix, labels: string[], ordered: string[], names?: string[]): BrantResult | { error: string } {
  const n = labels.length, K = ordered.length, p = X[0]?.length ?? 0;
  if (K < 3) return { error: 'needs at least three ordered categories' };
  if (p < 1) return { error: 'no predictor' };
  const rank = labels.map((l) => ordered.indexOf(l));
  if (rank.some((v) => v < 0)) return { error: 'unknown category' };
  const Z = X.map((r) => [1, ...r]);
  const q = p + 1, m = K - 1;
  const B: number[][] = [], PI: number[][] = [], HI: Matrix[] = [];
  const info = (w: number[]): Matrix => {
    const H: Matrix = Array.from({ length: q }, () => new Array(q).fill(0));
    for (let i = 0; i < n; i++) for (let a = 0; a < q; a++) { const za = Z[i][a] * w[i]; for (let c = a; c < q; c++) H[a][c] += za * Z[i][c]; }
    for (let a = 0; a < q; a++) for (let c = 0; c < a; c++) H[a][c] = H[c][a];
    return H;
  };
  for (let k = 0; k < m; k++) {
    const y = rank.map((r) => (r <= k ? 1 : 0));
    if (!y.includes(1) || !y.includes(0)) return { error: 'a cut-point has no rows on one side' };
    let b = new Array(q).fill(0);
    let pi: number[] = new Array(n).fill(0.5);
    for (let it = 0; it < 100; it++) {
      pi = Z.map((r) => sig(r.reduce((s, v, j) => s + v * b[j], 0)));
      const w = pi.map((v) => v * (1 - v));
      const Hi = invert(info(w));
      if (!Hi) return { error: 'singular (a predictor is constant or collinear)' };
      const g = new Array(q).fill(0);
      for (let i = 0; i < n; i++) for (let a = 0; a < q; a++) g[a] += Z[i][a] * (y[i] - pi[i]);
      const d = Hi.map((row) => row.reduce((s, v, j) => s + v * g[j], 0));
      b = b.map((v, j) => v + d[j]);
      if (d.every((v) => Math.abs(v) < 1e-10)) break;
    }
    pi = Z.map((r) => sig(r.reduce((s, v, j) => s + v * b[j], 0)));
    const Hi = invert(info(pi.map((v) => v * (1 - v))));
    if (!Hi) return { error: 'singular (a predictor is constant or collinear)' };
    B.push(b); PI.push(pi); HI.push(Hi);
  }
  const mul = (A: Matrix, C: Matrix): Matrix => A.map((r) => C[0].map((_, j) => r.reduce((s, v, t) => s + v * C[t][j], 0)));
  const V: Matrix[][] = Array.from({ length: m }, () => new Array(m));
  for (let j = 0; j < m; j++) for (let k = j; k < m; k++) {
    const mid = j === k ? info(PI[j].map((v) => v * (1 - v))) : info(PI[j].map((v, i) => v * (1 - PI[k][i])));
    const c = mul(mul(HI[j], mid), HI[k]);
    V[j][k] = c;
    V[k][j] = c[0].map((_, a) => c.map((r) => r[a]));
  }
  const wald = (vars: number[]): { chi2: number; df: number; p: number } | null => {
    const idx = vars.map((v) => v + 1), r = idx.length, dim = r * (m - 1);
    const d: number[] = [];
    for (let k = 1; k < m; k++) for (const a of idx) d.push(B[0][a] - B[k][a]);
    const C: Matrix = Array.from({ length: dim }, () => new Array(dim).fill(0));
    for (let a = 1; a < m; a++) for (let c = 1; c < m; c++) for (let s = 0; s < r; s++) for (let t = 0; t < r; t++) {
      C[(a - 1) * r + s][(c - 1) * r + t] = V[0][0][idx[s]][idx[t]] - V[0][c][idx[s]][idx[t]] - V[a][0][idx[s]][idx[t]] + V[a][c][idx[s]][idx[t]];
    }
    const Ci = invert(C);
    if (!Ci) return null;
    const chi2 = d.reduce((s, v, i) => s + v * Ci[i].reduce((u, w, j) => u + w * d[j], 0), 0);
    return { chi2, df: dim, p: chi2Sf(Math.max(chi2, 0), dim) };
  };
  const omnibus = wald(Array.from({ length: p }, (_, i) => i));
  if (!omnibus) return { error: 'the test could not be computed' };
  const vars: BrantResult['vars'] = [];
  for (let v = 0; v < p; v++) { const w = wald([v]); if (w) vars.push({ name: names?.[v] ?? `x${v + 1}`, ...w }); }
  return { omnibus, vars };
}
