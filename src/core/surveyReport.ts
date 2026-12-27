// A ready-made report (HTML for the report editor) from a survey: summary, method and data quality, one section per question,
// group comparisons, reliability. Numbers come from the same functions as the Results tab, so the report and the screen agree.
import { esc } from './reportInsert';
import {
  categories, compareGroups, compositeScores, cronbach, frequencies, likert, multiFrequencies, nps, normalizedValues,
  optionsOf, ordinal, questionCells, respondentRows, respondentWeights, significance, summarize, toNum, toText, validateResponses, wordFrequencies,
} from './survey';
import type { FreqRow, Survey, SurveyCheck, SurveyQuestion } from './survey';
import type { Table } from './types';

const svgUri = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

/** A horizontal bar chart as an <img> (SVG data URI): it survives the editor, printing and Word export. */
export function barChartImg(rows: { label: string; pct: number; color?: string }[], o: { rtl: boolean; fmt: (x: number) => string; alt: string; color?: string }): string {
  const W = 560;
  const rowH = 30;
  const H = rows.length * rowH + 8;
  const barMax = W - 250; // leaves room for the value after a full-length bar
  const color = o.color ?? '#3b6fd4';
  const body = rows.map((r, i) => {
    const y = 4 + i * rowH;
    const bw = Math.max(0, Math.min(100, r.pct)) / 100 * barMax;
    const lab = r.label.length > 26 ? r.label.slice(0, 25) + '…' : r.label;
    const txt = `font-family="Vazirmatn, Inter, Arial, sans-serif" font-size="12" fill="#222"`;
    return o.rtl
      ? `<text x="${W - 4}" y="${y + 17}" text-anchor="end" ${txt}>${esc(lab)}</text><rect x="${W - 180 - bw}" y="${y + 4}" width="${bw}" height="18" rx="3" fill="${r.color ?? color}"/><text x="${W - 186 - bw}" y="${y + 17}" text-anchor="end" ${txt}>${esc(o.fmt(r.pct))}%</text>`
      : `<text x="4" y="${y + 17}" ${txt}>${esc(lab)}</text><rect x="180" y="${y + 4}" width="${bw}" height="18" rx="3" fill="${r.color ?? color}"/><text x="${186 + bw}" y="${y + 17}" ${txt}>${esc(o.fmt(r.pct))}%</text>`;
  }).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${body}</svg>`;
  return `<p><img src="${svgUri(svg)}" alt="${esc(o.alt)}" width="${W}" height="${H}"></p>`;
}

export function surveyReportHtml(sv: Survey, t: Table, lang: string, date = new Date()): string {
  const fa = lang === 'fa';
  const s = (en: string, f: string) => (fa ? f : en);
  const nf = (d: number) => { const f = new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US', { maximumFractionDigits: d }); return (x: number) => f.format(x); };
  const n0 = nf(0);
  const n1 = nf(1);
  const n2 = nf(2);
  const p = (x: number) => (x < 0.001 ? (fa ? '< ۰٫۰۰۱' : '< 0.001') : n2(x));
  const dir = fa ? 'rtl' : 'ltr';
  const th = (c: string) => `<th>${esc(c)}</th>`;
  const td = (c: string) => `<td>${c}</td>`;
  const table = (head: string[], body: string[][]) => `<table><tbody><tr>${head.map(th).join('')}</tr>${body.map((r) => `<tr>${r.map(td).join('')}</tr>`).join('')}</tbody></table><p><br></p>`;
  const h = (n: 1 | 2 | 3, x: string) => `<h${n}>${esc(x)}</h${n}>`;
  const para = (x: string) => `<p>${x}</p>`;
  const svr: Survey = { ...sv, filter: undefined, excludeFailed: true };
  const rows = respondentRows(t, svr);
  const wi = respondentWeights(t, svr, rows);
  const w = wi?.w;
  const qs = sv.questions.filter((q) => q.type !== 'skip');
  const label = (q: SurveyQuestion) => q.label || q.col;
  const out: string[] = [];

  // ------------------------------------------------------------ title and summary
  out.push(`<div dir="${dir}">`);
  out.push(h(1, sv.name));
  out.push(para(esc(s(`Survey report · ${date.toISOString().slice(0, 10)} · ${n0(rows.length)} valid respondents`, `گزارش نظرسنجی · ${date.toLocaleDateString('fa-IR')} · ${n0(rows.length)} پاسخ‌دهندهٔ معتبر`))));

  const items = qs.filter((q) => q.type === 'likert' || q.type === 'ordinal' || q.type === 'nps');
  const score = items.length >= 2 ? compositeScores(t, rows, items) : [];
  const okScore = score.map((x, i) => (x === null ? null : i)).filter((i): i is number => i !== null);
  const sc = summarize(okScore.map((i) => score[i] as number), w ? okScore.map((i) => w[i]) : undefined);
  const npsQ = qs.find((q) => q.type === 'nps');
  const npsR = npsQ ? nps(questionCells(t, rows, npsQ), w) : null;

  out.push(h(2, s('Summary', 'خلاصهٔ مدیریتی')));
  const bullets: string[] = [];
  bullets.push(s(`${n0(rows.length)} of ${n0(t.rows.length)} collected forms were valid and are analysed.`, `از ${n0(t.rows.length)} فرم جمع‌شده، ${n0(rows.length)} فرم معتبر بود و تحلیل شد.`));
  if (sc) bullets.push(s(`Overall score: ${n1(sc.mean)} out of 100 (95% interval ± ${n1(sc.ci)}).`, `نمرهٔ کلی: ${n1(sc.mean)} از ۱۰۰ (بازهٔ اطمینان ۹۵٪: ± ${n1(sc.ci)}).`));
  if (npsR && npsQ) bullets.push(s(`Net Promoter Score (${label(npsQ)}): ${n1(npsR.score)} (± ${n1(npsR.ci)}); ${n1(npsR.pP)}% promoters, ${n1(npsR.pD)}% detractors.`, `شاخص NPS (${label(npsQ)}): ${n1(npsR.score)} (± ${n1(npsR.ci)})؛ ${n1(npsR.pP)}٪ مروج و ${n1(npsR.pD)}٪ منتقد.`));
  // best and worst scale questions by their normalised mean
  const means = items.filter((q) => q.type !== 'nps').map((q) => {
    const v = normalizedValues(q, questionCells(t, rows, q));
    const ix = v.map((x, i) => (x === null ? null : i)).filter((i): i is number => i !== null);
    const sm = summarize(ix.map((i) => v[i] as number), w ? ix.map((i) => w[i]) : undefined);
    return sm ? { q, m: sm.mean * 100 } : null;
  }).filter((x): x is { q: SurveyQuestion; m: number } => x !== null).sort((a, b) => b.m - a.m);
  if (means.length >= 2) {
    bullets.push(s(`Highest rated: ${label(means[0].q)} (${n1(means[0].m)}/100). Lowest rated: ${label(means[means.length - 1].q)} (${n1(means[means.length - 1].m)}/100).`, `بالاترین امتیاز: ${label(means[0].q)} (${n1(means[0].m)} از ۱۰۰). پایین‌ترین امتیاز: ${label(means[means.length - 1].q)} (${n1(means[means.length - 1].m)} از ۱۰۰).`));
  }
  out.push(`<ul>${bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>`);

  // ------------------------------------------------------------ method and quality
  out.push(h(2, s('Method and data quality', 'روش و کیفیت داده')));
  const val = validateResponses(t, sv);
  const checkName = (c: SurveyCheck): string => {
    const q = (id: string) => { const x = sv.questions.find((y) => y.id === id); return x ? label(x) : id; };
    if (c.kind === 'attention') return s(`Trap question: ${q(c.q)}`, `سؤال تله: ${q(c.q)}`);
    if (c.kind === 'consistency') return s(`Consistency: ${q(c.a)} vs ${q(c.b)}`, `سازگاری: ${q(c.a)} و ${q(c.b)}`);
    if (c.kind === 'straight') return s('Same answer to a whole block of questions', 'یک پاسخ برای کل بلوکی از پرسش‌ها');
    return s(`Logic: ${q(c.a)} → ${q(c.b)}`, `منطق: ${q(c.a)} ← ${q(c.b)}`);
  };
  out.push(para(esc(s(`Data were entered from paper forms and checked against the questionnaire. Respondents who broke a verification rule or gave an answer outside the questionnaire were left out: ${n0(t.rows.length - rows.length)} of ${n0(t.rows.length)} forms.`, `داده‌ها از فرم‌های کاغذی وارد و با پرسشنامه سنجیده شدند. پاسخ‌دهندگانی که قاعده‌ای را نقض کردند یا پاسخی خارج از پرسشنامه دادند کنار رفتند: ${n0(t.rows.length - rows.length)} از ${n0(t.rows.length)} فرم.`))));
  if (val.results.length) out.push(table([s('Rule', 'قاعده'), s('Respondents who broke it', 'ناقضان')], val.results.map((r) => [esc(checkName(r.check)), n0(r.failed.length)])));
  if (wi) {
    const cfg = sv.weights;
    const how = cfg?.col ? s(`the weights in column “${cfg.col}”`, `وزن‌های ستون «${cfg.col}»`) : s(`raking to the population shares of ${(cfg?.margins ?? []).map((m) => m.col).join(', ')}`, `تطبیق با سهم جامعه برای ${(cfg?.margins ?? []).map((m) => m.col).join('، ')}`);
    out.push(para(esc(s(`Results are weighted using ${how}. Effective sample size ${n1(wi.ne)} (design effect ${n2(wi.deff)}); confidence intervals and tests use the effective sample size.`, `نتایج با ${how} وزن‌دهی شده‌اند. حجم نمونهٔ مؤثر ${n1(wi.ne)} (اثر طرح ${n2(wi.deff)})؛ بازه‌های اطمینان و آزمون‌ها با حجم نمونهٔ مؤثر محاسبه شده‌اند.`))));
  } else out.push(para(esc(s('Results are not weighted.', 'نتایج وزن‌دهی نشده است.'))));

  // ------------------------------------------------------------ results by question
  out.push(h(2, s('Results by question', 'نتایج هر پرسش')));
  const chart = (fr: FreqRow[], alt: string) => (fr.length ? barChartImg(fr.map((x) => ({ label: x.label, pct: x.pct })), { rtl: fa, fmt: n1, alt }) : '');
  const freqTable = (fr: FreqRow[]) => table([s('Answer', 'پاسخ'), s('Respondents', 'تعداد'), s('Percent', 'درصد')], fr.map((x) => [esc(x.label), n0(x.n), `${n1(x.pct)}${fa ? '٪' : '%'}`]));
  let qi = 0;
  for (const q of qs) {
    const cells = questionCells(t, rows, q);
    const ans = cells.map((c) => toText(c));
    const wAns = w?.filter((_, i) => ans[i] !== null);
    const answered = ans.filter((x) => x !== null) as string[];
    const head = `${n0(++qi)}. ${label(q)}`;
    const rate = rows.length ? (answered.length / rows.length) * 100 : 0;
    const sec: string[] = [h(3, head)];
    if (q.type === 'single') {
      const fr = frequencies(answered.map((x) => x.trim()), (() => { const o = optionsOf(q, t); return o.length ? o : undefined; })(), wAns);
      sec.push(chart(fr, head), freqTable(fr));
    } else if (q.type === 'multi') {
      const m = multiFrequencies(answered, q.sep ?? ';', wAns);
      sec.push(chart(m.rows, head), freqTable(m.rows), para(esc(s('Respondents could choose more than one option, so percentages add up to more than 100.', 'پاسخ‌دهنده می‌توانست بیش از یک گزینه انتخاب کند؛ پس جمع درصدها بیش از ۱۰۰ می‌شود.'))));
    } else if (q.type === 'likert' || q.type === 'ordinal') {
      const r = q.type === 'ordinal' ? ordinal(q, cells, w) : likert(q, cells, w);
      if (r) {
        sec.push(chart(r.dist, head), freqTable(r.dist));
        sec.push(para(esc(s(`Mean ${n2(r.mean)} (SD ${n2(r.sd)}), median ${n2(r.median)}; top two ${n1(r.top2)}%, bottom two ${n1(r.bottom2)}%.`, `میانگین ${n2(r.mean)} (انحراف معیار ${n2(r.sd)})، میانه ${n2(r.median)}؛ دو گزینهٔ بالا ${n1(r.top2)}٪ و دو گزینهٔ پایین ${n1(r.bottom2)}٪.`))));
      }
    } else if (q.type === 'nps') {
      const r = nps(cells, w);
      if (r) {
        const fr: FreqRow[] = [{ label: s('Detractors (0–6)', 'منتقدان (۰ تا ۶)'), n: r.detractors, pct: r.pD }, { label: s('Passives (7–8)', 'خنثی‌ها (۷ و ۸)'), n: r.passives, pct: r.pM }, { label: s('Promoters (9–10)', 'مروجان (۹ و ۱۰)'), n: r.promoters, pct: r.pP }];
        sec.push(chart(fr, head), freqTable(fr), para(esc(s(`NPS = promoters − detractors = ${n1(r.score)} (± ${n1(r.ci)}).`, `NPS = مروجان − منتقدان = ${n1(r.score)} (± ${n1(r.ci)}).`))));
      }
    } else if (q.type === 'number') {
      const nums = cells.map(toNum);
      const ix = nums.map((x, i) => (x === null ? null : i)).filter((i): i is number => i !== null);
      const sm = summarize(ix.map((i) => nums[i] as number), w ? ix.map((i) => w[i]) : undefined);
      if (sm) sec.push(table([s('Statistic', 'شاخص'), s('Value', 'مقدار')], [[s('Respondents', 'تعداد'), n0(sm.n)], [s('Mean', 'میانگین'), `${n2(sm.mean)} (± ${n2(sm.ci)})`], [s('Median', 'میانه'), n2(sm.median)], [s('Std. deviation', 'انحراف معیار'), n2(sm.sd)], [s('Lowest – highest', 'کمینه – بیشینه'), `${n2(sm.min)} – ${n2(sm.max)}`]]));
    } else if (q.type === 'text') {
      const wf = wordFrequencies(answered, 12);
      if (wf.length) sec.push(table([s('Frequent word', 'واژهٔ پرتکرار'), s('Answers containing it', 'تعداد پاسخ')], wf.map((x) => [esc(x.label), n0(x.n)])));
    }
    sec.push(para(`<small>${esc(s(`${n0(answered.length)} answers (${n1(rate)}% of respondents).`, `${n0(answered.length)} پاسخ (${n1(rate)}٪ از پاسخ‌دهندگان).`))}</small>`));
    out.push(...sec);
  }

  // ------------------------------------------------------------ group comparisons
  const groupQs = qs.filter((q) => (q.type === 'single' || q.type === 'ordinal') && optionsOf(q, t).length >= 2 && optionsOf(q, t).length <= 8).slice(0, 3);
  if (sc && groupQs.length) {
    out.push(h(2, s('Overall score by group', 'نمرهٔ کلی بر حسب گروه')));
    for (const g of groupQs) {
      const cats = categories(g, questionCells(t, rows, g));
      const cmp = compareGroups(score, cats, w);
      if (!cmp || cmp.groups.length < 2) continue;
      out.push(h(3, label(g)));
      out.push(table([s('Group', 'گروه'), s('Respondents', 'تعداد'), s('Mean score', 'میانگین نمره'), s('Std. deviation', 'انحراف معیار')], cmp.groups.map((x) => [esc(x.label), n0(x.n), n1(x.mean), n1(x.sd)])));
      const sig = significance(cmp.p);
      out.push(para(esc(sig === 'no'
        ? s(`The difference between groups is not statistically significant (p = ${p(cmp.p)}).`, `تفاوت گروه‌ها از نظر آماری معنادار نیست (p = ${p(cmp.p)}).`)
        : s(`The difference between groups is statistically significant (p = ${p(cmp.p)}).`, `تفاوت گروه‌ها از نظر آماری معنادار است (p = ${p(cmp.p)}).`))));
    }
  }

  // ------------------------------------------------------------ reliability
  const scale = qs.filter((q) => q.type === 'likert' || q.type === 'ordinal');
  const rel = scale.length >= 3 ? cronbach(scale.map((q) => normalizedValues(q, questionCells(t, rows, q)))) : null;
  if (rel) {
    out.push(h(2, s('Reliability', 'پایایی')));
    const verdicts: Record<string, [string, string]> = { excellent: ['excellent', 'عالی'], good: ['good', 'خوب'], acceptable: ['acceptable', 'قابل قبول'], questionable: ['questionable', 'مشکوک'], poor: ['poor', 'ضعیف'] };
    out.push(para(esc(s(`Cronbach’s alpha of the ${n0(rel.items)} scale questions is ${n2(rel.alpha)} (${verdicts[rel.verdict][0]}), based on ${n0(rel.n)} respondents who answered all of them. Computed without weights.`, `آلفای کرونباخ ${n0(rel.items)} پرسش مقیاسی ${n2(rel.alpha)} است (${verdicts[rel.verdict][1]}) بر پایهٔ ${n0(rel.n)} پاسخ‌دهنده که به همهٔ آن‌ها پاسخ دادند. بدون وزن محاسبه شده است.`))));
  }

  // ------------------------------------------------------------ appendix
  out.push(h(2, s('Appendix: questionnaire', 'پیوست: پرسشنامه')));
  out.push(table(['#', s('Question', 'پرسش'), s('Type', 'نوع'), s('Answers', 'پاسخ‌ها')], qs.map((q, i) => [n0(i + 1), esc(label(q)), esc(q.type), esc(q.type === 'likert' ? `${q.min ?? 1} – ${q.max ?? 5}` : q.type === 'nps' ? '0 – 10' : optionsOf(q, t).join(' · '))])));
  out.push('</div>');
  return out.join('\n');
}
