// Survey analysis: question definitions over a data table, plus the statistics (frequencies, NPS, cross-tabs with
// chi-square, group comparisons, Cronbach's alpha, correlations). Pure functions, no UI.
import { normalizeDigits } from './typeDetect';
import type { Cell, Table } from './types';

export type QType = 'single' | 'ordinal' | 'multi' | 'likert' | 'nps' | 'number' | 'text' | 'skip';
export const Q_TYPES: QType[] = ['single', 'ordinal', 'multi', 'likert', 'nps', 'number', 'text', 'skip'];

export interface SurveyQuestion {
  id: string;
  /** Column in the response table. */
  col: string;
  /** Question text shown in the results (defaults to the column name). */
  label: string;
  type: QType;
  /** Likert scale ends (default 1..5). */
  min?: number;
  max?: number;
  /** Multi-choice separator inside one cell (default ";"). */
  sep?: string;
  /** Reverse-coded item (negatively worded): the scale is flipped before analysis. */
  reverse?: boolean;
  /**
   * Scored answers (type "ordinal"): answer text → score. The key order is the display order.
   * Covers labelled scales (low / medium / high), letters (a–d), unequal option weights and quiz questions (correct = 1).
   */
  scores?: Record<string, number>;
  /** Weight of this question in the composite score (default 1). */
  weight?: number;
  /** Answer options in the order of the paper form (their numbers are the codes typed during data entry). */
  options?: string[];
  /** Captions printed under the ends of a rating scale or NPS row (e.g. "Poor", "Excellent"). */
  anchors?: [string, string];
}

/** A rule used to verify answers; respondents who break it are "flagged". */
export type SurveyCheck =
  | { id: string; kind: 'attention'; q: string; expected: string }
  | { id: string; kind: 'consistency'; a: string; b: string; tol: number }
  | { id: string; kind: 'straight'; qs: string[] }
  | { id: string; kind: 'logic'; a: string; aValues: string[]; b: string; mode: 'empty' | 'answered' };

/** How respondents are weighted so the sample matches the population. */
export interface SurveyWeights {
  /** Column of the response table that holds each respondent's own weight (respondents without a positive number are left out). */
  col?: string;
  /** Otherwise: rake to these population shares — percent per answer, for each column (one column = post-stratification). */
  margins?: { col: string; targets: Record<string, number> }[];
  /** Cap on a weight relative to the average weight (e.g. 5); 0 / empty = no cap. */
  trim?: number;
}

export interface Survey {
  id: string;
  name: string;
  /** Name of the table that holds the responses (one row per respondent). */
  table: string;
  questions: SurveyQuestion[];
  /** Only analyse respondents whose answer in `col` is one of `values`. */
  filter?: { col: string; values: string[] };
  /** Answer-verification rules (trap questions, paired questions…). */
  checks?: SurveyCheck[];
  /** Leave respondents who broke a rule out of every analysis. */
  excludeFailed?: boolean;
  /** Column that holds the paper form's serial number (used for duplicate and double-entry checks). */
  idCol?: string;
  /** Table for the second pass of double data entry. */
  table2?: string;
  /** Text printed under the title of the paper form. */
  intro?: string;
  /** How many paper forms were collected (to see how many are still to be entered). */
  collected?: number;
  /** Next form number to print on scan-readable forms (so a second print run continues after the first). */
  omrNext?: number;
  /** Respondent (sampling) weights applied to every estimate. */
  weights?: SurveyWeights;
  /** The validated tables that dashboards, apps and reports should use. */
  published?: { results: string; summary: string; n: number; held: number; /** refresh the tables by itself whenever responses or rules change */ auto?: boolean };
}

// ------------------------------------------------------------------ cells

export function toNum(c: Cell | undefined): number | null {
  if (c === null || c === undefined) return null;
  if (typeof c === 'number') return Number.isFinite(c) ? c : null;
  const s = normalizeDigits(String(c)).trim();
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function toText(c: Cell | undefined): string | null {
  if (c === null || c === undefined) return null;
  const s = String(c).trim();
  return s === '' ? null : s;
}

// ---------------------------------------------------------- distributions

export function lgamma(x: number): number {
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x;
  let tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) ser += c[j] / ++y;
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}

/** Regularised upper incomplete gamma Q(a, x). */
export function gammaQ(a: number, x: number): number {
  if (x <= 0) return 1;
  if (x < a + 1) {
    let ap = a;
    let sum = 1 / a;
    let del = sum;
    for (let n = 0; n < 500; n++) {
      ap += 1;
      del *= x / ap;
      sum += del;
      if (Math.abs(del) < Math.abs(sum) * 1e-14) break;
    }
    return 1 - sum * Math.exp(-x + a * Math.log(x) - lgamma(a));
  }
  let b = x + 1 - a;
  let c = 1 / 1e-300;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i < 500; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < 1e-300) d = 1e-300;
    c = b + an / c;
    if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-14) break;
  }
  return Math.exp(-x + a * Math.log(x) - lgamma(a)) * h;
}

/** P-value of a chi-square statistic. */
export function chi2P(x: number, df: number): number {
  return df <= 0 ? 1 : Math.min(1, Math.max(0, gammaQ(df / 2, x / 2)));
}

function betacf(a: number, b: number, x: number): number {
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < 1e-300) d = 1e-300;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= 500; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < 1e-300) d = 1e-300;
    c = 1 + aa / c;
    if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < 1e-300) d = 1e-300;
    c = 1 + aa / c;
    if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-14) break;
  }
  return h;
}

/** Regularised incomplete beta I_x(a, b). */
export function betaI(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2) ? (bt * betacf(a, b, x)) / a : 1 - (bt * betacf(b, a, 1 - x)) / b;
}

/** Two-sided p-value of Student's t. */
export function tP(t: number, df: number): number {
  if (!Number.isFinite(t) || df <= 0) return 1;
  return betaI(df / (df + t * t), df / 2, 0.5);
}

/** Upper-tail p-value of the F distribution. */
export function fP(f: number, d1: number, d2: number): number {
  if (!Number.isFinite(f) || f <= 0 || d1 <= 0 || d2 <= 0) return 1;
  return betaI(d2 / (d2 + d1 * f), d2 / 2, d1 / 2);
}

/** Two-sided critical t value for a 95% interval. */
export function tCrit95(df: number): number {
  if (df >= 1000) return 1.96;
  let lo = 0;
  let hi = 50;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (tP(mid, df) > 0.05) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

// ------------------------------------------------------- basic statistics

export interface NumSummary {
  n: number;
  mean: number;
  sd: number;
  median: number;
  min: number;
  max: number;
  q1: number;
  q3: number;
  /** half-width of the 95% confidence interval of the mean */
  ci: number;
  /** effective sample size (only when weighted) */
  ne?: number;
}

export function quantile(sorted: number[], p: number): number {
  if (!sorted.length) return NaN;
  const pos = (sorted.length - 1) * p;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export function mean(v: number[]): number {
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN;
}

export function variance(v: number[]): number {
  if (v.length < 2) return 0;
  const m = mean(v);
  return v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length - 1);
}

/** Kish effective sample size of a set of weights: (Σw)² / Σw². Equals n when all weights are equal. */
export function effN(w: number[]): number {
  let s1 = 0;
  let s2 = 0;
  for (const x of w) { s1 += x; s2 += x * x; }
  return s2 > 0 ? (s1 * s1) / s2 : 0;
}

export function wMean(v: number[], w: number[]): number {
  let sw = 0;
  let sx = 0;
  for (let i = 0; i < v.length; i++) { sw += w[i]; sx += w[i] * v[i]; }
  return sw > 0 ? sx / sw : NaN;
}

/** Weighted variance with reliability weights; equals the usual sample variance when all weights are equal. */
export function wVar(v: number[], w: number[]): number {
  let v1 = 0;
  let v2 = 0;
  for (const x of w) { v1 += x; v2 += x * x; }
  const den = v1 - v2 / v1;
  if (!(den > 1e-12)) return 0;
  const m = wMean(v, w);
  let ss = 0;
  for (let i = 0; i < v.length; i++) ss += w[i] * (v[i] - m) ** 2;
  return ss / den;
}

/** Weighted quantile: the smallest value whose cumulative weight reaches p (with the midpoint rule at exact ties). */
export function wQuantile(v: number[], w: number[], p: number): number {
  const idx = v.map((_, i) => i).sort((a, b) => v[a] - v[b]);
  const total = idx.reduce((s, i) => s + w[i], 0);
  if (!(total > 0)) return NaN;
  let cum = 0;
  for (let k = 0; k < idx.length; k++) {
    cum += w[idx[k]];
    if (cum / total > p + 1e-12) return v[idx[k]];
    if (Math.abs(cum / total - p) <= 1e-12) return k + 1 < idx.length ? (v[idx[k]] + v[idx[k + 1]]) / 2 : v[idx[k]];
  }
  return v[idx[idx.length - 1]];
}

/** Summary of numbers; with weights: weighted mean / sd / quartiles and a confidence interval based on the effective sample size. `n` stays the number of respondents. */
export function summarize(v: number[], w?: number[]): NumSummary | null {
  if (!v.length) return null;
  const s = [...v].sort((a, b) => a - b);
  if (w && w.length === v.length) {
    const ne = effN(w);
    const m = wMean(v, w);
    const sd = Math.sqrt(wVar(v, w));
    const ci = ne > 1 ? tCrit95(ne - 1) * (sd / Math.sqrt(ne)) : 0;
    return { n: v.length, mean: m, sd, median: wQuantile(v, w, 0.5), min: s[0], max: s[s.length - 1], q1: wQuantile(v, w, 0.25), q3: wQuantile(v, w, 0.75), ci, ne };
  }
  const m = mean(v);
  const sd = Math.sqrt(variance(v));
  const ci = v.length > 1 ? tCrit95(v.length - 1) * (sd / Math.sqrt(v.length)) : 0;
  return { n: v.length, mean: m, sd, median: quantile(s, 0.5), min: s[0], max: s[s.length - 1], q1: quantile(s, 0.25), q3: quantile(s, 0.75), ci };
}

export interface FreqRow {
  label: string;
  /** number of respondents */
  n: number;
  /** percent of respondents who answered (0–100); weighted when weights were given */
  pct: number;
}

/** Counts of each distinct answer; `order` fixes the row order, otherwise most frequent first. With `w` the percentages are weighted (counts stay respondent counts). */
export function frequencies(values: string[], order?: string[], w?: number[]): FreqRow[] {
  const m = new Map<string, number>();
  const wm = new Map<string, number>();
  let tw = 0;
  values.forEach((v, i) => {
    m.set(v, (m.get(v) ?? 0) + 1);
    const x = w ? w[i] : 1;
    wm.set(v, (wm.get(v) ?? 0) + x);
    tw += x;
  });
  let keys = [...m.keys()];
  if (order) {
    const rest = keys.filter((k) => !order.includes(k));
    keys = [...order.filter((k) => m.has(k)), ...rest];
  } else keys.sort((a, b) => (wm.get(b) ?? 0) - (wm.get(a) ?? 0) || a.localeCompare(b));
  return keys.map((k) => ({ label: k, n: m.get(k) ?? 0, pct: tw ? ((wm.get(k) ?? 0) / tw) * 100 : 0 }));
}

/** Multi-choice: each respondent's cell is split into options; percentages are of respondents, so they can exceed 100 in total. */
export function multiFrequencies(cells: string[], sep: string, w?: number[]): { rows: FreqRow[]; respondents: number } {
  const m = new Map<string, number>();
  const wm = new Map<string, number>();
  let tw = 0;
  cells.forEach((c, i) => {
    const x = w ? w[i] : 1;
    tw += x;
    const opts = new Set(c.split(sep).map((o) => o.trim()).filter(Boolean));
    for (const o of opts) { m.set(o, (m.get(o) ?? 0) + 1); wm.set(o, (wm.get(o) ?? 0) + x); }
  });
  const respondents = cells.length;
  const rows = [...m.entries()].sort((a, b) => (wm.get(b[0]) ?? 0) - (wm.get(a[0]) ?? 0) || a[0].localeCompare(b[0])).map(([label, n]) => ({ label, n, pct: tw ? ((wm.get(label) ?? 0) / tw) * 100 : 0 }));
  return { rows, respondents };
}

export function histogram(v: number[], bins?: number): { from: number; to: number; n: number }[] {
  if (!v.length) return [];
  const lo = Math.min(...v);
  const hi = Math.max(...v);
  if (lo === hi) return [{ from: lo, to: hi, n: v.length }];
  const k = bins ?? Math.min(20, Math.max(3, Math.ceil(Math.log2(v.length) + 1)));
  const w = (hi - lo) / k;
  const out = Array.from({ length: k }, (_, i) => ({ from: lo + i * w, to: lo + (i + 1) * w, n: 0 }));
  for (const x of v) out[Math.min(k - 1, Math.floor((x - lo) / w))].n++;
  return out;
}

// ------------------------------------------------------- scales and NPS

export interface LikertResult {
  n: number;
  min: number;
  max: number;
  dist: FreqRow[];
  mean: number;
  sd: number;
  median: number;
  /** % choosing the top two points */
  top2: number;
  /** % choosing the bottom two points */
  bottom2: number;
  ci: number;
}

export function scaleRange(q: SurveyQuestion): [number, number] {
  const min = q.min ?? 1;
  const max = q.max ?? 5;
  return max > min ? [min, max] : [min, min + 1];
}

/** Numeric answers of a scale question (and the matching weights), flipped when reverse-coded; out-of-range answers are dropped. */
export function scalePairs(q: SurveyQuestion, cells: Cell[], w?: number[]): { v: number[]; w: number[] | undefined } {
  const [min, max] = scaleRange(q);
  const v: number[] = [];
  const ww: number[] = [];
  cells.forEach((c, i) => {
    const x = toNum(c);
    if (x === null || x < min || x > max) return;
    v.push(q.reverse ? min + max - x : x);
    if (w) ww.push(w[i]);
  });
  return { v, w: w ? ww : undefined };
}

export function scaleValues(q: SurveyQuestion, cells: Cell[]): number[] {
  return scalePairs(q, cells).v;
}

/** Share (0–100) of the weighted total that satisfies `pred`. */
function wShare(v: number[], w: number[] | undefined, pred: (x: number) => boolean): number {
  let a = 0;
  let t = 0;
  v.forEach((x, i) => { const k = w ? w[i] : 1; t += k; if (pred(x)) a += k; });
  return t ? (a / t) * 100 : 0;
}

export function likert(q: SurveyQuestion, cells: Cell[], w?: number[]): LikertResult | null {
  const [min, max] = scaleRange(q);
  const { v, w: ww } = scalePairs(q, cells, w);
  const s = summarize(v, ww);
  if (!s) return null;
  const pts: number[] = [];
  for (let x = min; x <= max && pts.length < 12; x++) pts.push(x);
  const dist = pts.map((p) => ({ label: String(p), n: v.filter((x) => Math.round(x) === p).length, pct: wShare(v, ww, (x) => Math.round(x) === p) }));
  const top2 = wShare(v, ww, (x) => x >= max - 1);
  const bottom2 = wShare(v, ww, (x) => x <= min + 1);
  return { n: v.length, min, max, dist, mean: s.mean, sd: s.sd, median: s.median, top2, bottom2, ci: s.ci };
}

export interface NpsResult {
  n: number;
  promoters: number;
  passives: number;
  detractors: number;
  /** percentages 0–100 */
  pP: number;
  pD: number;
  /** passives, percent */
  pM: number;
  score: number;
  /** half-width of the 95% interval of the score, in points */
  ci: number;
  dist: FreqRow[];
}

export function npsGroup(v: number): 'promoter' | 'passive' | 'detractor' {
  return v >= 9 ? 'promoter' : v >= 7 ? 'passive' : 'detractor';
}

export function nps(cells: Cell[], w?: number[]): NpsResult | null {
  const v: number[] = [];
  const ww: number[] = [];
  cells.forEach((c, i) => {
    const x = toNum(c);
    if (x !== null && x >= 0 && x <= 10) { v.push(x); if (w) ww.push(w[i]); }
  });
  if (!v.length) return null;
  const W = w ? ww : undefined;
  const n = v.length;
  const promoters = v.filter((x) => x >= 9).length;
  const detractors = v.filter((x) => x <= 6).length;
  const passives = n - promoters - detractors;
  const p = wShare(v, W, (x) => x >= 9) / 100;
  const d = wShare(v, W, (x) => x <= 6) / 100;
  const ne = W ? effN(W) : n;
  const ci = 1.96 * Math.sqrt(Math.max(0, p + d - (p - d) ** 2) / ne) * 100;
  const dist = Array.from({ length: 11 }, (_, i) => ({ label: String(i), n: v.filter((x) => Math.round(x) === i).length, pct: wShare(v, W, (x) => Math.round(x) === i) }));
  return { n, promoters, passives, detractors, pP: p * 100, pD: d * 100, pM: (1 - p - d) * 100, score: (p - d) * 100, ci, dist };
}

// ------------------------------------------------------------ open text

const STOP = new Set(
  ('the and for are but not you your with this that have has was were from they them their its our out all can will just very more also than then ' +
    'into about what when which there would could should been being such some any too very over only like get got dont not').split(' '),
);
const STOP_FA = new Set('و در به از که این آن را با برای است بود شد می‌شود شده های هم یا اما نیز تا بر هر چه یک ما من شما او ولی اگر پس چون خیلی بسیار'.split(' '));

export function wordFrequencies(texts: string[], top = 25): FreqRow[] {
  const m = new Map<string, number>();
  for (const t of texts) {
    const seen = new Set<string>();
    for (const w of t.toLowerCase().match(/[\p{L}\p{N}‌]+/gu) ?? []) {
      const word = w.replace(/‌+$/g, '');
      const latin = /^[a-z0-9]+$/.test(word);
      if (word.length < (latin ? 3 : 2) || STOP.has(word) || STOP_FA.has(word) || /^\d+$/.test(word)) continue;
      seen.add(word);
    }
    for (const w of seen) m.set(w, (m.get(w) ?? 0) + 1);
  }
  const n = texts.length;
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, top).map(([label, c]) => ({ label, n: c, pct: n ? (c / n) * 100 : 0 }));
}

// ---------------------------------------------------------- cross-tabs

export interface CrossTab {
  rows: string[];
  cols: string[];
  counts: number[][];
  rowTotals: number[];
  colTotals: number[];
  total: number;
  chi2: number;
  df: number;
  p: number;
  /** Cramér's V (0–1) */
  v: number;
  /** % of cells whose expected count is below 5 (the chi-square test is unreliable when this is high) */
  lowExpected: number;
}

/** Cross-tabulation with a chi-square test. With weights the counts are weighted (scaled to add up to the number of respondents) and the chi-square is divided by the design effect n / n_eff (a first-order Rao–Scott correction); Cramér's V is not corrected. */
export function crossTab(a: (string | null)[], b: (string | null)[], rowOrder?: string[], colOrder?: string[], w?: number[]): CrossTab | null {
  const pairs: [string, string][] = [];
  const pw: number[] = [];
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== null && b[i] !== null) { pairs.push([a[i] as string, b[i] as string]); pw.push(w ? w[i] : 1); }
  if (!pairs.length) return null;
  const order = (vals: string[], fixed?: string[]) => {
    const u = [...new Set(vals)];
    if (!fixed) return u.sort((x, y) => x.localeCompare(y, undefined, { numeric: true }));
    return [...fixed.filter((k) => u.includes(k)), ...u.filter((k) => !fixed.includes(k))];
  };
  const rows = order(pairs.map((p) => p[0]), rowOrder);
  const cols = order(pairs.map((p) => p[1]), colOrder);
  const counts = rows.map(() => cols.map(() => 0));
  const sumW = pw.reduce((s2, x) => s2 + x, 0);
  const scale = sumW > 0 ? pairs.length / sumW : 1;
  pairs.forEach(([x, y], i) => { counts[rows.indexOf(x)][cols.indexOf(y)] += pw[i] * scale; });
  const deff = w ? Math.max(1, pairs.length / Math.max(1e-9, effN(pw))) : 1;
  const rowTotals = counts.map((r) => r.reduce((s, v) => s + v, 0));
  const colTotals = cols.map((_, j) => counts.reduce((s, r) => s + r[j], 0));
  const total = pairs.length;
  let chi2 = 0;
  let low = 0;
  for (let i = 0; i < rows.length; i++)
    for (let j = 0; j < cols.length; j++) {
      const e = (rowTotals[i] * colTotals[j]) / total;
      if (e < 5) low++;
      if (e > 0) chi2 += (counts[i][j] - e) ** 2 / e;
    }
  const df = (rows.length - 1) * (cols.length - 1);
  const k = Math.min(rows.length, cols.length) - 1;
  return {
    rows, cols, counts, rowTotals, colTotals, total, chi2: chi2 / deff, df,
    p: df > 0 ? chi2P(chi2 / deff, df) : 1,
    v: k > 0 ? Math.sqrt(chi2 / (total * k)) : 0,
    lowExpected: (low / (rows.length * cols.length)) * 100,
  };
}

// ------------------------------------------------------- group compare

export interface GroupStat {
  label: string;
  n: number;
  mean: number;
  sd: number;
}

export interface GroupCompare {
  groups: GroupStat[];
  test: 't' | 'anova' | null;
  stat: number;
  df: number;
  df2: number;
  p: number;
  /** effect size: Cohen's d for two groups, eta² for more */
  effect: number;
}

/** Compares a numeric answer between groups: Welch's t-test for two groups, one-way ANOVA for more. With weights, group means / sds are weighted and the tests use each group's effective sample size. */
export function compareGroups(values: (number | null)[], groups: (string | null)[], w?: number[]): GroupCompare | null {
  const by = new Map<string, { v: number[]; w: number[] }>();
  for (let i = 0; i < Math.min(values.length, groups.length); i++) {
    const v = values[i];
    const g = groups[i];
    if (v === null || g === null) continue;
    const e = by.get(g) ?? by.set(g, { v: [], w: [] }).get(g)!;
    e.v.push(v);
    e.w.push(w ? w[i] : 1);
  }
  const shown = new Map<string, number>();
  // `n` of the working stats is the effective sample size; the result shows the respondent counts
  const stats: GroupStat[] = [...by.entries()]
    .map(([label, e]) => {
      shown.set(label, e.v.length);
      const ne = w ? effN(e.w) : e.v.length;
      return { label, n: ne, mean: w ? wMean(e.v, e.w) : mean(e.v), sd: Math.sqrt(w ? wVar(e.v, e.w) : variance(e.v)) };
    })
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
  const res = compareCore(stats);
  return res && { ...res, groups: res.groups.map((g) => ({ ...g, n: shown.get(g.label) ?? g.n })) };
}

function compareCore(stats: GroupStat[]): GroupCompare | null {
  if (stats.length < 2) return stats.length ? { groups: stats, test: null, stat: NaN, df: 0, df2: 0, p: 1, effect: 0 } : null;
  const ok = stats.filter((g) => g.n >= 2);
  if (ok.length < 2) return { groups: stats, test: null, stat: NaN, df: 0, df2: 0, p: 1, effect: 0 };
  if (ok.length === 2) {
    const [a, b] = ok;
    const va = a.sd ** 2 / a.n;
    const vb = b.sd ** 2 / b.n;
    const se = Math.sqrt(va + vb);
    if (se === 0) return { groups: stats, test: 't', stat: 0, df: a.n + b.n - 2, df2: 0, p: a.mean === b.mean ? 1 : 0, effect: 0 };
    const t = (a.mean - b.mean) / se;
    const df = (va + vb) ** 2 / (va ** 2 / (a.n - 1) + vb ** 2 / (b.n - 1));
    const sp = Math.sqrt(((a.n - 1) * a.sd ** 2 + (b.n - 1) * b.sd ** 2) / (a.n + b.n - 2));
    return { groups: stats, test: 't', stat: t, df, df2: 0, p: tP(t, df), effect: sp > 0 ? (a.mean - b.mean) / sp : 0 };
  }
  const N = ok.reduce((s, g) => s + g.n, 0);
  const grand = ok.reduce((s, g) => s + g.mean * g.n, 0) / N;
  const ssb = ok.reduce((s, g) => s + g.n * (g.mean - grand) ** 2, 0);
  const ssw = ok.reduce((s, g) => s + (g.n - 1) * g.sd ** 2, 0);
  const d1 = ok.length - 1;
  const d2 = N - ok.length;
  if (ssw === 0 || d2 <= 0) return { groups: stats, test: 'anova', stat: NaN, df: d1, df2: d2, p: ssb === 0 ? 1 : 0, effect: ssb > 0 ? 1 : 0 };
  const F = ssb / d1 / (ssw / d2);
  return { groups: stats, test: 'anova', stat: F, df: d1, df2: d2, p: fP(F, d1, d2), effect: ssb / (ssb + ssw) };
}

// ------------------------------------------------- reliability, correlation

export interface Reliability {
  /** respondents who answered every item */
  n: number;
  items: number;
  alpha: number;
  /** alpha if each item were dropped, in the order of the items */
  ifDeleted: number[];
  verdict: 'excellent' | 'good' | 'acceptable' | 'questionable' | 'poor';
}

function alphaOf(cols: number[][]): number {
  const k = cols.length;
  const n = cols[0].length;
  if (k < 2 || n < 2) return NaN;
  const totals = Array.from({ length: n }, (_, i) => cols.reduce((s, c) => s + c[i], 0));
  const vt = variance(totals);
  if (vt === 0) return NaN;
  return (k / (k - 1)) * (1 - cols.reduce((s, c) => s + variance(c), 0) / vt);
}

/** Cronbach's alpha over scale items (listwise: respondents missing any item are left out). */
export function cronbach(items: (number | null)[][]): Reliability | null {
  const k = items.length;
  if (k < 2) return null;
  const n = Math.min(...items.map((c) => c.length));
  const keep: number[] = [];
  for (let i = 0; i < n; i++) if (items.every((c) => c[i] !== null && c[i] !== undefined)) keep.push(i);
  if (keep.length < 3) return null;
  const cols = items.map((c) => keep.map((i) => c[i] as number));
  const alpha = alphaOf(cols);
  if (!Number.isFinite(alpha)) return null;
  const ifDeleted = k > 2 ? cols.map((_, j) => alphaOf(cols.filter((__, x) => x !== j))) : cols.map(() => NaN);
  const verdict = alpha >= 0.9 ? 'excellent' : alpha >= 0.8 ? 'good' : alpha >= 0.7 ? 'acceptable' : alpha >= 0.6 ? 'questionable' : 'poor';
  return { n: keep.length, items: k, alpha, ifDeleted, verdict };
}

export interface Corr {
  r: number;
  n: number;
  p: number;
}

export function pearson(x: (number | null)[], y: (number | null)[]): Corr | null {
  const a: number[] = [];
  const b: number[] = [];
  for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== null && y[i] !== null) { a.push(x[i] as number); b.push(y[i] as number); }
  const n = a.length;
  if (n < 3) return null;
  const ma = mean(a);
  const mb = mean(b);
  let sab = 0;
  let saa = 0;
  let sbb = 0;
  for (let i = 0; i < n; i++) { sab += (a[i] - ma) * (b[i] - mb); saa += (a[i] - ma) ** 2; sbb += (b[i] - mb) ** 2; }
  if (saa === 0 || sbb === 0) return null;
  const r = Math.max(-1, Math.min(1, sab / Math.sqrt(saa * sbb)));
  const t = r * Math.sqrt((n - 2) / Math.max(1e-12, 1 - r * r));
  return { r, n, p: Math.abs(r) === 1 ? 0 : tP(t, n - 2) };
}

// -------------------------------------------------- survey ↔ table glue

/** Indexes of the table rows that count as respondents (after the survey's filter). */
export function respondentRows(t: Table, sv: Survey): number[] {
  let all = t.rows.map((_, i) => i);
  if (sv.excludeFailed) {
    // respondents who broke a verification rule, or whose stored answers do not fit the questionnaire
    const bad = new Set([...(sv.checks?.length ? validateResponses(t, sv).failed : []), ...invalidCells(t, sv).map((c) => c.row)]);
    all = all.filter((i) => !bad.has(i));
  }
  const wc = sv.weights?.col ? t.columns.findIndex((c) => c.name === sv.weights!.col) : -1;
  // with a weight column, respondents without a positive weight cannot be analysed
  if (sv.weights?.col) all = all.filter((i) => { const x = wc < 0 ? null : toNum(t.rows[i][wc]); return x !== null && x > 0; });
  const f = sv.filter;
  if (!f || !f.values.length) return all;
  const ci = t.columns.findIndex((c) => c.name === f.col);
  if (ci < 0) return all;
  return all.filter((i) => {
    const v = toText(t.rows[i][ci]);
    return v !== null && f.values.includes(v);
  });
}

export interface WeightInfo {
  /** one weight per respondent (same order as `respondentRows`), averaging 1 */
  w: number[];
  /** effective sample size (Kish) */
  ne: number;
  /** design effect n / n_eff */
  deff: number;
  min: number;
  max: number;
  /** raking: did the weights reach the targets? */
  converged: boolean;
  /** respondents whose answer has no target (they keep their weight) */
  unmatched: number;
}

/** The weights of the respondents, or null when the survey is not weighted. A weight column is used as it is; otherwise the respondents are raked (iterative proportional fitting) to the population shares of `margins`, then capped at `trim` × the average weight, and scaled to average 1. */
export function respondentWeights(t: Table, sv: Survey, rows: number[] = respondentRows(t, sv)): WeightInfo | null {
  const cfg = sv.weights;
  if (!cfg || !rows.length) return null;
  let w: number[] = rows.map(() => 1);
  let converged = true;
  let unmatched = 0;
  if (cfg.col) {
    const ci = t.columns.findIndex((c) => c.name === cfg.col);
    if (ci < 0) return null;
    w = rows.map((i) => toNum(t.rows[i][ci]) ?? 0);
  } else {
    const margins = (cfg.margins ?? []).filter((m) => Object.values(m.targets).some((x) => x > 0) && t.columns.some((c) => c.name === m.col));
    if (!margins.length) return null;
    const keyOf = margins.map((m) => { const ci = t.columns.findIndex((c) => c.name === m.col); return rows.map((i) => toText(t.rows[i][ci])); });
    const cap = cfg.trim && cfg.trim > 1 ? cfg.trim : 0;
    converged = false;
    for (let round = 0; round < (cap ? 12 : 1) && !converged; round++) {
      for (let it = 0; it < 200; it++) {
        let worst = 0;
        margins.forEach((m, k) => {
          const keys = keyOf[k];
          const tot = Object.values(m.targets).reduce((a, x) => a + (x > 0 ? x : 0), 0);
          const group = new Map<string, number>();
          let answered = 0;
          keys.forEach((key, i) => { if (key !== null && (m.targets[key] ?? 0) > 0) { group.set(key, (group.get(key) ?? 0) + w[i]); answered += w[i]; } });
          if (!(tot > 0) || !(answered > 0)) return;
          const f = new Map<string, number>();
          for (const [key, sum] of group) {
            const want = (m.targets[key] / tot) * answered;
            f.set(key, want / sum);
            worst = Math.max(worst, Math.abs(want / sum - 1));
          }
          keys.forEach((key, i) => { if (key !== null && f.has(key)) w[i] *= f.get(key)!; });
        });
        if (worst < 1e-7) { converged = true; break; }
      }
      if (cap) {
        const avg = w.reduce((a, x) => a + x, 0) / w.length;
        const hi = cap * avg;
        let clipped = false;
        w = w.map((x) => { if (x > hi) { clipped = true; return hi; } return x; });
        if (clipped) converged = false; else break;
      }
    }
    if (cap && !converged) converged = true; // a trimmed solution is final by design
    unmatched = keyOf[0].filter((key) => key === null || !((margins[0].targets[key] ?? 0) > 0)).length;
  }
  const avg = w.reduce((a, x) => a + x, 0) / w.length;
  if (!(avg > 0)) return null;
  w = w.map((x) => x / avg);
  const ne = effN(w);
  return { w, ne, deff: ne > 0 ? w.length / ne : 1, min: Math.min(...w), max: Math.max(...w), converged, unmatched };
}

/** The raw cells of a question for the given respondents (null where the column is missing). */
export function questionCells(t: Table, rows: number[], q: SurveyQuestion): Cell[] {
  const ci = t.columns.findIndex((c) => c.name === q.col);
  return rows.map((i) => (ci < 0 ? null : (t.rows[i][ci] ?? null)));
}

/** A question's answers as categories (for cross-tabs and group comparisons); null = no answer. */
export function categories(q: SurveyQuestion, cells: Cell[]): (string | null)[] {
  if (q.type === 'single') return cells.map(toText);
  if (q.type === 'ordinal') return cells.map((c) => scoreKey(q, c));
  if (q.type === 'likert') {
    const [min, max] = scaleRange(q);
    return cells.map((c) => {
      const v = toNum(c);
      if (v === null || v < min || v > max) return null;
      return String(Math.round(q.reverse ? min + max - v : v));
    });
  }
  if (q.type === 'nps') return cells.map((c) => { const v = toNum(c); return v === null || v < 0 || v > 10 ? null : npsGroup(v); });
  return cells.map(() => null);
}

/** True when the question can be used to split respondents into groups. */
export function canSegment(q: SurveyQuestion): boolean {
  return q.type === 'single' || q.type === 'ordinal' || q.type === 'likert' || q.type === 'nps';
}

/** True when the answers are numbers that can be averaged. */
export function isNumeric(q: SurveyQuestion): boolean {
  return q.type === 'likert' || q.type === 'ordinal' || q.type === 'nps' || q.type === 'number';
}

export function numericValues(q: SurveyQuestion, cells: Cell[]): (number | null)[] {
  const [min, max] = scaleRange(q);
  return cells.map((c) => {
    if (q.type === 'ordinal') {
      const [lo, hi] = scoreRange(q);
      const v = scoreOf(q, c);
      return v === null ? null : q.reverse ? lo + hi - v : v;
    }
    const v = toNum(c);
    if (v === null) return null;
    if (q.type === 'likert') return v < min || v > max ? null : q.reverse ? min + max - v : v;
    if (q.type === 'nps') return v < 0 || v > 10 ? null : v;
    return v;
  });
}

/** The distinct answers of a choice column, frozen as the question's option list (so the option numbers stay the same later). */
function frozenOptions(t: Table, col: string, split?: string): { options?: string[] } {
  const o = distinctValues(t, col, split);
  return o.length >= 2 && o.length <= 40 ? { options: o } : {};
}

const SKIP_NAME = /(^|[\s_\-.])(id|uuid|guid|timestamp|time|date|email|phone|ip|شناسه|زمان|تاریخ|ایمیل|تلفن|موبایل)([\s_\-.]|$)/i;
const NPS_NAME = /nps|recommend|پیشنهاد|توصیه/i;

/** Guesses a question type for every column of a response table. */
export function detectQuestions(t: Table, newId: () => string): SurveyQuestion[] {
  return t.columns.map((c, ci) => {
    const cells = t.rows.map((r) => r[ci]).filter((x) => toText(x) !== null);
    const base = { id: newId(), col: c.name, label: c.name };
    if (!cells.length || c.type === 'date' || c.type === 'jdate' || c.type === 'image' || c.type === 'file' || SKIP_NAME.test(c.name)) return { ...base, type: 'skip' as QType };
    const nums = cells.map(toNum);
    const allNum = nums.every((x) => x !== null);
    const distinct = new Set(cells.map((x) => String(x).trim()));
    if (allNum) {
      const v = nums as number[];
      const lo = Math.min(...v);
      const hi = Math.max(...v);
      const ints = v.every((x) => Number.isInteger(x));
      // a running number (every value different, no gaps) is a respondent id, not an answer
      if (ints && distinct.size === v.length && v.length > 5 && hi - lo + 1 === v.length) return { ...base, type: 'skip' as QType };
      if (ints && lo >= 0 && hi <= 10 && NPS_NAME.test(c.name) && hi > 7) return { ...base, type: 'nps' as QType };
      if (ints && lo >= 1 && hi <= 10 && distinct.size <= 10 && hi >= 3 && !/age|سن|count|تعداد|year|سال/i.test(c.name)) {
        const max = hi <= 5 ? 5 : hi <= 7 ? 7 : 10;
        return { ...base, type: 'likert' as QType, min: 1, max };
      }
      if (ints && distinct.size <= 6 && !/age|سن|count|تعداد|year|سال|income|درآمد/i.test(c.name)) return { ...base, type: 'single' as QType, ...frozenOptions(t, c.name) };
      return { ...base, type: 'number' as QType };
    }
    const strs = cells.map((x) => String(x).trim());
    const pre = matchPreset(strs);
    if (pre) return { ...base, type: 'ordinal' as QType, scores: pre.scores };
    const withSep = strs.filter((s) => s.includes(';')).length;
    if (withSep >= Math.max(2, strs.length * 0.2)) return { ...base, type: 'multi' as QType, sep: ';', ...frozenOptions(t, c.name, ';') };
    const avgLen = strs.reduce((s, x) => s + x.length, 0) / strs.length;
    const avgWords = strs.reduce((n, x) => n + x.split(/\s+/).length, 0) / strs.length;
    if (avgLen > 35 || avgWords >= 4 || (distinct.size > 20 && distinct.size > strs.length * 0.6)) return { ...base, type: 'text' as QType };
    return { ...base, type: 'single' as QType, ...frozenOptions(t, c.name) };
  });
}

/** Counts how many respondents answered a question (a non-empty cell). */
export function answered(cells: Cell[]): number {
  return cells.filter((c) => toText(c) !== null).length;
}

/** Plain-text verdict for a p-value. */
export function significance(p: number): 'high' | 'yes' | 'no' {
  return p < 0.01 ? 'high' : p < 0.05 ? 'yes' : 'no';
}

// ----------------------------------------------------------- summary table

export interface SummaryTable {
  columns: { name: string; type: 'text' | 'integer' | 'real' }[];
  rows: (string | number | null)[][];
}

/** All results as one flat table (question, option, count, percent, mean…) that can be charted or queried like any other table. */
export function summaryTable(sv: Survey, t: Table, head: { question: string; type: string; option: string; n: string; pct: string; mean: string; sd: string }): SummaryTable {
  const rowsIdx = respondentRows(t, sv);
  const W = respondentWeights(t, sv, rowsIdx)?.w;
  const out: SummaryTable['rows'] = [];
  const r2 = (x: number) => Math.round(x * 100) / 100;
  for (const q of sv.questions) {
    if (q.type === 'skip') continue;
    const cells = questionCells(t, rowsIdx, q);
    const ans = cells.filter((c) => toText(c) !== null);
    const wAns = W?.filter((_, i) => toText(cells[i]) !== null);
    const push = (opt: string, n: number, pct: number | null, m: number | null, sd: number | null) => out.push([q.label, q.type, opt, n, pct === null ? null : r2(pct), m === null ? null : r2(m), sd === null ? null : r2(sd)]);
    if (q.type === 'single') for (const f of frequencies(ans.map((c) => String(c).trim()), undefined, wAns)) push(f.label, f.n, f.pct, null, null);
    else if (q.type === 'multi') for (const f of multiFrequencies(ans.map((c) => String(c)), q.sep ?? ';', wAns).rows) push(f.label, f.n, f.pct, null, null);
    else if (q.type === 'likert') {
      const l = likert(q, cells, W);
      if (l) { for (const d of l.dist) push(d.label, d.n, d.pct, null, null); push('Σ', l.n, null, l.mean, l.sd); }
    } else if (q.type === 'ordinal') {
      const l = ordinal(q, cells, W);
      if (l) { for (const d of l.dist) push(d.label, d.n, d.pct, null, null); push('Σ', l.n, null, l.mean, l.sd); }
    } else if (q.type === 'nps') {
      const r = nps(cells, W);
      if (r) { push('promoters', r.promoters, r.pP, null, null); push('passives', r.passives, r.pM, null, null); push('detractors', r.detractors, r.pD, null, null); push('NPS', r.n, null, r.score, null); }
    } else if (q.type === 'number') {
      const nums = cells.map(toNum);
      const s = summarize(nums.filter((x): x is number => x !== null), W?.filter((_, i) => nums[i] !== null));
      if (s) push('Σ', s.n, null, s.mean, s.sd);
    } else if (q.type === 'text') push('answers', ans.length, null, null, null);
  }
  return {
    columns: [
      { name: head.question, type: 'text' }, { name: head.type, type: 'text' }, { name: head.option, type: 'text' },
      { name: head.n, type: 'integer' }, { name: head.pct, type: 'real' }, { name: head.mean, type: 'real' }, { name: head.sd, type: 'real' },
    ],
    rows: out,
  };
}

// ------------------------------------------------- scored / labelled answers

const norm = (x: string) => x.trim().replace(/\s+/g, ' ').replace(/[ي]/g, 'ی').replace(/[ك]/g, 'ک').toLowerCase();

/** The key of `q.scores` that a cell matches (ignoring case, spaces and Arabic/Persian letter variants), or null. */
export function scoreKey(q: SurveyQuestion, c: Cell | undefined): string | null {
  const t = toText(c);
  if (t === null || !q.scores) return null;
  if (t in q.scores) return t;
  const n = norm(t);
  for (const k of Object.keys(q.scores)) if (norm(k) === n) return k;
  return null;
}

export function scoreOf(q: SurveyQuestion, c: Cell | undefined): number | null {
  const k = scoreKey(q, c);
  return k === null ? null : (q.scores as Record<string, number>)[k];
}

/** Lowest and highest score of an ordinal question. */
export function scoreRange(q: SurveyQuestion): [number, number] {
  const v = Object.values(q.scores ?? {}).filter((x) => Number.isFinite(x));
  return v.length ? [Math.min(...v), Math.max(...v)] : [0, 1];
}

/** Answer labels of an ordinal question from lowest to highest score. */
export function scoreOrder(q: SurveyQuestion): string[] {
  const e = Object.entries(q.scores ?? {});
  return e.map(([k, v], i) => ({ k, v, i })).sort((a, b) => a.v - b.v || a.i - b.i).map((x) => x.k);
}

/** Display order of the categories of a question, when it has a natural one. */
export function categoryOrder(q: SurveyQuestion): string[] | undefined {
  if (q.type === 'ordinal') return scoreOrder(q);
  if (q.type === 'likert') { const [lo, hi] = scaleRange(q); return Array.from({ length: Math.min(12, hi - lo + 1) }, (_, i) => String(lo + i)); }
  if (q.type === 'nps') return ['detractor', 'passive', 'promoter'];
  return undefined;
}

/** [min, max] on which a numeric question's answers live (null when it has no fixed scale). */
export function questionScale(q: SurveyQuestion): [number, number] | null {
  if (q.type === 'likert') return scaleRange(q);
  if (q.type === 'ordinal') return scoreRange(q);
  if (q.type === 'nps') return [0, 10];
  return null;
}

/** Answers rescaled to 0–1 (so questions with different scales can be combined). */
export function normalizedValues(q: SurveyQuestion, cells: Cell[]): (number | null)[] {
  const r = questionScale(q);
  const v = numericValues(q, cells);
  if (!r || r[1] <= r[0]) return v;
  return v.map((x) => (x === null ? null : (x - r[0]) / (r[1] - r[0])));
}

export function ordinal(q: SurveyQuestion, cells: Cell[], w?: number[]): LikertResult | null {
  const order = scoreOrder(q);
  const keys: string[] = [];
  const ww: number[] = [];
  cells.forEach((c, i) => {
    const k = scoreKey(q, c);
    if (k !== null) { keys.push(k); if (w) ww.push(w[i]); }
  });
  if (!keys.length) return null;
  const W = w ? ww : undefined;
  const [lo, hi] = scoreRange(q);
  const flip = (v: number) => (q.reverse ? lo + hi - v : v);
  const vals = keys.map((k) => flip((q.scores as Record<string, number>)[k]));
  const sm = summarize(vals, W);
  if (!sm) return null;
  const levels = [...new Set(Object.values(q.scores ?? {}).map(flip))].sort((a, b) => a - b);
  const top = levels.slice(-2);
  const bottom = levels.slice(0, 2);
  const dist = order.map((k) => {
    const idx = keys.map((x, i) => (x === k ? i : -1)).filter((i) => i >= 0);
    const share = (W ? idx.reduce((s2, i) => s2 + W[i], 0) / W.reduce((s2, x) => s2 + x, 0) : idx.length / keys.length) * 100;
    return { label: k, n: idx.length, pct: share };
  });
  return {
    n: keys.length, min: lo, max: hi, dist, mean: sm.mean, sd: sm.sd, median: sm.median, ci: sm.ci,
    top2: wShare(vals, W, (v) => top.includes(v)),
    bottom2: wShare(vals, W, (v) => bottom.includes(v)),
  };
}

/** Well-known labelled scales (lowest first); scores are 1..n. */
export const ORDINAL_PRESETS: { id: string; en: string; fa: string; levels: string[][] }[] = [
  { id: 'agree5', en: 'Agreement (5)', fa: 'موافقت (۵ سطح)', levels: [['strongly disagree', 'کاملا مخالفم', 'کاملاً مخالفم', 'کاملا مخالف'], ['disagree', 'مخالفم', 'مخالف'], ['neutral', 'neither agree nor disagree', 'خنثی', 'نظری ندارم', 'بی‌نظر', 'نه موافق نه مخالف'], ['agree', 'موافقم', 'موافق'], ['strongly agree', 'کاملا موافقم', 'کاملاً موافقم', 'کاملا موافق']] },
  { id: 'quality5', en: 'Quality (bad … excellent)', fa: 'کیفیت (بد … عالی)', levels: [['very bad', 'very poor', 'خیلی بد', 'بسیار بد', 'ضعیف'], ['bad', 'poor', 'بد', 'ضعیف'], ['neutral', 'average', 'fair', 'okay', 'خنثی', 'متوسط', 'معمولی', 'قابل قبول'], ['good', 'خوب'], ['excellent', 'very good', 'great', 'عالی', 'خیلی خوب', 'بسیار خوب']] },
  { id: 'satisf5', en: 'Satisfaction (5)', fa: 'رضایت (۵ سطح)', levels: [['very dissatisfied', 'خیلی ناراضی', 'کاملا ناراضی', 'کاملاً ناراضی'], ['dissatisfied', 'ناراضی'], ['neutral', 'خنثی', 'متوسط'], ['satisfied', 'راضی'], ['very satisfied', 'خیلی راضی', 'کاملا راضی', 'کاملاً راضی']] },
  { id: 'level5', en: 'Level (very low … very high)', fa: 'میزان (خیلی کم … خیلی زیاد)', levels: [['very low', 'خیلی کم', 'بسیار کم'], ['low', 'کم'], ['medium', 'moderate', 'متوسط', 'تا حدی'], ['high', 'زیاد'], ['very high', 'خیلی زیاد', 'بسیار زیاد']] },
  { id: 'level3', en: 'Level (low / medium / high)', fa: 'میزان (کم / متوسط / زیاد)', levels: [['low', 'کم'], ['medium', 'moderate', 'average', 'متوسط'], ['high', 'زیاد']] },
  { id: 'freq5', en: 'Frequency (never … always)', fa: 'تکرار (هرگز … همیشه)', levels: [['never', 'هرگز', 'هیچ‌وقت', 'هیچوقت'], ['rarely', 'به ندرت', 'به‌ندرت', 'کم'], ['sometimes', 'گاهی', 'گاهی اوقات'], ['often', 'اغلب', 'بیشتر اوقات'], ['always', 'همیشه']] },
  { id: 'yesno', en: 'No / Yes (0 / 1)', fa: 'خیر / بله (۰ / ۱)', levels: [['no', 'false', 'خیر', 'نه', 'نیست'], ['yes', 'true', 'بله', 'آری', 'هست']] },
];

/** Scores for a preset using the spellings that actually occur in the data (levels that don't occur are skipped, the rest keep their 1..n rank). */
export function presetScores(presetId: string, values: string[]): Record<string, number> | null {
  const pr = ORDINAL_PRESETS.find((p) => p.id === presetId);
  if (!pr) return null;
  const out: Record<string, number> = {};
  const offset = presetId === 'yesno' ? -1 : 0;
  for (const v of values) {
    const n = norm(v);
    const i = pr.levels.findIndex((syn) => syn.some((x) => norm(x) === n));
    if (i < 0) return null;
    out[v] = i + 1 + offset;
  }
  return out;
}

/** The first preset that explains every distinct answer (and at least two of them). */
export function matchPreset(values: string[]): { id: string; scores: Record<string, number> } | null {
  const u = [...new Set(values.map((v) => v.trim()).filter(Boolean))];
  const distinct = new Set(u.map(norm)).size;
  if (distinct < 2) return null;
  const hits: { id: string; scores: Record<string, number>; extra: number }[] = [];
  for (const p of ORDINAL_PRESETS) {
    const sc = presetScores(p.id, u);
    if (sc && new Set(Object.values(sc)).size === distinct) hits.push({ id: p.id, scores: sc, extra: p.levels.length - distinct });
  }
  // the scale with the fewest unused levels explains the data best (low/medium/high → 3 levels, not 5)
  hits.sort((x, y) => x.extra - y.extra);
  return hits[0] ? { id: hits[0].id, scores: hits[0].scores } : null;
}

/** Letters a, b, c… as scores. `highFirst` makes "a" the best (highest) answer. */
export function letterScores(values: string[], highFirst: boolean): Record<string, number> {
  const u = [...new Set(values.map((v) => v.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const out: Record<string, number> = {};
  u.forEach((v, i) => { out[v] = highFirst ? u.length - i : i + 1; });
  return out;
}

/** Quiz scoring: the chosen answers score 1, everything else 0. */
export function quizScores(values: string[], correct: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  const c = correct.map(norm);
  for (const v of [...new Set(values.map((x) => x.trim()).filter(Boolean))]) out[v] = c.includes(norm(v)) ? 1 : 0;
  return out;
}

/** Plain default: 1, 2, 3… in alphabetical order, to be edited by hand. */
export function defaultScores(values: string[]): Record<string, number> {
  const u = [...new Set(values.map((v) => v.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  return Object.fromEntries(u.map((v, i) => [v, i + 1]));
}

// ------------------------------------------------------------ composite score

/** Weighted 0–100 score per respondent over the given questions; null when less than half of the weight was answered. */
export function compositeScores(t: Table, rows: number[], qs: SurveyQuestion[]): (number | null)[] {
  const cols = qs.map((q) => ({ w: q.weight !== undefined && q.weight >= 0 ? q.weight : 1, v: normalizedValues(q, questionCells(t, rows, q)) }));
  const totalW = cols.reduce((s, c) => s + c.w, 0);
  return rows.map((_, i) => {
    let sw = 0;
    let sum = 0;
    for (const c of cols) {
      const x = c.v[i];
      if (x === null || x === undefined) continue;
      sw += c.w;
      sum += c.w * x;
    }
    return sw > 0 && totalW > 0 && sw >= totalW / 2 ? (sum / sw) * 100 : null;
  });
}

// ------------------------------------------------------------- verification

export interface CheckResult {
  check: SurveyCheck;
  /** table row indexes of the respondents who broke the rule */
  failed: number[];
}

function cellOf(t: Table, q: SurveyQuestion | undefined, i: number): Cell {
  if (!q) return null;
  const ci = t.columns.findIndex((c) => c.name === q.col);
  return ci < 0 ? null : (t.rows[i][ci] ?? null);
}

/** Runs the survey's verification rules over every row of the table. */
export function validateResponses(t: Table, sv: Survey): { results: CheckResult[]; failed: number[] } {
  const results: CheckResult[] = [];
  const by = new Map(sv.questions.map((q) => [q.id, q]));
  const all = t.rows.map((_, i) => i);
  for (const ck of sv.checks ?? []) {
    const failed: number[] = [];
    if (ck.kind === 'attention') {
      const q = by.get(ck.q);
      if (q) {
        const want = norm(ck.expected);
        for (const i of all) {
          const c = cellOf(t, q, i);
          const tx = toText(c);
          const nv = toNum(c);
          if (tx === null) { failed.push(i); continue; } // no answer to a trap question counts as failing it
          const ok = norm(tx) === want || (nv !== null && toNum(ck.expected) === nv);
          if (!ok) failed.push(i);
        }
      }
    } else if (ck.kind === 'consistency') {
      const a = by.get(ck.a);
      const b = by.get(ck.b);
      if (a && b && isNumeric(a) && isNumeric(b)) {
        const ra = questionScale(a);
        const rb = questionScale(b);
        const va = numericValues(a, all.map((i) => cellOf(t, a, i)));
        const vb = numericValues(b, all.map((i) => cellOf(t, b, i)));
        for (const i of all) {
          if (va[i] === null || vb[i] === null) continue;
          // compare on A's scale so "tolerance" is in points of A
          const span = ra ? ra[1] - ra[0] : 1;
          const x = ra ? (va[i] as number - ra[0]) / (span || 1) : (va[i] as number);
          const y = rb && rb[1] > rb[0] ? ((vb[i] as number) - rb[0]) / (rb[1] - rb[0]) : (vb[i] as number);
          const diff = ra ? Math.abs(x - y) * span : Math.abs(x - y);
          if (diff > ck.tol + 1e-9) failed.push(i);
        }
      }
    } else if (ck.kind === 'straight') {
      const qs = ck.qs.map((id) => by.get(id)).filter((q): q is SurveyQuestion => !!q && isNumeric(q));
      if (qs.length >= 3) {
        // use the raw answers (before reverse-coding): ticking the same box down a grid is the signal
        for (const i of all) {
          const raw = qs.map((q) => toText(cellOf(t, q, i)));
          if (raw.some((x) => x === null)) continue;
          if (new Set(raw.map((x) => norm(x as string))).size === 1) failed.push(i);
        }
      }
    } else if (ck.kind === 'logic') {
      const a = by.get(ck.a);
      const b = by.get(ck.b);
      if (a && b) {
        const vals = ck.aValues.map(norm);
        for (const i of all) {
          const av = toText(cellOf(t, a, i));
          if (av === null || !vals.includes(norm(av))) continue;
          const has = toText(cellOf(t, b, i)) !== null;
          if (ck.mode === 'empty' ? has : !has) failed.push(i);
        }
      }
    }
    results.push({ check: ck, failed });
  }
  return { results, failed: [...new Set(results.flatMap((r) => r.failed))].sort((x, y) => x - y) };
}

// ------------------------------------------------- paper forms: data entry

function distinctValues(t: Table, col: string, split?: string): string[] {
  const ci = t.columns.findIndex((c) => c.name === col);
  if (ci < 0) return [];
  const set = new Set<string>();
  for (const r of t.rows) {
    const v = toText(r[ci]);
    if (v === null) continue;
    if (split) for (const p of v.split(split)) { const x = p.trim(); if (x) set.add(x); }
    else set.add(v);
  }
  return [...set].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

/** The answer options of a choice question, in code order (option 1 is the first). */
export function optionsOf(q: SurveyQuestion, t?: Table): string[] {
  if (q.type === 'ordinal') return scoreOrder(q);
  if (q.type === 'single') return q.options?.length ? q.options : t ? distinctValues(t, q.col) : [];
  if (q.type === 'multi') return q.options?.length ? q.options : t ? distinctValues(t, q.col, q.sep ?? ';') : [];
  return [];
}

export type EntryError = 'number' | 'range' | 'option';
export type EntryResult = { ok: true; value: Cell } | { ok: false; error: EntryError };

function pickOption(opts: string[], tok: string): string | null {
  const n = norm(tok);
  const byLabel = opts.find((o) => norm(o) === n);
  if (byLabel !== undefined) return byLabel;
  const code = toNum(tok);
  if (code !== null && Number.isInteger(code) && code >= 1 && code <= opts.length) return opts[code - 1];
  return null;
}

/** Turns what was typed from a paper form into the value to store: scale numbers, option numbers/labels, several options for multi-choice. */
export function parseEntry(q: SurveyQuestion, raw: string, options: string[]): EntryResult {
  const x = raw.trim();
  if (x === '') return { ok: true, value: null };
  switch (q.type) {
    case 'likert': case 'nps': {
      const n = toNum(x);
      if (n === null) return { ok: false, error: 'number' };
      const [lo, hi] = q.type === 'nps' ? [0, 10] : scaleRange(q);
      return Number.isInteger(n) && n >= lo && n <= hi ? { ok: true, value: n } : { ok: false, error: 'range' };
    }
    case 'number': {
      const n = toNum(x);
      return n === null ? { ok: false, error: 'number' } : { ok: true, value: n };
    }
    case 'single': case 'ordinal': {
      if (!options.length) return { ok: true, value: x };
      const o = pickOption(options, x);
      return o === null ? { ok: false, error: 'option' } : { ok: true, value: o };
    }
    case 'multi': {
      if (!options.length) return { ok: true, value: x };
      let toks = x.split(/[\s,;،]+/).filter(Boolean);
      // "13" with fewer than 10 options means options 1 and 3
      if (options.length < 10) toks = toks.flatMap((tk) => (/^[0-9۰-۹٠-٩]{2,}$/.test(tk) && !pickOption(options, tk) ? [...normalizeDigits(tk)] : [tk]));
      const out: string[] = [];
      for (const tk of toks) {
        const o = pickOption(options, tk);
        if (o === null) return { ok: false, error: 'option' };
        if (!out.includes(o)) out.push(o);
      }
      return { ok: true, value: out.join(q.sep ?? ';') };
    }
    default: {
      const n = toNum(x);
      return { ok: true, value: n !== null && /^[\s0-9۰-۹٠-٩.]+$/.test(x) ? n : x };
    }
  }
}

/** What to show in the entry box when an existing row is edited (the codes a clerk would type). */
export function entryText(q: SurveyQuestion, cell: Cell, options: string[]): string {
  const t = toText(cell);
  if (t === null) return '';
  if (q.type === 'single' || q.type === 'ordinal') { const i = options.findIndex((o) => norm(o) === norm(t)); return i >= 0 ? String(i + 1) : t; }
  if (q.type === 'multi') {
    if (!options.length) return t;
    return t.split(q.sep ?? ';').map((p) => p.trim()).filter(Boolean).map((p) => { const i = options.findIndex((o) => norm(o) === norm(p)); return i >= 0 ? String(i + 1) : p; }).join(' ');
  }
  return t;
}

export interface InvalidCell {
  row: number;
  q: SurveyQuestion;
  value: string;
  reason: EntryError;
}

/** Stored answers that do not fit the question definition (typos from data entry): out-of-range scale values, unknown options, non-numbers. */
export function invalidCells(t: Table, sv: Survey): InvalidCell[] {
  const out: InvalidCell[] = [];
  for (const q of sv.questions) {
    if (q.type === 'skip' || q.type === 'text') continue;
    const ci = t.columns.findIndex((c) => c.name === q.col);
    if (ci < 0) continue;
    const opts = q.type === 'single' || q.type === 'multi' ? (q.options ?? []) : optionsOf(q);
    for (let i = 0; i < t.rows.length; i++) {
      const v = toText(t.rows[i][ci]);
      if (v === null) continue;
      let reason: EntryError | null = null;
      if (q.type === 'likert' || q.type === 'nps') {
        const n = toNum(v);
        const [lo, hi] = q.type === 'nps' ? [0, 10] : scaleRange(q);
        reason = n === null ? 'number' : n < lo || n > hi || !Number.isInteger(n) ? 'range' : null;
      } else if (q.type === 'number') reason = toNum(v) === null ? 'number' : null;
      else if (q.type === 'ordinal') reason = scoreKey(q, v) === null ? 'option' : null;
      else if (opts.length) {
        const parts = q.type === 'multi' ? v.split(q.sep ?? ';').map((x) => x.trim()).filter(Boolean) : [v];
        reason = parts.every((p) => opts.some((o) => norm(o) === norm(p))) ? null : 'option';
      }
      if (reason) out.push({ row: i, q, value: v, reason });
    }
  }
  return out;
}

/** Form numbers that occur more than once. */
export function duplicateIds(t: Table, col: string): { value: string; rows: number[] }[] {
  const ci = t.columns.findIndex((c) => c.name === col);
  if (ci < 0) return [];
  const m = new Map<string, number[]>();
  t.rows.forEach((r, i) => {
    const v = toText(r[ci]);
    if (v !== null) (m.get(norm(v)) ?? m.set(norm(v), []).get(norm(v))!).push(i);
  });
  return [...m.entries()].filter(([, rows]) => rows.length > 1).map(([value, rows]) => ({ value: toText(t.rows[rows[0]][ci]) ?? value, rows }));
}

export interface EntryMismatch {
  rowA: number;
  rowB: number;
  col: string;
  a: string;
  b: string;
}

/** Double data entry: compares two typings of the same forms, matched by form number (or by row order without one). */
export function compareEntries(a: Table, b: Table, idCol?: string): { mismatches: EntryMismatch[]; onlyA: number[]; onlyB: number[]; compared: number } {
  const cols = a.columns.map((c) => c.name).filter((n) => b.columns.some((c) => c.name === n) && n !== idCol);
  const idxA = idCol ? a.columns.findIndex((c) => c.name === idCol) : -1;
  const idxB = idCol ? b.columns.findIndex((c) => c.name === idCol) : -1;
  const pairs: [number, number][] = [];
  const onlyA: number[] = [];
  const onlyB: number[] = [];
  if (idxA >= 0 && idxB >= 0) {
    const mb = new Map<string, number>();
    b.rows.forEach((r, i) => { const k = toText(r[idxB]); if (k !== null && !mb.has(norm(k))) mb.set(norm(k), i); });
    const used = new Set<number>();
    a.rows.forEach((r, i) => {
      const k = toText(r[idxA]);
      const j = k === null ? undefined : mb.get(norm(k));
      if (j === undefined) onlyA.push(i); else { pairs.push([i, j]); used.add(j); }
    });
    b.rows.forEach((_, j) => { if (!used.has(j)) onlyB.push(j); });
  } else {
    for (let i = 0; i < Math.min(a.rows.length, b.rows.length); i++) pairs.push([i, i]);
    for (let i = b.rows.length; i < a.rows.length; i++) onlyA.push(i);
    for (let j = a.rows.length; j < b.rows.length; j++) onlyB.push(j);
  }
  const mismatches: EntryMismatch[] = [];
  for (const [i, j] of pairs)
    for (const c of cols) {
      const x = toText(a.rows[i][a.columns.findIndex((k) => k.name === c)]) ?? '';
      const y = toText(b.rows[j][b.columns.findIndex((k) => k.name === c)]) ?? '';
      const nx = toNum(x);
      const ny = toNum(y);
      if (!(nx !== null && ny !== null ? nx === ny : norm(x) === norm(y))) mismatches.push({ rowA: i, rowB: j, col: c, a: x, b: y });
    }
  return { mismatches, onlyA, onlyB, compared: pairs.length };
}

/** An empty response table for a questionnaire designed from scratch: a form-number column followed by one column per question. */
export function blankTable(name: string, serial: string, questions: SurveyQuestion[]): Table {
  return { name, columns: [{ name: serial, type: 'integer' }, ...questions.map((q) => ({ name: q.col, type: colTypeFor(q.type) }))], rows: [] };
}

export function colTypeFor(type: QType): 'integer' | 'real' | 'text' {
  return type === 'likert' || type === 'nps' ? 'integer' : type === 'number' ? 'real' : 'text';
}

/** Standard labels of a ready-made scale in one language (used when a scale is created before any answers exist). */
export function presetLabels(presetId: string, lang: 'fa' | 'en'): string[] | null {
  const pr = ORDINAL_PRESETS.find((p) => p.id === presetId);
  if (!pr) return null;
  const fa = /[؀-ۿ]/;
  return pr.levels.map((syn) => (lang === 'fa' ? syn.find((x) => fa.test(x)) : syn.find((x) => !fa.test(x))) ?? syn[0]).map((x) => x.charAt(0).toUpperCase() + x.slice(1));
}
