/**
 * Simple forecasting for a series of equally spaced values (months, days…): Holt's linear trend, or Holt-Winters
 * with an additive season when the history holds at least two full seasons. Smoothing weights are chosen by a grid
 * search that minimises the squared one-step-ahead errors. The band is a normal-theory 95 % interval from those errors;
 * for the seasonal model it is an approximation (it ignores the season's own uncertainty), so treat it as a guide.
 */

export interface ForecastPoint {
  value: number;
  lo: number;
  hi: number;
}

export interface ForecastResult {
  points: ForecastPoint[];
  /** "holt" (trend only) or "holt-winters" (trend + additive season) */
  model: 'holt' | 'holt-winters';
  alpha: number;
  beta: number;
  gamma: number;
  /** residual standard deviation of the one-step-ahead errors */
  sigma: number;
  season: number;
}

interface Fit {
  level: number;
  trend: number;
  seasonal: number[];
  sse: number;
  nErr: number;
}

function run(y: number[], m: number, a: number, b: number, g: number): Fit {
  const n = y.length;
  let level: number;
  let trend: number;
  let seasonal: number[] = [];
  let start: number;
  if (m > 1) {
    const mean = (from: number) => y.slice(from, from + m).reduce((s, v) => s + v, 0) / m;
    level = mean(0);
    trend = (mean(m) - mean(0)) / m;
    // season = what is left of each value of the first cycle once the straight trend through its middle is removed
    seasonal = y.slice(0, m).map((v, i) => v - (level + trend * (i - (m - 1) / 2)));
    start = m;
    // the first cycle is the starting state: the level moves from its middle to its last point
    level = level + (trend * (m - 1)) / 2;
  } else {
    level = y[0];
    trend = y[1] - y[0];
    start = 1;
  }
  let sse = 0;
  let nErr = 0;
  for (let t = start; t < n; t++) {
    const s = m > 1 ? seasonal[t % m] : 0;
    const pred = level + trend + s;
    const e = y[t] - pred;
    sse += e * e;
    nErr++;
    const prevLevel = level;
    level = a * (y[t] - s) + (1 - a) * (level + trend);
    trend = b * (level - prevLevel) + (1 - b) * trend;
    if (m > 1) seasonal[t % m] = g * (y[t] - level) + (1 - g) * s;
  }
  return { level, trend, seasonal, sse, nErr };
}

/**
 * Forecasts the next `horizon` values. `season` is the length of the repeating cycle (12 for monthly data with a yearly pattern,
 * 7 for daily data with a weekly pattern, 0 or 1 for none). With fewer than two full seasons the season is ignored.
 * Returns null when the history is too short (fewer than 4 values) or holds non-finite numbers.
 */
export function forecastSeries(values: number[], horizon: number, season = 0): ForecastResult | null {
  const y = values;
  if (y.length < 4 || horizon < 1 || y.some((v) => !Number.isFinite(v))) return null;
  const m = season >= 2 && y.length >= 2 * season ? Math.floor(season) : 1;
  const grid = [0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.99];
  let best: { fit: Fit; a: number; b: number; g: number } | null = null;
  for (const a of grid) {
    for (const b of grid) {
      for (const g of m > 1 ? grid : [0]) {
        const fit = run(y, m, a, b, g);
        if (!best || fit.sse < best.fit.sse - 1e-12) best = { fit, a, b, g };
      }
    }
  }
  const { fit, a, b, g } = best!;
  const sigma = Math.sqrt(fit.sse / Math.max(1, fit.nErr));
  const n = y.length;
  const points: ForecastPoint[] = [];
  for (let h = 1; h <= horizon; h++) {
    const s = m > 1 ? fit.seasonal[(n + h - 1) % m] : 0;
    const value = fit.level + h * fit.trend + s;
    // ETS(A,A,N) variance of an h-step forecast
    const v = 1 + (h - 1) * (a * a + a * b * h + (b * b * h * (2 * h - 1)) / 6);
    const half = 1.96 * sigma * Math.sqrt(v);
    points.push({ value, lo: value - half, hi: value + half });
  }
  return { points, model: m > 1 ? 'holt-winters' : 'holt', alpha: a, beta: b, gamma: g, sigma, season: m > 1 ? m : 0 };
}
