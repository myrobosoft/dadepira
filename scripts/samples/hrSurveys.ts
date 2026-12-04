// Five HR survey templates with made-up, deterministic responses (so every analysis on the Surveys page can be tried):
//   engagement (+ eNPS, weighted to headcount), onboarding, exit interview, 360° manager feedback (rater weights), training evaluation.
// Each has several question types, reverse-worded items, skipped-by-design questions, trap / consistency / straight-lining / logic
// checks, and a latent "mood" per person so the numbers correlate like real data. Run through:  npx tsx scripts/make-samples.ts
import { uid } from '../../src/core/ids';
import type { SurveyCheck, SurveyQuestion, SurveyWeights } from '../../src/core/survey';
import type { Cell, Table } from '../../src/core/types';
import { clearHistories } from '../../src/store/history';
import { addTables, newSurvey } from '../../src/store/actions';
import { getState, setState } from '../../src/store/store';

type Lang = 'en' | 'fa';
type Lat = Record<string, number>;
interface R { rnd: () => number; gauss: () => number; pick: <T>(a: readonly T[], w?: number[]) => T; clamp: (v: number, a: number, b: number) => number; i: number }
type Q = Omit<SurveyQuestion, 'id' | 'col' | 'label'> & { label?: string };
interface Def { key: string; name: string; col: 'integer' | 'text' | 'real'; q: Q; gen: (r: R, lat: Lat, row: Record<string, Cell>) => Cell }
interface Spec {
  title: [string, string];
  table: [string, string];
  intro: string;
  n: number;
  seed: number;
  person: (r: R) => Lat;
  defs: Def[];
  checks: (id: (key: string) => string) => SurveyCheck[];
  weights?: SurveyWeights;
}

const mkRng = (seed: number) => {
  let s = seed;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
  const pick = <T,>(a: readonly T[], w?: number[]): T => {
    if (!w) return a[Math.floor(rnd() * a.length)];
    let x = rnd() * w.reduce((p, q) => p + q, 0);
    for (let i = 0; i < a.length; i++) { x -= w[i]; if (x <= 0) return a[i]; }
    return a[a.length - 1];
  };
  const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, Math.round(v)));
  return { rnd, gauss, pick, clamp };
};

function build(spec: Spec, lang: Lang): { table: Table; questions: SurveyQuestion[]; ids: Record<string, string> } {
  const R0 = mkRng(spec.seed);
  const rows: Cell[][] = [];
  for (let i = 1; i <= spec.n; i++) {
    const r: R = { ...R0, i };
    const lat = spec.person(r);
    const row: Record<string, Cell> = {};
    for (const d of spec.defs) row[d.key] = d.gen(r, lat, row);
    rows.push(spec.defs.map((d) => row[d.key]));
  }
  const ids: Record<string, string> = {};
  const questions = spec.defs.map((d) => { const id = uid('q'); ids[d.key] = id; return { ...d.q, id, col: d.name, label: d.q.label ?? d.name } as SurveyQuestion; });
  return { table: { name: lang === 'fa' ? spec.table[1] : spec.table[0], columns: spec.defs.map((d) => ({ name: d.name, type: d.col })), rows }, questions, ids };
}

// ---------------------------------------------------------------- small builders
const L = (lang: Lang) => (e: string, f: string) => (lang === 'fa' ? f : e);
const idDef = (name: string): Def => ({ key: 'id', name, col: 'integer', q: { type: 'skip', label: name }, gen: (r) => r.i });
/** Pick one option; `bias(lat)` can return weights. */
const likert = (key: string, name: string, base: number, eff: (lat: Lat, row: Record<string, Cell>) => number, opts: { reverse?: boolean; label?: string; min?: number; max?: number; anchors?: [string, string]; weight?: number; skip?: (lat: Lat, row: Record<string, Cell>) => boolean; miss?: number } = {}): Def => {
  const min = opts.min ?? 1, max = opts.max ?? 5;
  return {
    key, name, col: 'integer', q: { type: 'likert', min, max, reverse: opts.reverse, label: opts.label, anchors: opts.anchors, weight: opts.weight },
    gen: (r, lat, row) => (opts.skip?.(lat, row) ? null : r.rnd() < (opts.miss ?? 0.02) ? null : r.clamp(base + eff(lat, row) + r.gauss() * 0.6, min, max)),
  };
};
const nps = (key: string, name: string, base: number, eff: (lat: Lat) => number, label?: string, anchors?: [string, string]): Def => ({
  key, name, col: 'integer', q: { type: 'nps', label, anchors }, gen: (r, lat) => r.clamp(base + eff(lat) + r.gauss() * 1.2, 0, 10),
});
const multi = (key: string, name: string, opts: string[], weightFor: (lat: Lat) => number[], max = 3, label?: string): Def => ({
  key, name, col: 'text', q: { type: 'multi', sep: ';', options: opts, label },
  gen: (r, lat) => {
    const w = weightFor(lat).slice();
    const out: string[] = [];
    const k = 1 + Math.floor(r.rnd() * max);
    for (let t = 0; t < k; t++) { const o = r.pick(opts, w); if (!out.includes(o)) out.push(o); w[opts.indexOf(o)] = 0; if (w.every((x) => x <= 0)) break; }
    return out.join(';');
  },
});
const text = (key: string, name: string, good: string[], bad: string[], mid: string[], mood: (lat: Lat) => number, skipP = 0.35, label?: string): Def => ({
  key, name, col: 'text', q: { type: 'text', label }, gen: (r, lat) => (r.rnd() < skipP ? null : r.pick(mood(lat) > 0.5 ? good : mood(lat) < -0.5 ? bad : mid)),
});
const trap = (key: string, name: string, ok: string, wrong: string[], p = 0.06): Def => ({
  key, name, col: 'text', q: { type: 'single', options: [ok, ...wrong] }, gen: (r) => (r.rnd() < p ? r.pick(wrong) : ok),
});
const ordinal = (key: string, name: string, scores: Record<string, number>, pickIdx: (lat: Lat, r: R, row: Record<string, Cell>) => number | null, label?: string): Def => {
  const keys = Object.keys(scores);
  return { key, name, col: 'text', q: { type: 'ordinal', scores, options: keys, label }, gen: (r, lat, row) => { const i = pickIdx(lat, r, row); return i === null ? null : keys[Math.max(0, Math.min(keys.length - 1, i))]; } };
};

// ================================================================= 1. engagement + eNPS
function engagement(lang: Lang): Spec {
  const l = L(lang);
  const depts = [l('Engineering', 'مهندسی'), l('Sales', 'فروش'), l('Operations', 'عملیات'), l('Support', 'پشتیبانی'), l('Finance & HR', 'مالی و منابع انسانی')];
  const dEff = [0.1, -0.1, -0.15, -0.45, 0.25];
  const dResp = [46, 20, 14, 12, 8]; // who answers is not who works here: engineering over-represented → weights
  const ten = [l('Under 1 year', 'کمتر از ۱ سال'), l('1–3 years', '۱ تا ۳ سال'), l('3–5 years', '۳ تا ۵ سال'), l('5+ years', 'بیش از ۵ سال')];
  const tEff = [0.3, 0.05, -0.25, -0.05];
  const modes = [l('Office', 'دفتر'), l('Hybrid', 'ترکیبی'), l('Remote', 'دورکار')];
  const mEff = [-0.05, 0.1, 0.2];
  const yn = [l('Yes', 'بله'), l('No', 'خیر')];
  const drivers = [l('Pay and benefits', 'حقوق و مزایا'), l('Career growth', 'رشد شغلی'), l('My manager', 'مدیر مستقیم'), l('Workload', 'حجم کار'), l('Flexibility', 'انعطاف کاری'), l('Recognition', 'قدردانی'), l('Team and culture', 'تیم و فرهنگ'), l('Mission of the company', 'ماموریت شرکت')];
  const reasons = [l('Pay', 'حقوق'), l('Career growth', 'رشد شغلی'), l('Manager', 'مدیر'), l('Burnout', 'فرسودگی'), l('Other', 'سایر')];
  const stay = { [l('Definitely leave', 'قطعاً می‌روم')]: 1, [l('Probably leave', 'احتمالاً می‌روم')]: 2, [l('Not sure', 'مطمئن نیستم')]: 3, [l('Probably stay', 'احتمالاً می‌مانم')]: 4, [l('Definitely stay', 'قطعاً می‌مانم')]: 5 };
  const A = l('Agree', 'موافقم');
  return {
    title: ['Employee engagement', 'تعهد و مشارکت کارکنان'], table: ['engagement_survey', 'نظرسنجی_مشارکت_کارکنان'], n: 240, seed: 20261101,
    intro: l(
      'Annual engagement survey. It is anonymous; results are only shown for groups of five or more. Answers use a scale from 1 (strongly disagree) to 5 (strongly agree).',
      'نظرسنجی سالانهٔ مشارکت کارکنان. ناشناس است و نتیجه فقط برای گروه‌های پنج‌نفره و بیشتر نمایش داده می‌شود. پاسخ‌ها از ۱ (کاملاً مخالف) تا ۵ (کاملاً موافق) هستند.',
    ),
    person: (r) => {
      const d = r.pick([0, 1, 2, 3, 4], dResp), t = r.pick([0, 1, 2, 3], [20, 35, 25, 20]), m = r.pick([0, 1, 2], [35, 45, 20]);
      return { d, t, m, mgr: r.rnd() < 0.15 ? 1 : 0, e: r.gauss() * 0.75 + dEff[d] + tEff[t] + mEff[m] };
    },
    defs: [
      idDef(l('Response ID', 'شمارهٔ پاسخ')),
      { key: 'dept', name: l('Department', 'واحد'), col: 'text', q: { type: 'single', options: depts }, gen: (_r, lat) => depts[lat.d] },
      { key: 'ten', name: l('Tenure', 'سابقه در شرکت'), col: 'text', q: { type: 'ordinal', options: ten, scores: Object.fromEntries(ten.map((x, i) => [x, i + 1])) }, gen: (_r, lat) => ten[lat.t] },
      { key: 'mode', name: l('Where do you work?', 'محل کار'), col: 'text', q: { type: 'single', options: modes }, gen: (_r, lat) => modes[lat.m] },
      { key: 'mgr', name: l('Do you manage people?', 'آیا مدیریت نیرو دارید؟'), col: 'text', q: { type: 'single', options: yn }, gen: (_r, lat) => yn[lat.mgr ? 0 : 1] },
      likert('clarity', l('I know what is expected of me', 'می‌دانم از من چه انتظاری دارند'), 3.9, (x) => x.e * 0.7),
      likert('tools', l('I have the tools I need to do my job', 'ابزار لازم برای کارم را دارم'), 3.6, (x) => x.e * 0.8 + (x.d === 3 ? -0.2 : 0.1)),
      likert('recog', l('I was recognised for good work recently', 'به‌تازگی برای کار خوبم قدردانی شده'), 3.1, (x) => x.e * 1.0),
      likert('dev', l('There is someone who encourages my development', 'کسی هست که رشد مرا تشویق می‌کند'), 3.3, (x) => x.e * 0.9 + (x.t === 2 ? -0.3 : 0)),
      likert('mgrcare', l('My manager cares about me as a person', 'مدیرم مرا به‌عنوان یک انسان مهم می‌داند'), 3.7, (x) => x.e * 0.8),
      likert('mission', l('I believe in the mission of the company', 'به ماموریت شرکت باور دارم'), 3.8, (x) => x.e * 0.6),
      likert('voice', l('My opinion counts at work', 'نظر من در کار شنیده می‌شود'), 3.3, (x) => x.e * 0.9),
      likert('load', l('My workload is manageable', 'حجم کارم قابل‌مدیریت است'), 3.2, (x) => x.e * 0.5 + (x.d === 3 ? -0.55 : x.d === 0 ? -0.2 : 0.1)),
      likert('pay', l('My pay is fair for what I do', 'حقوقم نسبت به کارم منصفانه است'), 3.0, (x) => x.e * 0.7 + (x.d === 3 ? -0.3 : 0)),
      likert('well', l('The company supports my wellbeing', 'شرکت از سلامت و آرامش من حمایت می‌کند'), 3.4, (x) => x.e * 0.8 + (x.m === 2 ? 0.2 : 0)),
      likert('future', l('I see myself working here in two years', 'خودم را دو سال دیگر هم اینجا می‌بینم'), 3.5, (x) => x.e * 1.0),
      {
        key: 'think', name: l('I often think about leaving', 'اغلب به ترک شرکت فکر می‌کنم'), col: 'integer', q: { type: 'likert', min: 1, max: 5, reverse: true },
        gen: (r, _lat, row) => (row.future === null ? null : r.clamp(6 - (row.future as number) + r.gauss() * 0.6, 1, 5)),
      },
      trap('trap', l('To show you read this, choose “Agree”', 'برای نشان‌دادن دقت، گزینهٔ «موافقم» را بزنید'), A, [l('Neutral', 'خنثی'), l('Disagree', 'مخالفم')]),
      nps('enps', l('How likely are you to recommend us as a place to work? (0–10)', 'چقدر احتمال دارد شرکت را به‌عنوان محل کار به دیگران پیشنهاد کنید؟ (۰ تا ۱۰)'), 6.6, (x) => x.e * 2.2, undefined, [l('Not at all likely', 'اصلاً'), l('Extremely likely', 'حتماً')]),
      ordinal('stay', l('Will you still be here in 12 months?', 'آیا ۱۲ ماه دیگر هم اینجا هستید؟'), stay, (lat, r) => r.clamp(2.9 + lat.e * 1.2 + r.gauss() * 0.7, 1, 5) - 1),
      {
        key: 'look', name: l('Are you looking for another job?', 'آیا دنبال کار دیگری هستید؟'), col: 'text', q: { type: 'single', options: yn },
        gen: (r, lat) => (r.rnd() < 0.5 - lat.e * 0.35 - 0.1 ? yn[0] : yn[1]),
      },
      {
        key: 'why', name: l('If yes: the main reason', 'اگر بله: دلیل اصلی'), col: 'text', q: { type: 'single', options: reasons },
        gen: (r, lat, row) => (row.look === yn[0] ? r.pick(reasons, [lat.d === 3 ? 22 : 14, 26, lat.e < 0 ? 22 : 10, lat.d === 3 || lat.d === 0 ? 24 : 12, 6]) : null),
      },
      multi('drv', l('What matters most to you? (up to 3)', 'کدام بیشتر برایتان مهم است؟ (حداکثر ۳)'), drivers, (x) => [x.e < 0 ? 22 : 14, 20, 16, x.d === 3 ? 22 : 8, 14, 12, 12, 8]),
      text('cm', l('Anything you want leadership to know?', 'چیزی هست که بخواهید مدیران بدانند؟'),
        [l('My team is great and I feel trusted.', 'تیم عالی است و به من اعتماد می‌شود.'), l('Flexible work makes a real difference.', 'انعطاف کاری واقعاً فرق می‌کند.'), l('I learn a lot here.', 'اینجا چیزهای زیادی یاد می‌گیرم.')],
        [l('Workload is unsustainable; we are always behind.', 'حجم کار تحمل‌پذیر نیست؛ همیشه عقب هستیم.'), l('Nobody says thank you for extra hours.', 'کسی بابت ساعت‌های اضافه تشکر نمی‌کند.'), l('Decisions are made without asking us.', 'تصمیم‌ها بدون پرسیدن از ما گرفته می‌شوند.'), l('Pay has not kept up with prices.', 'حقوق با قیمت‌ها هماهنگ نشده.')],
        [l('Generally fine, but communication could be better.', 'کلاً خوب است ولی ارتباطات می‌تواند بهتر شود.'), l('More clarity on career paths please.', 'لطفاً مسیر شغلی را شفاف‌تر کنید.')], (x) => x.e),
    ],
    checks: (id) => [
      { id: uid('chk'), kind: 'attention', q: id('trap'), expected: A },
      { id: uid('chk'), kind: 'consistency', a: id('future'), b: id('think'), tol: 1 },
      { id: uid('chk'), kind: 'straight', qs: ['clarity', 'tools', 'recog', 'dev', 'mgrcare', 'mission', 'voice', 'load', 'pay', 'well'].map(id) },
      { id: uid('chk'), kind: 'logic', a: id('look'), aValues: [yn[1]], b: id('why'), mode: 'empty' },
    ],
    // headcount shares by department (percent): the people who answered are not a copy of the company
    weights: { margins: [{ col: l('Department', 'واحد'), targets: { [depts[0]]: 32, [depts[1]]: 22, [depts[2]]: 20, [depts[3]]: 16, [depts[4]]: 10 } }], trim: 4 },
  };
}

// ================================================================= 2. onboarding
function onboarding(lang: Lang): Spec {
  const l = L(lang);
  const depts = [l('Engineering', 'مهندسی'), l('Sales', 'فروش'), l('Operations', 'عملیات'), l('Support', 'پشتیبانی')];
  const levels = [l('Junior', 'کارشناس'), l('Mid-level', 'کارشناس ارشد'), l('Senior', 'ارشد'), l('Manager', 'مدیر')];
  const routes = [l('Referral', 'معرفی کارکنان'), l('Job board', 'سایت کاریابی'), l('Agency', 'آژانس'), l('Internal move', 'جابه‌جایی داخلی')];
  const yn = [l('Yes', 'بله'), l('No', 'خیر')];
  const missing = [l('Laptop or access', 'لپ‌تاپ یا دسترسی'), l('A clear 30-day plan', 'برنامهٔ ۳۰ روزهٔ روشن'), l('Introductions to the team', 'معرفی به تیم'), l('Training material', 'مطالب آموزشی'), l('Company overview', 'آشنایی با شرکت'), l('Nothing was missing', 'چیزی کم نبود')];
  const ready = { [l('Not ready', 'آماده نبود')]: 1, [l('Partly ready', 'نیمه‌آماده')]: 2, [l('Ready', 'آماده')]: 3, [l('Very well prepared', 'عالی آماده')]: 4 };
  const A = l('Agree', 'موافقم');
  return {
    title: ['New-hire onboarding', 'تجربهٔ شروع به کار (جذب و توجیه)'], table: ['onboarding_survey', 'نظرسنجی_شروع_به_کار'], n: 96, seed: 20261102,
    intro: l(
      'Sent to every new hire about 45 days after the start date. It shows what the first weeks are like and where the process breaks.',
      'حدود ۴۵ روز پس از شروع به کار برای هر نیروی جدید فرستاده می‌شود و نشان می‌دهد هفته‌های اول چگونه بوده و فرایند کجا ضعف دارد.',
    ),
    person: (r) => ({ d: r.pick([0, 1, 2, 3], [34, 26, 22, 18]), lv: r.pick([0, 1, 2, 3], [35, 38, 20, 7]), rt: r.pick([0, 1, 2, 3], [34, 36, 18, 12]), buddy: r.rnd() < 0.62 ? 1 : 0, equip: r.rnd() < (0.4 + 0) ? 0 : 1, e: r.gauss() * 0.7 }),
    defs: [
      idDef(l('Response ID', 'شمارهٔ پاسخ')),
      { key: 'dept', name: l('Department', 'واحد'), col: 'text', q: { type: 'single', options: depts }, gen: (_r, lat) => depts[lat.d] },
      { key: 'lv', name: l('Level', 'سطح'), col: 'text', q: { type: 'ordinal', options: levels, scores: Object.fromEntries(levels.map((x, i) => [x, i + 1])) }, gen: (_r, lat) => levels[lat.lv] },
      { key: 'rt', name: l('How were you hired?', 'از چه راهی استخدام شدید؟'), col: 'text', q: { type: 'single', options: routes }, gen: (_r, lat) => routes[lat.rt] },
      { key: 'days', name: l('Days since your start date', 'روز از شروع به کار'), col: 'integer', q: { type: 'number' }, gen: (r) => 30 + Math.floor(r.rnd() * 40) },
      likert('pre', l('Before day one I knew what to expect', 'پیش از روز اول می‌دانستم چه انتظاری باید داشته باشم'), 3.3, (x) => x.e * 0.8 + (x.rt === 0 ? 0.4 : 0)),
      ordinal('ready', l('How prepared was your first day?', 'روز اول چقدر آماده بود؟'), ready, (lat, r) => r.clamp(1.8 + lat.e * 0.9 + (lat.equip ? 0.5 : -0.6) + r.gauss() * 0.5, 0, 3)),
      { key: 'eq', name: l('Was your equipment ready on day one?', 'آیا تجهیزات روز اول آماده بود؟'), col: 'text', q: { type: 'single', options: yn }, gen: (_r, lat) => yn[lat.equip] },
      { key: 'delay', name: l('If no: days until you had access', 'اگر خیر: چند روز تا دسترسی طول کشید'), col: 'integer', q: { type: 'number' }, gen: (r, _l, row) => (row.eq === yn[1] ? 1 + Math.floor(r.rnd() * r.rnd() * 14) : null) },
      { key: 'bud', name: l('Did you have a buddy?', 'آیا همراه (باددی) داشتید؟'), col: 'text', q: { type: 'single', options: yn }, gen: (_r, lat) => yn[lat.buddy ? 0 : 1] },
      likert('budh', l('If yes: my buddy was helpful', 'اگر بله: همراهم کمک‌کننده بود'), 4.0, (x) => x.e * 0.5, { skip: (_l, row) => row.bud !== yn[0] }),
      likert('role', l('My role matches what I was told when hired', 'نقشم با آنچه هنگام استخدام گفتند می‌خواند'), 3.8, (x) => x.e * 0.8 + (x.rt === 2 ? -0.3 : 0)),
      {
        key: 'diff', name: l('The job is different from what was described', 'کار با آنچه توضیح داده شد فرق دارد'), col: 'integer', q: { type: 'likert', min: 1, max: 5, reverse: true },
        gen: (r, _l, row) => (row.role === null ? null : r.clamp(6 - (row.role as number) + r.gauss() * 0.6, 1, 5)),
      },
      likert('mgr', l('My manager made my goals clear', 'مدیرم اهدافم را روشن کرد'), 3.7, (x) => x.e * 0.8),
      likert('team', l('The team welcomed me', 'تیم از من استقبال کرد'), 4.1, (x) => x.e * 0.5),
      likert('train', l('The training I got was enough to start', 'آموزشی که دیدم برای شروع کافی بود'), 3.2, (x) => x.e * 0.9 + (x.d === 1 ? 0.3 : -0.1)),
      likert('culture', l('I understand how things work here', 'می‌دانم اینجا کارها چگونه پیش می‌رود'), 3.3, (x) => x.e * 0.8),
      likert('over', l('I feel overwhelmed by information', 'زیر حجم اطلاعات غرق شده‌ام'), 3.2, (x) => -x.e * 0.5, { reverse: true }),
      likert('conf', l('I feel confident I can do my job', 'مطمئنم که از عهدهٔ کارم برمی‌آیم'), 3.4, (x) => x.e * 0.9),
      trap('trap', l('To show you read this, choose “Agree”', 'برای نشان‌دادن دقت، گزینهٔ «موافقم» را بزنید'), A, [l('Neutral', 'خنثی'), l('Disagree', 'مخالفم')]),
      multi('miss', l('What was missing in the first weeks? (up to 3)', 'در هفته‌های اول چه چیزی کم بود؟ (حداکثر ۳)'), missing, (x) => [x.equip ? 6 : 24, 20, 14, 16, 8, x.e > 0.4 ? 30 : 5]),
      nps('nps', l('Would you recommend a friend to join? (0–10)', 'آیا به دوستتان پیشنهاد می‌کنید به ما بپیوندد؟ (۰ تا ۱۰)'), 7.0, (x) => x.e * 2.0),
      text('cm', l('What one thing would improve onboarding?', 'چه چیزی شروع به کار را بهتر می‌کند؟'),
        [l('My buddy and manager made the first week easy.', 'همراه و مدیرم هفتهٔ اول را آسان کردند.'), l('Great welcome; I knew my plan from day one.', 'استقبال عالی بود؛ از روز اول برنامه‌ام را می‌دانستم.')],
        [l('My laptop arrived in week two; I just waited.', 'لپ‌تاپم هفتهٔ دوم رسید و فقط منتظر بودم.'), l('Nobody told me who to ask for what.', 'کسی نگفت برای هر کار از چه کسی بپرسم.'), l('Too many meetings, no written plan.', 'جلسه زیاد بود و برنامهٔ مکتوب نبود.')],
        [l('Mostly fine; a checklist would help.', 'کلاً خوب بود؛ یک چک‌لیست کمک می‌کرد.')], (x) => x.e + (x.equip ? 0.2 : -0.4)),
    ],
    checks: (id) => [
      { id: uid('chk'), kind: 'attention', q: id('trap'), expected: A },
      { id: uid('chk'), kind: 'consistency', a: id('role'), b: id('diff'), tol: 1 },
      { id: uid('chk'), kind: 'straight', qs: ['pre', 'role', 'mgr', 'team', 'train', 'culture', 'conf'].map(id) },
      { id: uid('chk'), kind: 'logic', a: id('bud'), aValues: [yn[1]], b: id('budh'), mode: 'empty' },
      { id: uid('chk'), kind: 'logic', a: id('eq'), aValues: [yn[0]], b: id('delay'), mode: 'empty' },
    ],
  };
}

// ================================================================= 3. exit interview
function exit(lang: Lang): Spec {
  const l = L(lang);
  const depts = [l('Engineering', 'مهندسی'), l('Sales', 'فروش'), l('Operations', 'عملیات'), l('Support', 'پشتیبانی'), l('Finance & HR', 'مالی و منابع انسانی')];
  const kinds = [l('Resignation', 'استعفا'), l('Contract ended', 'پایان قرارداد'), l('Retirement', 'بازنشستگی')];
  const main = [l('Pay', 'حقوق'), l('Career growth', 'رشد شغلی'), l('Manager', 'مدیر مستقیم'), l('Workload / burnout', 'حجم کار / فرسودگی'), l('Relocation', 'جابه‌جایی محل زندگی'), l('Culture', 'فرهنگ سازمانی'), l('Better offer', 'پیشنهاد بهتر'), l('Personal', 'دلایل شخصی')];
  const pay = { [l('Much lower', 'خیلی کمتر')]: 1, [l('Lower', 'کمتر')]: 2, [l('Similar', 'مشابه')]: 3, [l('Higher', 'بیشتر')]: 4, [l('Much higher', 'خیلی بیشتر')]: 5 };
  const ret = { [l('No', 'خیر')]: 0, [l('Maybe', 'شاید')]: 1, [l('Yes', 'بله')]: 2 };
  const lv = [l('Individual contributor', 'کارشناس'), l('Team lead', 'سرپرست'), l('Manager', 'مدیر')];
  const mainW = (x: Lat) => [x.d === 3 ? 12 : 22, 20, x.m < 0 ? 26 : 12, x.d === 3 || x.d === 0 ? 20 : 8, 7, 12, 22, 7];
  return {
    title: ['Exit interview', 'مصاحبهٔ خروج'], table: ['exit_interviews', 'مصاحبه_خروج'], n: 78, seed: 20261103,
    intro: l(
      'Completed by people who are leaving, ideally in the last week. Answers are shared only as groups, never by name.',
      'توسط افرادی که شرکت را ترک می‌کنند و ترجیحاً در هفتهٔ آخر پر می‌شود. پاسخ‌ها فقط گروهی منتشر می‌شود، نه با نام.',
    ),
    person: (r) => {
      const d = r.pick([0, 1, 2, 3, 4], [30, 22, 16, 24, 8]), k = r.pick([0, 1, 2], [78, 14, 8]);
      return { d, k, m: r.gauss(), lvl: r.pick([0, 1, 2], [70, 22, 8]), ten: Math.max(0.3, Math.round((2.5 + r.gauss() * 2) * 10) / 10), e: r.gauss() * 0.7 - 0.3 };
    },
    defs: [
      idDef(l('Response ID', 'شمارهٔ پاسخ')),
      { key: 'dept', name: l('Department', 'واحد'), col: 'text', q: { type: 'single', options: depts }, gen: (_r, lat) => depts[lat.d] },
      { key: 'lvl', name: l('Role level', 'سطح شغلی'), col: 'text', q: { type: 'single', options: lv }, gen: (_r, lat) => lv[lat.lvl] },
      { key: 'ten', name: l('Years with the company', 'سال‌های همکاری'), col: 'real', q: { type: 'number' }, gen: (_r, lat) => lat.ten },
      { key: 'kind', name: l('Type of departure', 'نوع خروج'), col: 'text', q: { type: 'single', options: kinds }, gen: (_r, lat) => kinds[lat.k] },
      {
        key: 'main', name: l('Main reason for leaving', 'دلیل اصلی ترک'), col: 'text', q: { type: 'single', options: main },
        gen: (r, lat, row) => (row.kind === kinds[2] ? main[7] : row.kind === kinds[1] ? r.pick([main[1], main[4], main[7]]) : r.pick(main, mainW(lat))),
      },
      multi('all', l('All reasons that played a part (up to 3)', 'همهٔ دلایل مؤثر (حداکثر ۳)'), main, mainW),
      likert('mgr', l('My manager supported me', 'مدیرم از من حمایت می‌کرد'), 3.4, (x) => x.m * 0.7 + x.e * 0.4),
      likert('grow', l('I saw a future for myself here', 'برای خودم آینده‌ای اینجا می‌دیدم'), 2.9, (x) => x.e * 0.8 + (x.d === 3 ? -0.2 : 0)),
      likert('pay', l('My pay was fair', 'حقوقم منصفانه بود'), 2.8, (x) => x.e * 0.5 - (x.d === 3 ? 0.3 : 0)),
      likert('bal', l('I could balance work and life', 'می‌توانستم کار و زندگی را متعادل کنم'), 3.0, (x) => x.e * 0.5 - (x.d === 3 || x.d === 0 ? 0.4 : 0)),
      likert('rec', l('My work was recognised', 'کارم دیده می‌شد'), 3.0, (x) => x.e * 0.8 + x.m * 0.3),
      likert('lead', l('I trusted senior leadership', 'به مدیران ارشد اعتماد داشتم'), 3.1, (x) => x.e * 0.9),
      {
        key: 'stress', name: l('Work was stressful in a way that hurt me', 'کار آن‌قدر استرس‌زا بود که به من آسیب می‌زد'), col: 'integer', q: { type: 'likert', min: 1, max: 5, reverse: true },
        gen: (r, _l, row) => (row.bal === null ? null : r.clamp(6 - (row.bal as number) + r.gauss() * 0.7, 1, 5)),
      },
      ordinal('newpay', l('Pay at the new job compared with here', 'حقوق کار جدید در مقایسه با اینجا'), pay, (lat, r, row) => (row.kind === kinds[0] ? r.clamp(2.7 + (lat.d === 3 ? 0.4 : 0) + r.gauss() * 0.9, 1, 5) - 1 : null)),
      ordinal('back', l('Would you consider returning?', 'آیا بازگشت را در نظر می‌گیرید؟'), ret, (lat, r) => r.clamp(1 + lat.e * 0.9 + lat.m * 0.3 + r.gauss() * 0.5, 0, 2)),
      nps('nps', l('Would you recommend us as an employer? (0–10)', 'آیا شرکت را به‌عنوان کارفرما پیشنهاد می‌کنید؟ (۰ تا ۱۰)'), 5.6, (x) => x.e * 2.2 + x.m * 0.6),
      text('cm', l('What should we change?', 'چه چیزی را باید تغییر دهیم؟'),
        [l('Good people; I leave for a personal reason.', 'همکاران خوب بودند؛ به دلیل شخصی می‌روم.'), l('I learned a lot and would come back.', 'چیزهای زیادی یاد گرفتم و برمی‌گردم.')],
        [l('I asked for a promotion twice and got no answer.', 'دو بار درخواست ارتقا دادم و جوابی نگرفتم.'), l('Overtime became normal and nobody noticed.', 'اضافه‌کاری عادی شد و کسی متوجه نشد.'), l('My manager changed priorities every week.', 'مدیرم هر هفته اولویت‌ها را عوض می‌کرد.')],
        [l('Better career conversations would have helped.', 'گفتگوهای شغلی بهتر کمک می‌کرد.')], (x) => x.e + x.m * 0.4, 0.3),
    ],
    checks: (id) => [
      { id: uid('chk'), kind: 'consistency', a: id('bal'), b: id('stress'), tol: 1 },
      { id: uid('chk'), kind: 'straight', qs: ['mgr', 'grow', 'pay', 'bal', 'rec', 'lead'].map(id) },
      { id: uid('chk'), kind: 'logic', a: id('kind'), aValues: [kinds[1], kinds[2]], b: id('newpay'), mode: 'empty' },
      { id: uid('chk'), kind: 'logic', a: id('kind'), aValues: [kinds[0]], b: id('newpay'), mode: 'answered' },
    ],
  };
}

// ================================================================= 4. 360° manager feedback
function feedback360(lang: Lang): Spec {
  const l = L(lang);
  const mgrs = [l('Manager A', 'مدیر الف'), l('Manager B', 'مدیر ب'), l('Manager C', 'مدیر ج'), l('Manager D', 'مدیر د')];
  const mEff = [0.5, 0.0, -0.45, 0.2];
  const rel = [l('Self', 'خود'), l('Manager', 'مدیر مافوق'), l('Peer', 'همکار هم‌سطح'), l('Direct report', 'زیردست')];
  const relW = [0.5, 1.5, 1, 1.2]; // a boss and the people who work for you know different things; self-ratings count less
  const comp = [l('Communicates clearly', 'روشن و شفاف ارتباط می‌گیرد'), l('Gives useful feedback', 'بازخورد مفید می‌دهد'), l('Delegates well', 'خوب تفویض اختیار می‌کند'), l('Makes good decisions', 'تصمیم‌های خوب می‌گیرد'), l('Develops people', 'افراد را رشد می‌دهد'), l('Acts with integrity', 'درستکار و قابل‌اعتماد است'), l('Collaborates across teams', 'با تیم‌های دیگر همکاری می‌کند'), l('Stays calm under pressure', 'زیر فشار آرام می‌ماند'), l('Thinks strategically', 'استراتژیک فکر می‌کند'), l('Recognises good work', 'کار خوب را قدردانی می‌کند')];
  const strengths = [l('Vision', 'چشم‌انداز'), l('Listening', 'گوش‌دادن'), l('Decisiveness', 'قاطعیت'), l('Coaching', 'مربی‌گری'), l('Reliability', 'قابل‌اعتماد بودن'), l('Technical depth', 'تخصص فنی')];
  const dev = [l('Delegation', 'تفویض اختیار'), l('Feedback', 'بازخورد'), l('Prioritising', 'اولویت‌بندی'), l('Listening', 'گوش‌دادن'), l('Visibility', 'دیده‌شدن'), l('Managing conflict', 'مدیریت تعارض')];
  const again = { [l('No', 'خیر')]: 0, [l('Only if needed', 'فقط در صورت نیاز')]: 1, [l('Yes', 'بله')]: 2, [l('Definitely', 'قطعاً')]: 3 };
  const A = l('Agree', 'موافقم');
  const cdefs: Def[] = comp.map((c, i) => likert(`c${i}`, c, 3.6 - (i === 4 || i === 9 ? 0.1 : 0), (x) => x.e * 0.9 + x.mg + (i === 2 && x.rel === 3 ? -0.3 : 0), { miss: 0.03 }));
  return {
    title: ['360° manager feedback', 'بازخورد ۳۶۰ درجه به مدیران'], table: ['feedback_360', 'بازخورد_۳۶۰'], n: 150, seed: 20261104,
    intro: l(
      'Feedback on four managers from four kinds of raters. Rater groups count differently (self-ratings least); the weight is in the table. Results are shown only when a rater group has three or more answers.',
      'بازخورد دربارهٔ چهار مدیر از چهار نوع ارزیاب. گروه‌های ارزیاب وزن متفاوتی دارند (خودارزیابی کمترین)؛ وزن در جدول هست. نتیجه فقط وقتی نمایش داده می‌شود که از هر گروه سه پاسخ یا بیشتر باشد.',
    ),
    person: (r) => {
      const mg = r.pick([0, 1, 2, 3], [28, 28, 22, 22]);
      const rel = r.pick([0, 1, 2, 3], [12, 12, 40, 36]);
      return { mg: mEff[mg], mi: mg, rel, e: r.gauss() * 0.5 + (rel === 0 ? 0.5 : 0) };
    },
    defs: [
      idDef(l('Rater ID', 'شمارهٔ ارزیاب')),
      { key: 'mgr', name: l('Manager being rated', 'مدیر مورد ارزیابی'), col: 'text', q: { type: 'single', options: mgrs }, gen: (_r, lat) => mgrs[lat.mi] },
      { key: 'rel', name: l('Your relationship', 'نسبت شما با مدیر'), col: 'text', q: { type: 'single', options: rel }, gen: (_r, lat) => rel[lat.rel] },
      { key: 'w', name: l('Rater weight', 'وزن ارزیاب'), col: 'real', q: { type: 'skip', label: l('Rater weight', 'وزن ارزیاب') }, gen: (_r, lat) => relW[lat.rel] },
      ...cdefs,
      {
        key: 'credit', name: l('Takes credit for other people’s work', 'کار دیگران را به نام خود می‌زند'), col: 'integer', q: { type: 'likert', min: 1, max: 5, reverse: true },
        gen: (r, _l, row) => (row.c9 === null ? null : r.clamp(6 - (row.c9 as number) + r.gauss() * 0.7, 1, 5)),
      },
      trap('trap', l('To show you read this, choose “Agree”', 'برای نشان‌دادن دقت، گزینهٔ «موافقم» را بزنید'), A, [l('Neutral', 'خنثی'), l('Disagree', 'مخالفم')], 0.05),
      likert('overall', l('Overall, how effective is this manager? (1–7)', 'در مجموع این مدیر چقدر اثربخش است؟ (۱ تا ۷)'), 4.9, (x) => x.e * 1.2 + x.mg * 1.4, { min: 1, max: 7, anchors: [l('Not effective', 'بی‌اثر'), l('Very effective', 'بسیار اثربخش')] }),
      ordinal('again', l('Would you want to work for this person again?', 'آیا دوباره زیر نظر او کار می‌کنید؟'), again, (lat, r) => (lat.rel === 0 || lat.rel === 1 ? null : r.clamp(1.5 + lat.e * 0.8 + lat.mg * 1.2 + r.gauss() * 0.6, 0, 3))),
      multi('str', l('Top strengths (up to 3)', 'نقاط قوت اصلی (حداکثر ۳)'), strengths, (x) => [x.mg > 0.3 ? 24 : 10, 12, x.mg < -0.2 ? 6 : 16, 14, 18, 20]),
      multi('dev', l('Where could this manager grow? (up to 3)', 'در چه زمینه‌ای می‌تواند رشد کند؟ (حداکثر ۳)'), dev, (x) => [x.mg < 0 ? 24 : 10, 18, 16, x.mg < 0 ? 20 : 8, 12, x.mg < 0 ? 18 : 8]),
      text('cm', l('One thing to start, stop or continue', 'یک چیز برای شروع، توقف یا ادامه'),
        [l('Keep giving us clear priorities and credit.', 'همین‌طور اولویت‌ها را روشن بگویید و قدردانی کنید.'), l('Continue the weekly one-to-ones; they help.', 'جلسات یک‌به‌یک هفتگی را ادامه دهید؛ کمک می‌کند.')],
        [l('Stop changing direction without telling the team.', 'بدون خبر به تیم جهت را عوض نکنید.'), l('Start delegating; everything waits for you.', 'تفویض اختیار را شروع کنید؛ همه‌چیز منتظر شماست.'), l('Stop presenting our work as your own.', 'کار ما را به نام خودتان ارائه نکنید.')],
        [l('Share the context behind decisions more often.', 'زمینهٔ تصمیم‌ها را بیشتر توضیح دهید.')], (x) => x.e + x.mg, 0.4),
    ],
    checks: (id) => [
      { id: uid('chk'), kind: 'attention', q: id('trap'), expected: A },
      { id: uid('chk'), kind: 'consistency', a: id('c9'), b: id('credit'), tol: 1 },
      { id: uid('chk'), kind: 'straight', qs: comp.map((_c, i) => id(`c${i}`)) },
      { id: uid('chk'), kind: 'logic', a: id('rel'), aValues: [rel[0], rel[1]], b: id('again'), mode: 'empty' },
    ],
    weights: { col: l('Rater weight', 'وزن ارزیاب') },
  };
}

// ================================================================= 5. training evaluation
function training(lang: Lang): Spec {
  const l = L(lang);
  const courses = [l('Leadership basics', 'مبانی رهبری'), l('Excel for analysis', 'اکسل برای تحلیل'), l('Workplace safety', 'ایمنی محیط کار'), l('Clear communication', 'ارتباط مؤثر')];
  const formats = [l('In person', 'حضوری'), l('Online live', 'آنلاین زنده'), l('Self-paced', 'خودآموز')];
  const pace = [l('Too slow', 'خیلی کند'), l('About right', 'مناسب'), l('Too fast', 'خیلی سریع')];
  const intend = { [l('Not at all', 'اصلاً')]: 1, [l('A little', 'کمی')]: 2, [l('Mostly', 'تا حدی')]: 3, [l('Fully', 'کاملاً')]: 4 };
  const yn = [l('Yes', 'بله'), l('No', 'خیر'), l('Not yet', 'هنوز نه')];
  const q1 = { [l('A. The goal of the session', 'الف. هدف جلسه')]: 0, [l('B. A mandatory check', 'ب. یک بررسی اجباری')]: 0, [l('C. The agreed next step', 'ج. گام بعدی توافق‌شده')]: 1, [l('D. None of these', 'د. هیچ‌کدام')]: 0 };
  const q2 = { [l('A. Within a week', 'الف. ظرف یک هفته')]: 0, [l('B. Within a day', 'ب. ظرف یک روز')]: 1, [l('C. Within a month', 'ج. ظرف یک ماه')]: 0 };
  const q3 = { [l('A. True', 'الف. درست')]: 0, [l('B. False', 'ب. نادرست')]: 1 };
  const A = l('Agree', 'موافقم');
  const keys = (o: Record<string, number>) => Object.keys(o);
  const quiz = (key: string, name: string, o: Record<string, number>, p: number): Def => ({
    key, name, col: 'text', q: { type: 'ordinal', scores: o, options: keys(o), weight: 1 },
    gen: (r, lat) => { const right = keys(o).find((k) => o[k] === 1)!; const wrong = keys(o).filter((k) => o[k] === 0); return r.rnd() < p + lat.e * 0.15 ? right : r.pick(wrong); },
  });
  return {
    title: ['Training evaluation', 'ارزیابی دوره‌های آموزشی'], table: ['training_evaluation', 'ارزیابی_آموزش'], n: 132, seed: 20261105,
    intro: l(
      'Reaction, learning and behaviour in one form: how people felt about the course, a short quiz, and whether they used it a month later. The follow-up questions are empty for courses that are less than 30 days old.',
      'واکنش، یادگیری و رفتار در یک فرم: نظر شرکت‌کنندگان دربارهٔ دوره، یک آزمون کوتاه و اینکه یک ماه بعد از آن استفاده کرده‌اند یا نه. برای دوره‌های کمتر از ۳۰ روز، پرسش‌های پیگیری خالی است.',
    ),
    person: (r) => ({ c: r.pick([0, 1, 2, 3], [26, 30, 22, 22]), f: r.pick([0, 1, 2], [40, 38, 22]), old: r.rnd() < 0.62 ? 1 : 0, e: r.gauss() * 0.7 }),
    defs: [
      idDef(l('Response ID', 'شمارهٔ پاسخ')),
      { key: 'course', name: l('Course', 'دوره'), col: 'text', q: { type: 'single', options: courses }, gen: (_r, lat) => courses[lat.c] },
      { key: 'fmt', name: l('Format', 'قالب برگزاری'), col: 'text', q: { type: 'single', options: formats }, gen: (_r, lat) => formats[lat.f] },
      likert('trainer', l('The trainer explained things clearly', 'مدرس مطالب را روشن توضیح داد'), 4.0, (x) => x.e * 0.5 + (x.f === 2 ? -0.3 : 0.1)),
      likert('rel', l('The content is relevant to my job', 'محتوا به کار من مربوط است'), 3.6, (x) => x.e * 0.8 + (x.c === 2 ? -0.3 : 0)),
      likert('ex', l('The exercises helped me practise', 'تمرین‌ها به تمرین‌کردن کمک کرد'), 3.5, (x) => x.e * 0.8 + (x.f === 0 ? 0.3 : -0.2)),
      {
        key: 'waste', name: l('The course felt like a waste of my time', 'دوره اتلاف وقت بود'), col: 'integer', q: { type: 'likert', min: 1, max: 5, reverse: true },
        gen: (r, _l, row) => (row.rel === null ? null : r.clamp(6 - (row.rel as number) + r.gauss() * 0.7, 1, 5)),
      },
      { key: 'pace', name: l('The pace was', 'سرعت دوره'), col: 'text', q: { type: 'single', options: pace }, gen: (r, lat) => r.pick(pace, [lat.f === 2 ? 28 : 14, 58 + lat.e * 8, lat.c === 1 ? 32 : 14]) },
      likert('before', l('Confidence before the course', 'اعتمادبه‌نفس پیش از دوره'), 2.6, (x) => x.e * 0.3),
      likert('after', l('Confidence after the course', 'اعتمادبه‌نفس پس از دوره'), 3.8, (x) => x.e * 0.7),
      quiz('qz1', l('Quiz 1: what does “done” mean here?', 'آزمون ۱: «انجام‌شده» اینجا یعنی چه؟'), q1, 0.62),
      quiz('qz2', l('Quiz 2: when should a safety issue be reported?', 'آزمون ۲: مشکل ایمنی کِی باید گزارش شود؟'), q2, 0.7),
      quiz('qz3', l('Quiz 3: feedback should be specific', 'آزمون ۳: بازخورد باید مشخص باشد'), q3, 0.75),
      ordinal('apply', l('How much do you intend to use it?', 'چقدر قصد دارید از آن استفاده کنید؟'), intend, (lat, r) => r.clamp(2.2 + lat.e * 0.9 + r.gauss() * 0.6, 1, 4) - 1),
      likert('mgr', l('My manager supports using what I learned', 'مدیرم از به‌کارگرفتن آموخته‌ها حمایت می‌کند'), 3.3, (x) => x.e * 0.4),
      { key: 'used', name: l('After 30 days: did you use it at work?', 'پس از ۳۰ روز: در کار از آن استفاده کردید؟'), col: 'text', q: { type: 'single', options: yn }, gen: (r, lat, row) => (lat.old ? r.pick(yn, [40 + lat.e * 20 + ((row.mgr as number) ?? 3) * 4, 18, 22]) : null) },
      { key: 'hours', name: l('If yes: hours saved per week', 'اگر بله: ساعت صرفه‌جویی در هفته'), col: 'real', q: { type: 'number' }, gen: (r, _l, row) => (row.used === yn[0] ? Math.round((0.5 + r.rnd() * r.rnd() * 6) * 2) / 2 : null) },
      trap('trap', l('To show you read this, choose “Agree”', 'برای نشان‌دادن دقت، گزینهٔ «موافقم» را بزنید'), A, [l('Neutral', 'خنثی'), l('Disagree', 'مخالفم')]),
      nps('nps', l('Would you recommend this course to a colleague? (0–10)', 'آیا این دوره را به همکارتان پیشنهاد می‌کنید؟ (۰ تا ۱۰)'), 6.8, (x) => x.e * 2.0),
      text('cm', l('What would make the course better?', 'چه چیزی دوره را بهتر می‌کند؟'),
        [l('Real examples from our own work were excellent.', 'مثال‌های واقعی از کار خودمان عالی بود.'), l('The exercises made it stick.', 'تمرین‌ها باعث ماندگاری شد.')],
        [l('Too much theory, not enough practice.', 'نظریه زیاد بود و تمرین کم.'), l('The recording was hard to follow.', 'پیگیری فیلم سخت بود.'), l('Not relevant to my role.', 'به نقش من مربوط نبود.')],
        [l('Good, but a follow-up session would help.', 'خوب بود ولی یک جلسهٔ پیگیری کمک می‌کرد.')], (x) => x.e, 0.4),
    ],
    checks: (id) => [
      { id: uid('chk'), kind: 'attention', q: id('trap'), expected: A },
      { id: uid('chk'), kind: 'consistency', a: id('rel'), b: id('waste'), tol: 1 },
      { id: uid('chk'), kind: 'straight', qs: ['trainer', 'rel', 'ex', 'mgr'].map(id) },
      { id: uid('chk'), kind: 'logic', a: id('used'), aValues: [yn[1], yn[2]], b: id('hours'), mode: 'empty' },
    ],
  };
}

// ---------------------------------------------------------------- loaders
function load(make: (lang: Lang) => Spec): void {
  const lang = getState().lang as Lang;
  const spec = make(lang);
  const { table, questions, ids } = build(spec, lang);
  const [name] = addTables([table]);
  newSurvey({
    name: (lang === 'fa' ? 'نظرسنجی: ' : 'Survey: ') + spec.title[lang === 'fa' ? 1 : 0], table: name, questions, excludeFailed: false,
    checks: spec.checks((k) => ids[k]), intro: spec.intro, idCol: table.columns[0].name, weights: spec.weights,
  });
  clearHistories();
  setState({ view: 'surveys' });
}

export const loadEngagementSample = (): void => load(engagement);
export const loadOnboardingSample = (): void => load(onboarding);
export const loadExitSample = (): void => load(exit);
export const loadFeedback360Sample = (): void => load(feedback360);
export const loadTrainingSample = (): void => load(training);
export const HR_SURVEYS = { engagement, onboarding, exit, feedback360, training };
export function buildHrSurvey(kind: keyof typeof HR_SURVEYS, lang: Lang) {
  const spec = HR_SURVEYS[kind](lang);
  const b = build(spec, lang);
  return { ...b, checks: spec.checks((k) => b.ids[k]), weights: spec.weights, intro: spec.intro };
}
