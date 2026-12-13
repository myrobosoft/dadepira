// Trendlines for charts: least-squares fits (linear, polynomial, exponential, logarithmic, power)
// and a simple moving average. Pure maths, no UI.

export type TrendKind = 'linear' | 'poly' | 'exp' | 'log' | 'power' | 'ma';
export const TREND_KINDS: TrendKind[] = ['linear', 'poly', 'exp', 'log', 'power', 'ma'];

export interface TrendSpec {
  kind: TrendKind;
  /** polynomial degree 2..6 (poly only) */
  order?: number;
  /** moving-average window 2..12 (ma only) */
  period?: number;
  equation?: boolean;
  r2?: boolean;
}

export interface TrendFit {
  /** y for a given x; NaN when the model is undefined there (e.g. log of x ≤ 0) */
  predict: (x: number) => number;
  /** coefficients in the model's own order (see `equation`) */
  coef: number[];
  r2: number | null;
  equation: string;
}

/** The x position of category i (0-based) — like Excel, categories count 1, 2, 3 … */
export const catX = (i: number) => i + 1;

export const clampOrder = (n: number | undefined) => Math.max(2, Math.min(6, Math.round(n ?? 2)));
export const clampPeriod = (n: number | undefined) => Math.max(2, Math.min(12, Math.round(n ?? 3)));

/** Solves A·x = b by Gaussian elimination with partial pivoting; null if singular. */
function solve(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r][n];
    for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k];
    x[r] = s / M[r][r];
  }
  return x;
}

/** Polynomial least squares; coefficients lowest power first. x is centred and scaled for stability. */
function polyFit(xs: number[], ys: number[], deg: number): number[] | null {
  const n = xs.length;
  if (n <= deg) return null;
  const mean = xs.reduce((a, b) => a + b, 0) / n;
  const scale = Math.max(...xs.map((x) => Math.abs(x - mean))) || 1;
  const u = xs.map((x) => (x - mean) / scale);
  const A: number[][] = Array.from({ length: deg + 1 }, () => new Array<number>(deg + 1).fill(0));
  const b = new Array<number>(deg + 1).fill(0);
  for (let i = 0; i < n; i++) {
    const pw: number[] = [1];
    for (let k = 1; k <= 2 * deg; k++) pw[k] = pw[k - 1] * u[i];
    for (let r = 0; r <= deg; r++) {
      b[r] += pw[r] * ys[i];
      for (let c = 0; c <= deg; c++) A[r][c] += pw[r + c];
    }
  }
  const cu = solve(A, b);
  if (!cu) return null;
  // expand p(u) with u = (x - mean)/scale back to powers of x
  let out = new Array<number>(deg + 1).fill(0);
  let term = [1]; // (x - mean)^k as coefficients in x
  for (let k = 0; k <= deg; k++) {
    const f = cu[k] / scale ** k;
    for (let j = 0; j < term.length; j++) out[j] += f * term[j];
    const next = new Array<number>(term.length + 1).fill(0);
    for (let j = 0; j < term.length; j++) { next[j] += -mean * term[j]; next[j + 1] += term[j]; }
    term = next;
  }
  out = out.slice(0, deg + 1);
  return out;
}

const horner = (c: number[], x: number) => c.reduceRight((acc, k) => acc * x + k, 0);

function r2Of(ys: number[], pred: number[]): number | null {
  const n = ys.length;
  const mean = ys.reduce((a, b) => a + b, 0) / n;
  let tot = 0, res = 0;
  for (let i = 0; i < n; i++) { tot += (ys[i] - mean) ** 2; res += (ys[i] - pred[i]) ** 2; }
  if (tot < 1e-12) return null;
  return Math.max(0, 1 - res / tot);
}

/** 4 significant digits, no exponent noise for ordinary sizes. */
export function numTxt(v: number): string {
  if (!Number.isFinite(v)) return '?';
  if (v === 0) return '0';
  const a = Math.abs(v);
  if (a >= 1e6 || a < 1e-3) return v.toExponential(3).replace(/\.?0+e/, 'e');
  return String(Number(v.toPrecision(4)));
}

function polyText(c: number[]): string {
  let s = 'y = ';
  let first = true;
  for (let k = c.length - 1; k >= 0; k--) {
    const v = c[k];
    if (Math.abs(v) < 1e-12 && !(k === 0 && first)) continue;
    const mag = numTxt(Math.abs(v));
    const part = k === 0 ? mag : `${mag === '1' ? '' : mag}x${k === 1 ? '' : `^${k}`}`;
    s += first ? (v < 0 ? '−' : '') + part : ` ${v < 0 ? '−' : '+'} ${part}`;
    first = false;
  }
  return first ? 'y = 0' : s;
}

/**
 * Fits a trend model to the points. Returns null when the data cannot support it
 * (too few points, all x equal, non-positive values for exp/power, …).
 * Not for moving averages — use `movingAverage`.
 */
export function fitTrend(xs: number[], ys: number[], spec: TrendSpec): TrendFit | null {
  const n = Math.min(xs.length, ys.length);
  if (n < 2 || spec.kind === 'ma') return null;
  if (new Set(xs.slice(0, n)).size < 2) return null;
  const X = xs.slice(0, n), Y = ys.slice(0, n);
  let fit: TrendFit | null = null;
  if (spec.kind === 'linear' || spec.kind === 'poly') {
    const deg = spec.kind === 'linear' ? 1 : clampOrder(spec.order);
    const c = polyFit(X, Y, deg);
    if (!c) return null;
    const predict = (x: number) => horner(c, x);
    fit = { predict, coef: c, r2: r2Of(Y, X.map(predict)), equation: polyText(c) };
  } else if (spec.kind === 'exp' || spec.kind === 'power') {
    // like Excel: every value must be positive, otherwise the model is not offered
    if (Y.some((y) => y <= 0) || (spec.kind === 'power' && X.some((x) => x <= 0))) return null;
    const keep = X.map((_, i) => i);
    const tx = keep.map((i) => (spec.kind === 'power' ? Math.log(X[i]) : X[i]));
    const ty = keep.map((i) => Math.log(Y[i]));
    if (new Set(tx).size < 2) return null;
    const c = polyFit(tx, ty, 1);
    if (!c) return null;
    const a = Math.exp(c[0]), b = c[1];
    const predict = spec.kind === 'exp' ? (x: number) => a * Math.exp(b * x) : (x: number) => (x > 0 ? a * x ** b : NaN);
    const equation = spec.kind === 'exp' ? `y = ${numTxt(a)}e^(${numTxt(b)}x)` : `y = ${numTxt(a)}x^${numTxt(b)}`;
    // like Excel, R² is measured on the transformed data
    const lp = tx.map((t) => c[0] + c[1] * t);
    fit = { predict, coef: [a, b], r2: r2Of(ty, lp), equation };
  } else if (spec.kind === 'log') {
    if (X.some((x) => x <= 0)) return null;
    const keep = X.map((_, i) => i);
    const tx = keep.map((i) => Math.log(X[i]));
    const ty = keep.map((i) => Y[i]);
    if (new Set(tx).size < 2) return null;
    const c = polyFit(tx, ty, 1);
    if (!c) return null;
    const predict = (x: number) => (x > 0 ? c[0] + c[1] * Math.log(x) : NaN);
    fit = { predict, coef: [c[1], c[0]], r2: r2Of(ty, tx.map((t) => c[0] + c[1] * t)), equation: `y = ${numTxt(c[1])}ln(x) ${c[0] < 0 ? '−' : '+'} ${numTxt(Math.abs(c[0]))}` };
  }
  return fit;
}

/**
 * Trailing moving average over `period` points; entries before the window is full are null.
 * A missing value (null) inside a window leaves that window empty.
 */
export function movingAverage(values: (number | null)[], period: number): (number | null)[] {
  const p = clampPeriod(period);
  return values.map((_, i) => {
    if (i < p - 1) return null;
    let s = 0;
    for (let k = i - p + 1; k <= i; k++) {
      const v = values[k];
      if (v === null) return null;
      s += v;
    }
    return s / p;
  });
}

/** Points (x, y) of one series ready for fitting; skips missing values. */
export function seriesPoints(values: (number | null)[]): { xs: number[]; ys: number[] } {
  const xs: number[] = [], ys: number[] = [];
  values.forEach((v, i) => { if (v !== null && Number.isFinite(v)) { xs.push(catX(i)); ys.push(v); } });
  return { xs, ys };
}

export const TREND_LABEL: Record<TrendKind, [string, string]> = {
  linear: ['Linear', 'خطی'],
  poly: ['Polynomial', 'چندجمله‌ای'],
  exp: ['Exponential', 'نمایی'],
  log: ['Logarithmic', 'لگاریتمی'],
  power: ['Power', 'توانی'],
  ma: ['Moving average', 'میانگین متحرک'],
};

export interface TrendCurve {
  /** points in data space (x = category position 1..n, may be fractional) */
  pts: { x: number; y: number }[];
  /** equation and/or R² text, '' when none is wanted or available */
  label: string;
}

const lab = (fit: TrendFit, spec: TrendSpec) => [spec.equation ? fit.equation : '', spec.r2 && fit.r2 !== null ? `R² = ${numTxt(fit.r2)}` : ''].filter(Boolean).join('   ');

/** The trend curve of one series over x ∈ [xMin, xMax] (categories 1..n), or null if it cannot be fitted. */
export function trendCurve(xs: number[], ys: number[], spec: TrendSpec, xMin: number, xMax: number, perUnit = 4): TrendCurve | null {
  if (spec.kind === 'ma') {
    const ma = movingAverage(ys, clampPeriod(spec.period));
    const pts = ma.map((y, i) => (y === null ? null : { x: xs[i], y })).filter((p): p is { x: number; y: number } => p !== null);
    return pts.length >= 2 ? { pts, label: '' } : null;
  }
  const fit = fitTrend(xs, ys, spec);
  if (!fit) return null;
  const steps = Math.max(2, Math.ceil((xMax - xMin) * perUnit));
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i <= steps; i++) {
    const x = xMin + ((xMax - xMin) * i) / steps;
    const y = fit.predict(x);
    if (Number.isFinite(y)) pts.push({ x, y });
  }
  return pts.length >= 2 ? { pts, label: lab(fit, spec) } : null;
}

/** Trend of one category series (x = 1..n). Moving averages respect gaps in the data. */
export function seriesTrend(values: (number | null)[], spec: TrendSpec): TrendCurve | null {
  const n = values.length;
  if (spec.kind === 'ma') {
    const ma = movingAverage(values, clampPeriod(spec.period));
    const pts = ma.map((y, i) => (y === null ? null : { x: catX(i), y })).filter((p): p is { x: number; y: number } => p !== null);
    return pts.length >= 2 ? { pts, label: '' } : null;
  }
  const { xs, ys } = seriesPoints(values);
  return trendCurve(xs, ys, spec, 1, Math.max(1, n));
}
