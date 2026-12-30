// Analysis advisor: looks at the chosen variables, proposes a roadmap of analysis steps, runs it, checks the
// assumptions / cross-checks the answer, and REVISES the roadmap when something does not hold (e.g. normality fails
// -> a rank test replaces the t-test; the methods disagree -> a transformation is tried), until the result is stable
// or the attempts are used up. Rule based and fully offline; the numbers come from the statistics engine
// (src/vendor/analystCore.js, imported from your data-analyst plugin by scripts/import-analyst.mjs).
//
// The core is a generator: each `yield` is one event (plan / step finished / roadmap revised), so the screen can
// either drain it (automatic) or advance it one step at a time (guided).
import { S, T, P } from '../vendor/analystCore';
import { brantTest, chi2Sf, glmFit, multinomialFit, nbFit, normalP2, ordinalFit } from './statsModels';
import { matchPreset } from './survey';
import type { Table } from './types';
import type { ChartData } from './anChart';

export type VarKind = 'num' | 'cat' | 'bin';
export interface AVar { name: string; kind: VarKind; values: (number | string | null)[] }

export interface Spec {
  outcome?: string;
  predictors: string[];
  /** two or more numeric columns measured on the same subjects (paired / repeated measures) */
  repeated: string[];
  /** survival: follow-up time and event (1 = happened, 0 = censored) */
  time?: string;
  event?: string;
  /** the outcome is a count (0, 1, 2, …): fit a Poisson regression */
  counts?: boolean;
  /** the outcome categories are ordered (Likert scale, low/medium/high): proportional-odds regression */
  ordinal?: boolean;
  alpha?: number;
  lang?: 'fa' | 'en';
}

export interface Out { title?: string; head: string[]; rows: (string | number)[][] }
export type StepStatus = 'ok' | 'warn' | 'fail';
export interface StepOut { status: StepStatus; summary: string; tables?: Out[]; charts?: ChartData[]; revise?: { reason: string; steps: StepDef[] }; stop?: boolean }
export interface StepDef { id: string; title: string; why: string; run: (c: Ctx) => StepOut }
export interface StepView { id: string; title: string; why: string; state: 'pending' | 'done' | 'replaced'; out?: StepOut }
export interface Roadmap { version: number; reason: string; steps: StepView[] }
export type Verdict = 'ok' | 'caution' | 'inconclusive' | 'cannot';
export interface Report {
  design: string;
  designLabel: string;
  roadmaps: Roadmap[];
  executed: StepView[];
  verdict: Verdict;
  headline: string;
  bullets: string[];
  /** cluster labels for the rows that were used (row index into the table) */
  labels?: { rows: number[]; values: number[]; name: string };
}
export type AdvisorEvent =
  | { kind: 'plan'; roadmap: Roadmap }
  | { kind: 'step'; step: StepView; roadmap: Roadmap }
  | { kind: 'revise'; roadmap: Roadmap };

export interface Ctx {
  L: (en: string, fa: string) => string;
  alpha: number;
  vars: Map<string, AVar>;
  spec: Spec;
  state: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  notes: string[];
}

// ------------------------------------------------------------------ helpers

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const fm = (x: number, d = 3): string => (Number.isFinite(x) ? (x !== 0 && Math.abs(x) < 1e-3 ? x.toExponential(2) : x.toFixed(d)) : '–');
const pe = (p: number): string => (!Number.isFinite(p) ? 'p=–' : p < 0.001 ? 'p<0.001' : `p=${p.toFixed(3)}`);
const fp = (p: number): string => (!Number.isFinite(p) ? '–' : p < 0.001 ? '<0.001' : p.toFixed(3));
const skewOf = (a: number[]): number => (a.length > 2 ? S.skew(a) : 0);

/** Column kinds: numbers with only two values and two-level text are binary; few-level text is categorical. */
export function tableVars(t: Table): AVar[] {
  return t.columns.map((c, j) => {
    const values = t.rows.map((r) => {
      const v = r[j];
      if (v === null || v === undefined || v === '') return null;
      if (c.type === 'integer' || c.type === 'real') return isNum(v) ? v : Number.isFinite(Number(v)) ? Number(v) : null;
      if (c.type === 'boolean') return (v as unknown) === true || v === 1 || v === '1' || String(v).toLowerCase() === 'true' ? 1 : 0;
      return String(v);
    });
    const distinct = new Set(values.filter((v) => v !== null)).size;
    let kind: VarKind;
    if (c.type === 'integer' || c.type === 'real' || c.type === 'boolean') kind = distinct <= 2 ? 'bin' : 'num';
    else kind = distinct <= 2 ? 'bin' : 'cat';
    return { name: c.name, kind, values };
  });
}

/** Row numbers / identifiers (all different integers, or named id): not worth analysing. */
export function idLike(v: AVar): boolean {
  if (v.kind !== 'num') return false;
  const a = v.values.filter(isNum);
  if (a.length < 5) return false;
  const distinct = new Set(a).size;
  const allInt = a.every((x) => Number.isInteger(x));
  return (allInt && distinct === a.length && /(^|[_\s-])(id|no|number|شماره|کد|ردیف)$/i.test(v.name.trim())) || (allInt && distinct === a.length && a.every((x, i) => i === 0 || x === a[i - 1] + 1));
}

function level(v: number | string | null): string { return v === null ? '' : String(v); }

// ------------------------------------------------------------------ design choice

export interface DesignInfo { id: string; label: string; why: string }

export function chooseDesign(spec: Spec, vars: Map<string, AVar>, L: Ctx['L']): DesignInfo {
  const y = spec.outcome ? vars.get(spec.outcome) : undefined;
  const xs = spec.predictors.map((n) => vars.get(n)).filter((v): v is AVar => !!v);
  if (spec.time && spec.event) return { id: 'survival', label: L('Survival (time to event)', 'بقا (زمان تا رویداد)'), why: L('A follow-up time and an event column were given.', 'ستون زمان پیگیری و رویداد داده شده است.') };
  if (spec.repeated.length === 2) return { id: 'paired', label: L('Paired comparison', 'مقایسهٔ زوجی'), why: L('Two numeric columns measured on the same subjects.', 'دو ستون عددی از همان آزمودنی‌ها.') };
  if (spec.repeated.length >= 3) return { id: 'repeated', label: L('Repeated measures', 'اندازه‌گیری مکرر'), why: L('Three or more numeric columns on the same subjects.', 'سه ستون عددی یا بیشتر از همان آزمودنی‌ها.') };
  if (!y) return { id: 'explore', label: L('Exploration (structure, correlations, clusters)', 'کاوش (ساختار، همبستگی، خوشه‌ها)'), why: L('No outcome was chosen, so the advisor looks for structure in the data.', 'متغیر پاسخ انتخاب نشده؛ مشاور ساختار داده را می‌کاود.') };
  if (xs.length === 0) return { id: 'explore', label: L('Exploration', 'کاوش'), why: L('An outcome without explanatory variables: describe it first.', 'پاسخ بدون متغیر توضیحی: ابتدا توصیف.') };
  if (spec.ordinal && (y.kind === 'cat' || y.kind === 'num') && xs.some((v) => v.kind === 'num') && ordinalLevels(y).length >= 3 && ordinalLevels(y).length <= 12) return { id: 'ordinal', label: L('Ordinal logistic regression', 'رگرسیون لجستیک ترتیبی'), why: L('The outcome has ordered categories (like a rating scale): the model respects the order.', 'پاسخ رسته‌های مرتب دارد (مثل مقیاس رتبه‌ای): مدل ترتیب را در نظر می‌گیرد.') };
  if (spec.counts && y.kind === 'num') return { id: 'poisson', label: L('Poisson regression (counts)', 'رگرسیون پواسون (شمارش)'), why: L('The outcome is a count: a Poisson model keeps predictions non-negative and uses the right spread.', 'پاسخ یک شمارش است: مدل پواسون پیش‌بینی را نامنفی نگه می‌دارد و پراکندگی درست را به‌کار می‌برد.') };
  if (y.kind === 'cat' && new Set(y.values.filter((v) => v !== null)).size >= 3 && xs.some((v) => v.kind === 'num')) return { id: 'multinomial', label: L('Multinomial logistic regression', 'رگرسیون لجستیک چندکلاسه'), why: L('An outcome with three or more categories and numeric predictors.', 'پاسخ با سه رستهٔ یا بیشتر و پیش‌بین‌های عددی.') };
  if (y.kind === 'bin' && xs.length >= 1 && (xs.some((v) => v.kind === 'num') || xs.length > 1)) return { id: 'logistic', label: L('Logistic regression', 'رگرسیون لجستیک'), why: L('A two-level outcome with several or numeric predictors.', 'پاسخ دوحالته با پیش‌بین‌های عددی یا چندتا.') };
  if (y.kind === 'num' && xs.length === 1 && xs[0].kind !== 'num') return { id: 'groups', label: L('Group comparison', 'مقایسهٔ گروه‌ها'), why: L('A numeric outcome across the levels of one grouping variable.', 'پاسخ عددی در سطوح یک متغیر گروه‌بندی.') };
  if (y.kind === 'num' && xs.length === 1) return { id: 'relation', label: L('Relationship between two numeric variables', 'رابطهٔ دو متغیر عددی'), why: L('Two numeric variables: strength and form of the relationship.', 'دو متغیر عددی: شدت و شکل رابطه.') };
  if (y.kind === 'num') return { id: 'regression', label: L('Multiple regression', 'رگرسیون چندگانه'), why: L('A numeric outcome with several explanatory variables.', 'پاسخ عددی با چند متغیر توضیحی.') };
  if (xs.length === 1 && xs[0].kind !== 'num') return { id: 'contingency', label: L('Association of two categorical variables', 'وابستگی دو متغیر رسته‌ای'), why: L('Both variables are categories: compare the counts.', 'هر دو متغیر رسته‌ای‌اند: مقایسهٔ شمارش‌ها.') };
  return { id: 'groups', label: L('Group comparison', 'مقایسهٔ گروه‌ها'), why: L('Compare the outcome across groups.', 'مقایسهٔ پاسخ بین گروه‌ها.') };
}

/** A few ready-made questions the advisor would ask of this table (for the one-click automatic mode). */
export function suggestSpecs(vars: AVar[], lang: 'fa' | 'en' = 'en'): { spec: Spec; text: string }[] {
  const L = (en: string, fa: string) => (lang === 'fa' ? fa : en);
  const nums = vars.filter((v) => v.kind === 'num' && new Set(v.values).size > 5 && !idLike(v));
  const cats = vars.filter((v) => (v.kind === 'cat' || v.kind === 'bin') && new Set(v.values.filter((x) => x !== null)).size <= 8);
  const out: { spec: Spec; text: string }[] = [];
  const base = { predictors: [] as string[], repeated: [] as string[], lang };
  if (nums.length && cats.length) out.push({ spec: { ...base, outcome: nums[0].name, predictors: [cats[0].name] }, text: L(`${nums[0].name} by ${cats[0].name}`, `${nums[0].name} بر حسب ${cats[0].name}`) });
  if (nums.length >= 2) out.push({ spec: { ...base, outcome: nums[0].name, predictors: [nums[1].name] }, text: L(`${nums[0].name} vs ${nums[1].name}`, `${nums[0].name} در برابر ${nums[1].name}`) });
  if (nums.length >= 3) out.push({ spec: { ...base, outcome: nums[0].name, predictors: nums.slice(1, 4).map((v) => v.name) }, text: L(`${nums[0].name} explained by ${nums.slice(1, 4).map((v) => v.name).join(', ')}`, `${nums[0].name} با پیش‌بین‌های ${nums.slice(1, 4).map((v) => v.name).join('، ')}`) });
  const bin = vars.find((v) => v.kind === 'bin');
  if (bin && nums.length) out.push({ spec: { ...base, outcome: bin.name, predictors: nums.slice(0, 3).map((v) => v.name).filter((n) => n !== bin.name) }, text: L(`${bin.name} predicted from numbers`, `پیش‌بینی ${bin.name} از متغیرهای عددی`) });
  if (cats.length >= 2) out.push({ spec: { ...base, outcome: cats[0].name, predictors: [cats[1].name] }, text: L(`${cats[0].name} vs ${cats[1].name} (counts)`, `${cats[0].name} در برابر ${cats[1].name} (شمارش)`) });
  out.push({ spec: { ...base }, text: L('Explore: structure, correlations, clusters', 'کاوش: ساختار، همبستگی، خوشه‌ها') });
  return out;
}

// ------------------------------------------------------------------ the engine

const MAX_REVISIONS = 6;

export function* analyzeSteps(table: Table, spec0: Spec): Generator<AdvisorEvent, Report> {
  const lang = spec0.lang ?? 'en';
  const L: Ctx['L'] = (en, fa) => (lang === 'fa' ? fa : en);
  const vars = new Map(tableVars(table).map((v) => [v.name, v]));
  const spec: Spec = { ...spec0, predictors: spec0.predictors.filter((n) => n !== spec0.outcome) };
  const ctx: Ctx = { L, alpha: spec.alpha ?? 0.05, vars, spec, state: {}, notes: [] };
  const design = chooseDesign(spec, vars, L);
  const BUILD: Record<string, (c: Ctx) => StepDef[]> = { ordinal: ordinalPlan, groups: groupsPlan, relation: relationPlan, regression: regressionPlan, logistic: logisticPlan, poisson: poissonPlan, multinomial: multinomialPlan, contingency: contingencyPlan, paired: pairedPlan, repeated: repeatedPlan, survival: survivalPlan, explore: explorePlan };

  const views: StepView[] = [];
  const executed: StepView[] = [];
  const roadmaps: Roadmap[] = [];
  const mk = (defs: StepDef[], reason: string): Roadmap => ({ version: roadmaps.length + 1, reason, steps: defs.map((d) => ({ id: d.id, title: d.title, why: d.why, state: 'pending' as const })) });

  let defs: StepDef[] = [{ id: 'data', title: L('Check the data', 'بررسی داده'), why: L('Sample size, missing values, constants.', 'حجم نمونه، مقدار گم‌شده، ثابت بودن.'), run: (c) => dataCheck(c, table, design.id) }, ...BUILD[design.id](ctx)];
  let road = mk(defs, design.why);
  roadmaps.push(road);
  yield { kind: 'plan', roadmap: road };
  let revisions = 0;
  let stopped = false;
  while (!stopped) {
    const idx = road.steps.findIndex((s) => s.state === 'pending');
    if (idx < 0) break;
    const def = defs[idx];
    let out: StepOut;
    try {
      out = def.run(ctx);
    } catch (e) {
      out = { status: 'fail', summary: L('This step could not run: ', 'اجرای این گام ممکن نشد: ') + String((e as Error).message ?? e), stop: false };
    }
    const sv = road.steps[idx];
    sv.state = 'done';
    sv.out = out;
    executed.push({ ...sv });
    views.push(sv);
    yield { kind: 'step', step: sv, roadmap: road };
    if (out.stop) { stopped = true; continue; }
    if (out.revise && revisions < MAX_REVISIONS) {
      revisions++;
      const done = defs.slice(0, idx + 1);
      const next = [...done, ...out.revise.steps];
      const nr: Roadmap = { version: roadmaps.length + 1, reason: out.revise.reason, steps: [...road.steps.slice(0, idx + 1).map((s) => ({ ...s })), ...out.revise.steps.map((d) => ({ id: d.id, title: d.title, why: d.why, state: 'pending' as const }))] };
      road.steps.slice(idx + 1).forEach((s) => { if (s.state === 'pending') s.state = 'replaced'; });
      defs = next;
      road = nr;
      roadmaps.push(road);
      yield { kind: 'revise', roadmap: road };
    }
  }

  // verdict
  const outs = executed.map((s) => s.out!).filter(Boolean);
  const failed = outs.some((o) => o.status === 'fail');
  const warns = outs.filter((o) => o.status === 'warn' && !o.revise).length;
  const final = ctx.state.final as { headline: string; bullets: string[] } | undefined;
  let verdict: Verdict = failed ? 'cannot' : ctx.state.disagree ? 'inconclusive' : warns > 0 || revisions >= MAX_REVISIONS ? 'caution' : 'ok';
  if (!final) verdict = 'cannot';
  const bullets = [...(final?.bullets ?? []), ...ctx.notes];
  if (revisions > 0) bullets.push(L(`The roadmap was revised ${revisions} time(s) to fit the data.`, `نقشهٔ راه ${revisions} بار برای سازگاری با داده اصلاح شد.`));
  const report: Report = {
    design: design.id,
    designLabel: design.label,
    roadmaps,
    executed,
    verdict,
    headline: final?.headline ?? [...executed].reverse().find((x) => x.out?.status === 'fail')?.out?.summary ?? L('The analysis could not be completed.', 'تحلیل کامل نشد.'),
    bullets,
    labels: ctx.state.labels,
  };
  return report;
}

// Messages between threads must be plain data: the step functions kept in `revise` are dropped (the reason stays).
const plainOut = (o: StepOut | undefined): StepOut | undefined => (o && o.revise ? { ...o, revise: { reason: o.revise.reason, steps: [] } } : o);
const plainStep = (s: StepView): StepView => ({ ...s, out: plainOut(s.out) });
const plainRoad = (r: Roadmap): Roadmap => ({ ...r, steps: r.steps.map(plainStep) });
export const plainEvent = (e: AdvisorEvent): AdvisorEvent => (e.kind === 'step' ? { kind: 'step', step: plainStep(e.step), roadmap: plainRoad(e.roadmap) } : { kind: e.kind, roadmap: plainRoad(e.roadmap) });
export const plainReport = (r: Report): Report => ({ ...r, roadmaps: r.roadmaps.map(plainRoad), executed: r.executed.map(plainStep) });

/** Runs everything (automatic mode). */
export function analyze(table: Table, spec: Spec): Report {
  const g = analyzeSteps(table, spec);
  for (;;) {
    const r = g.next();
    if (r.done) return r.value;
  }
}

// ------------------------------------------------------------------ shared steps

function dataCheck(c: Ctx, table: Table, design: string): StepOut {
  const { L } = c;
  const names = new Set<string>([...(c.spec.outcome ? [c.spec.outcome] : []), ...c.spec.predictors, ...c.spec.repeated, ...(c.spec.time ? [c.spec.time] : []), ...(c.spec.event ? [c.spec.event] : [])]);
  const used = names.size ? [...names] : table.columns.map((x) => x.name);
  const rows: (string | number)[][] = [];
  let bad = false;
  for (const n of used) {
    const v = c.vars.get(n);
    if (!v) { bad = true; rows.push([n, L('missing column', 'ستون یافت نشد'), '', '']); continue; }
    const present = v.values.filter((x) => x !== null);
    const distinct = new Set(present).size;
    rows.push([n, v.kind === 'num' ? L('numeric', 'عددی') : v.kind === 'bin' ? L('two levels', 'دوحالته') : L('categories', 'رسته‌ای'), `${present.length}/${v.values.length}`, distinct]);
    if (distinct < 2 && design !== 'explore') bad = true;
  }
  const totalMissing = used.reduce((s, n) => s + (c.vars.get(n)?.values.filter((x) => x === null).length ?? 0), 0);
  const out: Out = { head: [L('Column', 'ستون'), L('Kind', 'نوع'), L('Filled', 'پرشده'), L('Distinct', 'مقادیر متمایز')], rows };
  if (bad) return { status: 'fail', summary: L('A chosen column is missing or constant, so it cannot be analysed.', 'یکی از ستون‌ها وجود ندارد یا ثابت است؛ تحلیل ممکن نیست.'), tables: [out], stop: true };
  if (table.rows.length < 6) return { status: 'fail', summary: L('Too few rows (need at least 6).', 'ردیف‌ها خیلی کم است (دست‌کم ۶).'), tables: [out], stop: true };
  return { status: 'ok', summary: totalMissing > 0 ? L(`${totalMissing} empty cell(s) in the chosen columns; rows with a gap are left out of each test.`, `${totalMissing} خانهٔ خالی در ستون‌های انتخابی؛ ردیف‌های ناقص از هر آزمون کنار گذاشته می‌شوند.`) : L('No missing values.', 'مقدار گم‌شده‌ای نیست.'), tables: [out] };
}

const sec = (_c: Ctx, id: string, title: string, why: string, run: (c: Ctx) => StepOut): StepDef => ({ id, title, why, run: (cc) => run(cc) ?? ({ status: 'ok', summary: '' } as StepOut), });
void sec;

function cv(c: Ctx, name: string | undefined): AVar { return c.vars.get(name ?? '')!; }

/** Row-wise complete cases over several variables; returns row indexes. */
function complete(c: Ctx, names: string[]): number[] {
  const vs = names.map((n) => cv(c, n));
  const n = vs[0].values.length;
  const idx: number[] = [];
  for (let i = 0; i < n; i++) if (vs.every((v) => v.values[i] !== null && (v.kind !== 'num' || isNum(v.values[i])))) idx.push(i);
  return idx;
}

function normalityTable(c: Ctx, named: [string, number[]][]): { table: Out; allNormal: boolean; weak: boolean } {
  const { L, alpha } = c;
  let allNormal = true;
  let weak = false;
  const rows = named.map(([name, a]) => {
    const sw = a.length >= 3 && a.length <= 5000 ? T.shapiro(a) : null;
    const sk = skewOf(a);
    const ok = sw ? sw.p >= alpha || (a.length >= 40 && Math.abs(sk) < 1.5) : a.length >= 40;
    if (!ok) allNormal = false;
    if (a.length < 8) weak = true;
    return [name, a.length, sw ? fm(sw.W) : '–', sw ? fp(sw.p) : '–', fm(sk, 2), ok ? L('normal enough', 'نرمال کافی') : L('not normal', 'غیرنرمال')];
  });
  return { table: { title: L('Normality (Shapiro–Wilk)', 'نرمال بودن (شاپیرو–ویلک)'), head: [L('Group', 'گروه'), 'n', 'W', 'p', L('Skew', 'چولگی'), ''], rows }, allNormal, weak };
}

function permF(groups: number[][], B = 2000): number {
  const all = ([] as number[]).concat(...groups);
  const sizes = groups.map((g) => g.length);
  const f = (arr: number[]): number => {
    let o = 0;
    return T.anova(sizes.map((s) => { const part = arr.slice(o, o + s); o += s; return part; })).F;
  };
  const f0 = f(all);
  const R = T.rng(77);
  let hit = 1;
  const a = all.slice();
  for (let b = 0; b < B; b++) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    if (f(a) >= f0 - 1e-12) hit++;
  }
  return hit / (B + 1);
}

// ------------------------------------------------------------------ 1. group comparison

function groupArrays(c: Ctx): { names: string[]; arrs: number[][] } {
  const y = cv(c, c.spec.outcome);
  const x = cv(c, c.spec.predictors[0]);
  const m = new Map<string, number[]>();
  for (const i of complete(c, [y.name, x.name])) {
    const k = level(x.values[i]);
    if (!m.has(k)) m.set(k, []);
    m.get(k)!.push(y.values[i] as number);
  }
  const keep = [...m.entries()].filter(([, a]) => a.length >= 2).sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }));
  return { names: keep.map((k) => k[0]), arrs: keep.map((k) => k[1]) };
}

function groupsPlan(c: Ctx): StepDef[] {
  const { L } = c;
  const mean0 = (): number => 0; void mean0;
  const cur = (): { names: string[]; arrs: number[][] } => c.state.g as { names: string[]; arrs: number[][] };
  const load: StepDef = {
    id: 'profile', title: L('Describe the groups', 'توصیف گروه‌ها'), why: L('Sizes, means, spread of each group.', 'اندازه، میانگین و پراکندگی هر گروه.'),
    run: () => {
      const g = groupArrays(c);
      c.state.g = g;
      c.state.g0 = g;
      if (g.arrs.length < 2) return { status: 'fail', summary: L('Fewer than two groups with at least 2 values.', 'کمتر از دو گروه با دست‌کم ۲ مقدار.'), stop: true };
      const rows = g.names.map((n, i) => [n, g.arrs[i].length, fm(S.mean(g.arrs[i])), fm(S.sd(g.arrs[i])), fm(S.median(g.arrs[i]))]);
      return { status: 'ok', summary: L(`${g.arrs.length} groups, ${S.sum(g.arrs.map((a: number[]) => a.length))} observations.`, `${g.arrs.length} گروه، ${S.sum(g.arrs.map((a: number[]) => a.length))} مشاهده.`), charts: [{ kind: 'box', title: L('Distribution by group', 'توزیع به تفکیک گروه'), yLabel: c.spec.outcome ?? '', names: g.names, arrs: g.arrs }], tables: [{ head: [L('Group', 'گروه'), 'n', L('Mean', 'میانگین'), 'SD', L('Median', 'میانه')], rows }] };
    },
  };
  return [load, ...groupsChecks(c, cur, 'param')];
}

function groupsChecks(c: Ctx, cur: () => { names: string[]; arrs: number[][] }, family: 'param' | 'welch' | 'np'): StepDef[] {
  const { L, alpha } = c;
  const k = (): number => cur().arrs.length;
  const normal: StepDef = {
    id: 'normality', title: L('Check normality', 'بررسی نرمال بودن'), why: L('t-test / ANOVA assume roughly normal groups.', 'آزمون t و ANOVA فرض می‌کنند گروه‌ها تقریباً نرمال‌اند.'),
    run: () => {
      const g = cur();
      const r = normalityTable(c, g.names.map((n, i) => [n, g.arrs[i]]));
      c.state.normal = r.allNormal;
      if (!r.allNormal && family !== 'np') {
        return { status: 'warn', summary: L('At least one group is not normal: a rank-based test replaces the parametric one.', 'دست‌کم یک گروه نرمال نیست؛ آزمون رتبه‌ای جای آزمون پارامتری را می‌گیرد.'), tables: [r.table], revise: { reason: L('Normality was rejected.', 'نرمال بودن رد شد.'), steps: [mainStep(c, cur, 'np'), effectStep(c, cur, 'np'), postHocStep(c, cur, 'np'), crossStep(c, cur, 'np')] } };
      }
      return { status: r.weak ? 'warn' : 'ok', summary: r.allNormal ? L('Groups are normal enough.', 'گروه‌ها به‌اندازهٔ کافی نرمال‌اند.') : L('Not normal; already using a rank test.', 'غیرنرمال؛ آزمون رتبه‌ای در حال استفاده است.'), tables: [r.table] };
    },
  };
  const variance: StepDef = {
    id: 'variance', title: L('Check equal variances', 'بررسی برابری واریانس‌ها'), why: L('Student t / ANOVA also assume equal spread.', 'آزمون t استیودنت و ANOVA برابری پراکندگی را هم فرض می‌کنند.'),
    run: () => {
      const g = cur();
      const lv = T.levene(g.arrs);
      const eq = !lv || lv.p >= alpha;
      c.state.eqVar = eq;
      const tbl: Out = { title: L('Levene (Brown–Forsythe)', 'لِوِن (براون–فورسایث)'), head: ['F', 'df1', 'df2', 'p'], rows: [[fm(lv.F), lv.df1, lv.df2, fp(lv.p)]] };
      if (!eq) return { status: 'warn', summary: L('Variances differ: the Welch version is used.', 'واریانس‌ها متفاوت است؛ نسخهٔ ولش به‌کار می‌رود.'), tables: [tbl], revise: { reason: L('Unequal variances.', 'واریانس‌ها نابرابر.'), steps: [mainStep(c, cur, 'welch'), effectStep(c, cur, 'welch'), postHocStep(c, cur, 'welch'), crossStep(c, cur, 'welch')] } };
      return { status: 'ok', summary: L('Variances are similar.', 'واریانس‌ها مشابه است.'), tables: [tbl] };
    },
  };
  if (family === 'np') return [mainStep(c, cur, 'np'), effectStep(c, cur, 'np'), postHocStep(c, cur, 'np'), crossStep(c, cur, 'np')];
  void k;
  return [normal, variance, mainStep(c, cur, family), effectStep(c, cur, family), postHocStep(c, cur, family), crossStep(c, cur, family)];
}

type Fam = 'param' | 'welch' | 'np';

function mainTest(c: Ctx, g: { names: string[]; arrs: number[][] }, fam: Fam): { name: string; p: number; stat: string; text: string } {
  const { L } = c;
  if (g.arrs.length === 2) {
    const [a, b] = g.arrs;
    if (fam === 'np') { const r = T.mannWhitney(a, b); return { name: 'Mann–Whitney U', p: r.p, stat: `U=${fm(r.U, 1)}`, text: '' }; }
    const r = fam === 'welch' ? T.welch(a, b) : T.student(a, b);
    return { name: fam === 'welch' ? L('Welch t-test', 'آزمون t ولش') : L('Student t-test', 'آزمون t استیودنت'), p: r.p, stat: `t(${fm(r.df, 1)})=${fm(r.t)}`, text: `Δ=${fm(r.diff)} [${fm(r.ci[0])}, ${fm(r.ci[1])}]` };
  }
  if (fam === 'np') { const r = T.kruskal(g.arrs); return { name: 'Kruskal–Wallis', p: r.p, stat: `H(${r.df})=${fm(r.H)}`, text: '' }; }
  const r = fam === 'welch' ? T.welchAnova(g.arrs) : T.anova(g.arrs);
  return { name: fam === 'welch' ? L('Welch ANOVA', 'ANOVA ولش') : 'ANOVA', p: r.p, stat: `F(${fm(r.df1, 0)}, ${fm(r.df2, 1)})=${fm(r.F)}`, text: '' };
}

function mainStep(c: Ctx, cur: () => { names: string[]; arrs: number[][] }, fam: Fam): StepDef {
  const { L, alpha } = c;
  return {
    id: 'main', title: fam === 'np' ? L('Main test (rank-based)', 'آزمون اصلی (رتبه‌ای)') : fam === 'welch' ? L('Main test (Welch)', 'آزمون اصلی (ولش)') : L('Main test (t-test / ANOVA)', 'آزمون اصلی (t / ANOVA)'), why: L('Is there a difference between the groups?', 'آیا بین گروه‌ها تفاوت هست؟'),
    run: () => {
      const g = cur();
      const r = mainTest(c, g, fam);
      c.state.mainP = r.p;
      c.state.mainFam = fam;
      c.state.mainName = r.name;
      const sig = r.p < alpha;
      return { status: 'ok', summary: `${r.name}: ${r.stat}, ${pe(r.p)} → ${sig ? L('significant difference', 'تفاوت معنادار') : L('no significant difference', 'تفاوت معنادار نیست')}`, tables: [{ head: [L('Test', 'آزمون'), L('Statistic', 'آماره'), 'p', L('Effect (CI)', 'اثر (فاصله اطمینان)')], rows: [[r.name, r.stat, fp(r.p), r.text]] }] };
    },
  };
}

function effectStep(c: Ctx, cur: () => { names: string[]; arrs: number[][] }, fam: Fam): StepDef {
  const { L } = c;
  return {
    id: 'effect', title: L('Effect size', 'اندازهٔ اثر'), why: L('A p-value says if, effect size says how much.', 'p می‌گوید هست یا نه؛ اندازهٔ اثر می‌گوید چقدر.'),
    run: () => {
      const g = cur();
      let rows: (string | number)[][];
      if (g.arrs.length === 2) {
        if (fam === 'np') { const m = T.mannWhitney(g.arrs[0], g.arrs[1]); const cd = T.cliffsDelta(g.arrs[0], g.arrs[1]); rows = [[L('rank-biserial r', 'همبستگی رتبه‌ای دوسویه'), fm(m.rbc, 2), ''], ["Cliff's δ", fm(cd.delta, 2), cd.mag ?? '']]; }
        else { const d = T.cohenD(g.arrs[0], g.arrs[1]); rows = [["Hedges' g", fm(d.g, 2), `[${fm(d.ci[0], 2)}, ${fm(d.ci[1], 2)}]`]]; }
      } else if (fam === 'np') { const r = T.kruskal(g.arrs); rows = [['ε²', fm(r.eps2, 3), '']]; }
      else { const r = T.anova(g.arrs); rows = [['η²', fm(r.eta2, 3), ''], ['ω²', fm(r.omega2, 3), '']]; }
      c.state.effect = rows[0];
      return { status: 'ok', summary: `${rows[0][0]} = ${rows[0][1]}`, tables: [{ head: [L('Measure', 'شاخص'), L('Value', 'مقدار'), ''], rows }] };
    },
  };
}

function postHocStep(c: Ctx, cur: () => { names: string[]; arrs: number[][] }, fam: Fam): StepDef {
  const { L, alpha } = c;
  return {
    id: 'posthoc', title: L('Which groups differ (post-hoc)', 'کدام گروه‌ها تفاوت دارند (پس‌آزمون)'), why: L('Only for 3+ groups and a significant main test.', 'فقط برای ۳ گروه یا بیشتر و آزمون اصلی معنادار.'),
    run: () => {
      const g = cur();
      if (g.arrs.length < 3) return { status: 'ok', summary: L('Only two groups: not needed.', 'فقط دو گروه: لازم نیست.') };
      if (!((c.state.mainP as number) < alpha)) return { status: 'ok', summary: L('The main test is not significant: no post-hoc comparisons.', 'آزمون اصلی معنادار نیست؛ مقایسهٔ دوبه‌دو انجام نمی‌شود.') };
      const res: { a: string; b: string; p?: number; pAdj?: number; diff?: number }[] = fam === 'np' ? T.dunn(g.arrs, g.names) : fam === 'welch' ? T.gamesHowell(g.arrs, g.names) : T.tukeyHSD(g.arrs, g.names);
      const name = fam === 'np' ? 'Dunn (Holm)' : fam === 'welch' ? 'Games–Howell' : 'Tukey HSD';
      return { status: 'ok', summary: name, tables: [{ title: name, head: [L('Pair', 'جفت'), L('Difference', 'تفاوت'), 'p'], rows: res.map((r) => [`${r.a} – ${r.b}`, r.diff !== undefined ? fm(r.diff) : '', fp((r.pAdj ?? r.p) as number)]) }] };
    },
  };
}

function crossStep(c: Ctx, cur: () => { names: string[]; arrs: number[][] }, fam: Fam): StepDef {
  const { L, alpha } = c;
  return {
    id: 'cross', title: L('Cross-check with other methods', 'راستی‌آزمایی با روش‌های دیگر'), why: L('If different valid methods disagree, the finding is fragile.', 'اگر روش‌های معتبر دیگر نتیجهٔ متفاوت بدهند، یافته شکننده است.'),
    run: () => {
      const g = cur();
      const rows: (string | number)[][] = [];
      const ps: number[] = [];
      const add = (n: string, p: number) => { rows.push([n, fp(p)]); ps.push(p); };
      if (g.arrs.length === 2) {
        const [a, b] = g.arrs;
        add(L('Welch t-test', 'آزمون t ولش'), T.welch(a, b).p);
        add('Mann–Whitney', T.mannWhitney(a, b).p);
        add(L('Permutation test', 'آزمون جایگشتی'), T.permDiff(a, b, 3000).p);
      } else {
        add(L('Welch ANOVA', 'ANOVA ولش'), T.welchAnova(g.arrs).p);
        add('Kruskal–Wallis', T.kruskal(g.arrs).p);
        add(L('Permutation (F)', 'جایگشتی (F)'), permF(g.arrs, 1500));
      }
      void fam;
      const sigs = ps.map((p) => p < alpha);
      const agree = sigs.every((s) => s === sigs[0]) && (c.state.mainP < alpha) === sigs[0];
      const tbl: Out = { head: [L('Method', 'روش'), 'p'], rows };
      if (agree) {
        c.state.disagree = false;
        c.state.final = finalGroups(c, cur, true);
        return { status: 'ok', summary: L('All methods reach the same conclusion.', 'همهٔ روش‌ها به یک نتیجه می‌رسند.'), tables: [tbl] };
      }
      // the methods disagree: try a variance-stabilising transformation once
      const all = ([] as number[]).concat(...g.arrs);
      if (!c.state.transformed && all.length > 5 && Math.min(...all) > 0 && Math.abs(skewOf(all)) > 0.8) {
        const lam = P.boxcoxFit(all);
        if (lam !== null) {
          c.state.transformed = true;
          c.state.lambda = lam;
          const tg = { names: g.names, arrs: g.arrs.map((a) => P.boxcox(a, lam)) };
          c.state.g = tg;
          return { status: 'warn', summary: L(`The methods disagree; the data are skewed, so a Box–Cox transformation (λ=${fm(lam, 2)}) is applied and the checks are repeated.`, `روش‌ها هم‌نظر نیستند؛ داده چوله است، پس تبدیل باکس–کاکس (λ=${fm(lam, 2)}) اعمال و بررسی‌ها تکرار می‌شود.`), tables: [tbl], revise: { reason: L('Methods disagreed; transforming the outcome.', 'روش‌ها هم‌نظر نبودند؛ تبدیل متغیر پاسخ.'), steps: groupsChecks(c, () => c.state.g as { names: string[]; arrs: number[][] }, 'param') } };
        }
      }
      c.state.disagree = true;
      c.state.final = finalGroups(c, cur, false);
      return { status: 'warn', summary: L('The methods disagree and no further fix applies: treat the result as uncertain.', 'روش‌ها هم‌نظر نیستند و چاره‌ای باقی نمانده؛ نتیجه را نامطمئن بدانید.'), tables: [tbl] };
    },
  };
}

function finalGroups(c: Ctx, cur: () => { names: string[]; arrs: number[][] }, robust: boolean): { headline: string; bullets: string[] } {
  const { L, alpha } = c;
  const g = cur();
  const p = c.state.mainP as number;
  const sig = p < alpha;
  const best = g.names.map((n, i) => ({ n, m: S.mean(g.arrs[i]) })).sort((a, b) => b.m - a.m)[0];
  return {
    headline: sig ? L(`The groups differ significantly (${c.state.mainName}, ${pe(p)}).`, `گروه‌ها تفاوت معنادار دارند (${c.state.mainName}، ${pe(p)}).`) : L(`No significant difference between the groups (${c.state.mainName}, ${pe(p)}).`, `تفاوت معناداری بین گروه‌ها نیست (${c.state.mainName}، ${pe(p)}).`),
    bullets: [
      ...(sig ? [L(`Highest mean: ${best.n}.`, `بیشترین میانگین: ${best.n}.`)] : []),
      c.state.effect ? `${c.state.effect[0]} = ${c.state.effect[1]}` : '',
      robust ? L('Confirmed by the alternative methods.', 'با روش‌های جایگزین تأیید شد.') : L('The alternative methods did not fully agree.', 'روش‌های جایگزین کاملاً هم‌نظر نبودند.'),
      ...(c.state.transformed ? [L(`The outcome was transformed (Box–Cox λ=${fm(c.state.lambda, 2)}); the tests above use the transformed scale.`, `متغیر پاسخ تبدیل شد (باکس–کاکس λ=${fm(c.state.lambda, 2)}) و آزمون‌ها روی مقیاس تبدیل‌یافته‌اند.`)] : []),
    ].filter(Boolean),
  };
}

// ------------------------------------------------------------------ 2. two numeric variables

function relationPlan(c: Ctx): StepDef[] {
  const { L, alpha } = c;
  const pairs = (): { x: number[]; y: number[] } => {
    const idx = complete(c, [c.spec.outcome!, c.spec.predictors[0]]);
    const x = cv(c, c.spec.predictors[0]);
    const y = cv(c, c.spec.outcome);
    return { x: idx.map((i) => x.values[i] as number), y: idx.map((i) => y.values[i] as number) };
  };
  const regress = (useY?: number[]): StepDef => ({
    id: 'regression', title: L('Regression line and diagnostics', 'خط رگرسیون و تشخیص‌ها'), why: L('Slope with confidence interval, and whether the residuals behave.', 'شیب با فاصله اطمینان، و اینکه باقیمانده‌ها رفتار درستی دارند.'),
    run: () => {
      const d = pairs();
      const y = useY ?? d.y;
      const m = T.mreg(d.x.map((v) => [v]), y);
      if (!m) return { status: 'fail', summary: L('The regression could not be fitted.', 'برازش رگرسیون ممکن نشد.'), stop: true };
      const h = T.mregHC3(d.x.map((v) => [v]), y);
      const sw = T.shapiro(m.res);
      const resNormal = !sw || sw.p >= alpha || y.length >= 60;
      const bpBad = h && h.bp && h.bp.p < alpha;
      const maxCook = Math.max(...m.cook);
      c.state.regP = m.p[1];
      c.state.regP3 = h ? h.p[1] : NaN;
      c.state.slope = m.beta[1];
      c.state.r2 = m.r2;
      const tbl: Out = { head: [L('Term', 'جمله'), L('Estimate', 'برآورد'), 'SE', 'p', 'p (HC3)'], rows: [[L('Intercept', 'عرض از مبدأ'), fm(m.beta[0]), fm(m.se[0]), fp(m.p[0]), h ? fp(h.p[0]) : ''], [cv(c, c.spec.predictors[0]).name, fm(m.beta[1]), fm(m.se[1]), fp(m.p[1]), h ? fp(h.p[1]) : '']] };
      const diag: Out = { title: L('Diagnostics', 'تشخیص‌ها'), head: [L('Check', 'بررسی'), L('Value', 'مقدار'), ''], rows: [['R²', fm(m.r2), ''], [L('Residual normality (p)', 'نرمال بودن باقیمانده (p)'), sw ? fp(sw.p) : '–', resNormal ? '✓' : '✗'], [L('Heteroscedasticity (Breusch–Pagan p)', 'ناهمواریانسی (p بروش–پاگان)'), h?.bp ? fp(h.bp.p) : '–', bpBad ? '✗' : '✓'], ['Durbin–Watson', fm(m.dw, 2), m.dw > 1.5 && m.dw < 2.5 ? '✓' : '✗'], [L('Max Cook distance', 'بیشینهٔ فاصلهٔ کوک'), fm(maxCook, 2), maxCook < 1 ? '✓' : '✗']] };
      const bad = (!resNormal || bpBad) && !c.state.yTransformed && y.every((v) => v > 0);
      if (bad) {
        const lam = P.boxcoxFit(y);
        if (lam !== null) {
          c.state.yTransformed = true;
          c.state.lambda = lam;
          return { status: 'warn', summary: L(`Residuals misbehave; refitting on a Box–Cox scale (λ=${fm(lam, 2)}).`, `باقیمانده‌ها مشکل دارند؛ برازش دوباره روی مقیاس باکس–کاکس (λ=${fm(lam, 2)}).`), tables: [tbl, diag], revise: { reason: L('Residual assumptions failed.', 'فرض‌های باقیمانده برقرار نبود.'), steps: [regress(P.boxcox(y, lam))] } };
        }
      }
      const okDiag = resNormal && !bpBad && maxCook < 1;
      c.state.diagOk = okDiag;
      return { status: okDiag ? 'ok' : 'warn', summary: okDiag ? L(`Slope ${fm(m.beta[1])}, R²=${fm(m.r2, 2)}; the residuals look fine.`, `شیب ${fm(m.beta[1])}، R²=${fm(m.r2, 2)}؛ باقیمانده‌ها مناسب‌اند.`) : L('Some regression assumptions are doubtful: rely on the robust (HC3) p-value and the rank correlation.', 'برخی فرض‌های رگرسیون مشکوک است؛ به p استوار (HC3) و همبستگی رتبه‌ای اعتماد کنید.'), tables: [tbl, diag], charts: useY ? undefined : [{ kind: 'scatter', title: L('Relationship with fitted line', 'رابطه همراه با خط برازش'), xLabel: cv(c, c.spec.predictors[0]).name, yLabel: c.spec.outcome ?? '', x: d.x, y, line: true }] };
    },
  });
  const corr = (fam: 'pearson' | 'spearman'): StepDef => ({
    id: 'correlation', title: fam === 'pearson' ? L('Pearson correlation', 'همبستگی پیرسون') : L('Spearman correlation', 'همبستگی اسپیرمن'), why: L('Strength and direction of the relationship.', 'شدت و جهت رابطه.'),
    run: () => {
      const d = pairs();
      const r = fam === 'pearson' ? T.pearson(d.x, d.y) : T.spearman(d.x, d.y);
      c.state.corrP = r.p;
      c.state.corrR = r.r;
      c.state.corrFam = fam;
      return { status: 'ok', summary: `${fam === 'pearson' ? 'r' : 'ρ'} = ${fm(r.r)} [${fm(r.ci[0])}, ${fm(r.ci[1])}], ${pe(r.p)}, n=${r.n}`, tables: [{ head: [L('Measure', 'شاخص'), L('Value', 'مقدار'), L('95% CI', 'فاصله اطمینان'), 'p'], rows: [[fam === 'pearson' ? 'r' : 'ρ', fm(r.r), `[${fm(r.ci[0])}, ${fm(r.ci[1])}]`, fp(r.p)]] }] };
    },
  });
  const cross: StepDef = {
    id: 'cross', title: L('Cross-check', 'راستی‌آزمایی'), why: L('Pearson, Spearman and the robust regression should agree.', 'پیرسون، اسپیرمن و رگرسیون استوار باید هم‌نظر باشند.'),
    run: () => {
      const d = pairs();
      const ps = [T.pearson(d.x, d.y).p, T.spearman(d.x, d.y).p, c.state.regP3 as number].filter((p) => Number.isFinite(p));
      const sigs = ps.map((p) => p < alpha);
      const agree = sigs.every((s) => s === sigs[0]);
      const sig = (c.state.corrP as number) < alpha;
      c.state.disagree = !agree;
      const dir = (c.state.corrR as number) > 0 ? L('positive', 'مثبت') : L('negative', 'منفی');
      c.state.final = {
        headline: sig ? L(`A ${strength(Math.abs(c.state.corrR))} ${dir} relationship (${c.state.corrFam === 'pearson' ? 'r' : 'ρ'}=${fm(c.state.corrR, 2)}, ${pe(c.state.corrP)}).`, `رابطهٔ ${strengthFa(Math.abs(c.state.corrR))} ${dir} (${c.state.corrFam === 'pearson' ? 'r' : 'ρ'}=${fm(c.state.corrR, 2)}، ${pe(c.state.corrP)}).`) : L(`No significant relationship (${pe(c.state.corrP)}).`, `رابطهٔ معناداری دیده نشد (${pe(c.state.corrP)}).`),
        bullets: [L(`Each unit of ${c.spec.predictors[0]} changes ${c.spec.outcome} by ${fm(c.state.slope)} on average (R²=${fm(c.state.r2, 2)}).`, `به‌ازای هر واحد ${c.spec.predictors[0]}، ${c.spec.outcome} به‌طور میانگین ${fm(c.state.slope)} تغییر می‌کند (R²=${fm(c.state.r2, 2)}).`), agree ? L('Pearson, Spearman and robust regression agree.', 'پیرسون، اسپیرمن و رگرسیون استوار هم‌نظرند.') : L('The methods disagree about significance.', 'روش‌ها دربارهٔ معناداری هم‌نظر نیستند.'), L('Correlation is not causation.', 'همبستگی به معنای علیت نیست.')],
      };
      return { status: agree ? 'ok' : 'warn', summary: agree ? L('All three agree.', 'هر سه هم‌نظرند.') : L('Disagreement: be careful with the conclusion.', 'ناهم‌نظری: در نتیجه‌گیری احتیاط کنید.'), tables: [{ head: [L('Method', 'روش'), 'p'], rows: [['Pearson', fp(ps[0])], ['Spearman', fp(ps[1])], ['OLS (HC3)', Number.isFinite(c.state.regP3) ? fp(c.state.regP3) : '–']] }] };
    },
  };
  const shape: StepDef = {
    id: 'shape', title: L('Check shape of the relationship', 'بررسی شکل رابطه'), why: L('Outliers or curvature make Pearson misleading; Spearman is the safer choice then.', 'نقطهٔ پرت یا انحنا پیرسون را گمراه می‌کند؛ آنگاه اسپیرمن امن‌تر است.'),
    run: () => {
      const d = pairs();
      const rp = T.pearson(d.x, d.y).r;
      const rs = T.spearman(d.x, d.y).r;
      const nx = T.shapiro(d.x);
      const ny = T.shapiro(d.y);
      const nonNormal = d.x.length < 40 && ((nx && nx.p < alpha) || (ny && ny.p < alpha));
      const gap = Math.abs(rp - rs) > 0.15;
      const tbl: Out = { head: [L('Check', 'بررسی'), L('Value', 'مقدار')], rows: [[L('Pearson r', 'r پیرسون'), fm(rp)], [L('Spearman ρ', 'ρ اسپیرمن'), fm(rs)], [L('Normality p (x, y)', 'نرمال بودن p (x، y)'), `${nx ? fp(nx.p) : '–'}, ${ny ? fp(ny.p) : '–'}`]] };
      if (nonNormal || gap) return { status: 'warn', summary: gap ? L('Pearson and Spearman differ noticeably (outliers or a curved relationship): Spearman is used.', 'پیرسون و اسپیرمن به‌طور محسوس فرق دارند (پرت یا انحنا): اسپیرمن به‌کار می‌رود.') : L('Variables are not normal: Spearman is used.', 'متغیرها نرمال نیستند: اسپیرمن به‌کار می‌رود.'), tables: [tbl], revise: { reason: L('Pearson assumptions doubtful.', 'فرض‌های پیرسون مشکوک است.'), steps: [corr('spearman'), regress(), cross] } };
      return { status: 'ok', summary: L('The relationship looks linear and the variables are fairly normal.', 'رابطه خطی به‌نظر می‌رسد و متغیرها تقریباً نرمال‌اند.'), tables: [tbl] };
    },
  };
  return [shape, corr('pearson'), regress(), cross];
}

const strength = (r: number): string => (r < 0.1 ? 'negligible' : r < 0.3 ? 'weak' : r < 0.5 ? 'moderate' : r < 0.7 ? 'strong' : 'very strong');
const strengthFa = (r: number): string => (r < 0.1 ? 'ناچیز' : r < 0.3 ? 'ضعیف' : r < 0.5 ? 'متوسط' : r < 0.7 ? 'قوی' : 'بسیار قوی');

// ------------------------------------------------------------------ design matrix helper

interface Col { name: string; v: number[] }

/** Numeric columns as they are, two-level columns as 0/1, other categories as dummy columns. */
function designMatrix(c: Ctx, names: string[], idx: number[]): Col[] {
  const cols: Col[] = [];
  for (const n of names) {
    const v = cv(c, n);
    if (v.kind === 'num') { cols.push({ name: n, v: idx.map((i) => v.values[i] as number) }); continue; }
    const lv = [...new Set(idx.map((i) => level(v.values[i])))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    for (const l of lv.slice(1)) cols.push({ name: `${n}=${l}`, v: idx.map((i) => (level(v.values[i]) === l ? 1 : 0)) });
  }
  return cols.filter((k) => new Set(k.v).size > 1);
}

// ------------------------------------------------------------------ 3. multiple regression

function regressionPlan(c: Ctx): StepDef[] {
  const { L, alpha } = c;
  const setup = (): { idx: number[]; y: number[] } => {
    const idx = complete(c, [c.spec.outcome!, ...c.spec.predictors]);
    const y = cv(c, c.spec.outcome);
    return { idx, y: idx.map((i) => y.values[i] as number) };
  };
  const fit = (drop: string[], yOverride?: number[]): StepDef => ({
    id: 'fit', title: drop.length || yOverride ? L('Refit the model', 'برازش دوبارهٔ مدل') : L('Fit the model', 'برازش مدل'), why: L('Coefficients, R², and multicollinearity (VIF).', 'ضرایب، R² و هم‌خطی (VIF).'),
    run: () => {
      const { idx, y } = setup();
      const yy = yOverride ?? y;
      let cols = designMatrix(c, c.spec.predictors, idx).filter((k) => !drop.includes(k.name));
      if (cols.length === 0) return { status: 'fail', summary: L('No usable predictor left.', 'پیش‌بینی قابل‌استفاده‌ای نمانده.'), stop: true };
      if (yy.length <= cols.length + 3) return { status: 'fail', summary: L('Too few rows for this many predictors.', 'ردیف‌ها برای این تعداد پیش‌بین کم است.'), stop: true };
      const m = T.mreg(yy.map((_, i) => cols.map((k) => k.v[i])), yy);
      if (!m) return { status: 'fail', summary: L('The model could not be fitted (perfectly collinear columns?).', 'مدل برازش نشد (ستون‌های کاملاً هم‌خط؟).'), stop: true };
      const maxV = Math.max(...m.vif);
      const worst = cols[m.vif.indexOf(maxV)].name;
      c.state.cols = cols;
      c.state.mreg = m;
      c.state.yy = yy;
      const tbl: Out = { head: [L('Term', 'جمله'), L('Estimate', 'برآورد'), 'SE', 'p', '95% CI', 'VIF'], rows: [[L('Intercept', 'عرض از مبدأ'), fm(m.beta[0]), fm(m.se[0]), fp(m.p[0]), `[${fm(m.ci[0][0])}, ${fm(m.ci[0][1])}]`, ''], ...cols.map((k, j) => [k.name, fm(m.beta[j + 1]), fm(m.se[j + 1]), fp(m.p[j + 1]), `[${fm(m.ci[j + 1][0])}, ${fm(m.ci[j + 1][1])}]`, fm(m.vif[j], 1)])] };
      if (maxV > 10 && cols.length > 1) {
        const dropped = [...drop, worst];
        return { status: 'warn', summary: L(`${worst} is strongly collinear (VIF ${fm(maxV, 1)}): dropped and the model is refitted.`, `${worst} هم‌خطی شدید دارد (VIF ${fm(maxV, 1)}): حذف و مدل دوباره برازش می‌شود.`), tables: [tbl], revise: { reason: L('Multicollinearity.', 'هم‌خطی.'), steps: [fit(dropped, yOverride), diag(yOverride), robust, finish] } };
      }
      cols = [];
      return { status: 'ok', summary: L(`R²=${fm(m.r2, 2)}, adjusted R²=${fm(m.adj, 2)}, F ${pe(m.pF)}.`, `R²=${fm(m.r2, 2)}، R² تعدیل‌شده=${fm(m.adj, 2)}، p آزمون F=${fp(m.pF)}.`), tables: [tbl] };
    },
  });
  const diag = (yOverride?: number[]): StepDef => ({
    id: 'diag', title: L('Residual diagnostics', 'تشخیص‌های باقیمانده'), why: L('Normal, evenly spread, independent residuals; no single point dominating.', 'باقیمانده‌های نرمال، همواریانس، مستقل؛ بدون نقطهٔ مسلط.'),
    run: () => {
      const m = c.state.mreg;
      const cols = c.state.cols as Col[];
      const yy = c.state.yy as number[];
      const sw = T.shapiro(m.res);
      const resNormal = !sw || sw.p >= alpha || yy.length >= 80;
      const h = T.mregHC3(yy.map((_, i) => cols.map((k) => k.v[i])), yy);
      const bpBad = !!(h && h.bp && h.bp.p < alpha);
      const maxCook = Math.max(...m.cook);
      const tbl: Out = { head: [L('Check', 'بررسی'), L('Value', 'مقدار'), ''], rows: [[L('Residual normality (p)', 'نرمال بودن باقیمانده (p)'), sw ? fp(sw.p) : '–', resNormal ? '✓' : '✗'], [L('Breusch–Pagan (p)', 'بروش–پاگان (p)'), h?.bp ? fp(h.bp.p) : '–', bpBad ? '✗' : '✓'], ['Durbin–Watson', fm(m.dw, 2), m.dw > 1.5 && m.dw < 2.5 ? '✓' : '✗'], [L('Max Cook distance', 'بیشینهٔ فاصلهٔ کوک'), fm(maxCook, 2), maxCook < 1 ? '✓' : '✗']] };
      c.state.diagOk = resNormal && !bpBad && maxCook < 1;
      const yRaw = setup().y;
      if ((!resNormal || bpBad) && !c.state.yTransformed && yRaw.every((v) => v > 0)) {
        const lam = P.boxcoxFit(yRaw);
        if (lam !== null && Math.abs(lam - 1) > 0.2) {
          c.state.yTransformed = true;
          c.state.lambda = lam;
          return { status: 'warn', summary: L(`Residual assumptions fail; refitting on a Box–Cox scale (λ=${fm(lam, 2)}).`, `فرض‌های باقیمانده برقرار نیست؛ برازش روی مقیاس باکس–کاکس (λ=${fm(lam, 2)}).`), tables: [tbl], revise: { reason: L('Residual assumptions failed.', 'فرض‌های باقیمانده برقرار نبود.'), steps: [fit((c.state.dropped as string[]) ?? [], P.boxcox(yRaw, lam)), diag(), robust, finish] } };
        }
      }
      void yOverride;
      return { status: c.state.diagOk ? 'ok' : 'warn', summary: c.state.diagOk ? L('Residuals look fine.', 'باقیمانده‌ها مناسب‌اند.') : L('Some assumptions are doubtful; the robust (HC3) p-values below are safer.', 'برخی فرض‌ها مشکوک است؛ p های استوار (HC3) امن‌ترند.'), tables: [tbl] };
    },
  });
  const robust: StepDef = {
    id: 'robust', title: L('Robust standard errors', 'خطای استاندارد استوار'), why: L('If robust and ordinary p-values disagree, the claim is fragile.', 'اگر p استوار و معمولی هم‌نظر نباشند، ادعا شکننده است.'),
    run: () => {
      const m = c.state.mreg;
      const cols = c.state.cols as Col[];
      const yy = c.state.yy as number[];
      const h = T.mregHC3(yy.map((_, i) => cols.map((k) => k.v[i])), yy);
      if (!h) return { status: 'warn', summary: L('Robust errors unavailable.', 'خطای استوار در دسترس نیست.') };
      const diffs: string[] = [];
      cols.forEach((k, j) => { if ((m.p[j + 1] < alpha) !== (h.p[j + 1] < alpha)) diffs.push(k.name); });
      c.state.robustDiff = diffs;
      return { status: diffs.length ? 'warn' : 'ok', summary: diffs.length ? L(`Significance changes under robust errors for: ${diffs.join(', ')}.`, `معناداری با خطای استوار تغییر می‌کند برای: ${diffs.join('، ')}.`) : L('Ordinary and robust p-values agree for every predictor.', 'p معمولی و استوار برای همهٔ پیش‌بین‌ها یکی است.'), tables: [{ head: [L('Term', 'جمله'), 'p', 'p (HC3)'], rows: cols.map((k, j) => [k.name, fp(m.p[j + 1]), fp(h.p[j + 1])]) }] };
    },
  };
  const finish: StepDef = {
    id: 'summary', title: L('Summary', 'جمع‌بندی'), why: L('What matters in the model.', 'مهم‌ترین نتایج مدل.'),
    run: () => {
      const m = c.state.mreg;
      const cols = c.state.cols as Col[];
      const sigs = cols.map((k, j) => ({ k: k.name, p: m.p[j + 1], b: m.beta[j + 1], sb: m.stdBeta ? m.stdBeta[j] : NaN })).filter((s) => s.p < alpha).sort((a, b) => Math.abs(b.sb) - Math.abs(a.sb));
      c.state.disagree = (c.state.robustDiff as string[] | undefined)?.length ? true : false;
      c.state.final = {
        headline: m.pF < alpha ? L(`The model explains ${fm(m.r2 * 100, 0)}% of the variance (${pe(m.pF)}).`, `مدل ${fm(m.r2 * 100, 0)}٪ از واریانس را توضیح می‌دهد (${pe(m.pF)}).`) : L(`The model is not significant (${pe(m.pF)}).`, `مدل معنادار نیست (${pe(m.pF)}).`),
        bullets: [sigs.length ? L(`Significant predictors: ${sigs.map((s) => `${s.k} (${s.b > 0 ? '+' : '−'})`).join(', ')}.`, `پیش‌بین‌های معنادار: ${sigs.map((s) => `${s.k} (${s.b > 0 ? '+' : '−'})`).join('، ')}.`) : L('No individual predictor is significant.', 'هیچ پیش‌بینی به‌تنهایی معنادار نیست.'), ...(c.state.yTransformed ? [L(`The outcome was Box–Cox transformed (λ=${fm(c.state.lambda, 2)}).`, `پاسخ با باکس–کاکس تبدیل شد (λ=${fm(c.state.lambda, 2)}).`)] : [])],
      };
      return { status: 'ok', summary: c.state.final.headline };
    },
  };
  return [fit([]), diag(), robust, finish];
}

// ------------------------------------------------------------------ 4. logistic regression

function logisticPlan(c: Ctx): StepDef[] {
  const { L, alpha } = c;
  const prep = (): { idx: number[]; y: number[]; levels: [string, string] } => {
    const y = cv(c, c.spec.outcome);
    const idx = complete(c, [c.spec.outcome!, ...c.spec.predictors]);
    const lv = [...new Set(idx.map((i) => level(y.values[i])))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })) as [string, string];
    return { idx, y: idx.map((i) => (level(y.values[i]) === lv[1] ? 1 : 0)), levels: lv };
  };
  const fit = (keep: string[] | null, drop: string[]): StepDef => ({
    id: 'fit', title: L('Fit the logistic model', 'برازش مدل لجستیک'), why: L('Odds ratios and whether the data can support this many predictors.', 'نسبت‌های شانس و اینکه داده این تعداد پیش‌بین را تحمل می‌کند.'),
    run: () => {
      const { idx, y, levels } = prep();
      let cols = designMatrix(c, c.spec.predictors, idx).filter((k) => !drop.includes(k.name));
      if (keep) cols = cols.filter((k) => keep.includes(k.name));
      const n1 = S.sum(y);
      const n0 = y.length - n1;
      const minN = Math.min(n1, n0);
      const epv = minN / Math.max(1, cols.length);
      if (!keep && epv < 10 && cols.length > 1) {
        const rank = cols.map((k) => { const r = T.logit(y.map((_, i) => [k.v[i]]), y); return { name: k.name, z: r ? Math.abs(r.z[1]) : 0 }; }).sort((a, b) => b.z - a.z);
        const nKeep = Math.max(1, Math.floor(minN / 10));
        const kept = rank.slice(0, nKeep).map((r) => r.name);
        return { status: 'warn', summary: L(`Only ${minN} cases in the rarer outcome for ${cols.length} predictors (rule of thumb: 10 per predictor). Keeping the ${nKeep} strongest: ${kept.join(', ')}.`, `فقط ${minN} مورد در پیامد کم‌تر برای ${cols.length} پیش‌بین (قاعدهٔ سرانگشتی: ۱۰ مورد برای هر پیش‌بین). ${nKeep} پیش‌بین قوی‌تر نگه داشته می‌شود: ${kept.join('، ')}.`), revise: { reason: L('Too many predictors for the number of events.', 'پیش‌بین‌ها برای تعداد رویدادها زیاد است.'), steps: [fit(kept, drop), check, finish] } };
      }
      const m = T.logit(y.map((_, i) => cols.map((k) => k.v[i])), y);
      if (!m) return { status: 'fail', summary: L('The model could not be fitted.', 'مدل برازش نشد.'), stop: true };
      c.state.logit = m;
      c.state.lcols = cols;
      c.state.lev = levels;
      c.state.ly = y;
      const tbl: Out = { head: [L('Term', 'جمله'), 'OR', '95% CI', 'p'], rows: cols.map((k, j) => [k.name, fm(m.or[j + 1], 2), `[${fm(m.orCi[j + 1][0], 2)}, ${fm(m.orCi[j + 1][1], 2)}]`, fp(m.p[j + 1])]) };
      if ((m.sep || !m.conv) && cols.length > 1) {
        const worst = cols[m.beta.slice(1).map(Math.abs).indexOf(Math.max(...m.beta.slice(1).map(Math.abs)))].name;
        return { status: 'warn', summary: L(`Separation or non-convergence: ${worst} is dropped and the model refitted.`, `جداسازی کامل یا عدم همگرایی: ${worst} حذف و مدل دوباره برازش می‌شود.`), tables: [tbl], revise: { reason: L('Quasi-separation.', 'شبه‌جداسازی.'), steps: [fit(keep, [...drop, worst]), check, finish] } };
      }
      return { status: m.conv && !m.sep ? 'ok' : 'warn', summary: L(`Predicting “${levels[1]}” (vs “${levels[0]}”); AUC=${fm(m.auc, 2)}; ${minN} events for ${cols.length} predictor(s).`, `پیش‌بینی «${levels[1]}» (در برابر «${levels[0]}»)؛ AUC=${fm(m.auc, 2)}؛ ${minN} رویداد برای ${cols.length} پیش‌بین.`), tables: [tbl] };
    },
  });
  const check: StepDef = {
    id: 'check', title: L('Model quality', 'کیفیت مدل'), why: L('Calibration (Hosmer–Lemeshow), discrimination (AUC), overall fit.', 'کالیبراسیون (هاسمر–لمشو)، تمایز (AUC)، برازش کلی.'),
    run: () => {
      const m = c.state.logit;
      const calOk = !m.hl || m.hl.p >= alpha;
      const aucOk = m.auc >= 0.6;
      const tbl: Out = { head: [L('Check', 'بررسی'), L('Value', 'مقدار'), ''], rows: [['AUC', fm(m.auc, 2), aucOk ? '✓' : '✗'], [L('Hosmer–Lemeshow p', 'p هاسمر–لمشو'), m.hl ? fp(m.hl.p) : '–', calOk ? '✓' : '✗'], [L('Likelihood-ratio p', 'p نسبت درست‌نمایی'), fp(m.lrP), m.lrP < alpha ? '✓' : '✗'], [L('Accuracy / sensitivity / specificity', 'دقت / حساسیت / ویژگی'), `${fm(m.cls.acc, 2)} / ${fm(m.cls.sens, 2)} / ${fm(m.cls.spec, 2)}`, '']] };
      return { status: calOk && aucOk ? 'ok' : 'warn', summary: calOk && aucOk ? L('Good discrimination and calibration.', 'تمایز و کالیبراسیون مناسب.') : L('Weak discrimination or poor calibration: use predictions cautiously.', 'تمایز ضعیف یا کالیبراسیون نامناسب: پیش‌بینی را با احتیاط به‌کار ببرید.'), tables: [tbl] };
    },
  };
  const finish: StepDef = {
    id: 'summary', title: L('Summary', 'جمع‌بندی'), why: L('The strongest predictors.', 'قوی‌ترین پیش‌بین‌ها.'),
    run: () => {
      const m = c.state.logit;
      const cols = c.state.lcols as Col[];
      const sig = cols.map((k, j) => ({ k: k.name, or: m.or[j + 1], p: m.p[j + 1] })).filter((s) => s.p < alpha);
      c.state.disagree = false;
      c.state.final = {
        headline: m.lrP < alpha ? L(`The model predicts “${c.state.lev[1]}” significantly (AUC ${fm(m.auc, 2)}).`, `مدل «${c.state.lev[1]}» را به‌طور معنادار پیش‌بینی می‌کند (AUC ${fm(m.auc, 2)}).`) : L('The model does not predict better than chance.', 'مدل بهتر از شانس پیش‌بینی نمی‌کند.'),
        bullets: [sig.length ? L(`Significant: ${sig.map((s) => `${s.k} (OR ${fm(s.or, 2)})`).join(', ')}.`, `معنادار: ${sig.map((s) => `${s.k} (OR ${fm(s.or, 2)})`).join('، ')}.`) : L('No individual predictor is significant.', 'هیچ پیش‌بینی به‌تنهایی معنادار نیست.')],
      };
      return { status: 'ok', summary: c.state.final.headline };
    },
  };
  return [fit(null, []), check, finish];
}

// ------------------------------------------------------------------ 4b. counts (Poisson) and several categories (multinomial)

/** With several tests some predictor passes by luck: each p is held to alpha divided by the number of tests (Bonferroni). */
const passes = (p: number, tests: number, alpha: number) => p * Math.max(1, tests) < alpha;
/** Said when something passes on its own but not after counting all the tests. */
const luckNote = (c: Ctx, names: string[], tests: number) => c.L(`${names.join(', ')}: below the level on its own, but with ${tests} tests this easily happens by chance, so it is not counted.`, `${names.join('، ')}: به‌تنهایی زیر سطح معناداری است، اما با ${tests} آزمون چنین چیزی به‌سادگی تصادفی رخ می‌دهد و حساب نشده است.`);

function poissonPlan(c: Ctx): StepDef[] {
  const { L, alpha } = c;
  const fit: StepDef = {
    id: 'fit', title: L('Fit the Poisson model', 'برازش مدل پواسون'), why: L('Rate ratios: by how many times the expected count changes for one unit of each predictor.', 'نسبت نرخ: به ازای یک واحد هر پیش‌بین، شمارش مورد انتظار چند برابر می‌شود.'),
    run: () => {
      const yv = cv(c, c.spec.outcome);
      const idx = complete(c, [c.spec.outcome!, ...c.spec.predictors]);
      const y = idx.map((i) => yv.values[i] as number);
      if (y.some((v) => v < 0 || !Number.isInteger(v))) return { status: 'fail', summary: L('A Poisson model needs counts: whole numbers that are zero or more.', 'مدل پواسون شمارش می‌خواهد: عدد صحیح صفر یا بیشتر.'), stop: true };
      const cols = designMatrix(c, c.spec.predictors, idx);
      if (!cols.length) return { status: 'fail', summary: L('No usable predictor.', 'پیش‌بین قابل‌استفاده‌ای نیست.'), stop: true };
      const m = glmFit(y.map((_, i) => cols.map((k) => k.v[i])), y, { family: 'poisson', names: cols.map((k) => k.name) });
      if ('error' in m) return { status: 'fail', summary: L(`The model could not be fitted (${m.error}).`, `مدل برازش نشد (${m.error}).`), stop: true };
      c.state.glm = m;
      c.state.gcols = cols;
      const tbl: Out = { head: [L('Term', 'جمله'), L('Rate ratio', 'نسبت نرخ'), '95% CI', 'p'], rows: m.coefs.slice(1).map((k) => [k.name, fm(k.ratio, 2), `[${fm(k.lo, 2)}, ${fm(k.hi, 2)}]`, fp(k.p)]) };
      return { status: m.converged ? 'ok' : 'warn', summary: L(`${m.n} rows, deviance ${fm(m.deviance, 1)} (null ${fm(m.nullDeviance, 1)}), pseudo-R² ${fm(m.pseudoR2, 2)}.`, `${m.n} ردیف، انحراف ${fm(m.deviance, 1)} (مدل تهی ${fm(m.nullDeviance, 1)})، شبه‌R² ${fm(m.pseudoR2, 2)}.`), tables: [tbl] };
    },
  };
  const spread: StepDef = {
    id: 'spread', title: L('Check the spread (overdispersion)', 'بررسی پراکندگی (پراکندگی اضافه)'), why: L('A Poisson count has variance equal to its mean. More spread makes standard errors too small and p-values too optimistic.', 'در شمارش پواسون واریانس برابر میانگین است. پراکندگی بیشتر خطای معیار را کوچک و p را خوش‌بینانه می‌کند.'),
    run: () => {
      const m = c.state.glm;
      const bad = m.dispersion > 1.5;
      const out: StepOut = { status: bad ? 'warn' : 'ok', summary: bad ? L(`Dispersion ${fm(m.dispersion, 2)} (should be near 1): the counts vary more than a Poisson model allows. Standard errors are scaled to match (quasi-Poisson).`, `پراکندگی ${fm(m.dispersion, 2)} (باید نزدیک ۱ باشد): شمارش‌ها بیشتر از حد مدل پواسون پراکنده‌اند. خطاهای معیار متناسب با آن بزرگ شدند (شبه‌پواسون).`) : L(`Dispersion ${fm(m.dispersion, 2)}: consistent with a Poisson model.`, `پراکندگی ${fm(m.dispersion, 2)}: با مدل پواسون سازگار است.`) };
      c.state.scale = bad ? Math.sqrt(m.dispersion) : 1;
      return out;
    },
  };
  const nbStep: StepDef = {
    id: 'nb', title: L('Negative-binomial model (for very spread counts)', 'مدل دوجمله‌ای منفی (برای شمارش‌های بسیار پراکنده)'), why: L('A model made for counts that vary more than Poisson allows. If it fits clearly better (lower AIC), its rate ratios and p-values are used.', 'مدلی برای شمارش‌هایی که بیش از حد پواسون پراکنده‌اند. اگر به‌روشنی بهتر برازش شود (AIC کمتر)، نسبت‌های نرخ و p همین مدل به کار می‌رود.'),
    run: () => {
      const m = c.state.glm;
      c.state.nb = undefined;
      if (m.dispersion <= 1.5) return { status: 'ok', summary: L('Not needed: the counts are not more spread than a Poisson model allows.', 'لازم نیست: شمارش‌ها بیش از حد مدل پواسون پراکنده نیستند.') };
      const cols = c.state.gcols as { name: string; v: number[] }[];
      const yv = cv(c, c.spec.outcome);
      const idx = complete(c, [c.spec.outcome!, ...c.spec.predictors]);
      const y = idx.map((i) => yv.values[i] as number);
      const nb = nbFit(y.map((_, i) => cols.map((k) => k.v[i])), y, { names: cols.map((k) => k.name) });
      if ('error' in nb) return { status: 'warn', summary: L(`The negative-binomial model could not be fitted (${nb.error}); the scaled Poisson result is kept.`, `مدل دوجمله‌ای منفی برازش نشد (${nb.error})؛ نتیجهٔ پواسونِ مقیاس‌شده می‌ماند.`) };
      const better = nb.aic < nb.poissonAic - 2;
      if (better) c.state.nb = nb;
      const tbl: Out = { head: [L('Term', 'جمله'), L('Rate ratio', 'نسبت نرخ'), '95% CI', 'p'], rows: nb.coefs.slice(1).map((k) => [k.name, fm(k.ratio, 2), `[${fm(k.lo, 2)}, ${fm(k.hi, 2)}]`, fp(k.p)]) };
      return {
        status: nb.converged && better ? 'ok' : 'warn',
        summary: better
          ? L(`Fits clearly better than Poisson (AIC ${fm(nb.aic, 1)} vs ${fm(nb.poissonAic, 1)}); θ = ${fm(nb.theta, 2)} (smaller = more spread). These rate ratios are used.`, `به‌روشنی بهتر از پواسون برازش می‌شود (AIC ${fm(nb.aic, 1)} در برابر ${fm(nb.poissonAic, 1)})؛ θ = ${fm(nb.theta, 2)} (کوچک‌تر = پراکنده‌تر). همین نسبت‌های نرخ به کار می‌روند.`)
          : L(`Not clearly better than Poisson (AIC ${fm(nb.aic, 1)} vs ${fm(nb.poissonAic, 1)}); the scaled Poisson result is kept.`, `به‌روشنی بهتر از پواسون نیست (AIC ${fm(nb.aic, 1)} در برابر ${fm(nb.poissonAic, 1)})؛ نتیجهٔ پواسونِ مقیاس‌شده می‌ماند.`),
        tables: [tbl],
      };
    },
  };
  const finish: StepDef = {
    id: 'summary', title: L('Summary', 'جمع‌بندی'), why: L('The predictors that change the expected count.', 'پیش‌بین‌هایی که شمارش مورد انتظار را تغییر می‌دهند.'),
    run: () => {
      const m = c.state.glm;
      const nb = c.state.nb as { coefs: typeof m.coefs } | undefined;
      const k = nb ? 1 : (c.state.scale as number) || 1;
      // the negative-binomial errors are too small when the counts do not really follow that model, so the scaled Poisson test must agree
      const wide = (c.state.scale as number) || 1;
      const all = (nb ?? m).coefs.slice(1).map((q: { name: string; ratio: number; est: number; se: number }, i: number) => ({ q, p: nb ? Math.max(normalP2(q.est / q.se), normalP2(m.coefs[i + 1].est / (m.coefs[i + 1].se * wide))) : normalP2(q.est / (q.se * k)) }));
      const sig = all.filter((r: { p: number }) => passes(r.p, all.length, alpha));
      const luck: string[] = all.filter((r: { p: number }) => r.p < alpha && !passes(r.p, all.length, alpha)).map((r: { q: { name: string } }) => r.q.name);
      c.state.disagree = false;
      c.state.final = {
        headline: sig.length ? L(`${sig.length} predictor(s) change the expected count.`, `${sig.length} پیش‌بین شمارش مورد انتظار را تغییر می‌دهند.`) : L('No predictor changes the expected count clearly.', 'هیچ پیش‌بینی شمارش مورد انتظار را به‌روشنی تغییر نمی‌دهد.'),
        bullets: [sig.length ? L(`Significant: ${sig.map((r: { q: { name: string; ratio: number } }) => `${r.q.name} (×${fm(r.q.ratio, 2)})`).join(', ')}.`, `معنادار: ${sig.map((r: { q: { name: string; ratio: number } }) => `${r.q.name} (×${fm(r.q.ratio, 2)})`).join('، ')}.`) : L('Nothing is significant at this level.', 'در این سطح چیزی معنادار نیست.'), L('A rate ratio above 1 raises the expected count, below 1 lowers it.', 'نسبت نرخ بالای ۱ شمارش را بیشتر و زیر ۱ کمتر می‌کند.'), ...(luck.length ? [luckNote(c, luck, all.length)] : [])],
      };
      return { status: 'ok', summary: c.state.final.headline };
    },
  };
  return [fit, spread, nbStep, finish];
}

function multinomialPlan(c: Ctx): StepDef[] {
  const { L, alpha } = c;
  const fit: StepDef = {
    id: 'fit', title: L('Fit the multinomial model', 'برازش مدل چندکلاسه'), why: L('Odds ratios of each category against the first one, for every predictor.', 'نسبت شانس هر رسته در برابر رستهٔ اول، برای هر پیش‌بین.'),
    run: () => {
      const yv = cv(c, c.spec.outcome);
      const idx = complete(c, [c.spec.outcome!, ...c.spec.predictors]);
      const labels = idx.map((i) => level(yv.values[i]));
      const cols = designMatrix(c, c.spec.predictors, idx);
      if (!cols.length) return { status: 'fail', summary: L('No usable predictor.', 'پیش‌بین قابل‌استفاده‌ای نیست.'), stop: true };
      const m = multinomialFit(labels.map((_, i) => cols.map((k) => k.v[i])), labels, { names: cols.map((k) => k.name) });
      if ('error' in m) return { status: 'fail', summary: L(`The model could not be fitted (${m.error}).`, `مدل برازش نشد (${m.error}).`), stop: true };
      c.state.mn = m;
      const tbls: Out[] = m.blocks.map((b) => ({ title: L(`“${b.cls}” vs “${m.classes[0]}”`, `«${b.cls}» در برابر «${m.classes[0]}»`), head: [L('Term', 'جمله'), 'OR', '95% CI', 'p'], rows: b.coefs.slice(1).map((k) => [k.name, fm(k.ratio, 2), `[${fm(k.lo, 2)}, ${fm(k.hi, 2)}]`, fp(k.p)]) }));
      return { status: m.converged ? 'ok' : 'warn', summary: L(`${m.n} rows, ${m.classes.length} categories; reference “${m.classes[0]}”.`, `${m.n} ردیف، ${m.classes.length} رسته؛ مرجع «${m.classes[0]}».`), tables: tbls };
    },
  };
  const check: StepDef = {
    id: 'check', title: L('Model quality', 'کیفیت مدل'), why: L('Does the model beat always guessing the most common category?', 'آیا مدل از «همیشه رستهٔ رایج را گفتن» بهتر است؟'),
    run: () => {
      const m = c.state.mn;
      const yv = cv(c, c.spec.outcome);
      const idx = complete(c, [c.spec.outcome!, ...c.spec.predictors]);
      const cnt = new Map<string, number>();
      idx.forEach((i) => cnt.set(level(yv.values[i]), (cnt.get(level(yv.values[i])) ?? 0) + 1));
      const base = Math.max(...cnt.values()) / idx.length;
      const better = m.accuracy > base + 0.02;
      c.state.mnBase = base;
      const tbl: Out = { head: [L('Check', 'بررسی'), L('Value', 'مقدار'), ''], rows: [[L('Correct classification', 'طبقه‌بندی درست'), fm(m.accuracy, 2), better ? '✓' : '✗'], [L('Always the most common category', 'همیشه رستهٔ رایج'), fm(base, 2), ''], [L('McFadden pseudo-R²', 'شبه‌R² مک‌فادن'), fm(m.pseudoR2, 2), '']] };
      return { status: better ? 'ok' : 'warn', summary: better ? L('The model classifies better than the simple baseline.', 'مدل از خط پایهٔ ساده بهتر طبقه‌بندی می‌کند.') : L('The model is hardly better than always guessing the most common category.', 'مدل به‌سختی از «همیشه رستهٔ رایج را گفتن» بهتر است.'), tables: [tbl] };
    },
  };
  const finish: StepDef = {
    id: 'summary', title: L('Summary', 'جمع‌بندی'), why: L('Which predictors separate the categories.', 'کدام پیش‌بین‌ها رسته‌ها را از هم جدا می‌کنند.'),
    run: () => {
      const m = c.state.mn;
      const sig = new Set<string>(), raw = new Set<string>();
      const coefs: { name: string; p: number }[] = m.blocks.flatMap((b: { coefs: { name: string; p: number }[] }) => b.coefs.slice(1));
      coefs.forEach((k) => { if (k.p < alpha) raw.add(k.name); if (passes(k.p, coefs.length, alpha)) sig.add(k.name); });
      const luck = [...raw].filter((n) => !sig.has(n));
      c.state.disagree = false;
      c.state.final = {
        headline: sig.size ? L(`${sig.size} predictor(s) help to tell the categories apart (accuracy ${fm(m.accuracy, 2)} vs ${fm(c.state.mnBase as number, 2)} by guessing the commonest).`, `${sig.size} پیش‌بین به تشخیص رسته‌ها کمک می‌کنند (درستی ${fm(m.accuracy, 2)} در برابر ${fm(c.state.mnBase as number, 2)} با حدس رستهٔ رایج).`) : L('No predictor clearly tells the categories apart.', 'هیچ پیش‌بینی رسته‌ها را به‌روشنی از هم جدا نمی‌کند.'),
        bullets: [sig.size ? L(`Significant in at least one comparison: ${[...sig].join(', ')}.`, `دست‌کم در یک مقایسه معنادار: ${[...sig].join('، ')}.`) : L('Nothing is significant at this level.', 'در این سطح چیزی معنادار نیست.'), ...(luck.length ? [luckNote(c, luck, coefs.length)] : [])],
      };
      return { status: 'ok', summary: c.state.final.headline };
    },
  };
  return [fit, check, finish];
}

/** The outcome's distinct values from lowest to highest: numbers by value, known scales (low/medium/high…) by their order, else alphabetically. */
function ordinalLevels(y: AVar): string[] {
  const u = [...new Set(y.values.filter((v) => v !== null).map((v) => level(v)))];
  if (u.length && u.every((v) => v.trim() !== '' && Number.isFinite(Number(v)))) return u.sort((a, b) => Number(a) - Number(b));
  const m = matchPreset(u);
  if (m) return u.sort((a, b) => (m.scores[a] ?? m.scores[a.trim()] ?? 0) - (m.scores[b] ?? m.scores[b.trim()] ?? 0));
  return u.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

// ------------------------------------------------------------------ 4c. ordered categories (ordinal)

function ordinalPlan(c: Ctx): StepDef[] {
  const { L, alpha } = c;
  const fit: StepDef = {
    id: 'fit', title: L('Fit the ordinal model', 'برازش مدل ترتیبی'), why: L('One odds ratio per predictor: how much the odds of a higher category change.', 'برای هر پیش‌بین یک نسبت شانس: شانس رستهٔ بالاتر چقدر تغییر می‌کند.'),
    run: () => {
      const yv = cv(c, c.spec.outcome);
      const idx = complete(c, [c.spec.outcome!, ...c.spec.predictors]);
      const order = ordinalLevels(yv);
      const labels = idx.map((i) => level(yv.values[i]));
      const cols = designMatrix(c, c.spec.predictors, idx).filter((k) => k.name !== '(Intercept)');
      if (!cols.length) return { status: 'fail', summary: L('No usable predictor.', 'پیش‌بین قابل‌استفاده‌ای نیست.'), stop: true };
      const m = ordinalFit(labels.map((_, i) => cols.map((k) => k.v[i])), labels, order, cols.map((k) => k.name));
      if ('error' in m) return { status: 'fail', summary: L(`The model could not be fitted (${m.error}).`, `مدل برازش نشد (${m.error}).`), stop: true };
      c.state.ord = m;
      c.state.ordData = { X: labels.map((_, i) => cols.map((k) => k.v[i])), labels, order, names: cols.map((k) => k.name) };
      const tbl: Out = { head: [L('Term', 'جمله'), 'OR', '95% CI', 'p'], rows: m.coefs.map((k) => [k.name, fm(k.ratio, 2), `[${fm(k.lo, 2)}, ${fm(k.hi, 2)}]`, fp(k.p)]) };
      return { status: m.converged ? 'ok' : 'warn', summary: L(`${m.n} rows; order used: ${order.join(' < ')}.`, `${m.n} ردیف؛ ترتیب به‌کاررفته: ${order.join(' < ')}.`), tables: [tbl] };
    },
  };
  const check: StepDef = {
    id: 'check', title: L('Model quality', 'کیفیت مدل'), why: L('Compares the model with one that ignores all predictors.', 'مدل را با مدلی که همهٔ پیش‌بین‌ها را نادیده می‌گیرد مقایسه می‌کند.'),
    run: () => {
      const m = c.state.ord;
      const lr = 2 * (m.logLik - m.nullLogLik);
      const df = m.coefs.length;
      const pv = chi2Sf(lr, df);
      const tbl: Out = { head: [L('Check', 'بررسی'), L('Value', 'مقدار'), ''], rows: [[L('Likelihood-ratio χ²', 'χ² نسبت درست‌نمایی'), fm(lr, 2), `p ${fp(pv)}`], [L('McFadden pseudo-R²', 'شبه‌R² مک‌فادن'), fm(m.pseudoR2, 2), ''], ['AIC', fm(m.aic, 1), '']] };
      return { status: pv < alpha ? 'ok' : 'warn', summary: pv < alpha ? L('The predictors together explain the ordering better than chance.', 'پیش‌بین‌ها روی هم ترتیب را بهتر از شانس توضیح می‌دهند.') : L('The predictors together do not clearly explain the ordering.', 'پیش‌بین‌ها روی هم ترتیب را به‌روشنی توضیح نمی‌دهند.'), tables: [tbl] };
    },
  };
  const prop: StepDef = {
    id: 'prop', title: L('Proportional-odds check', 'بررسی فرض نسبت‌های متناسب'), why: L('The model assumes each predictor has the same odds ratio at every step up the scale. Brant test: are the separate step-by-step fits similar?', 'مدل فرض می‌کند هر پیش‌بین در هر پله از مقیاس همان نسبت شانس را دارد. آزمون Brant: آیا برازش‌های جداگانهٔ هر پله مشابه‌اند؟'),
    run: () => {
      const d = c.state.ordData as { X: number[][]; labels: string[]; order: string[]; names: string[] };
      const r = brantTest(d.X, d.labels, d.order, d.names);
      if ('error' in r) return { status: 'warn', summary: L(`The assumption could not be checked (${r.error}).`, `بررسی این فرض ممکن نشد (${r.error}).`) };
      const tbl: Out = { head: [L('Predictor', 'پیش‌بین'), 'χ²', 'df', 'p'], rows: [[L('All together', 'همه با هم'), fm(r.omnibus.chi2, 2), String(r.omnibus.df), fp(r.omnibus.p)], ...r.vars.map((v) => [v.name, fm(v.chi2, 2), String(v.df), fp(v.p)])] };
      if (r.omnibus.p >= alpha) return { status: 'ok', summary: L('No sign that the odds ratios differ between the steps: one odds ratio per predictor is reasonable.', 'نشانه‌ای نیست که نسبت شانس‌ها در پله‌ها فرق کنند: یک نسبت شانس برای هر پیش‌بین منطقی است.'), tables: [tbl] };
      const bad = r.vars.filter((v) => v.p < alpha).map((v) => v.name);
      c.notes.push(L(`Proportional odds is doubtful${bad.length ? ` for ${bad.join(', ')}` : ''}: the effect seems to differ between steps of the scale, so the single odds ratio is only an average. With many rows this test flags small differences too.`, `فرض نسبت‌های متناسب مشکوک است${bad.length ? ` (${bad.join('، ')})` : ''}: اثر در پله‌های مقیاس فرق می‌کند و نسبت شانسِ واحد فقط یک میانگین است. با ردیف‌های زیاد این آزمون تفاوت‌های کوچک را هم نشان می‌دهد.`));
      return { status: 'warn', summary: L(`The odds ratios seem to differ between the steps${bad.length ? ` (mainly ${bad.join(', ')})` : ''}; read the single odds ratio as an average.`, `نسبت شانس‌ها در پله‌ها فرق می‌کنند${bad.length ? ` (بیشتر ${bad.join('، ')})` : ''}؛ نسبت شانس واحد را میانگین بدانید.`), tables: [tbl] };
    },
  };
  const finish: StepDef = {
    id: 'summary', title: L('Summary', 'جمع‌بندی'), why: L('Which predictors push the answer up or down.', 'کدام پیش‌بین‌ها پاسخ را بالا یا پایین می‌برند.'),
    run: () => {
      const m = c.state.ord;
      const sig = m.coefs.filter((k: { p: number }) => passes(k.p, m.coefs.length, alpha)) as { name: string; ratio: number }[];
      const luck: string[] = m.coefs.filter((k: { p: number }) => k.p < alpha && !passes(k.p, m.coefs.length, alpha)).map((k: { name: string }) => k.name);
      c.state.disagree = false;
      c.state.final = {
        headline: sig.length ? L(`${sig.length} predictor(s) shift the outcome up or down.`, `${sig.length} پیش‌بین پاسخ را بالا یا پایین می‌برند.`) : L('No predictor clearly shifts the outcome.', 'هیچ پیش‌بینی پاسخ را به‌روشنی جابه‌جا نمی‌کند.'),
        bullets: [...(luck.length ? [luckNote(c, luck, m.coefs.length)] : []), ...(sig.length ? sig.map((k) => k.ratio > 1 ? L(`Higher ${k.name} → higher categories more likely (odds ×${fm(k.ratio, 2)} per unit).`, `${k.name} بیشتر ← رسته‌های بالاتر محتمل‌تر (شانس ×${fm(k.ratio, 2)} به‌ازای هر واحد).`) : L(`Higher ${k.name} → lower categories more likely (odds ×${fm(k.ratio, 2)} per unit).`, `${k.name} بیشتر ← رسته‌های پایین‌تر محتمل‌تر (شانس ×${fm(k.ratio, 2)} به‌ازای هر واحد).`)) : [L('Nothing is significant at this level.', 'در این سطح چیزی معنادار نیست.')])],
      };
      return { status: 'ok', summary: c.state.final.headline };
    },
  };
  return [fit, check, prop, finish];
}

// ------------------------------------------------------------------ 5. two categorical variables

function contingencyPlan(c: Ctx): StepDef[] {
  const { L, alpha } = c;
  const build = (merge: [string, number][]): { rows: string[]; cols: string[]; tab: number[][] } => {
    const a = cv(c, c.spec.outcome);
    const b = cv(c, c.spec.predictors[0]);
    const idx = complete(c, [a.name, b.name]);
    const mapLevel = (axis: string, l: string): string => { const m = merge.filter((x) => x[0] === axis).length; void m; return l; };
    void mapLevel;
    const lr = [...new Set(idx.map((i) => level(a.values[i])))].sort((x, y) => x.localeCompare(y, undefined, { numeric: true }));
    const lc = [...new Set(idx.map((i) => level(b.values[i])))].sort((x, y) => x.localeCompare(y, undefined, { numeric: true }));
    const tab = lr.map(() => lc.map(() => 0));
    idx.forEach((i) => { tab[lr.indexOf(level(a.values[i]))][lc.indexOf(level(b.values[i]))]++; });
    return { rows: lr, cols: lc, tab };
  };
  const mergeSmallest = (t: { rows: string[]; cols: string[]; tab: number[][] }): { rows: string[]; cols: string[]; tab: number[][] } | null => {
    // merge the two smallest levels of the longer dimension
    const byRow = t.rows.length >= t.cols.length;
    const tot = byRow ? t.tab.map(S.sum) : t.cols.map((_, j) => S.sum(t.tab.map((r) => r[j])));
    if (tot.length <= 2) return null;
    const ord = tot.map((v: number, i: number) => [v, i]).sort((x: number[], y: number[]) => x[0] - y[0]);
    const [i, j] = [ord[0][1], ord[1][1]].sort((x, y) => x - y);
    if (byRow) {
      const tab = t.tab.map((r) => r.slice());
      tab[i] = tab[i].map((v, k) => v + tab[j][k]);
      tab.splice(j, 1);
      const rows = t.rows.slice();
      rows[i] = `${rows[i]}+${rows[j]}`;
      rows.splice(j, 1);
      return { rows, cols: t.cols, tab };
    }
    const tab = t.tab.map((r) => { const rr = r.slice(); rr[i] += rr[j]; rr.splice(j, 1); return rr; });
    const cols = t.cols.slice();
    cols[i] = `${cols[i]}+${cols[j]}`;
    cols.splice(j, 1);
    return { rows: t.rows, cols, tab };
  };
  const table = (t: { rows: string[]; cols: string[]; tab: number[][] }): Out => ({ title: L('Counts', 'شمارش‌ها'), head: ['', ...t.cols], rows: t.rows.map((r, i) => [r, ...t.tab[i]]) });
  const run = (t: { rows: string[]; cols: string[]; tab: number[][] }, merges: number): StepDef => ({
    id: 'expected', title: merges ? L('Re-check expected counts', 'بررسی دوبارهٔ فراوانی مورد انتظار') : L('Check expected counts', 'بررسی فراوانی مورد انتظار'), why: L('Chi-square needs expected counts of about 5 or more.', 'خی‌دو فراوانی مورد انتظار حدود ۵ یا بیشتر می‌خواهد.'),
    run: () => {
      const r = T.chi2(t.tab);
      const rowsT = t.rows.length;
      const colsT = t.cols.length;
      const rs: number[] = t.tab.map((row) => S.sum(row));
      const cs: number[] = t.cols.map((_: string, j: number) => S.sum(t.tab.map((x) => x[j])));
      const N: number = S.sum(rs);
      let small = 0;
      for (let i = 0; i < rowsT; i++) for (let j = 0; j < colsT; j++) if (rs[i] * cs[j] / N < 5) small++;
      const frac = small / (rowsT * colsT);
      c.state.ct = t;
      c.state.chi = r;
      const is22 = rowsT === 2 && colsT === 2;
      if (is22 && r.minE < 5) return { status: 'warn', summary: L('Expected counts below 5 in a 2×2 table: Fisher’s exact test is used.', 'فراوانی مورد انتظار کمتر از ۵ در جدول ۲×۲: آزمون دقیق فیشر به‌کار می‌رود.'), tables: [table(t)], revise: { reason: L('Small expected counts.', 'فراوانی‌های مورد انتظار کوچک.'), steps: [fisherStep(), effect, cross] } };
      if (!is22 && (frac > 0.2 || r.minE < 1)) {
        const m = merges < 2 ? mergeSmallest(t) : null;
        if (m) return { status: 'warn', summary: L('More than 20% of the cells have expected counts under 5: the two rarest categories are merged and the check is repeated.', 'بیش از ۲۰٪ خانه‌ها فراوانی مورد انتظار زیر ۵ دارند: دو رستهٔ کم‌تر ادغام و بررسی تکرار می‌شود.'), tables: [table(t)], revise: { reason: L('Sparse table.', 'جدول تُنُک.'), steps: [run(m, merges + 1), mainChi(), effect, cross] } };
        return { status: 'warn', summary: L('Counts stay sparse: the Monte-Carlo (permutation) p-value is used instead of the asymptotic one.', 'جدول تُنُک می‌ماند: به‌جای p مجانبی از p مونت‌کارلو (جایگشتی) استفاده می‌شود.'), tables: [table(t)], revise: { reason: L('Sparse table, no more merging possible.', 'جدول تُنُک، ادغام بیشتر ممکن نیست.'), steps: [mcStep(), effect, cross] } };
      }
      return { status: 'ok', summary: L('Expected counts are adequate.', 'فراوانی‌های مورد انتظار کافی است.'), tables: [table(t)] };
    },
  });
  const permP = (t: number[][], B = 3000): number => {
    const r0 = T.chi2(t).chi2;
    const rowsOf: number[] = [];
    const colsOf: number[] = [];
    t.forEach((r, i) => r.forEach((n, j) => { for (let k = 0; k < n; k++) { rowsOf.push(i); colsOf.push(j); } }));
    const R = T.rng(5);
    let hit = 1;
    for (let b = 0; b < B; b++) {
      for (let i = colsOf.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [colsOf[i], colsOf[j]] = [colsOf[j], colsOf[i]]; }
      const tt = t.map((r) => r.map(() => 0));
      rowsOf.forEach((ri, k) => { tt[ri][colsOf[k]]++; });
      if (T.chi2(tt).chi2 >= r0 - 1e-9) hit++;
    }
    return hit / (B + 1);
  };
  const mainChi = (): StepDef => ({ id: 'main', title: L('Chi-square test', 'آزمون خی‌دو'), why: L('Are the two variables associated?', 'آیا دو متغیر وابسته‌اند؟'), run: () => { const r = c.state.chi; c.state.mainP = r.p; c.state.mainName = 'χ²'; return { status: 'ok', summary: `χ²(${r.df})=${fm(r.chi2)}, ${pe(r.p)}`, tables: [{ head: ['χ²', 'df', 'p'], rows: [[fm(r.chi2), r.df, fp(r.p)]] }] }; } });
  const fisherStep = (): StepDef => ({ id: 'main', title: L('Fisher exact test', 'آزمون دقیق فیشر'), why: L('Exact p for small 2×2 tables.', 'p دقیق برای جدول‌های کوچک ۲×۲.'), run: () => { const f = T.fisher(c.state.ct.tab); c.state.mainP = f.p; c.state.mainName = 'Fisher'; return { status: 'ok', summary: `OR=${fm(f.or, 2)}, ${pe(f.p)}`, tables: [{ head: ['OR', 'p'], rows: [[fm(f.or, 2), fp(f.p)]] }] }; } });
  const mcStep = (): StepDef => ({ id: 'main', title: L('Monte-Carlo chi-square', 'خی‌دو مونت‌کارلو'), why: L('Permutation p-value, valid for sparse tables.', 'p جایگشتی، معتبر برای جدول‌های تُنُک.'), run: () => { const p = permP(c.state.ct.tab); c.state.mainP = p; c.state.mainName = 'χ² (Monte-Carlo)'; return { status: 'ok', summary: `${pe(p)}`, tables: [{ head: [L('Method', 'روش'), 'p'], rows: [['Monte-Carlo', fp(p)]] }] }; } });
  const effect: StepDef = {
    id: 'effect', title: L('Effect size and where the difference is', 'اندازهٔ اثر و محل تفاوت'), why: L("Cramér's V and standardized residuals.", 'V کرامر و باقیمانده‌های استاندارد.'),
    run: () => {
      const t = c.state.ct as { rows: string[]; cols: string[]; tab: number[][] };
      const r = T.chi2(t.tab);
      const rs: number[] = t.tab.map((row) => S.sum(row));
      const cs: number[] = t.cols.map((_: string, j: number) => S.sum(t.tab.map((x) => x[j])));
      const N: number = S.sum(rs);
      const res = t.tab.map((row, i) => row.map((o, j) => { const e = rs[i] * cs[j] / N; return (o - e) / Math.sqrt(e * (1 - rs[i] / N) * (1 - cs[j] / N)); }));
      c.state.V = r.V;
      return { status: 'ok', summary: `Cramér's V = ${fm(r.V, 2)}`, tables: [{ title: L('Standardized residuals (|z|>2 stand out)', 'باقیمانده‌های استاندارد (|z|>۲ برجسته)'), head: ['', ...t.cols], rows: t.rows.map((rr, i) => [rr, ...res[i].map((z: number) => fm(z, 1))]) }] };
    },
  };
  const cross: StepDef = {
    id: 'cross', title: L('Cross-check', 'راستی‌آزمایی'), why: L('The asymptotic and permutation p-values should agree.', 'p مجانبی و جایگشتی باید هم‌نظر باشند.'),
    run: () => {
      const t = c.state.ct as { tab: number[][] };
      const pm = permP(t.tab, 2000);
      const agree = (pm < alpha) === ((c.state.mainP as number) < alpha);
      c.state.disagree = !agree;
      const sig = (c.state.mainP as number) < alpha;
      c.state.final = { headline: sig ? L(`The variables are associated (${c.state.mainName}, ${pe(c.state.mainP)}, V=${fm(c.state.V, 2)}).`, `دو متغیر وابسته‌اند (${c.state.mainName}، ${pe(c.state.mainP)}، V=${fm(c.state.V, 2)}).`) : L(`No evidence of association (${pe(c.state.mainP)}).`, `شواهدی از وابستگی نیست (${pe(c.state.mainP)}).`), bullets: [agree ? L('Permutation p-value agrees.', 'p جایگشتی هم‌نظر است.') : L('The permutation p-value disagrees.', 'p جایگشتی هم‌نظر نیست.')] };
      return { status: agree ? 'ok' : 'warn', summary: agree ? L('Agreement.', 'هم‌نظری.') : L('Disagreement between asymptotic and permutation p-values.', 'اختلاف بین p مجانبی و جایگشتی.'), tables: [{ head: [L('Method', 'روش'), 'p'], rows: [[c.state.mainName, fp(c.state.mainP)], [L('Permutation', 'جایگشتی'), fp(pm)]] }] };
    },
  };
  const t0 = build([]);
  return [run(t0, 0), mainChi(), effect, cross];
}

// ------------------------------------------------------------------ 6. paired

function diffs(c: Ctx): { d: number[]; a: number[]; b: number[] } {
  const [n1, n2] = c.spec.repeated;
  const idx = complete(c, [n1, n2]);
  const a = idx.map((i) => cv(c, n1).values[i] as number);
  const b = idx.map((i) => cv(c, n2).values[i] as number);
  return { d: a.map((v, i) => v - b[i]), a, b };
}

function pairedPlan(c: Ctx): StepDef[] {
  const { L, alpha } = c;
  const main = (fam: 'param' | 'np'): StepDef => ({
    id: 'main', title: fam === 'param' ? L('Paired t-test', 'آزمون t زوجی') : L('Wilcoxon signed-rank', 'ویلکاکسون علامت‌دار'), why: L('Did the measure change between the two times / conditions?', 'آیا اندازه بین دو زمان/شرایط تغییر کرده؟'),
    run: () => {
      const { d, a, b } = diffs(c);
      if (fam === 'param') {
        const r = T.paired(a, b);
        c.state.mainP = r.p; c.state.mainName = L('paired t', 't زوجی');
        c.state.eff = `dz = ${fm(r.dz, 2)}`;
        return { status: 'ok', summary: `t(${r.df})=${fm(r.t)}, ${pe(r.p)}, Δ=${fm(r.diff)} [${fm(r.ci[0])}, ${fm(r.ci[1])}]`, tables: [{ head: [L('Mean difference', 'میانگین تفاوت'), '95% CI', 't', 'p', 'dz'], rows: [[fm(r.diff), `[${fm(r.ci[0])}, ${fm(r.ci[1])}]`, fm(r.t), fp(r.p), fm(r.dz, 2)]] }] };
      }
      const r = T.wilcoxon(a, b);
      c.state.mainP = r.p; c.state.mainName = 'Wilcoxon';
      c.state.eff = `r = ${fm(r.rbc, 2)}`;
      void d;
      return { status: 'ok', summary: `W=${fm(r.W, 1)}, n=${r.n}, ${pe(r.p)}${r.exact ? '' : ' (' + L('normal approx.', 'تقریب نرمال') + ')'}`, tables: [{ head: ['W', 'n', 'p', L('rank-biserial r', 'r رتبه‌ای')], rows: [[fm(r.W, 1), r.n, fp(r.p), fm(r.rbc, 2)]] }] };
    },
  });
  const cross: StepDef = {
    id: 'cross', title: L('Cross-check', 'راستی‌آزمایی'), why: L('Paired t, Wilcoxon, sign test and a bootstrap interval should agree.', 'آزمون t زوجی، ویلکاکسون، علامت و فاصلهٔ بوت‌استرپ باید هم‌نظر باشند.'),
    run: () => {
      const { d, a, b } = diffs(c);
      const ps = [T.paired(a, b).p, T.wilcoxon(a, b).p, T.signTest(a, b).p];
      const boot = T.bootDiff(d, d.map(() => 0), 'mean', 3000);
      const bsig = boot.ci[0] > 0 || boot.ci[1] < 0;
      const sigs = [...ps.map((p) => p < alpha), bsig];
      const agree = sigs.every((s) => s === sigs[0]);
      c.state.disagree = !agree;
      const sig = (c.state.mainP as number) < alpha;
      c.state.final = { headline: sig ? L(`The two measurements differ (${c.state.mainName}, ${pe(c.state.mainP)}; ${c.state.eff}).`, `دو اندازه‌گیری تفاوت دارند (${c.state.mainName}، ${pe(c.state.mainP)}؛ ${c.state.eff}).`) : L(`No significant change (${pe(c.state.mainP)}).`, `تغییر معناداری نیست (${pe(c.state.mainP)}).`), bullets: [agree ? L('All cross-checks agree.', 'همهٔ راستی‌آزمایی‌ها هم‌نظرند.') : L('The cross-checks disagree.', 'راستی‌آزمایی‌ها هم‌نظر نیستند.')] };
      return { status: agree ? 'ok' : 'warn', summary: agree ? L('Agreement.', 'هم‌نظری.') : L('Disagreement between methods.', 'اختلاف بین روش‌ها.'), tables: [{ head: [L('Method', 'روش'), 'p / CI'], rows: [[L('Paired t', 't زوجی'), fp(ps[0])], ['Wilcoxon', fp(ps[1])], [L('Sign test', 'آزمون علامت'), fp(ps[2])], [L('Bootstrap 95% CI of the mean difference', 'فاصلهٔ ۹۵٪ بوت‌استرپ میانگین تفاوت'), `[${fm(boot.ci[0])}, ${fm(boot.ci[1])}]`]] }] };
    },
  };
  const normal: StepDef = {
    id: 'normality', title: L('Check normality of the differences', 'بررسی نرمال بودن تفاوت‌ها'), why: L('The paired t-test needs normal differences.', 'آزمون t زوجی تفاوت‌های نرمال می‌خواهد.'),
    run: () => {
      const { d } = diffs(c);
      const r = normalityTable(c, [[L('differences', 'تفاوت‌ها'), d]]);
      if (!r.allNormal) return { status: 'warn', summary: L('Differences are not normal: Wilcoxon replaces the t-test.', 'تفاوت‌ها نرمال نیست: ویلکاکسون جای آزمون t را می‌گیرد.'), tables: [r.table], revise: { reason: L('Normality rejected.', 'نرمال بودن رد شد.'), steps: [main('np'), cross] } };
      return { status: r.weak ? 'warn' : 'ok', summary: L('Differences are normal enough.', 'تفاوت‌ها به‌اندازهٔ کافی نرمال‌اند.'), tables: [r.table] };
    },
  };
  return [normal, main('param'), cross];
}

// ------------------------------------------------------------------ 7. repeated measures

function repeatedPlan(c: Ctx): StepDef[] {
  const { L, alpha } = c;
  const matrix = (): number[][] => {
    const idx = complete(c, c.spec.repeated);
    return idx.map((i) => c.spec.repeated.map((n) => cv(c, n).values[i] as number));
  };
  const rm = (): StepDef => ({
    id: 'main', title: L('Repeated-measures ANOVA', 'ANOVA اندازه‌گیری مکرر'), why: L('Do the means differ across the conditions?', 'آیا میانگین‌ها بین شرایط فرق دارند؟'),
    run: () => {
      const M = matrix();
      const r = T.rmAnova(M);
      const p = r.eps < 0.75 ? r.pGG : r.p;
      c.state.mainP = p; c.state.mainName = r.eps < 0.75 ? 'RM-ANOVA (Greenhouse–Geisser)' : 'RM-ANOVA';
      return { status: 'ok', summary: `F(${fm(r.df1, 0)}, ${fm(r.df2, 0)})=${fm(r.F)}, ${pe(p)}${r.eps < 0.75 ? ' (GG ε=' + fm(r.eps, 2) + ')' : ''}`, tables: [{ head: ['F', 'df1', 'df2', 'p', 'ε (GG)', 'p (GG)', 'η²p'], rows: [[fm(r.F), fm(r.df1, 0), fm(r.df2, 0), fp(r.p), fm(r.eps, 2), fp(r.pGG), fm(r.eta2p, 2)]] }] };
    },
  });
  const fr = (): StepDef => ({
    id: 'main', title: L('Friedman test', 'آزمون فریدمن'), why: L('Rank-based test for repeated measures.', 'آزمون رتبه‌ای برای اندازه‌گیری مکرر.'),
    run: () => { const r = T.friedman(matrix()); c.state.mainP = r.p; c.state.mainName = 'Friedman'; return { status: 'ok', summary: `χ²(${r.df})=${fm(r.chi2)}, ${pe(r.p)}, W=${fm(r.W, 2)}`, tables: [{ head: ['χ²', 'df', 'p', 'W (Kendall)'], rows: [[fm(r.chi2), r.df, fp(r.p), fm(r.W, 2)]] }] }; },
  });
  const post = (np: boolean): StepDef => ({
    id: 'posthoc', title: L('Pairwise comparisons (Holm)', 'مقایسه‌های دوبه‌دو (هلم)'), why: L('Which conditions differ.', 'کدام شرایط تفاوت دارند.'),
    run: () => {
      if (!((c.state.mainP as number) < alpha)) return { status: 'ok', summary: L('Main test not significant: not needed.', 'آزمون اصلی معنادار نیست: لازم نیست.') };
      const M = matrix();
      const k = M[0].length;
      const rows: (string | number)[][] = [];
      const ps: number[] = [];
      const lab: string[] = [];
      for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) { const a = M.map((r) => r[i]); const b = M.map((r) => r[j]); ps.push(np ? T.wilcoxon(a, b).p : T.paired(a, b).p); lab.push(`${c.spec.repeated[i]} – ${c.spec.repeated[j]}`); }
      const adj = T.holm(ps);
      lab.forEach((l, i) => rows.push([l, fp(ps[i]), fp(adj[i])]));
      return { status: 'ok', summary: np ? 'Wilcoxon + Holm' : 't + Holm', tables: [{ head: [L('Pair', 'جفت'), 'p', L('p (Holm)', 'p (هلم)')], rows }] };
    },
  });
  const cross: StepDef = {
    id: 'cross', title: L('Cross-check', 'راستی‌آزمایی'), why: L('RM-ANOVA and Friedman should agree.', 'RM-ANOVA و فریدمن باید هم‌نظر باشند.'),
    run: () => {
      const M = matrix();
      const p1 = T.rmAnova(M);
      const pa = p1.eps < 0.75 ? p1.pGG : p1.p;
      const pb = T.friedman(M).p;
      const agree = (pa < alpha) === (pb < alpha);
      c.state.disagree = !agree;
      const sig = (c.state.mainP as number) < alpha;
      c.state.final = { headline: sig ? L(`The conditions differ (${c.state.mainName}, ${pe(c.state.mainP)}).`, `شرایط تفاوت دارند (${c.state.mainName}، ${pe(c.state.mainP)}).`) : L(`No significant difference across conditions (${pe(c.state.mainP)}).`, `تفاوت معناداری بین شرایط نیست (${pe(c.state.mainP)}).`), bullets: [agree ? L('RM-ANOVA and Friedman agree.', 'RM-ANOVA و فریدمن هم‌نظرند.') : L('RM-ANOVA and Friedman disagree.', 'RM-ANOVA و فریدمن هم‌نظر نیستند.')] };
      return { status: agree ? 'ok' : 'warn', summary: agree ? L('Agreement.', 'هم‌نظری.') : L('Disagreement.', 'اختلاف.'), tables: [{ head: [L('Method', 'روش'), 'p'], rows: [['RM-ANOVA', fp(pa)], ['Friedman', fp(pb)]] }] };
    },
  };
  const normal: StepDef = {
    id: 'normality', title: L('Check normality of the residuals', 'بررسی نرمال بودن باقیمانده‌ها'), why: L('RM-ANOVA needs roughly normal residuals.', 'RM-ANOVA باقیمانده‌های تقریباً نرمال می‌خواهد.'),
    run: () => {
      const M = matrix();
      const k = M[0].length;
      const cm = M[0].map((_, j) => S.mean(M.map((r) => r[j])));
      const gm = S.mean(cm);
      const res: number[] = [];
      M.forEach((r) => { const rm0 = S.mean(r); r.forEach((v, j) => res.push(v - rm0 - cm[j] + gm)); });
      void k;
      const r = normalityTable(c, [[L('residuals', 'باقیمانده‌ها'), res]]);
      if (!r.allNormal) return { status: 'warn', summary: L('Residuals are not normal: the Friedman test replaces RM-ANOVA.', 'باقیمانده‌ها نرمال نیست: فریدمن جای RM-ANOVA را می‌گیرد.'), tables: [r.table], revise: { reason: L('Normality rejected.', 'نرمال بودن رد شد.'), steps: [fr(), post(true), cross] } };
      return { status: r.weak ? 'warn' : 'ok', summary: L('Residuals are normal enough.', 'باقیمانده‌ها به‌اندازهٔ کافی نرمال‌اند.'), tables: [r.table] };
    },
  };
  return [normal, rm(), post(false), cross];
}

// ------------------------------------------------------------------ 8. survival

function survivalPlan(c: Ctx): StepDef[] {
  const { L, alpha } = c;
  const data = (): { time: number[]; event: number[]; idx: number[] } => {
    const names = [c.spec.time!, c.spec.event!, ...c.spec.predictors];
    const idx = complete(c, names);
    const t = cv(c, c.spec.time);
    const e = cv(c, c.spec.event);
    const keep = idx.filter((i) => (t.values[i] as number) >= 0);
    return { time: keep.map((i) => t.values[i] as number), event: keep.map((i) => ((e.values[i] as number) ? 1 : 0)), idx: keep };
  };
  const km: StepDef = {
    id: 'km', title: L('Kaplan–Meier curve', 'منحنی کاپلان–مایر'), why: L('Survival over time, with censoring handled.', 'بقا در طول زمان با لحاظ سانسور.'),
    run: () => {
      const d = data();
      const r = T.km(d.time, d.event);
      c.state.kmMedian = r.median;
      const cens = r.censored / r.n;
      return { status: r.events < 5 ? 'warn' : cens > 0.7 ? 'warn' : 'ok', summary: L(`${r.n} subjects, ${r.events} events, median survival ${r.median === null || r.median === undefined ? 'not reached' : fm(r.median, 2)}.`, `${r.n} آزمودنی، ${r.events} رویداد، میانهٔ بقا ${r.median === null || r.median === undefined ? 'محاسبه نشد' : fm(r.median, 2)}.`) + (r.events < 5 ? ' ' + L('Very few events: be careful.', 'رویداد بسیار کم: احتیاط.') : ''), tables: [{ head: [L('Subjects', 'آزمودنی'), L('Events', 'رویداد'), L('Censored', 'سانسور'), L('Median', 'میانه')], rows: [[r.n, r.events, r.censored, r.median === null || r.median === undefined ? '–' : fm(r.median, 2)]] }] };
    },
  };
  const groupsX = c.spec.predictors.length === 1 && cv(c, c.spec.predictors[0]).kind !== 'num' ? c.spec.predictors[0] : null;
  const lr: StepDef = {
    id: 'logrank', title: L('Log-rank test', 'آزمون لگ‌رنک'), why: L('Do the groups have different survival?', 'آیا بقای گروه‌ها فرق دارد؟'),
    run: () => {
      const d = data();
      const x = cv(c, groupsX!);
      const m = new Map<string, { time: number[]; event: number[] }>();
      d.idx.forEach((i, k) => { const l = level(x.values[i]); if (!m.has(l)) m.set(l, { time: [], event: [] }); m.get(l)!.time.push(d.time[k]); m.get(l)!.event.push(d.event[k]); });
      const g = [...m.entries()];
      const r = T.logrank(g.map((e) => e[1]));
      c.state.mainP = r.p; c.state.mainName = 'log-rank';
      return { status: 'ok', summary: `χ²(${r.df})=${fm(r.chi2)}, ${pe(r.p)}`, tables: [{ head: [L('Group', 'گروه'), L('Observed events', 'رویداد مشاهده'), L('Expected', 'مورد انتظار')], rows: g.map((e, i) => [e[0], fm(r.O[i], 0), fm(r.E[i], 1)]) }] };
    },
  };
  const cox: StepDef = {
    id: 'cox', title: L('Cox regression', 'رگرسیون کاکس'), why: L('Hazard ratios, adjusted for the other variables; checks proportional hazards.', 'نسبت مخاطره با تعدیل متغیرهای دیگر؛ فرض مخاطرات متناسب را می‌سنجد.'),
    run: () => {
      const d = data();
      const cols = designMatrix(c, c.spec.predictors, d.idx);
      if (!cols.length) return { status: 'ok', summary: L('No covariates.', 'متغیر کمکی نیست.') };
      const r = T.cox(d.time, d.event, d.time.map((_, i) => cols.map((k) => k.v[i])));
      if (!r) return { status: 'warn', summary: L('Too few events for a Cox model.', 'رویداد برای مدل کاکس کم است.') };
      c.state.coxP = r.lrP;
      if (!groupsX) { c.state.mainP = r.lrP; c.state.mainName = 'Cox'; }
      const phBad = r.ph && Array.isArray(r.ph) ? r.ph.some((q: { p: number }) => q.p < alpha) : r.ph && typeof r.ph.p === 'number' ? r.ph.p < alpha : false;
      return { status: phBad ? 'warn' : 'ok', summary: L(`Concordance ${fm(r.cindex, 2)}, likelihood-ratio ${pe(r.lrP)}.`, `هم‌خوانی ${fm(r.cindex, 2)}، p نسبت درست‌نمایی=${fp(r.lrP)}.`) + (phBad ? ' ' + L('Proportional hazards looks violated: interpret hazard ratios as averages.', 'فرض مخاطرات متناسب نقض به‌نظر می‌رسد: نسبت‌های مخاطره را میانگین تلقی کنید.') : ''), tables: [{ head: [L('Term', 'جمله'), 'HR', '95% CI', 'p'], rows: cols.map((k, j) => [k.name, fm(r.hr[j], 2), `[${fm(r.hrCi[j][0], 2)}, ${fm(r.hrCi[j][1], 2)}]`, fp(r.p[j])]) }] };
    },
  };
  const fin: StepDef = {
    id: 'summary', title: L('Summary and agreement', 'جمع‌بندی و هم‌نظری'), why: L('Log-rank and Cox should agree.', 'لگ‌رنک و کاکس باید هم‌نظر باشند.'),
    run: () => {
      const p1 = c.state.mainP as number | undefined;
      const p2 = c.state.coxP as number | undefined;
      const agree = p1 === undefined || p2 === undefined || (p1 < alpha) === (p2 < alpha);
      c.state.disagree = !agree;
      const p = p1 ?? p2;
      c.state.final = { headline: p === undefined ? L(`Median survival: ${fm(c.state.kmMedian, 2)}.`, `میانهٔ بقا: ${fm(c.state.kmMedian, 2)}.`) : p < alpha ? L(`Survival differs (${c.state.mainName ?? 'Cox'}, ${pe(p)}).`, `بقا تفاوت دارد (${c.state.mainName ?? 'کاکس'}، ${pe(p)}).`) : L(`No significant survival difference (${pe(p)}).`, `تفاوت معنادار بقا نیست (${pe(p)}).`), bullets: [agree ? L('Log-rank and Cox agree.', 'لگ‌رنک و کاکس هم‌نظرند.') : L('Log-rank and Cox disagree.', 'لگ‌رنک و کاکس هم‌نظر نیستند.')] };
      return { status: agree ? 'ok' : 'warn', summary: c.state.final.headline };
    },
  };
  return [km, ...(groupsX ? [lr] : []), cox, fin];
}

// ------------------------------------------------------------------ 9. exploration

function explorePlan(c: Ctx): StepDef[] {
  const { L, alpha } = c;
  const numCols = (): AVar[] => [...c.vars.values()].filter((v) => v.kind === 'num' && new Set(v.values.filter((x) => x !== null)).size > 3 && !idLike(v));
  const profile: StepDef = {
    id: 'profile', title: L('Profile every numeric column', 'مشخصات هر ستون عددی'), why: L('Centre, spread, shape, missing values and outliers.', 'مرکز، پراکندگی، شکل، مقدار گم‌شده و پرت‌ها.'),
    run: () => {
      const cols = numCols();
      if (!cols.length) return { status: 'fail', summary: L('No numeric column to explore.', 'ستون عددی برای کاوش نیست.'), stop: true };
      const rows = cols.map((v) => { const a = v.values.filter(isNum); const q1 = S.quantile(a, 0.25); const q3 = S.quantile(a, 0.75); const iqr = q3 - q1; const out = a.filter((x) => x < q1 - 1.5 * iqr || x > q3 + 1.5 * iqr).length; return [v.name, a.length, v.values.length - a.length, fm(S.mean(a)), fm(S.sd(a)), fm(S.median(a)), fm(skewOf(a), 2), out]; });
      return { status: 'ok', summary: L(`${cols.length} numeric column(s).`, `${cols.length} ستون عددی.`), tables: [{ head: [L('Column', 'ستون'), 'n', L('Missing', 'گم‌شده'), L('Mean', 'میانگین'), 'SD', L('Median', 'میانه'), L('Skew', 'چولگی'), L('Outliers', 'پرت')], rows }] };
    },
  };
  const corr: StepDef = {
    id: 'correlations', title: L('Correlations', 'همبستگی‌ها'), why: L('Which variables move together.', 'کدام متغیرها با هم تغییر می‌کنند.'),
    run: () => {
      const cols = numCols();
      if (cols.length < 2) return { status: 'ok', summary: L('Fewer than two numeric columns.', 'کمتر از دو ستون عددی.') };
      const idx = complete(c, cols.map((v) => v.name));
      if (idx.length < 6) return { status: 'warn', summary: L('Too few complete rows.', 'ردیف کامل کافی نیست.') };
      const rows: (string | number)[][] = [];
      const ps: number[] = [];
      const pairs: [number, number, number, number][] = [];
      for (let i = 0; i < cols.length; i++) for (let j = i + 1; j < cols.length; j++) {
        const a = idx.map((k) => cols[i].values[k] as number);
        const b = idx.map((k) => cols[j].values[k] as number);
        const sp = T.spearman(a, b);
        pairs.push([i, j, sp.r, sp.p]);
        ps.push(sp.p);
      }
      const adj = T.holm(ps);
      pairs.forEach((p, k) => { if (adj[k] < alpha) rows.push([`${cols[p[0]].name} – ${cols[p[1]].name}`, fm(p[2], 2), fp(p[3]), fp(adj[k])]); });
      rows.sort((x, y) => Math.abs(Number(y[1])) - Math.abs(Number(x[1])));
      return { status: 'ok', summary: rows.length ? L(`${rows.length} pair(s) correlated after Holm correction (Spearman).`, `${rows.length} جفت پس از تصحیح هلم همبسته‌اند (اسپیرمن).`) : L('No pair is significantly correlated after correction.', 'هیچ جفتی پس از تصحیح همبستگی معنادار ندارد.'), tables: rows.length ? [{ head: [L('Pair', 'جفت'), 'ρ', 'p', L('p (Holm)', 'p (هلم)')], rows: rows.slice(0, 20) }] : undefined };
    },
  };
  /** Evenly spread, repeatable subsample of at most `cap` rows: Ward clustering and silhouette are O(n²)–O(n³), so large tables are checked on a sample. */
  const sampleRows = (n: number, cap: number): number[] => {
    if (n <= cap) return Array.from({ length: n }, (_, i) => i);
    const r = T.rng(17), idx = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
    return idx.slice(0, cap).sort((a, b) => a - b);
  };
  /**
   * Hopkins also calls a single bell-shaped cloud "clusterable". So the best K-means split must be clearly better than the best split of
   * clouds that have no groups but the same size and correlations. Positive long-tailed columns (amounts, counts) are compared on a log
   * scale, where a tail no longer looks like a group.
   */
  const beatsOneCloud = (X: number[][]): { real: boolean; sil: number; limit: number } => {
    const sub = sampleRows(X.length, 300).map((i) => X[i]);
    const tail = sub[0].map((_, j) => { const v = sub.map((r) => r[j]); const m = S.mean(v), sd = Math.sqrt(S.mean(v.map((x) => (x - m) ** 2))); return Math.min(...v) > 0 && S.mean(v.map((x) => (x - m) ** 3)) > sd ** 3; });
    const Z: number[][] = T.cluster.standardize(sub.map((r) => r.map((x, j) => (tail[j] ? Math.log(x) : x)))).Z;
    const best = (M: number[][]): number => {
      let top = -1;
      for (let k = 2; k <= Math.min(8, Math.floor(M.length / 4)); k++) top = Math.max(top, T.cluster.silhouette(M, T.cluster.kmeans(M, k, { nInit: 3, seed: 11 }).labels).mean);
      return top;
    };
    const rand = T.rng(29), gauss = () => Math.sqrt(-2 * Math.log(rand() + 1e-12)) * Math.cos(2 * Math.PI * rand());
    // random mixtures of the rows: a normal cloud with exactly the covariance of the data
    const cloud = () => Z.map(() => { const row = new Array<number>(Z[0].length).fill(0); for (const z of Z) { const g = gauss(); for (let j = 0; j < row.length; j++) row[j] += g * z[j]; } return row.map((x) => x / Math.sqrt(Z.length)); });
    const ref = Array.from({ length: 12 }, () => best(T.cluster.standardize(cloud()).Z));
    const m = S.mean(ref), sil = best(Z), limit = m + 2.5 * Math.sqrt(ref.reduce((a, x) => a + (x - m) ** 2, 0) / (ref.length - 1));
    return { real: sil > limit, sil, limit };
  };
  const tendency: StepDef = {
    id: 'tendency', title: L('Is there cluster structure?', 'آیا ساختار خوشه‌ای هست؟'), why: L('Hopkins statistic: near 0.5 = no structure, near 1 = clustered.', 'آمارهٔ هاپکینز: نزدیک ۰٫۵ = بدون ساختار، نزدیک ۱ = خوشه‌ای.'),
    run: () => {
      const cols = numCols();
      const idx = complete(c, cols.map((v) => v.name));
      if (cols.length < 2 || idx.length < 20) return { status: 'ok', summary: L('Need ≥2 numeric columns and ≥20 complete rows for clustering.', 'برای خوشه‌بندی دست‌کم ۲ ستون عددی و ۲۰ ردیف کامل لازم است.'), stop: false };
      const X = idx.map((k) => cols.map((v) => v.values[k] as number));
      const Z = T.cluster.standardize(X).Z;
      const h = T.cluster.hopkins(Z);
      c.state.exploreZ = { Z, idx, cols: cols.map((v) => v.name), X };
      if (h < 0.6) {
        c.state.final = { headline: L(`No clear cluster structure (Hopkins ${fm(h, 2)}).`, `ساختار خوشه‌ای روشنی نیست (هاپکینز ${fm(h, 2)}).`), bullets: [] };
        return { status: 'ok', summary: L(`Hopkins ${fm(h, 2)}: the data look uniformly spread; clustering would invent groups.`, `هاپکینز ${fm(h, 2)}: داده یکنواخت پخش است؛ خوشه‌بندی گروه‌هایی ساختگی می‌سازد.`), tables: [{ head: ['Hopkins'], rows: [[fm(h, 2)]] }] };
      }
      const one = beatsOneCloud(X);
      if (!one.real) {
        c.state.final = { headline: L('No clear cluster structure: the data look like one cloud.', 'ساختار خوشه‌ای روشنی نیست: داده شبیه یک تودهٔ یکپارچه است.'), bullets: [] };
        return { status: 'ok', summary: L(`Splitting the data is no better than splitting a single cloud with the same spread (silhouette ${fm(one.sil, 2)}, needed above ${fm(one.limit, 2)}); groups would be invented.`, `تقسیم داده بهتر از تقسیم یک تودهٔ یکپارچه با همان پراکندگی نیست (سیلوئت ${fm(one.sil, 2)}، لازم: بیش از ${fm(one.limit, 2)})؛ گروه‌ها ساختگی می‌شدند.`), tables: [{ head: ['Hopkins'], rows: [[fm(h, 2)]] }] };
      }
      return { status: 'ok', summary: L(`Hopkins ${fm(h, 2)}: the data are clusterable.`, `هاپکینز ${fm(h, 2)}: داده خوشه‌پذیر است.`), tables: [{ head: ['Hopkins'], rows: [[fm(h, 2)]] }], revise: { reason: L('Clustering tendency found.', 'گرایش به خوشه دیده شد.'), steps: [chooseK, validateK, finishCluster] } };
    },
  };
  const chooseK: StepDef = {
    id: 'k', title: L('Choose the number of clusters', 'انتخاب تعداد خوشه‌ها'), why: L('Silhouette, gap statistic and stability across resamples.', 'سیلوئت، آمارهٔ گپ و پایداری در بازنمونه‌گیری.'),
    run: () => {
      const e = c.state.exploreZ as { Z: number[][] };
      const kmax = Math.min(8, Math.floor(e.Z.length / 4));
      const sub = sampleRows(e.Z.length, 1200);
      const scan = T.cluster.scan(sub.map((i) => e.Z[i]), kmax, { nBoot: 12, B: 10 });
      if (!scan.length) return { status: 'warn', summary: L('Too few rows.', 'ردیف کم است.') };
      const good = scan.filter((r: { stab: number }) => r.stab >= 0.6);
      const pool = good.length ? good : scan;
      const best = pool.reduce((a: { sil: number }, b: { sil: number }) => (b.sil > a.sil ? b : a));
      c.state.k = best.k;
      c.state.kStable = good.length > 0;
      return { status: good.length ? 'ok' : 'warn', summary: L(`k = ${best.k} (silhouette ${fm(best.sil, 2)}, stability ${fm(best.stab, 2)}).`, `k = ${best.k} (سیلوئت ${fm(best.sil, 2)}، پایداری ${fm(best.stab, 2)}).`) + (good.length ? '' : ' ' + L('No k was stable; the best silhouette is used.', 'هیچ k پایدار نبود؛ بهترین سیلوئت به‌کار رفت.')), tables: [{ head: ['k', L('Silhouette', 'سیلوئت'), L('Stability (ARI)', 'پایداری (ARI)'), 'Calinski–Harabasz', 'Davies–Bouldin', L('Gap OK', 'گپ')], rows: scan.map((r: { k: number; sil: number; stab: number; ch: number; db: number; gapOk: boolean }) => [r.k, fm(r.sil, 2), fm(r.stab, 2), fm(r.ch, 1), fm(r.db, 2), r.gapOk ? '✓' : '']) }] };
    },
  };
  const validateK: StepDef = {
    id: 'validate', title: L('Validate with a different algorithm', 'اعتبارسنجی با الگوریتم دیگر'), why: L('K-means and hierarchical (Ward) clustering should find the same groups.', 'K-میانگین و خوشه‌بندی سلسله‌مراتبی (وارد) باید گروه‌های یکسان بیابند.'),
    run: () => {
      const e = c.state.exploreZ as { Z: number[][] };
      const k = c.state.k as number;
      const km = T.cluster.kmeans(e.Z, k, { nInit: 20, seed: 5 });
      const sub = sampleRows(e.Z.length, 1200);
      const hc = T.cluster.hclust(sub.map((i) => e.Z[i]), 'ward');
      const lab = T.cluster.cut(hc, k);
      const ari = T.cluster.ari(sub.map((i) => km.labels[i]), lab);
      c.state.km = km;
      c.state.ari = ari;
      const ok = ari >= 0.6;
      return { status: ok ? 'ok' : 'warn', summary: ok ? L(`Both algorithms agree (ARI ${fm(ari, 2)}).`, `دو الگوریتم هم‌نظرند (ARI ${fm(ari, 2)}).`) : L(`The algorithms disagree (ARI ${fm(ari, 2)}): the groups are not well separated.`, `الگوریتم‌ها هم‌نظر نیستند (ARI ${fm(ari, 2)}): گروه‌ها خوب جدا نیستند.`), tables: [{ head: [L('Agreement (ARI)', 'توافق (ARI)')], rows: [[fm(ari, 2)]] }] };
    },
  };
  const finishCluster: StepDef = {
    id: 'profile-clusters', title: L('Describe the clusters', 'توصیف خوشه‌ها'), why: L('Average of each variable per cluster.', 'میانگین هر متغیر در هر خوشه.'),
    run: () => {
      const e = c.state.exploreZ as { Z: number[][]; idx: number[]; cols: string[]; X: number[][] };
      const km = c.state.km as { labels: number[]; sizes: number[] };
      const k = c.state.k as number;
      const rows = Array.from({ length: k }, (_, g) => [`${L('Cluster', 'خوشه')} ${g + 1}`, km.sizes[g], ...e.cols.map((_, j) => fm(S.mean(e.X.filter((_r, i) => km.labels[i] === g).map((r) => r[j])), 2))]);
      c.state.labels = { rows: e.idx, values: km.labels.map((v: number) => v + 1), name: 'cluster' };
      const ok = (c.state.ari as number) >= 0.6 && c.state.kStable;
      c.state.disagree = !ok;
      c.state.final = { headline: ok ? L(`${k} stable clusters found.`, `${k} خوشهٔ پایدار پیدا شد.`) : L(`${k} clusters found, but they are not clearly separated.`, `${k} خوشه یافت شد ولی به‌روشنی جدا نیستند.`), bullets: [L('All numeric columns count equally (after standardising): remove IDs and irrelevant columns if the groups look blurred.', 'همهٔ ستون‌های عددی (پس از استانداردسازی) هم‌وزن‌اند؛ اگر گروه‌ها محو بودند، ستون‌های شناسه و بی‌ربط را کنار بگذارید.'), L('The cluster number can be saved as a new column.', 'شمارهٔ خوشه را می‌توان به‌صورت ستون جدید ذخیره کرد.'), ...(k === 8 ? [L('The search tries at most 8 clusters; there may be more groups.', 'جست‌وجو حداکثر ۸ خوشه را می‌آزماید؛ شاید گروه‌ها بیشتر باشند.')] : [])] };
      return { status: 'ok', summary: c.state.final.headline, tables: [{ head: [L('Cluster', 'خوشه'), 'n', ...e.cols], rows }] };
    },
  };
  const wrap: StepDef = {
    id: 'summary', title: L('Summary', 'جمع‌بندی'), why: L('What the data look like.', 'داده چگونه است.'),
    run: () => {
      if (!c.state.final) c.state.final = { headline: L('Exploration complete.', 'کاوش کامل شد.'), bullets: [] };
      return { status: 'ok', summary: c.state.final.headline };
    },
  };
  return [profile, corr, tendency, wrap];
}
