// Exponential-smoothing forecasts (additive error, additive trend, additive seasonality – "AAA") for
// FORECAST.ETS and its relatives. Excel does not publish its exact algorithm, so results are close to,
// but not identical with, Excel's: same model family, parameters found by minimising the squared one-step errors.

export interface Prepared {
  /** the values on an evenly spaced timeline (gaps filled, duplicates combined) */
  y: number[];
  /** timeline position of y[0] and the step between values (in the timeline's own units, or months) */
  t0: number;
  step: number;
  /** 'months': the timeline holds dates a whole number of months apart; positions are counted in months */
  mode: 'plain' | 'months';
}

const MONTH_DAYS = 31;
const AGG: Record<number, (v: number[]) => number> = {
  1: (v) => v.reduce((s, x) => s + x, 0) / v.length,
  2: (v) => v.length,
  3: (v) => v.length,
  4: (v) => Math.max(...v),
  5: (v) => { const s = [...v].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; },
  6: (v) => Math.min(...v),
  7: (v) => v.reduce((s, x) => s + x, 0),
};

/** `monthIndex(t)` turns a date serial into a month count (y*12+m); only used to recognise monthly / yearly series. */
export function prepareSeries(values: number[], timeline: number[], completion: 0 | 1, aggregation: number, monthIndex: (t: number) => number): Prepared | null {
  if (values.length !== timeline.length || values.length < 3) return null;
  const pairs = timeline.map((t, i) => ({ t, v: values[i] })).sort((a, b) => a.t - b.t);
  // combine duplicate timestamps
  const uniq: { t: number; v: number }[] = [];
  const agg = AGG[aggregation] ?? AGG[1];
  for (let i = 0; i < pairs.length;) {
    let j = i; const group: number[] = [];
    while (j < pairs.length && pairs[j].t === pairs[i].t) group.push(pairs[j++].v);
    uniq.push({ t: pairs[i].t, v: group.length === 1 ? group[0] : agg(group) });
    i = j;
  }
  if (uniq.length < 3) return null;
  const diffs = uniq.slice(1).map((p, i) => p.t - uniq[i].t);
  const months = uniq.map((p) => monthIndex(p.t));
  const mdiffs = months.slice(1).map((m, i) => m - months[i]);
  // monthly / yearly dates: spacing differs by days but is constant in months
  const looksMonthly = diffs.every((d) => d >= 28 && d <= 366) && mdiffs.every((d) => d >= 1) && Math.min(...mdiffs) >= 1 && mdiffs.every((d) => d % Math.min(...mdiffs) === 0) && !diffs.every((d) => d === diffs[0]);
  const pos = looksMonthly ? months : uniq.map((p) => p.t);
  const dd = pos.slice(1).map((p, i) => p - pos[i]);
  const step = Math.min(...dd);
  if (!(step > 0)) return null;
  const ratios = dd.map((d) => d / step);
  if (ratios.some((r) => Math.abs(r - Math.round(r)) > 1e-6)) return null;
  void MONTH_DAYS;
  const y: number[] = [uniq[0].v];
  for (let i = 1; i < uniq.length; i++) {
    const k = Math.round(ratios[i - 1]);
    for (let s = 1; s < k; s++) y.push(completion === 1 ? uniq[i - 1].v + ((uniq[i].v - uniq[i - 1].v) * s) / k : 0);
    y.push(uniq[i].v);
  }
  return { y, t0: pos[0], step, mode: looksMonthly ? 'months' : 'plain' };
}

/** How many steps after the first value a timeline position lies (fractional when it falls between steps). */
export const periodOf = (p: Prepared, target: number, monthIndex: (t: number) => number): number => ((p.mode === 'months' ? monthIndex(target) : target) - p.t0) / p.step;

// ------------------------------------------------------------------ model

export interface EtsModel {
  alpha: number; beta: number; gamma: number;
  m: number;
  level: number; trend: number;
  /** seasonal indexes for the next m periods, in order */
  season: number[];
  fitted: number[];
  resid: number[];
  sse: number;
  y: number[];
}

function run(y: number[], m: number, alpha: number, beta: number, gamma: number): EtsModel {
  const n = y.length;
  let l: number, b: number;
  const s: number[] = [];
  if (m > 1) {
    const mean1 = y.slice(0, m).reduce((a, v) => a + v, 0) / m;
    const mean2 = y.slice(m, 2 * m).reduce((a, v) => a + v, 0) / m;
    l = mean1; b = (mean2 - mean1) / m;
    for (let i = 0; i < m; i++) s.push(y[i] - mean1);
    l = mean1 - ((m - 1) / 2) * b; // level just before the first value
    for (let i = 0; i < m; i++) s[i] = y[i] - (l + (i + 1) * b);
  } else { l = y[0] - (y[1] - y[0]); b = y[1] - y[0]; }
  const fitted: number[] = [], resid: number[] = [];
  let sse = 0;
  for (let t = 0; t < n; t++) {
    const st = m > 1 ? s[t % m] : 0;
    const f = l + b + st;
    const e = y[t] - f;
    fitted.push(f); resid.push(e); sse += e * e;
    l = l + b + alpha * e;
    b = b + alpha * beta * e;
    if (m > 1) s[t % m] = st + gamma * (1 - alpha) * e;
  }
  const season = m > 1 ? Array.from({ length: m }, (_, k) => s[(n + k) % m]) : [];
  return { alpha, beta, gamma, m, level: l, trend: b, season, fitted, resid, sse, y };
}

export function fitEts(y: number[], m: number): EtsModel {
  const seas = m > 1 && y.length >= 2 * m ? m : 1;
  let best: EtsModel | null = null;
  const grid = [0.05, 0.2, 0.4, 0.6, 0.8, 0.95];
  const gGrid = seas > 1 ? [0.05, 0.3, 0.6, 0.95] : [0];
  for (const a of grid) for (const be of [0, 0.1, 0.3, 0.6, 1]) for (const g of gGrid) {
    const r = run(y, seas, a, be, g);
    if (!best || r.sse < best.sse) best = r;
  }
  let step = 0.1;
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  for (let it = 0; it < 40 && step > 1e-4; it++) {
    let improved = false;
    for (const key of ['alpha', 'beta', 'gamma'] as const) {
      if (key === 'gamma' && seas === 1) continue;
      for (const d of [step, -step]) {
        const p = { alpha: best!.alpha, beta: best!.beta, gamma: best!.gamma };
        p[key] = clamp(p[key] + d);
        const r = run(y, seas, p.alpha, p.beta, p.gamma);
        if (r.sse < best!.sse - 1e-12) { best = r; improved = true; }
      }
    }
    if (!improved) step /= 2;
  }
  return best!;
}

/** The repeating pattern length (2 and up) found by autocorrelation of the de-trended values, or 1 when there is none. */
export function detectSeasonality(y: number[]): number {
  const n = y.length;
  if (n < 6) return 1;
  // remove a straight-line trend
  const xm = (n - 1) / 2, ym = y.reduce((a, v) => a + v, 0) / n;
  let sxy = 0, sxx = 0;
  y.forEach((v, i) => { sxy += (i - xm) * (v - ym); sxx += (i - xm) ** 2; });
  const slope = sxy / sxx;
  const r = y.map((v, i) => v - (ym + slope * (i - xm)));
  const rm = r.reduce((a, v) => a + v, 0) / n;
  const c0 = r.reduce((a, v) => a + (v - rm) ** 2, 0);
  if (c0 < 1e-12) return 1;
  const acf = (k: number) => { let s = 0; for (let i = k; i < n; i++) s += (r[i] - rm) * (r[i - k] - rm); return s / c0; };
  let best = 1, bestV = 0.3;
  const maxM = Math.min(Math.floor(n / 2), 60);
  const vals: number[] = [];
  for (let k = 2; k <= maxM; k++) vals[k] = acf(k);
  for (let k = 2; k <= maxM; k++) if (vals[k] > bestV + 0.02) { best = k; bestV = vals[k]; }
  return best;
}

/** Forecast `h` steps after the last value (h = 1 is the next one). */
export const etsForecast = (mod: EtsModel, h: number): number => mod.level + h * mod.trend + (mod.m > 1 ? mod.season[(h - 1) % mod.m] : 0);

export function etsSigma(mod: EtsModel): number {
  const k = 2 + (mod.m > 1 ? 1 : 0) + (mod.m > 1 ? mod.m : 0);
  const dof = Math.max(1, mod.y.length - k);
  return Math.sqrt(mod.sse / dof);
}

/** Half-width of the prediction interval for a forecast `h` steps ahead. */
export function etsConfint(mod: EtsModel, h: number, z: number): number {
  let v = 1;
  for (let j = 1; j < h; j++) {
    const c = mod.alpha * (1 + j * mod.beta) + (mod.m > 1 && j % mod.m === 0 ? mod.gamma * (1 - mod.alpha) : 0);
    v += c * c;
  }
  return z * etsSigma(mod) * Math.sqrt(v);
}

export interface EtsStats { alpha: number; beta: number; gamma: number; mase: number; smape: number; mae: number; rmse: number }
export function etsStats(mod: EtsModel): EtsStats {
  const n = mod.y.length;
  const ae = mod.resid.map(Math.abs);
  const mae = ae.reduce((a, v) => a + v, 0) / n;
  const naive = mod.y.slice(1).reduce((a, v, i) => a + Math.abs(v - mod.y[i]), 0) / (n - 1);
  const smape = mod.y.reduce((a, v, i) => { const d = Math.abs(v) + Math.abs(mod.fitted[i]); return a + (d === 0 ? 0 : (2 * Math.abs(mod.resid[i])) / d); }, 0) / n;
  return { alpha: mod.alpha, beta: mod.beta, gamma: mod.gamma, mase: naive === 0 ? 0 : mae / naive, smape, mae, rmse: Math.sqrt(mod.sse / n) };
}
