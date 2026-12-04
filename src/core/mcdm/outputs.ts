// Turning a solved decision into other things: data tables, an Excel workbook with live formulas, a report (HTML) and SVG charts.
import { colName } from '../a1';
import { fmtKey, newSheet, type Sheet } from '../sheet';
import { chartImgHtml } from '../anChart';
import type { Cell, Table } from '../types';
import { infoOf, METHOD_INFO, WEIGHT_INFO } from './catalog';
import type { DecisionDef, DecisionResult } from './decision';
import { rankScores } from './types';

export type Lang = 'en' | 'fa';
const L = (lang: Lang, en: string, fa: string): string => (lang === 'fa' ? fa : en);
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const r4 = (v: number) => (Number.isFinite(v) ? String(+v.toFixed(4)) : '–');

// ---------------------------------------------------------------- data tables
/** The decision as data tables: matrix, weights and the ranking (so they can be queried, charted, pivoted …). */
export function decisionTables(d: DecisionDef, res: DecisionResult, lang: Lang): Table[] {
  const real = (name: string) => ({ name, type: 'real' as const });
  const txt = (name: string) => ({ name, type: 'text' as const });
  const out: Table[] = [];
  out.push({ name: `${d.name || L(lang, 'Decision', 'تصمیم')} – ${L(lang, 'matrix', 'ماتریس')}`, columns: [txt(L(lang, 'Alternative', 'گزینه')), ...d.crit.map((c) => real(c.name))], rows: d.alts.map((a, i) => [a, ...d.crit.map((_, j) => d.X[i]?.[j] ?? null)] as Cell[]) });
  if (res.ok && res.weights) {
    out.push({ name: `${d.name || L(lang, 'Decision', 'تصمیم')} – ${L(lang, 'weights', 'وزن‌ها')}`, columns: [txt(L(lang, 'Criterion', 'معیار')), txt(L(lang, 'Type', 'نوع')), real(L(lang, 'Weight', 'وزن'))], rows: d.crit.map((c, j) => [c.name, c.dir, res.weights!.w[j]] as Cell[]) });
    const ids = Object.keys(res.results) as (keyof typeof res.results)[];
    out.push({
      name: `${d.name || L(lang, 'Decision', 'تصمیم')} – ${L(lang, 'ranking', 'رتبه‌بندی')}`,
      columns: [txt(L(lang, 'Alternative', 'گزینه')), ...ids.flatMap((id) => [real(`${id} ${L(lang, 'score', 'امتیاز')}`), { name: `${id} ${L(lang, 'rank', 'رتبه')}`, type: 'integer' as const }]), real(L(lang, 'Consensus (mean rank)', 'اجماع (میانگین رتبه)')), { name: L(lang, 'Consensus rank', 'رتبهٔ اجماع'), type: 'integer' as const }],
      rows: d.alts.map((a, i) => [a, ...ids.flatMap((id) => [res.results[id]!.score[i], res.results[id]!.rank[i]]), res.agreement!.borda[i], res.agreement!.consensusRank[i]] as Cell[]),
    });
  }
  return out;
}

// ---------------------------------------------------------------- Excel with live formulas
const ref = (r: number, c: number, absR = false, absC = false) => `${absC ? '$' : ''}${colName(c)}${absR ? '$' : ''}${r + 1}`;

/**
 * Sheets for an .xlsx: the matrix with weights and types, and SAW, TOPSIS and VIKOR written as ordinary Excel formulas
 * (so the person can change a number and watch the ranking move). PROMETHEE and ELECTRE are included as values.
 */
export function decisionSheets(d: DecisionDef, res: DecisionResult, lang: Lang, newId: (p: string) => string = (p) => p + Math.random().toString(36).slice(2, 7)): Sheet[] {
  const rtl = lang === 'fa';
  const m = d.alts.length, n = d.crit.length;
  const sheets: Sheet[] = [];
  const mk = (name: string) => { const s = newSheet(newId('sh'), name, rtl); s.data = []; return s; };
  const put = (s: Sheet, r: number, c: number, v: string, bold = false, dec?: number) => {
    while (s.data.length <= r) s.data.push([]);
    while (s.data[r].length <= c) s.data[r].push('');
    s.data[r][c] = v;
    if (bold || dec !== undefined) s.fmt[fmtKey(r, c)] = { ...(bold ? { b: true } : {}), ...(dec !== undefined ? { nf: 'number' as const, dec } : {}) };
  };

  // --- Matrix: row 0 header, row 1 type, row 2 weight, rows 3.. data
  const M = mk('Matrix');
  put(M, 0, 0, L(lang, 'Alternative', 'گزینه'), true);
  const liveEntropy = d.weighting.method === 'entropy' && res.weights?.method === 'entropy';
  // Entropy sheet layout (see below): weights sit in row m + 5 (0-based), column 1 + j
  d.crit.forEach((c, j) => { put(M, 0, 1 + j, c.name, true); put(M, 1, 1 + j, c.dir); put(M, 2, 1 + j, liveEntropy ? `=Entropy!${ref(m + 5, 1 + j)}` : String(res.weights?.w[j] ?? 1 / n), false, 4); });
  put(M, 1, 0, L(lang, 'Type (benefit / cost)', 'نوع (benefit = سود / cost = هزینه)'), true);
  put(M, 2, 0, L(lang, 'Weight', 'وزن'), true);
  d.alts.forEach((a, i) => { put(M, 3 + i, 0, a); d.crit.forEach((_, j) => put(M, 3 + i, 1 + j, d.X[i]?.[j] === null || d.X[i]?.[j] === undefined ? '' : String(d.X[i][j]))); });
  const first = 3, last = 3 + m - 1;
  const colRange = (s: string, j: number) => `${s}!${ref(first, 1 + j, true, true)}:${ref(last, 1 + j, true, true)}`;
  const mcol = (j: number) => colRange('Matrix', j);
  const typeOf = (j: number) => `Matrix!${ref(1, 1 + j, true, true)}`;
  const wOf = (j: number) => `Matrix!${ref(2, 1 + j, true, true)}`;
  const wRow = `Matrix!${ref(2, 1, true, true)}:${ref(2, n, true, true)}`;
  const note = (s: Sheet, r: number, text: string) => put(s, r, 0, text);
  sheets.push(M);

  // --- SAW
  const S = mk('SAW');
  note(S, 0, L(lang, 'SAW: normalised value = value ÷ best (benefit) or best ÷ value (cost); score = Σ weight × normalised value', 'SAW: مقدار نرمال = مقدار ÷ بهترین (سود) یا بهترین ÷ مقدار (هزینه)؛ امتیاز = Σ وزن × مقدار نرمال'));
  put(S, 1, 0, L(lang, 'Alternative', 'گزینه'), true);
  d.crit.forEach((c, j) => put(S, 1, 1 + j, c.name, true));
  put(S, 1, 1 + n, L(lang, 'Score', 'امتیاز'), true); put(S, 1, 2 + n, L(lang, 'Rank', 'رتبه'), true);
  d.alts.forEach((_, i) => {
    put(S, 2 + i, 0, `=Matrix!${ref(3 + i, 0)}`);
    d.crit.forEach((__, j) => { const x = `Matrix!${ref(3 + i, 1 + j)}`; put(S, 2 + i, 1 + j, `=IF(${typeOf(j)}="cost",MIN(${mcol(j)})/${x},${x}/MAX(${mcol(j)}))`, false, 4); });
    put(S, 2 + i, 1 + n, `=SUMPRODUCT(${ref(2 + i, 1)}:${ref(2 + i, n)},${wRow})`, false, 4);
    put(S, 2 + i, 2 + n, `=RANK(${ref(2 + i, 1 + n)},${ref(2, 1 + n, true, true)}:${ref(1 + m, 1 + n, true, true)})`);
  });
  if (d.X.some((r) => r.some((v) => v !== null && v <= 0))) put(S, 3 + m, 0, L(lang, 'Note: the library switches to min–max normalisation when a column has values ≤ 0; these formulas assume positive values.', 'توجه: اگر ستونی مقدار ≤ ۰ داشته باشد کتابخانه نرمال‌سازی min–max را به‌کار می‌برد؛ این فرمول‌ها مقادیر مثبت را فرض می‌کنند.'));
  sheets.push(S);

  // --- TOPSIS
  const T = mk('TOPSIS');
  note(T, 0, L(lang, 'TOPSIS: vector-normalise, weight, compare with the ideal and anti-ideal point; closeness = d⁻ ÷ (d⁺ + d⁻)', 'TOPSIS: نرمال‌سازی برداری، وزن‌دهی، مقایسه با نقطهٔ ایده‌آل و ضد‌ایده‌آل؛ نزدیکی = d⁻ ÷ (d⁺ + d⁻)'));
  put(T, 1, 0, L(lang, 'Weighted normalised matrix', 'ماتریس نرمال وزنی'), true);
  d.crit.forEach((c, j) => put(T, 1, 1 + j, c.name, true));
  put(T, 1, 1 + n, 'd⁺', true); put(T, 1, 2 + n, 'd⁻', true); put(T, 1, 3 + n, L(lang, 'Closeness', 'نزدیکی'), true); put(T, 1, 4 + n, L(lang, 'Rank', 'رتبه'), true);
  const idealRow = 2 + m, antiRow = 3 + m;
  d.alts.forEach((_, i) => {
    put(T, 2 + i, 0, `=Matrix!${ref(3 + i, 0)}`);
    d.crit.forEach((__, j) => put(T, 2 + i, 1 + j, `=Matrix!${ref(3 + i, 1 + j)}/SQRT(SUMSQ(${mcol(j)}))*${wOf(j)}`, false, 5));
    const vr = `${ref(2 + i, 1)}:${ref(2 + i, n)}`;
    put(T, 2 + i, 1 + n, `=SQRT(SUMPRODUCT((${vr}-${ref(idealRow, 1, true, true)}:${ref(idealRow, n, true, true)})^2))`, false, 5);
    put(T, 2 + i, 2 + n, `=SQRT(SUMPRODUCT((${vr}-${ref(antiRow, 1, true, true)}:${ref(antiRow, n, true, true)})^2))`, false, 5);
    put(T, 2 + i, 3 + n, `=IF(${ref(2 + i, 1 + n)}+${ref(2 + i, 2 + n)}=0,0,${ref(2 + i, 2 + n)}/(${ref(2 + i, 1 + n)}+${ref(2 + i, 2 + n)}))`, false, 4);
    put(T, 2 + i, 4 + n, `=RANK(${ref(2 + i, 3 + n)},${ref(2, 3 + n, true, true)}:${ref(1 + m, 3 + n, true, true)})`);
  });
  put(T, idealRow, 0, L(lang, 'Ideal point', 'نقطهٔ ایده‌آل'), true); put(T, antiRow, 0, L(lang, 'Anti-ideal point', 'نقطهٔ ضد‌ایده‌آل'), true);
  d.crit.forEach((_, j) => {
    const rng = `${ref(2, 1 + j, true, true)}:${ref(1 + m, 1 + j, true, true)}`;
    put(T, idealRow, 1 + j, `=IF(${typeOf(j)}="cost",MIN(${rng}),MAX(${rng}))`, false, 5);
    put(T, antiRow, 1 + j, `=IF(${typeOf(j)}="cost",MAX(${rng}),MIN(${rng}))`, false, 5);
  });
  sheets.push(T);

  // --- VIKOR
  const V = mk('VIKOR');
  note(V, 0, L(lang, 'VIKOR: S = Σ weighted regret, R = largest weighted regret, Q = v·(S−S*)/(S⁻−S*) + (1−v)·(R−R*)/(R⁻−R*); lower Q is better', 'VIKOR: S = مجموع پشیمانی وزنی، R = بزرگ‌ترین پشیمانی وزنی، Q = v·(S−S*)/(S⁻−S*) + (1−v)·(R−R*)/(R⁻−R*)؛ Q کمتر بهتر است'));
  put(V, 1, 0, 'v', true); put(V, 1, 1, String(d.params.v));
  const vCell = ref(1, 1, true, true);
  put(V, 2, 0, L(lang, 'Weighted regret', 'پشیمانی وزنی'), true);
  d.crit.forEach((c, j) => put(V, 2, 1 + j, c.name, true));
  put(V, 2, 1 + n, 'S', true); put(V, 2, 2 + n, 'R', true); put(V, 2, 3 + n, 'Q', true); put(V, 2, 4 + n, L(lang, 'Rank', 'رتبه'), true);
  const v0 = 3, vEnd = 2 + m;
  d.alts.forEach((_, i) => {
    const r = v0 + i;
    put(V, r, 0, `=Matrix!${ref(3 + i, 0)}`);
    d.crit.forEach((__, j) => {
      const x = `Matrix!${ref(3 + i, 1 + j)}`, hi = `MAX(${mcol(j)})`, lo = `MIN(${mcol(j)})`;
      put(V, r, 1 + j, `=IF(${hi}=${lo},0,${wOf(j)}*IF(${typeOf(j)}="cost",${x}-${lo},${hi}-${x})/(${hi}-${lo}))`, false, 5);
    });
    put(V, r, 1 + n, `=SUM(${ref(r, 1)}:${ref(r, n)})`, false, 5);
    put(V, r, 2 + n, `=MAX(${ref(r, 1)}:${ref(r, n)})`, false, 5);
    const sR = `${ref(v0, 1 + n, true, true)}:${ref(vEnd, 1 + n, true, true)}`, rR = `${ref(v0, 2 + n, true, true)}:${ref(vEnd, 2 + n, true, true)}`;
    put(V, r, 3 + n, `=${vCell}*IF(MAX(${sR})=MIN(${sR}),0,(${ref(r, 1 + n)}-MIN(${sR}))/(MAX(${sR})-MIN(${sR})))+(1-${vCell})*IF(MAX(${rR})=MIN(${rR}),0,(${ref(r, 2 + n)}-MIN(${rR}))/(MAX(${rR})-MIN(${rR})))`, false, 4);
    put(V, r, 4 + n, `=RANK(${ref(r, 3 + n)},${ref(v0, 3 + n, true, true)}:${ref(vEnd, 3 + n, true, true)},1)`);
  });
  sheets.push(V);

  const hasNonPositive = d.X.some((r) => r.some((v) => v !== null && v <= 0));
  const posNote = L(lang, 'Note: the library switches to min–max normalisation when a column has values ≤ 0; these formulas assume positive values.', 'توجه: اگر ستونی مقدار ≤ ۰ داشته باشد کتابخانه نرمال‌سازی min–max را به‌کار می‌برد؛ این فرمول‌ها مقادیر مثبت را فرض می‌کنند.');

  // --- WASPAS (live): weighted sum + weighted product, mixed by λ
  if (d.methods.includes('waspas')) {
    const WS = mk('WASPAS');
    note(WS, 0, L(lang, 'WASPAS: Q = λ · Σ w·r + (1−λ) · Π r^w, with r = normalised value (value ÷ best, or best ÷ value for cost)', 'WASPAS: Q = λ · Σ w·r + (1−λ) · Π r^w، با r = مقدار نرمال (مقدار ÷ بهترین، یا بهترین ÷ مقدار برای هزینه)'));
    put(WS, 1, 0, 'λ', true); put(WS, 1, 1, String(d.params.lambda));
    const lam = ref(1, 1, true, true);
    put(WS, 2, 0, L(lang, 'Alternative', 'گزینه'), true);
    d.crit.forEach((c, j) => { put(WS, 2, 1 + j, c.name, true); put(WS, 2, 1 + n + j, `${c.name} ^w`, true); });
    put(WS, 2, 1 + 2 * n, 'WSM', true); put(WS, 2, 2 + 2 * n, 'WPM', true); put(WS, 2, 3 + 2 * n, 'Q', true); put(WS, 2, 4 + 2 * n, L(lang, 'Rank', 'رتبه'), true);
    d.alts.forEach((_, i) => {
      const r = 3 + i;
      put(WS, r, 0, `=Matrix!${ref(3 + i, 0)}`);
      d.crit.forEach((__, j) => {
        const x = `Matrix!${ref(3 + i, 1 + j)}`;
        put(WS, r, 1 + j, `=IF(${typeOf(j)}="cost",MIN(${mcol(j)})/${x},${x}/MAX(${mcol(j)}))`, false, 4);
        put(WS, r, 1 + n + j, `=${ref(r, 1 + j)}^${wOf(j)}`, false, 5);
      });
      put(WS, r, 1 + 2 * n, `=SUMPRODUCT(${ref(r, 1)}:${ref(r, n)},${wRow})`, false, 5);
      put(WS, r, 2 + 2 * n, `=PRODUCT(${ref(r, 1 + n)}:${ref(r, 2 * n)})`, false, 5);
      put(WS, r, 3 + 2 * n, `=${lam}*${ref(r, 1 + 2 * n)}+(1-${lam})*${ref(r, 2 + 2 * n)}`, false, 4);
      put(WS, r, 4 + 2 * n, `=RANK(${ref(r, 3 + 2 * n)},${ref(3, 3 + 2 * n, true, true)}:${ref(2 + m, 3 + 2 * n, true, true)})`);
    });
    if (hasNonPositive) put(WS, 3 + m + 1, 0, posNote);
    sheets.push(WS);
  }

  // --- PROMETHEE II (live; default V-shape preference with p = range of the criterion)
  const customPrefs = !!d.params.prefs && d.params.prefs.length > 0;
  if (d.methods.includes('promethee') && !customPrefs) {
    const PS = mk('PROMETHEE');
    note(PS, 0, L(lang, 'PROMETHEE II (V-shape preference, p = range of each criterion): Φ = Σ w · (Σ P(i over k) − Σ P(k over i)) ÷ (m−1)', 'PROMETHEE II (تابع ترجیح V-شکل، p = دامنهٔ هر معیار): Φ = Σ w · (Σ P(i بر k) − Σ P(k بر i)) ÷ (m−1)'));
    put(PS, 1, 0, L(lang, 'p (preference threshold)', 'p (آستانهٔ ترجیح)'), true);
    d.crit.forEach((c, j) => { put(PS, 1, 1 + j, `=MAX(MAX(${mcol(j)})-MIN(${mcol(j)}),0.000000001)`, false, 5); put(PS, 2, 1 + j, `=IF(${typeOf(j)}="cost",-1,1)`); put(PS, 3, 1 + j, c.name, true); put(PS, 3, 1 + n + j, `${c.name} −`, true); });
    put(PS, 2, 0, L(lang, 'sign (+1 benefit, −1 cost)', 'علامت (+۱ سود، −۱ هزینه)'), true);
    put(PS, 3, 0, L(lang, 'Alternative (Σ P(i over k) | Σ P(k over i))', 'گزینه (Σ P(i بر k) | Σ P(k بر i))'), true);
    put(PS, 3, 1 + 2 * n, 'Φ', true); put(PS, 3, 2 + 2 * n, L(lang, 'Rank', 'رتبه'), true);
    const pOf = (j: number) => ref(1, 1 + j, true, true), sgn = (j: number) => ref(2, 1 + j, true, true);
    const pref = (dexp: string, j: number) => `SUMPRODUCT((${dexp}>0)*((${dexp}<${pOf(j)})*(${dexp})/${pOf(j)}+(${dexp}>=${pOf(j)})))`;
    d.alts.forEach((_, i) => {
      const r = 4 + i;
      put(PS, r, 0, `=Matrix!${ref(3 + i, 0)}`);
      d.crit.forEach((__, j) => {
        const x = `Matrix!${ref(3 + i, 1 + j)}`;
        put(PS, r, 1 + j, `=${pref(`${sgn(j)}*(${x}-${mcol(j)})`, j)}`, false, 5);
        put(PS, r, 1 + n + j, `=${pref(`${sgn(j)}*(${mcol(j)}-${x})`, j)}`, false, 5);
      });
      put(PS, r, 1 + 2 * n, `=(SUMPRODUCT(${ref(r, 1)}:${ref(r, n)},${wRow})-SUMPRODUCT(${ref(r, 1 + n)}:${ref(r, 2 * n)},${wRow}))/${m - 1}`, false, 5);
      put(PS, r, 2 + 2 * n, `=RANK(${ref(r, 1 + 2 * n)},${ref(4, 1 + 2 * n, true, true)}:${ref(3 + m, 1 + 2 * n, true, true)})`);
    });
    sheets.push(PS);
  }

  // --- ELECTRE I (live): weighted normalised signed matrix, concordance, discordance, outranking, net count
  if (d.methods.includes('electre')) {
    const ES = mk('ELECTRE');
    note(ES, 0, L(lang, 'ELECTRE I: C = Σ weights of criteria where i is at least as good as k; D = worst weighted regret ÷ largest weighted gap; i outranks k when C ≥ c̄ and D ≤ d̄; score = outranks − outranked-by', 'ELECTRE I: C = مجموع وزن معیارهایی که i حداقل به خوبی k است؛ D = بدترین پشیمانی وزنی ÷ بزرگ‌ترین فاصلهٔ وزنی؛ i بر k برتری دارد وقتی C ≥ c̄ و D ≤ d̄؛ امتیاز = برتری‌ها − مغلوب‌شدن‌ها'));
    put(ES, 1, 0, L(lang, 'sign (+1 benefit, −1 cost)', 'علامت (+۱ سود، −۱ هزینه)'), true);
    d.crit.forEach((c, j) => { put(ES, 1, 1 + j, `=IF(${typeOf(j)}="cost",-1,1)`); put(ES, 2, 1 + j, c.name, true); });
    put(ES, 2, 0, L(lang, 'Signed weighted normalised matrix', 'ماتریس نرمال وزنی علامت‌دار'), true);
    const s0 = 3; // S rows s0 .. s0+m-1
    d.alts.forEach((_, i) => {
      put(ES, s0 + i, 0, `=Matrix!${ref(3 + i, 0)}`);
      d.crit.forEach((__, j) => put(ES, s0 + i, 1 + j, `=${ref(1, 1 + j, true, true)}*Matrix!${ref(3 + i, 1 + j)}/SQRT(SUMSQ(${mcol(j)}))*${wOf(j)}`, false, 5));
    });
    const rowS = (i: number) => `${ref(s0 + i, 1, false, true)}:${ref(s0 + i, n, false, true)}`;
    const EPSs = '0.000000000001';
    const block = (title: string, start: number, cell: (i: number, k: number) => string, dec?: number) => {
      put(ES, start, 0, title, true);
      d.alts.forEach((_a, k) => put(ES, start, 1 + k, `=Matrix!${ref(3 + k, 0)}`, true));
      d.alts.forEach((_, i) => { put(ES, start + 1 + i, 0, `=Matrix!${ref(3 + i, 0)}`, true); d.alts.forEach((__, k) => put(ES, start + 1 + i, 1 + k, i === k ? '0' : cell(i, k), false, dec)); });
    };
    const cS = s0 + m + 1, dS = cS + m + 2, eS = dS + m + 2;
    block(L(lang, 'Concordance C(i, k)', 'تطابق C(i، k)'), cS, (i, k) => `=SUMPRODUCT(${wRow}*(${rowS(i)}>=${rowS(k)}-${EPSs}))`, 4);
    const den = (i: number, k: number) => `SQRT(SUMPRODUCT(MAX((${rowS(i)}-${rowS(k)})^2)))`; // ABS of an array is not portable; sqrt(max(x²)) = max|x|
    block(L(lang, 'Discordance D(i, k)', 'عدم‌تطابق D(i، k)'), dS, (i, k) => `=IF(${den(i, k)}<${EPSs},0,SUMPRODUCT(MAX((${rowS(k)}-${rowS(i)}>${EPSs})*(${rowS(k)}-${rowS(i)})))/${den(i, k)})`, 4);
    const rngC = `${ref(cS + 1, 1, true, true)}:${ref(cS + m, m, true, true)}`, rngD = `${ref(dS + 1, 1, true, true)}:${ref(dS + m, m, true, true)}`;
    const thr = eS + m + 2;
    put(ES, thr, 0, 'c̄', true); put(ES, thr, 1, d.params.c !== undefined ? String(d.params.c) : `=SUM(${rngC})/${m * (m - 1)}`, false, 5);
    put(ES, thr + 1, 0, 'd̄', true); put(ES, thr + 1, 1, d.params.d !== undefined ? String(d.params.d) : `=SUM(${rngD})/${m * (m - 1)}`, false, 5);
    const cBar = ref(thr, 1, true, true), dBar = ref(thr + 1, 1, true, true);
    block(L(lang, 'Outranking E(i, k): 1 = i outranks k', 'برتری E(i، k): ۱ = i بر k برتری دارد'), eS, (i, k) => `=IF(AND(${ref(cS + 1 + i, 1 + k)}>=${cBar}-0.000000000001,${ref(dS + 1 + i, 1 + k)}<=${dBar}+0.000000000001),1,0)`);
    const sc = thr + 3;
    put(ES, sc, 0, L(lang, 'Alternative', 'گزینه'), true); put(ES, sc, 1, L(lang, 'Outranks', 'برتر از'), true); put(ES, sc, 2, L(lang, 'Outranked by', 'مغلوب'), true); put(ES, sc, 3, L(lang, 'Score', 'امتیاز'), true); put(ES, sc, 4, L(lang, 'Rank', 'رتبه'), true);
    d.alts.forEach((_, i) => {
      const r = sc + 1 + i;
      put(ES, r, 0, `=Matrix!${ref(3 + i, 0)}`);
      put(ES, r, 1, `=SUM(${ref(eS + 1 + i, 1)}:${ref(eS + 1 + i, m)})`);
      put(ES, r, 2, `=SUM(${ref(eS + 1, 1 + i)}:${ref(eS + m, 1 + i)})`);
      put(ES, r, 3, `=${ref(r, 1)}-${ref(r, 2)}`);
      put(ES, r, 4, `=RANK(${ref(r, 3)},${ref(sc + 1, 3, true, true)}:${ref(sc + m, 3, true, true)})`);
    });
    sheets.push(ES);
  }

  // --- Entropy weights (live): the Matrix weight row points here
  if (liveEntropy) {
    const E = mk('Entropy');
    note(E, 0, L(lang, 'Entropy weights: p = value ÷ column total; e = −Σ p·ln p ÷ ln m; weight ∝ 1 − e', 'وزن آنتروپی: p = مقدار ÷ مجموع ستون؛ e = −Σ p·ln p ÷ ln m؛ وزن ∝ ۱ − e'));
    put(E, 1, 0, L(lang, 'Alternative', 'گزینه'), true);
    d.crit.forEach((c, j) => { put(E, 1, 1 + j, c.name, true); put(E, 1, 1 + n + j, `${c.name} p·ln p`, true); });
    d.alts.forEach((_, i) => {
      const r = 2 + i;
      put(E, r, 0, `=Matrix!${ref(3 + i, 0)}`);
      d.crit.forEach((__, j) => {
        const x = `Matrix!${ref(3 + i, 1 + j)}`, lo = `MIN(${mcol(j)})`, sh = `IF(${lo}<=0,-${lo}+0.000000001,0)`;
        put(E, r, 1 + j, `=(${x}+${sh})/(SUM(${mcol(j)})+${m}*${sh})`, false, 5);
        put(E, r, 1 + n + j, `=IF(${ref(r, 1 + j)}>0,${ref(r, 1 + j)}*LN(${ref(r, 1 + j)}),0)`, false, 5);
      });
    });
    // rows m+2 .. m+5: e, d = 1 − e, w (row m + 5)
    put(E, m + 3, 0, 'e', true); put(E, m + 4, 0, 'd = 1 − e', true); put(E, m + 5, 0, L(lang, 'Weight', 'وزن'), true);
    d.crit.forEach((_, j) => {
      const colR = `${ref(2, 1 + n + j, true, true)}:${ref(1 + m, 1 + n + j, true, true)}`;
      put(E, m + 3, 1 + j, `=-SUM(${colR})/LN(${m})`, false, 5);
      put(E, m + 4, 1 + j, `=MAX(0,1-${ref(m + 3, 1 + j)})`, false, 5);
      put(E, m + 5, 1 + j, `=${ref(m + 4, 1 + j)}/SUM(${ref(m + 4, 1, true, true)}:${ref(m + 4, n, true, true)})`, false, 5);
    });
    sheets.push(E);
  }

  // --- Results (values of every selected method) and the weighting
  const R = mk('Results');
  put(R, 0, 0, L(lang, 'Ranking by every selected method (values; SAW, WASPAS, TOPSIS, VIKOR, PROMETHEE II, ELECTRE I and entropy weights also have live formulas on their own sheets)', 'رتبه‌بندی با همهٔ روش‌های انتخابی (مقدار؛ SAW و WASPAS و TOPSIS و VIKOR و PROMETHEE II و ELECTRE I و وزن آنتروپی در برگهٔ خودشان فرمول زنده هم دارند)'));
  put(R, 1, 0, L(lang, 'Alternative', 'گزینه'), true);
  const ids = Object.keys(res.results) as (keyof typeof res.results)[];
  ids.forEach((id, k) => { put(R, 1, 1 + 2 * k, `${infoOf(id).name[lang === 'fa' ? 1 : 0]}`, true); put(R, 1, 2 + 2 * k, L(lang, 'Rank', 'رتبه'), true); });
  put(R, 1, 1 + 2 * ids.length, L(lang, 'Consensus rank', 'رتبهٔ اجماع'), true);
  d.alts.forEach((a, i) => {
    put(R, 2 + i, 0, a);
    ids.forEach((id, k) => { put(R, 2 + i, 1 + 2 * k, String(res.results[id]!.score[i]), false, 4); put(R, 2 + i, 2 + 2 * k, String(res.results[id]!.rank[i])); });
    put(R, 2 + i, 1 + 2 * ids.length, String(res.agreement?.consensusRank[i] ?? ''));
  });
  sheets.push(R);

  const W = mk('Weights');
  const wi = WEIGHT_INFO.find((x) => x.id === res.weights?.method);
  put(W, 0, 0, L(lang, 'Weighting method', 'روش وزن‌دهی'), true); put(W, 0, 1, wi ? wi.name[lang === 'fa' ? 1 : 0] : '');
  put(W, 1, 0, L(lang, 'Criterion', 'معیار'), true); put(W, 1, 1, L(lang, 'Weight', 'وزن'), true);
  d.crit.forEach((c, j) => { put(W, 2 + j, 0, c.name); put(W, 2 + j, 1, String(res.weights?.w[j] ?? ''), false, 4); });
  if (res.weights?.cr !== undefined) { put(W, 3 + n, 0, L(lang, 'Consistency ratio (CR)', 'نرخ ناسازگاری (CR)'), true); put(W, 3 + n, 1, String(res.weights.cr), false, 4); }
  if (res.weights?.experts) {
    put(W, 5 + n, 0, L(lang, 'Experts', 'خبره‌ها'), true); put(W, 5 + n, 1, 'CR', true);
    res.weights.experts.forEach((e, k) => { put(W, 6 + n + k, 0, e.name || `#${k + 1}`); put(W, 6 + n + k, 1, String(e.cr), false, 4); });
    put(W, 7 + n + res.weights.experts.length, 0, L(lang, 'Agreement (Kendall W)', 'هم‌نظری (W کندال)'), true); put(W, 7 + n + res.weights.experts.length, 1, String(res.weights.agreement ?? ''), false, 3);
  }
  if (d.weighting.method === 'ahp' || d.weighting.method === 'fuzzy-ahp') {
    put(W, 5 + n, 0, L(lang, 'AHP comparison matrix', 'ماتریس مقایسهٔ زوجی AHP'), true);
    d.crit.forEach((c, j) => { put(W, 6 + n, 1 + j, c.name, true); put(W, 7 + n + j, 0, c.name, true); d.weighting.ahp.forEach((row, i) => put(W, 7 + n + i, 1 + j, String(row[j]))); });
  }
  sheets.push(W);
  return sheets;
}

// ---------------------------------------------------------------- SVG charts
const PAL = ['#0072B2', '#E69F00', '#009E73', '#CC79A7', '#56B4E9', '#D55E00', '#F0E442', '#6b7280'];
const INK = '#1f2937', MUTED = '#6b7280', GRID = '#e5e7eb';
const head = (w: number, h: number) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" font-family="Tahoma, Arial, sans-serif" direction="ltr"><rect width="${w}" height="${h}" fill="#fff"/>`;
const cut = (s: string, k: number) => (s.length > k ? s.slice(0, k - 1) + '…' : s);

/** Horizontal bars (one per alternative / criterion), best first, value printed at the end of each bar. */
export function barsSvg(title: string, labels: string[], values: number[], opts: { sort?: boolean; max?: number; unit?: string } = {}): string {
  const idx = labels.map((_, i) => i); if (opts.sort !== false) idx.sort((a, b) => values[b] - values[a]);
  const W = 560, rowH = 26, top = 40, left = 150, H = top + idx.length * rowH + 16;
  const mx = opts.max ?? Math.max(...values, 1e-9);
  let s = head(W, H) + `<text x="${W / 2}" y="22" text-anchor="middle" font-size="14" font-weight="600" fill="${INK}">${esc(title)}</text>`;
  idx.forEach((i, k) => {
    const y = top + k * rowH, w = Math.max(1, ((W - left - 70) * Math.max(0, values[i])) / mx);
    s += `<text x="${left - 8}" y="${y + 15}" text-anchor="end" font-size="12" fill="${INK}">${esc(cut(labels[i], 22))}</text><rect x="${left}" y="${y + 3}" width="${w.toFixed(1)}" height="16" rx="3" fill="${PAL[0]}"/>`;
    s += `<text x="${left + w + 6}" y="${y + 15}" font-size="11" fill="${MUTED}">${r4(values[i])}${opts.unit ?? ''}</text>`;
  });
  return s + '</svg>';
}

/** Share of Monte-Carlo runs in which each alternative got each rank (rank 1 at the left, darkest). */
export function rankProbSvg(title: string, names: string[], prob: number[][], order: number[]): string {
  const W = 560, rowH = 28, top = 56, left = 150, H = top + names.length * rowH + 20, m = names.length;
  const shade = (k: number) => `hsl(215 70% ${28 + (k / Math.max(1, m - 1)) * 58}%)`;
  let s = head(W, H) + `<text x="${W / 2}" y="22" text-anchor="middle" font-size="14" font-weight="600" fill="${INK}">${esc(title)}</text>`;
  s += `<text x="${left}" y="44" font-size="11" fill="${MUTED}">rank 1 → ${m}</text>`;
  order.forEach((i, row) => {
    const y = top + row * rowH; let x = left; const wTot = W - left - 20;
    s += `<text x="${left - 8}" y="${y + 16}" text-anchor="end" font-size="12" fill="${INK}">${esc(cut(names[i], 22))}</text>`;
    prob[i].forEach((p, k) => { const w = p * wTot; if (w > 0.2) { s += `<rect x="${x.toFixed(1)}" y="${y + 3}" width="${w.toFixed(1)}" height="18" fill="${shade(k)}" stroke="#fff" stroke-width="1"/>`; if (w > 26) s += `<text x="${(x + w / 2).toFixed(1)}" y="${y + 16}" text-anchor="middle" font-size="10" fill="${k < m / 2 ? '#fff' : INK}">${Math.round(p * 100)}%</text>`; x += w; } });
  });
  return s + '</svg>';
}

/** Scores of every alternative as one criterion's weight goes from 0 to 1 (the current weight is the dashed line). */
export function sweepSvg(title: string, names: string[], t: number[], scores: number[][], current: number): string {
  const W = 560, H = 340, ML = 54, MR = 120, MT = 36, MB = 44, iw = W - ML - MR, ih = H - MT - MB;
  const all = scores.flat(), lo = Math.min(...all), hi = Math.max(...all), span = hi - lo || 1;
  const X = (v: number) => ML + v * iw, Y = (v: number) => MT + ih - ((v - lo) / span) * ih;
  let s = head(W, H) + `<text x="${W / 2}" y="22" text-anchor="middle" font-size="14" font-weight="600" fill="${INK}">${esc(title)}</text>`;
  for (let k = 0; k <= 4; k++) { const v = lo + (span * k) / 4, y = Y(v); s += `<line x1="${ML}" x2="${ML + iw}" y1="${y}" y2="${y}" stroke="${GRID}"/><text x="${ML - 6}" y="${y + 4}" text-anchor="end" font-size="11" fill="${MUTED}">${r4(v)}</text>`; }
  for (let k = 0; k <= 4; k++) s += `<text x="${X(k / 4)}" y="${MT + ih + 18}" text-anchor="middle" font-size="11" fill="${MUTED}">${k / 4}</text>`;
  s += `<line x1="${X(current)}" x2="${X(current)}" y1="${MT}" y2="${MT + ih}" stroke="${MUTED}" stroke-dasharray="4 3"/>`;
  names.forEach((nm, i) => {
    const pts = t.map((tv, k) => `${X(tv).toFixed(1)},${Y(scores[k][i]).toFixed(1)}`).join(' ');
    const c = PAL[i % PAL.length];
    s += `<polyline points="${pts}" fill="none" stroke="${c}" stroke-width="2"/><text x="${ML + iw + 6}" y="${Y(scores[scores.length - 1][i]) + 4}" font-size="11" fill="${INK}">${esc(cut(nm, 14))}</text>`;
  });
  return s + '</svg>';
}

/** Radar of the best alternatives on every criterion (0 = worst, 1 = best on that criterion). */
export function radarSvg(title: string, crit: string[], series: { name: string; v: number[] }[]): string {
  const W = 560, H = 380, cx = W / 2, cy = 205, R = 130, n = crit.length;
  const ang = (j: number) => -Math.PI / 2 + (2 * Math.PI * j) / n;
  let s = head(W, H) + `<text x="${W / 2}" y="22" text-anchor="middle" font-size="14" font-weight="600" fill="${INK}">${esc(title)}</text>`;
  for (let k = 1; k <= 4; k++) s += `<polygon points="${crit.map((_, j) => `${(cx + (R * k / 4) * Math.cos(ang(j))).toFixed(1)},${(cy + (R * k / 4) * Math.sin(ang(j))).toFixed(1)}`).join(' ')}" fill="none" stroke="${GRID}"/>`;
  crit.forEach((c, j) => { const x = cx + (R + 14) * Math.cos(ang(j)), y = cy + (R + 14) * Math.sin(ang(j)); s += `<line x1="${cx}" y1="${cy}" x2="${(cx + R * Math.cos(ang(j))).toFixed(1)}" y2="${(cy + R * Math.sin(ang(j))).toFixed(1)}" stroke="${GRID}"/><text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="${Math.cos(ang(j)) > 0.2 ? 'start' : Math.cos(ang(j)) < -0.2 ? 'end' : 'middle'}" font-size="11" fill="${INK}">${esc(cut(c, 16))}</text>`; });
  series.forEach((se, i) => {
    const c = PAL[i % PAL.length];
    s += `<polygon points="${se.v.map((v, j) => `${(cx + R * v * Math.cos(ang(j))).toFixed(1)},${(cy + R * v * Math.sin(ang(j))).toFixed(1)}`).join(' ')}" fill="${c}" fill-opacity="0.12" stroke="${c}" stroke-width="2"/>`;
    s += `<rect x="20" y="${44 + i * 18}" width="12" height="12" fill="${c}"/><text x="38" y="${54 + i * 18}" font-size="12" fill="${INK}">${esc(cut(se.name, 24))}</text>`;
  });
  return s + '</svg>';
}

export interface DecisionCharts { ranking: string; weights: string; radar: string; rankProb?: string; sweep: { criterion: string; svg: string }[] }

export function decisionCharts(d: DecisionDef, res: DecisionResult, lang: Lang): DecisionCharts | null {
  if (!res.ok || !res.problem || !res.weights || !res.primary) return null;
  const P = res.problem, pr = d.primary, higher = pr !== 'vikor';
  const norm = P.X.map((r) => r.map((v, j) => { const c = P.X.map((x) => x[j]); const lo = Math.min(...c), hi = Math.max(...c); return hi - lo < 1e-12 ? 0.5 : P.crit[j].dir === 'benefit' ? (v - lo) / (hi - lo) : (hi - v) / (hi - lo); }));
  const top = res.rows.slice(0, 3);
  const score = res.primary.score;
  const label = infoOf(pr).name[lang === 'fa' ? 1 : 0];
  const barVals = higher ? score : score.map((q) => 1 - q); // VIKOR: lower Q is better → show 1 − Q
  return {
    ranking: barsSvg(`${label}${higher ? '' : ' (1 − Q)'}`, P.alts, barVals),
    weights: barsSvg(L(lang, 'Criteria weights', 'وزن معیارها'), P.crit.map((c) => c.name), res.weights.w, { sort: false }),
    radar: radarSvg(L(lang, 'Best alternatives on each criterion', 'گزینه‌های برتر در هر معیار'), P.crit.map((c) => c.name), top.map((r) => ({ name: r.name, v: norm[r.index] }))),
    rankProb: res.mc ? rankProbSvg(L(lang, 'How often each alternative gets each rank (Monte-Carlo)', 'هر گزینه چند بار به کدام رتبه می‌رسد (مونت‌کارلو)'), P.alts, res.mc.rankProb, res.mc.order) : undefined,
    sweep: (res.sweeps ?? []).map((sw, j) => ({ criterion: P.crit[j].name, svg: sweepSvg(`${L(lang, 'Weight of', 'وزن')} «${P.crit[j].name}» → ${label}`, P.alts, sw.t, sw.scores, res.weights!.w[j]) })),
  };
}

// ---------------------------------------------------------------- report text
const table = (head: string[], rows: string[][]): string => `<table style="border-collapse:collapse;width:100%"><thead><tr>${head.map((h) => `<th style="border:1px solid #cbd5e1;padding:4px 8px;background:#f1f5f9;text-align:start">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td style="border:1px solid #cbd5e1;padding:4px 8px">${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

/** A complete, readable report section: problem, method, weights, ranking, robustness, caveats. */
export function decisionReportHtml(d: DecisionDef, res: DecisionResult, lang: Lang, withCharts = true): string {
  if (!res.ok || !res.problem || !res.weights || !res.primary || !res.agreement) return '';
  const fa = lang === 'fa', i = fa ? 1 : 0;
  const P = res.problem, w = res.weights;
  const ch = withCharts ? decisionCharts(d, res, lang) : null;
  const img = (svg: string | undefined, alt: string) => (svg ? chartImgHtml(svg, alt) : '');
  const win = res.rows[0];
  const wi = WEIGHT_INFO.find((x) => x.id === w.method)!;
  let h = `<h2>${esc(d.name || L(lang, 'Multi-criteria decision', 'تصمیم‌گیری چندمعیاره'))}</h2>`;
  if (d.note) h += `<p>${esc(d.note)}</p>`;
  h += `<h3>${L(lang, '1. Result', '۱. نتیجه')}</h3><p>${L(lang, `With ${infoOf(d.primary).name[0]} and the ${wi.name[0].toLowerCase()} weights, <b>${esc(win.name)}</b> ranks first.`, `با روش ${infoOf(d.primary).name[1]} و وزن‌های ${wi.name[1]}، گزینهٔ <b>${esc(win.name)}</b> در رتبهٔ اول است.`)}`;
  const agreeAll = res.agreement.wins[win.index] === res.agreement.methods.length;
  h += ` ${agreeAll ? L(lang, `All ${res.agreement.methods.length} methods agree.`, `همهٔ ${res.agreement.methods.length} روش با این نتیجه موافق‌اند.`) : L(lang, `${res.agreement.wins[win.index]} of ${res.agreement.methods.length} methods agree; see the comparison below.`, `${res.agreement.wins[win.index]} روش از ${res.agreement.methods.length} روش موافق‌اند؛ مقایسه را در ادامه ببینید.`)}`;
  if (res.mc) h += ` ${L(lang, `In ${res.mc.runs} random perturbations of weights and data it stayed first ${Math.round(res.mc.pBest[win.index] * 100)}% of the time.`, `در ${res.mc.runs} آشفتگی تصادفی وزن‌ها و داده‌ها، ${Math.round(res.mc.pBest[win.index] * 100)}٪ مواقع اول ماند.`)}`;
  h += `</p>` + img(ch?.ranking, L(lang, 'Ranking', 'رتبه‌بندی'));
  h += table([L(lang, 'Rank', 'رتبه'), L(lang, 'Alternative', 'گزینه'), L(lang, 'Score', 'امتیاز'), L(lang, 'Consensus rank', 'رتبهٔ اجماع'), ...(res.mc ? [L(lang, 'P(best)', 'احتمال اول')] : []), L(lang, 'Pareto', 'پارتو')],
    res.rows.map((r) => [String(r.rank), r.name, r4(r.score), String(r.consensusRank), ...(res.mc ? [`${Math.round((r.pBest ?? 0) * 100)}%`] : []), r.pareto ? '✓' : '']));
  h += `<h3>${L(lang, '2. Decision matrix', '۲. ماتریس تصمیم')}</h3>` + table([L(lang, 'Alternative', 'گزینه'), ...d.crit.map((c) => `${c.name} (${c.dir === 'benefit' ? L(lang, 'benefit', 'سود') : L(lang, 'cost', 'هزینه')}${c.unit ? ', ' + c.unit : ''})`)], d.alts.map((a, r) => [a, ...d.crit.map((_, j) => String(d.X[r]?.[j] ?? ''))]));
  h += `<h3>${L(lang, '3. Criteria weights', '۳. وزن معیارها')}</h3><p><b>${wi.name[i]}</b>: ${wi.what[i]}</p>` + img(ch?.weights, L(lang, 'Weights', 'وزن‌ها'));
  h += table([L(lang, 'Criterion', 'معیار'), L(lang, 'Weight', 'وزن')], P.crit.map((c, j) => [c.name, r4(w.w[j])]));
  if (w.cr !== undefined) h += `<p>${L(lang, 'Consistency ratio', 'نرخ ناسازگاری')} CR = <b>${r4(w.cr)}</b> — ${w.consistent ? L(lang, 'acceptable (< 0.1)', 'قابل قبول (کمتر از ۰٫۱)') : L(lang, 'too high: the pairwise judgements contradict each other, revise them', 'بالا است: قضاوت‌های زوجی با هم تناقض دارند، بازنگری کنید')}.</p>`;
  if (w.experts) h += `<p>${L(lang, `Group AHP with ${w.experts.length} experts`, `AHP گروهی با ${w.experts.length} خبره`)}: ` + w.experts.map((e) => `${esc(e.name || '?')} (CR ${r4(e.cr)})`).join(', ') + `. ${L(lang, 'Agreement on the order of criteria (Kendall W)', 'هم‌نظری در ترتیب معیارها (W کندال)')} = <b>${r4(w.agreement ?? NaN)}</b>.</p>`;
  h += `<h3>${L(lang, '4. Methods', '۴. روش‌ها')}</h3>` + table([L(lang, 'Method', 'روش'), L(lang, 'How it works', 'نحوهٔ کار'), L(lang, 'Reference', 'مرجع')], Object.keys(res.results).map((id) => { const m = METHOD_INFO.find((x) => x.id === id)!; return [m.name[i], m.what[i], m.ref]; }));
  h += `<h3>${L(lang, '5. Do the methods agree?', '۵. آیا روش‌ها هم‌نظرند؟')}</h3>` + table([L(lang, 'Alternative', 'گزینه'), ...res.agreement.methods.map((id) => infoOf(id).name[i]), L(lang, 'Consensus', 'اجماع')], d.alts.map((a, r) => [a, ...res.agreement!.ranks.map((rk) => String(rk[r])), String(res.agreement!.consensusRank[r])]));
  const rho = res.agreement.spearman; const minRho = Math.min(...rho.flat());
  h += `<p>${L(lang, `Lowest rank correlation between two methods (Spearman ρ): ${r4(minRho)}.`, `کمترین همبستگی رتبه‌ای بین دو روش (ρ اسپیرمن): ${r4(minRho)}.`)} ${minRho >= 0.8 ? L(lang, 'The methods largely agree.', 'روش‌ها عمدتاً هم‌نظرند.') : L(lang, 'The choice of method matters here; justify the one you rely on.', 'انتخاب روش در این مسئله اثر دارد؛ روش مورد تکیه را توجیه کنید.')}</p>`;
  if (d.primary === 'vikor' || res.results.vikor) { const v = res.results.vikor!; if (v) { const comp = v.extra.compromise as number[]; h += `<p>VIKOR: ${comp.length === 1 ? L(lang, `the compromise solution is ${esc(d.alts[comp[0]])} (both acceptance conditions hold).`, `راه‌حل سازشی ${esc(d.alts[comp[0]])} است (هر دو شرط پذیرش برقرار است).`) : L(lang, `the set of compromise solutions is ${comp.map((k) => esc(d.alts[k])).join(', ')} (no single winner is clearly acceptable).`, `مجموعهٔ راه‌حل‌های سازشی: ${comp.map((k) => esc(d.alts[k])).join('، ')} (برنده‌ای که به‌روشنی قابل پذیرش باشد نیست).`)}</p>`; } }
  if (res.mc) {
    h += `<h3>${L(lang, '6. Robustness', '۶. استواری نتیجه')}</h3><p>${L(lang, `Weights were multiplied by random factors (σ = ${d.sens.weightSd}) and data values varied by ±${Math.round(d.sens.dataSd * 100)}% (σ) in ${res.mc.runs} runs (seed ${d.sens.seed}).`, `وزن‌ها در عوامل تصادفی (σ = ${d.sens.weightSd}) ضرب و داده‌ها حدود ±${Math.round(d.sens.dataSd * 100)}٪ (σ) تغییر داده شد؛ ${res.mc.runs} اجرا (بذر ${d.sens.seed}).`)}</p>` + img(ch?.rankProb, 'Monte-Carlo');
    h += img(ch?.radar, L(lang, 'Profile', 'نیم‌رخ'));
    const sw = res.sweeps ?? []; const flips = sw.map((s, j) => ({ c: P.crit[j].name, s })).filter((x) => x.s.switches.length);
    h += `<p>${flips.length ? L(lang, 'The winner changes if the weight of: ', 'برنده عوض می‌شود اگر وزن این معیارها تغییر کند: ') + flips.map((x) => `${esc(x.c)} (≈ ${x.s.switches.map((q) => q.t.toFixed(2)).join(', ')})`).join('; ') + '.' : L(lang, 'No single criterion weight, varied alone from 0 to 1, changes the winner.', 'هیچ وزن معیاری، به‌تنهایی از ۰ تا ۱، برنده را عوض نمی‌کند.')}</p>`;
  }
  const warns = res.issues.filter((x) => x.level === 'warn');
  if (warns.length) h += `<h3>${L(lang, 'Notes', 'نکته‌ها')}</h3><ul>${warns.map((x) => `<li>${esc(x.msg)}</li>`).join('')}</ul>`;
  h += `<p style="color:#6b7280;font-size:12px">${L(lang, 'Computed by DadePira. Rankings depend on the criteria, the weights and the method; they support a decision, they do not make it.', 'محاسبه با داده‌پیرا. رتبه‌ها به معیارها، وزن‌ها و روش بستگی دارند؛ به تصمیم کمک می‌کنند، جای تصمیم‌گیر را نمی‌گیرند.')}</p>`;
  return h;
}

export { rankScores };
