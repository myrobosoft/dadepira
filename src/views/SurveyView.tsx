import { useMemo, useState } from 'react';
import { WeightsPanel } from './SurveyWeights';
import { openGuide } from '../components/GuideDialog';
import type { ReactNode } from 'react';
import { Icon } from '../components/Icon';
import { UndoBar } from '../components/UndoBar';
import { RibbonAside, RibbonBtn, RibbonGroup, RibbonTab } from '../components/AppRibbon';
import { useSx } from '../components/sheet/sxText';
import { uid } from '../core/ids';
import {
  Q_TYPES, canSegment, categories, categoryOrder, compareGroups, cronbach, crossTab, detectQuestions, frequencies, histogram, isNumeric, likert, multiFrequencies,
  nps, normalizedValues, numericValues, ordinal, matchPreset, defaultScores, colTypeFor, optionsOf, blankTable, pearson, questionCells, respondentRows, respondentWeights, scaleRange, significance, summarize, toNum, validateResponses, toText, wordFrequencies,
} from '../core/survey';
import type { FreqRow, QType, Survey, SurveyQuestion } from '../core/survey';
import { CompositeCard, QualityTab, ScoreEditor, distinctAnswers } from './SurveyExtras';
import { DataChecks, EntryTab, NewPaperSurvey } from './SurveyEntry';
import { DesignPanel, ImportTab, PublishTab } from './SurveyPublish';
import type { Table } from '../core/types';
import { useFmt } from '../i18n';
import { addColumn, addTables, changeColumnType, deleteSurvey, newSurvey, selectTable, setActiveSurvey, setView, updateSurvey, askConfirm, createSurveyPresentation, createSurveyReport, toast } from '../store/actions';
import { useStore } from '../store/store';
import { Modal } from '../components/ui';

type Tab = 'setup' | 'entry' | 'import' | 'publish' | 'results' | 'compare' | 'reliability' | 'quality';

const NF = (lang: string, d = 1) => {
  const f = new Intl.NumberFormat(lang === 'fa' ? 'fa-IR' : 'en-US', { maximumFractionDigits: d, minimumFractionDigits: 0 });
  return (n: number) => (Number.isFinite(n) ? f.format(n) : '–');
};

const typeLabel = (s: (e: string, f: string) => string): Record<QType, string> => ({
  single: s('Single choice', 'تک‌گزینه‌ای'),
  ordinal: s('Scored choices (labels → scores)', 'گزینه‌های نمره‌دار (برچسب ← نمره)'),
  multi: s('Multiple choice', 'چندگزینه‌ای'),
  likert: s('Rating scale', 'طیف (لیکرت)'),
  nps: s('NPS (0–10)', 'NPS (۰ تا ۱۰)'),
  number: s('Number', 'عدد'),
  text: s('Open text', 'پاسخ باز'),
  skip: s('Ignore', 'نادیده'),
});

function Bars({ rows, color, fmtPct }: { rows: FreqRow[]; color?: string; fmtPct: (n: number) => string }) {
  const fmt = useFmt();
  const max = Math.max(1, ...rows.map((r) => r.pct));
  return (
    <div className="sv-bars">
      {rows.map((r) => (
        <div key={r.label} className="sv-bar">
          <span className="sv-bar-l" title={r.label}>{r.label}</span>
          <span className="sv-bar-t"><i style={{ width: `${(r.pct / max) * 100}%`, background: color }} /></span>
          <span className="sv-bar-v">{fmtPct(r.pct)}% <small>({fmt(r.n)})</small></span>
        </div>
      ))}
    </div>
  );
}

function Kpi({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="sv-kpi">
      <div className="sv-kpi-v">{value}</div>
      <div className="sv-kpi-l">{label}</div>
      {sub && <div className="sv-kpi-s">{sub}</div>}
    </div>
  );
}

function PBadge({ p, s, fmtP }: { p: number; s: (e: string, f: string) => string; fmtP: (p: number) => string }) {
  const k = significance(p);
  return (
    <span className={`sv-p sv-p-${k}`} data-testid="sv-p">
      p {p < 0.001 ? '< ' + fmtP(0.001) : '= ' + fmtP(p)} · {k === 'high' ? s('highly significant', 'بسیار معنادار') : k === 'yes' ? s('significant', 'معنادار') : s('not significant', 'معنادار نیست')}
    </span>
  );
}

// ------------------------------------------------------------------ results

function QuestionCard({ q, t, rows, w, lang }: { q: SurveyQuestion; t: Table; rows: number[]; w?: number[]; lang: string }) {
  const s = useSx();
  const fmt = useFmt();
  const n1 = NF(lang, 1);
  const n2 = NF(lang, 2);
  const cells = useMemo(() => questionCells(t, rows, q), [t, rows, q]);
  const ans = cells.filter((c) => toText(c) !== null);
  const wAns = w?.filter((_, i) => toText(cells[i]) !== null);
  const rate = rows.length ? (ans.length / rows.length) * 100 : 0;
  let body: ReactNode = null;
  if (q.type === 'single') {
    body = <Bars rows={frequencies(ans.map((c) => String(c).trim()), undefined, wAns)} fmtPct={n1} />;
  } else if (q.type === 'multi') {
    const m = multiFrequencies(ans.map((c) => String(c)), q.sep ?? ';', wAns);
    body = (
      <>
        <Bars rows={m.rows} fmtPct={n1} />
        <p className="sv-note">{s('Respondents could pick several options, so percentages add up to more than 100.', 'پاسخ‌دهنده می‌توانست چند گزینه انتخاب کند؛ پس جمع درصدها بیش از ۱۰۰ می‌شود.')}</p>
      </>
    );
  } else if (q.type === 'likert' || q.type === 'ordinal') {
    const l = q.type === 'ordinal' ? ordinal(q, cells, w) : likert(q, cells, w);
    body = l ? (
      <>
        <div className="sv-stats">
          <Kpi label={q.type === 'ordinal' ? s('Mean score', 'میانگین نمره') : s('Mean', 'میانگین')} value={n2(l.mean)} sub={`± ${n2(l.ci)}`} />
          <Kpi label={s('Median', 'میانه')} value={n1(l.median)} />
          <Kpi label={s('Std. dev.', 'انحراف معیار')} value={n2(l.sd)} />
          <Kpi label={s('Top-2 box', 'دو گزینهٔ بالا')} value={`${n1(l.top2)}%`} />
          <Kpi label={s('Bottom-2 box', 'دو گزینهٔ پایین')} value={`${n1(l.bottom2)}%`} />
        </div>
        <Bars rows={q.type === 'ordinal' ? l.dist : l.dist.map((d) => ({ ...d, label: fmt(Number(d.label)) }))} fmtPct={n1} />
        {q.reverse && <p className="sv-note">{s('Reverse-coded: the scale was flipped before analysis.', 'معکوس‌کدگذاری شده: مقیاس پیش از تحلیل برگردانده شده است.')}</p>}
      </>
    ) : null;
  } else if (q.type === 'nps') {
    const r = nps(cells, w);
    body = r ? (
      <>
        <div className="sv-stats">
          <Kpi label="NPS" value={<span data-testid="sv-nps">{n1(r.score)}</span>} sub={`± ${n1(r.ci)}`} />
          <Kpi label={s('Promoters (9–10)', 'مروّجان (۹–۱۰)')} value={`${n1(r.pP)}%`} sub={fmt(r.promoters)} />
          <Kpi label={s('Passives (7–8)', 'خنثی‌ها (۷–۸)')} value={`${n1(r.pM)}%`} sub={fmt(r.passives)} />
          <Kpi label={s('Detractors (0–6)', 'منتقدان (۰–۶)')} value={`${n1(r.pD)}%`} sub={fmt(r.detractors)} />
        </div>
        <div className="sv-stack" role="img" aria-label="NPS">
          <i className="d" style={{ width: `${r.pD}%` }} />
          <i className="p" style={{ width: `${r.pM}%` }} />
          <i className="g" style={{ width: `${r.pP}%` }} />
        </div>
        <Bars rows={r.dist.map((d) => ({ ...d, label: fmt(Number(d.label)) }))} fmtPct={n1} />
      </>
    ) : null;
  } else if (q.type === 'number') {
    const nums = cells.map(toNum);
    const v = nums.filter((x): x is number => x !== null);
    const sm = summarize(v, w?.filter((_, i) => nums[i] !== null));
    const h = histogram(v);
    body = sm ? (
      <>
        <div className="sv-stats">
          <Kpi label={s('Mean', 'میانگین')} value={n2(sm.mean)} sub={`± ${n2(sm.ci)}`} />
          <Kpi label={s('Median', 'میانه')} value={n2(sm.median)} />
          <Kpi label={s('Std. dev.', 'انحراف معیار')} value={n2(sm.sd)} />
          <Kpi label={s('Min – Max', 'کمینه – بیشینه')} value={`${n1(sm.min)} – ${n1(sm.max)}`} />
          <Kpi label={s('Quartiles', 'چارک‌ها')} value={`${n1(sm.q1)} | ${n1(sm.q3)}`} />
        </div>
        <Bars rows={h.map((b) => ({ label: `${n1(b.from)} – ${n1(b.to)}`, n: b.n, pct: (b.n / sm.n) * 100 }))} fmtPct={n1} />
      </>
    ) : null;
  } else if (q.type === 'text') {
    const texts = ans.map((c) => String(c).trim());
    const w = wordFrequencies(texts, 18);
    body = (
      <>
        <div className="sv-words">{w.map((x) => <span key={x.label} className="sv-word" style={{ fontSize: 11 + Math.min(10, (x.n / Math.max(1, w[0]?.n ?? 1)) * 10) }}>{x.label} <small>{fmt(x.n)}</small></span>)}</div>
        <details className="sv-details">
          <summary>{s('Show answers', 'نمایش پاسخ‌ها')} ({fmt(texts.length)})</summary>
          <ul className="sv-answers">{texts.slice(0, 60).map((x, i) => <li key={i}>{x}</li>)}</ul>
        </details>
      </>
    );
  }
  return (
    <section className="card sv-card" data-testid="sv-card">
      <header>
        <h3 dir="auto">{q.label}</h3>
        <span className="chip">{typeLabel(s)[q.type]}</span>
      </header>
      <div className="sv-meta">{fmt(ans.length)} / {fmt(rows.length)} {s('answered', 'پاسخ')} ({n1(rate)}%)</div>
      {ans.length === 0 ? <p className="sv-note">{s('No answers for this question.', 'پاسخی برای این پرسش نیست.')}</p> : body}
    </section>
  );
}

// ------------------------------------------------------------------ compare

function Compare({ sv, t, rows, w, lang }: { sv: Survey; t: Table; rows: number[]; w?: number[]; lang: string }) {
  const s = useSx();
  const fmt = useFmt();
  const n1 = NF(lang, 1);
  const n2 = NF(lang, 2);
  const fmtP = NF(lang, 3);
  const qs = sv.questions.filter((q) => q.type !== 'skip' && q.type !== 'text' && q.type !== 'multi');
  const segs = qs.filter(canSegment);
  const [aId, setA] = useState('');
  const [bId, setB] = useState('');
  const [mode, setMode] = useState<'means' | 'table'>('means');
  const [pct, setPct] = useState<'row' | 'col' | 'n'>('row');
  const a = qs.find((q) => q.id === aId) ?? qs.find(isNumeric) ?? qs[0];
  const b = segs.find((q) => q.id === bId && q.id !== a?.id) ?? segs.find((q) => q.id !== a?.id) ?? null;
  if (!a || !b) return <div className="empty-state compact"><p>{s('Comparing needs at least two answered questions of type choice, rating or NPS.', 'برای مقایسه حداقل به دو پرسش از نوع گزینه‌ای، طیف یا NPS نیاز است.')}</p></div>;
  const ca = questionCells(t, rows, a);
  const cb = questionCells(t, rows, b);
  const catsB = categories(b, cb);
  const numeric = isNumeric(a);
  const showMeans = numeric && mode === 'means';
  const gc = showMeans ? compareGroups(numericValues(a, ca), catsB, w) : null;
  const catsA = numeric ? (a.type === 'number' ? null : categories(a, ca)) : categories(a, ca);
  const xt = !showMeans && catsA ? crossTab(catsA, catsB, categoryOrder(a), categoryOrder(b), w) : null;
  const cnt = w ? n1 : fmt;
  const maxMean = gc ? Math.max(...gc.groups.map((g) => g.mean), 0.0001) : 1;
  return (
    <div className="sv-compare">
      <div className="sv-controls">
        <label>{s('Question', 'پرسش')}
          <select className="select" data-testid="cmp-a" value={a.id} onChange={(e) => setA(e.target.value)}>{qs.map((q) => <option key={q.id} value={q.id}>{q.label}</option>)}</select>
        </label>
        <label>{s('Split by', 'تفکیک بر اساس')}
          <select className="select" data-testid="cmp-b" value={b.id} onChange={(e) => setB(e.target.value)}>{segs.filter((q) => q.id !== a.id).map((q) => <option key={q.id} value={q.id}>{q.label}</option>)}</select>
        </label>
        {numeric && a.type !== 'number' && (
          <div className="seg" role="group">
            <button className={mode === 'means' ? 'active' : ''} onClick={() => setMode('means')}>{s('Means', 'میانگین‌ها')}</button>
            <button className={mode === 'table' ? 'active' : ''} data-testid="cmp-table" onClick={() => setMode('table')}>{s('Cross-tab', 'جدول متقاطع')}</button>
          </div>
        )}
        {!showMeans && (
          <div className="seg" role="group">
            {(['row', 'col', 'n'] as const).map((k) => <button key={k} className={pct === k ? 'active' : ''} onClick={() => setPct(k)}>{k === 'row' ? s('Row %', 'درصد سطری') : k === 'col' ? s('Column %', 'درصد ستونی') : s('Counts', 'تعداد')}</button>)}
          </div>
        )}
      </div>

      {showMeans && gc && (
        <section className="card sv-card" data-testid="cmp-means">
          <table className="sv-table">
            <thead><tr><th>{b.label}</th><th>n</th><th>{s('Mean', 'میانگین')}</th><th>{s('Std. dev.', 'انحراف معیار')}</th><th /></tr></thead>
            <tbody>
              {gc.groups.map((g) => (
                <tr key={g.label}>
                  <td dir="auto">{g.label}</td><td>{fmt(g.n)}</td><td><b>{n2(g.mean)}</b></td><td>{n2(g.sd)}</td>
                  <td className="sv-bar-t"><i style={{ width: `${(g.mean / maxMean) * 100}%` }} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          {gc.test ? (
            <p className="sv-test">
              {gc.test === 't' ? <>t({n1(gc.df)}) = {n2(gc.stat)}, {s("Cohen's d", 'اندازهٔ اثر d')} = {n2(gc.effect)}</> : <>F({fmt(gc.df)}, {fmt(gc.df2)}) = {n2(gc.stat)}, η² = {n2(gc.effect)}</>}{' '}
              <PBadge p={gc.p} s={s} fmtP={fmtP} />
            </p>
          ) : <p className="sv-note">{s('Each group needs at least two answers for a test.', 'برای آزمون، هر گروه دست‌کم دو پاسخ لازم دارد.')}</p>}
        </section>
      )}

      {!showMeans && (
        <section className="card sv-card" data-testid="cmp-xt">
          {!xt ? <p className="sv-note">{s('Not enough answers to build the table.', 'پاسخ کافی برای ساخت جدول نیست.')}</p> : (
            <>
              <div className="sv-scroll">
                <table className="sv-table sv-xt">
                  <thead><tr><th>{a.label} ╲ {b.label}</th>{xt.cols.map((c) => <th key={c} dir="auto">{c}</th>)}<th>{s('Total', 'جمع')}</th></tr></thead>
                  <tbody>
                    {xt.rows.map((r, i) => (
                      <tr key={r}>
                        <th dir="auto">{r}</th>
                        {xt.cols.map((c, j) => {
                          const v = xt.counts[i][j];
                          const share = pct === 'row' ? (xt.rowTotals[i] ? v / xt.rowTotals[i] : 0) : pct === 'col' ? (xt.colTotals[j] ? v / xt.colTotals[j] : 0) : xt.total ? v / xt.total : 0;
                          return <td key={c} style={{ background: `color-mix(in srgb, var(--accent) ${Math.round(share * 55)}%, transparent)` }}>{pct === 'n' ? cnt(v) : `${n1(share * 100)}%`}{pct !== 'n' && <small> ({cnt(v)})</small>}</td>;
                        })}
                        <td><b>{cnt(xt.rowTotals[i])}</b></td>
                      </tr>
                    ))}
                    <tr><th>{s('Total', 'جمع')}</th>{xt.colTotals.map((v, j) => <td key={j}><b>{cnt(v)}</b></td>)}<td><b>{cnt(xt.total)}</b></td></tr>
                  </tbody>
                </table>
              </div>
              <p className="sv-test">
                χ²({fmt(xt.df)}) = {n2(xt.chi2)}, {s("Cramér's V", 'V کرامر')} = {n2(xt.v)} <PBadge p={xt.p} s={s} fmtP={fmtP} />
              </p>
              {xt.lowExpected > 20 && <p className="sv-note warn">{s(`${Math.round(xt.lowExpected)}% of cells have an expected count below 5 — the test may be unreliable; merge small groups.`, `${fmt(Math.round(xt.lowExpected))}٪ از خانه‌ها مقدار مورد انتظار کمتر از ۵ دارند؛ آزمون ممکن است قابل‌اعتماد نباشد، گروه‌های کوچک را ادغام کنید.`)}</p>}
            </>
          )}
        </section>
      )}
    </div>
  );
}

// ------------------------------------------------------------- reliability

function Reliability({ sv, t, rows, w, lang }: { sv: Survey; t: Table; rows: number[]; w?: number[]; lang: string }) {
  const s = useSx();
  const fmt = useFmt();
  const n2 = NF(lang, 2);
  const fmtP = NF(lang, 3);
  const scale = sv.questions.filter((q) => q.type === 'likert' || q.type === 'ordinal');
  const numQ = sv.questions.filter(isNumeric);
  const [sel, setSel] = useState<string[] | null>(null);
  const chosen = scale.filter((q) => (sel ?? scale.map((x) => x.id)).includes(q.id));
  const rel = chosen.length >= 2 ? cronbach(chosen.map((q) => normalizedValues(q, questionCells(t, rows, q)))) : null;
  const vals = numQ.slice(0, 12).map((q) => numericValues(q, questionCells(t, rows, q)));
  const verdict = rel ? { excellent: s('Excellent', 'عالی'), good: s('Good', 'خوب'), acceptable: s('Acceptable', 'قابل قبول'), questionable: s('Questionable', 'مشکوک'), poor: s('Poor', 'ضعیف') }[rel.verdict] : '';
  return (
    <div className="sv-compare">
      <section className="card sv-card" data-testid="rel-card">
        <header><h3>{s("Reliability (Cronbach's α)", 'پایایی (آلفای کرونباخ)')}</h3></header>
        {scale.length < 2 ? <p className="sv-note">{s('Mark at least two questions as rating scales.', 'دست‌کم دو پرسش را از نوع «طیف» تعریف کنید.')}</p> : (
          <>
            <p className="sv-note">{s('Pick the items that measure one construct (e.g. satisfaction). Reverse-coded items are flipped automatically.', 'گویه‌هایی را انتخاب کنید که یک سازه را می‌سنجند (مثلاً رضایت). گویه‌های معکوس خودکار برگردانده می‌شوند.')}</p>
            <div className="sv-checks">
              {scale.map((q) => (
                <label key={q.id}><input type="checkbox" checked={chosen.includes(q)} onChange={(e) => setSel((cur) => { const base = cur ?? scale.map((x) => x.id); return e.target.checked ? [...base, q.id] : base.filter((x) => x !== q.id); })} /> {q.label}</label>
              ))}
            </div>
            {rel ? (
              <>
                <div className="sv-stats">
                  <Kpi label="α" value={<span data-testid="sv-alpha">{n2(rel.alpha)}</span>} sub={verdict} />
                  <Kpi label={s('Items', 'گویه‌ها')} value={fmt(rel.items)} />
                  <Kpi label={s('Complete respondents', 'پاسخ‌دهندهٔ کامل')} value={fmt(rel.n)} />
                </div>
                {w && <p className="sv-note">{s('Reliability (α) and correlations are computed without weights.', 'پایایی (α) و همبستگی‌ها بدون وزن محاسبه می‌شوند.')}</p>}
                <table className="sv-table">
                  <thead><tr><th>{s('Item', 'گویه')}</th><th>{s('α if dropped', 'α با حذف گویه')}</th></tr></thead>
                  <tbody>{chosen.map((q, i) => <tr key={q.id}><td dir="auto">{q.label}</td><td className={rel.ifDeleted[i] > rel.alpha + 0.005 ? 'sv-up' : ''}>{n2(rel.ifDeleted[i])}</td></tr>)}</tbody>
                </table>
              </>
            ) : <p className="sv-note">{s('Not enough complete respondents (at least 3 who answered every selected item).', 'پاسخ‌دهندهٔ کامل کافی نیست (دست‌کم ۳ نفر که به همهٔ گویه‌ها پاسخ داده‌اند).')}</p>}
          </>
        )}
      </section>

      {chosen.length >= 2 && <CompositeCard sv={sv} t={t} rows={rows} w={w} items={chosen} lang={lang} />}

      <section className="card sv-card">
        <header><h3>{s('Correlations (Pearson r)', 'همبستگی‌ها (r پیرسون)')}</h3></header>
        {numQ.length < 2 ? <p className="sv-note">{s('Needs two or more numeric questions.', 'دو پرسش عددی یا بیشتر لازم است.')}</p> : (
          <div className="sv-scroll">
            <table className="sv-table sv-corr" data-testid="corr">
              <thead><tr><th />{numQ.slice(0, 12).map((q) => <th key={q.id} dir="auto" title={q.label}>{q.label.length > 14 ? q.label.slice(0, 13) + '…' : q.label}</th>)}</tr></thead>
              <tbody>
                {numQ.slice(0, 12).map((q, i) => (
                  <tr key={q.id}>
                    <th dir="auto">{q.label}</th>
                    {numQ.slice(0, 12).map((q2, j) => {
                      if (i === j) return <td key={q2.id} className="sv-diag">1</td>;
                      const c = pearson(vals[i], vals[j]);
                      if (!c) return <td key={q2.id}>–</td>;
                      const col = c.r >= 0 ? 'var(--accent)' : 'var(--danger)';
                      return <td key={q2.id} title={`n = ${c.n}, p = ${fmtP(c.p)}`} style={{ background: `color-mix(in srgb, ${col} ${Math.round(Math.abs(c.r) * 60)}%, transparent)` }}>{n2(c.r)}{c.p < 0.05 ? '*' : ''}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="sv-note">* p &lt; 0.05</p>
      </section>
    </div>
  );
}

// -------------------------------------------------------------------- setup

function Setup({ sv, t, tables, lang }: { sv: Survey; t: Table | undefined; tables: Table[]; lang: string }) {
  const s = useSx();
  const [editing, setEditing] = useState<string | null>(null);
  const eq = sv.questions.find((x) => x.id === editing);
  const TL = typeLabel(s);
  const patchQ = (id: string, p: Partial<SurveyQuestion>) => updateSurvey(sv.id, { questions: sv.questions.map((q) => (q.id === id ? { ...q, ...p } : q)) });
  const cols = t?.columns.map((c) => c.name) ?? [];
  const [optsFor, setOptsFor] = useState<string | null>(null);
  const oq = sv.questions.find((x) => x.id === optsFor);
  const move = (i: number, d: number) => { const qs = [...sv.questions]; const j = i + d; if (j < 0 || j >= qs.length) return; [qs[i], qs[j]] = [qs[j], qs[i]]; updateSurvey(sv.id, { questions: qs }); };
  const remove = (id: string) => updateSurvey(sv.id, { questions: sv.questions.filter((x) => x.id !== id) });
  const addQuestion = () => {
    if (!t) return;
    let n = sv.questions.length + 1;
    while (t.columns.some((c) => c.name === `Q${n}`)) n++;
    const name = `Q${n}`;
    if (!addColumn(t.name, name, 'integer')) return;
    updateSurvey(sv.id, { questions: [...sv.questions, { id: uid('q'), col: name, label: name, type: 'likert', min: 1, max: 5 }] });
  };
  /** A column that holds no answers yet follows the question type, so typed codes are stored correctly. */
  const syncColumn = (q: SurveyQuestion, ty: QType) => {
    if (!t) return;
    const ci = t.columns.findIndex((c) => c.name === q.col);
    if (ci < 0 || t.rows.some((r) => toText(r[ci]) !== null) || ty === 'skip') return;
    const want = colTypeFor(ty);
    if (t.columns[ci].type !== want) changeColumnType(t.name, ci, want);
  };
  return (
    <div className="sv-setup">
      {t && (
        <details className="sv-how" data-testid="sv-how" open={sv.questions.filter((q) => q.type !== 'skip').length === 0}>
          <summary>{s('How a survey works here', 'نظرسنجی اینجا چطور کار می‌کند؟')}</summary>
          <ol>
            <li>{s(`The questions are the columns of the table “${t.name}”. Each row of that table is one respondent. Add a question below (+ Add question) and it becomes a new column.`, `پرسش‌ها همان ستون‌های جدول «${t.name}» هستند و هر ردیف آن یک پاسخ‌دهنده است. با «+ افزودن پرسش» (پایین) یک پرسش، یعنی یک ستون تازه، اضافه می‌شود.`)}</li>
            <li>{s('Answers are saved as new rows of that table: type them in the Data entry tab (one form per respondent), import a file, or edit the table directly in Data.', 'پاسخ‌ها به‌صورت ردیف‌های تازهٔ همان جدول ذخیره می‌شوند: در زبانهٔ «ورود داده» (هر بار یک فرم)، با وارد کردن فایل، یا ویرایش مستقیم جدول در بخش داده.')}</li>
            <li>{s('Scans are optional: in Data entry you can open photos of paper forms next to the form, so you can read the answers off the image while typing. They are never stored in the project.', 'اسکن اختیاری است: در «ورود داده» می‌توانید عکس فرم‌های کاغذی را کنار فرم باز کنید و پاسخ‌ها را از روی تصویر تایپ کنید. تصاویر در پروژه ذخیره نمی‌شوند.')}</li>
            <li>{s('Results, charts, the dashboard and the report are built from that table, so they appear as soon as there are answers.', 'نتایج، نمودارها، داشبورد و گزارش از همین جدول ساخته می‌شوند و با اولین پاسخ‌ها ظاهر می‌شوند.')}</li>
          </ol>
          <button className="btn sm" data-testid="sv-how-data" onClick={() => { selectTable(t.name); setView('data'); }}>{s('Open the responses table', 'باز کردن جدول پاسخ‌ها')}</button>
        </details>
      )}
      <div className="sv-controls">
        <label>{s('Responses table (one row per respondent)', 'جدول پاسخ‌ها (هر ردیف یک پاسخ‌دهنده)')}
          <select className="select" data-testid="sv-table" value={sv.table} onChange={(e) => {
            const nt = tables.find((x) => x.name === e.target.value);
            if (nt) updateSurvey(sv.id, { table: nt.name, questions: detectQuestions(nt, () => uid('q')), filter: undefined });
          }}>
            {!t && <option value={sv.table}>{sv.table} ({s('missing', 'پیدا نشد')})</option>}
            {tables.map((x) => <option key={x.name} value={x.name}>{x.name}</option>)}
          </select>
        </label>
        {t && <button className="btn" data-testid="sv-redetect" onClick={() => updateSurvey(sv.id, { questions: detectQuestions(t, () => uid('q')) })}>{s('Re-detect question types', 'تشخیص دوبارهٔ نوع پرسش‌ها')}</button>}
        <button className="btn" data-testid="sv-open-data" onClick={() => { if (t) selectTable(t.name); setView('data'); }}>{s('Edit / add responses in Data', 'ویرایش یا افزودن پاسخ‌ها در بخش داده')}</button>
      </div>
      {!t ? <p className="sv-note warn">{s('The responses table was deleted or renamed. Pick another table.', 'جدول پاسخ‌ها حذف یا تغییر نام داده شده است. جدول دیگری انتخاب کنید.')}</p> : (
        <div className="sv-scroll">
          <table className="sv-table sv-qs" data-testid="sv-qs">
            <thead><tr><th>{s('Column', 'ستون')}</th><th>{s('Question text', 'متن پرسش')}</th><th>{s('Type', 'نوع')}</th><th>{s('Scale', 'مقیاس')}</th><th>{s('Reverse', 'معکوس')}</th><th>{s('Weight', 'وزن')}</th><th /></tr></thead>
            <tbody>
              {sv.questions.map((q) => (
                <tr key={q.id} className={q.type === 'skip' ? 'sv-skip' : ''}>
                  <td dir="auto">{q.col}{!cols.includes(q.col) && <span className="chip"> ⚠</span>}</td>
                  <td><input className="input" dir="auto" aria-label={s('Question text', 'متن پرسش')} value={q.label} onChange={(e) => patchQ(q.id, { label: e.target.value })} /></td>
                  <td><select className="select" aria-label={s('Type', 'نوع')} value={q.type} onChange={(e) => { const ty = e.target.value as QType; const vals = ty === 'ordinal' && !q.scores ? distinctAnswers(t as Table, q.col) : []; syncColumn(q, ty); if (ty === 'ordinal' && !q.scores && vals.length === 0) setEditing(q.id); patchQ(q.id, { type: ty, ...(ty === 'likert' && q.min === undefined ? { min: 1, max: 5 } : {}), ...(ty === 'ordinal' && !q.scores ? { scores: matchPreset(vals)?.scores ?? defaultScores(vals) } : {}) }); }}>{Q_TYPES.map((k) => <option key={k} value={k}>{TL[k]}</option>)}</select></td>
                  <td>
                    {q.type === 'likert' && (() => { const [lo, hi] = scaleRange(q); return (
                      <span className="sv-scale"><input className="input" type="number" aria-label="min" value={lo} onChange={(e) => patchQ(q.id, { min: Number(e.target.value) })} /> – <input className="input" type="number" aria-label="max" value={hi} onChange={(e) => patchQ(q.id, { max: Number(e.target.value) })} /></span>
                    ); })()}
                    {(q.type === 'likert' || q.type === 'nps') && <span className="sv-anch-in"><input className="input" dir="auto" aria-label={s('Caption under the low end', 'عنوان زیر کمترین مقدار')} placeholder={s('Low end', 'کمترین')} value={q.anchors?.[0] ?? ''} onChange={(e) => patchQ(q.id, { anchors: [e.target.value, q.anchors?.[1] ?? ''] })} /><input className="input" dir="auto" aria-label={s('Caption under the high end', 'عنوان زیر بیشترین مقدار')} placeholder={s('High end', 'بیشترین')} value={q.anchors?.[1] ?? ''} onChange={(e) => patchQ(q.id, { anchors: [q.anchors?.[0] ?? '', e.target.value] })} /></span>}
                    {q.type === 'ordinal' && <button className="btn sm" data-testid="sv-scores" onClick={() => setEditing(q.id)}>{s('Scores', 'نمره‌ها')} ({Object.keys(q.scores ?? {}).length})</button>}
                    {(q.type === 'single' || q.type === 'multi') && <button className="btn sm" data-testid="sv-options" onClick={() => setOptsFor(q.id)}>{s('Options', 'گزینه‌ها')} ({optionsOf(q, t).length})</button>}
                    {q.type === 'multi' && <input className="input sv-sep" aria-label={s('Separator', 'جداکننده')} title={s('Separator between options in one cell', 'جداکنندهٔ گزینه‌ها در یک خانه')} value={q.sep ?? ';'} onChange={(e) => patchQ(q.id, { sep: e.target.value || ';' })} />}
                  </td>
                  <td>{(q.type === 'likert' || q.type === 'ordinal') && <input type="checkbox" aria-label={s('Reverse-coded', 'معکوس')} checked={!!q.reverse} onChange={(e) => patchQ(q.id, { reverse: e.target.checked })} />}</td>
                  <td>{(q.type === 'likert' || q.type === 'ordinal' || q.type === 'nps') && <input className="input" type="number" min={0} step={0.5} style={{ width: 64, minWidth: 0 }} aria-label={s('Weight', 'وزن')} value={q.weight ?? 1} onChange={(e) => patchQ(q.id, { weight: Math.max(0, Number(e.target.value)) })} />}</td>
                  <td className="sv-rowtools"><button className="btn ghost sm" aria-label={s('Move up', 'بالا')} disabled={sv.questions.indexOf(q) === 0} onClick={() => move(sv.questions.indexOf(q), -1)}>↑</button><button className="btn ghost sm" aria-label={s('Move down', 'پایین')} disabled={sv.questions.indexOf(q) === sv.questions.length - 1} onClick={() => move(sv.questions.indexOf(q), 1)}>↓</button><button className="btn ghost sm" aria-label={s('Remove question', 'حذف پرسش')} onClick={() => remove(q.id)}>✕</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <WeightsPanel sv={sv} t={t} lang={lang} />
      <DesignPanel sv={sv} lang={lang} />
      {t && <div><button className="btn" data-testid="sv-addq" onClick={addQuestion}>{s('+ Add question', '+ افزودن پرسش')}</button></div>}
      {oq && t && <OptionsEditor q={oq} initial={optionsOf(oq, t)} onClose={() => setOptsFor(null)} onSave={(o) => { patchQ(oq.id, { options: o }); setOptsFor(null); }} />}
      {eq && t && <ScoreEditor q={eq} values={distinctAnswers(t, eq.col)} lang={lang} onClose={() => setEditing(null)} onSave={(scores) => { patchQ(eq.id, { scores }); setEditing(null); }} />}
    </div>
  );
}

// ---------------------------------------------------------------------- view

export function SurveyView() {
  const s = useSx();
  const lang = useStore((x) => x.lang);
  const fmt = useFmt();
  const n1 = NF(lang, 1);
  const n2 = NF(lang, 2);
  const surveys = useStore((x) => x.surveys);
  const activeId = useStore((x) => x.activeSurveyId);
  const tables = useStore((x) => x.tables);
  const tablesVersion = useStore((x) => x.tablesVersion);
  const sv = surveys.find((x) => x.id === activeId) ?? surveys[0] ?? null;
  const [tab, setTab] = useState<Tab>('results');
  const [newOpen, setNewOpen] = useState(false);
  const [paperOpen, setPaperOpen] = useState(false);
  const [editRow, setEditRow] = useState<{ table: string; row: number } | null>(null);
  const t = sv ? tables.find((x) => x.name === sv.table) : undefined;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const rows = useMemo(() => (sv && t ? respondentRows(t, sv) : []), [sv, t, tablesVersion]);
  const wi = useMemo(() => (sv && t ? respondentWeights(t, sv, rows) : null), [sv, t, rows, tablesVersion]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const flaggedN = useMemo(() => (sv && t && sv.checks?.length ? validateResponses(t, sv).failed.length : 0), [sv, t, tablesVersion]);

  const create = (table: Table) => {
    const questions = detectQuestions(table, () => uid('q'));
    newSurvey({ name: s('Survey: ', 'نظرسنجی: ') + table.name, table: table.name, questions });
    setNewOpen(false);
    setTab('results');
  };
  const createPaper = (name: string) => {
    const serial = s('Form no.', 'شمارهٔ فرم');
    const [tname] = addTables([blankTable(name, serial, [])]);
    newSurvey({ name, table: tname, questions: [{ id: uid('q'), col: serial, label: serial, type: 'skip' }], idCol: serial });
    setPaperOpen(false);
    setTab('setup');
  };

  if (!sv) {
    return (
      <div className="empty-state" data-testid="sv-empty">
        <Icon name="chartBar" size={40} />
        <h2>{s('Surveys', 'نظرسنجی‌ها')}</h2>
        <p>{s('Import or paste your responses as a table (one row per respondent, one column per question) in the Data section, then create a survey on it to get frequencies, NPS, cross-tabs with significance tests, group comparisons and reliability.', 'پاسخ‌ها را به‌صورت جدول (هر ردیف یک پاسخ‌دهنده، هر ستون یک پرسش) در بخش داده وارد یا الصاق کنید، سپس روی آن یک نظرسنجی بسازید تا فراوانی، NPS، جدول متقاطع با آزمون معناداری، مقایسهٔ گروه‌ها و پایایی را ببینید.')}</p>
        <div className="sv-empty-actions">
          <button className="btn" data-testid="sv-new" disabled={tables.length === 0} onClick={() => setNewOpen(true)}><Icon name="plus" size={16} /> {s('New survey from a table', 'نظرسنجی جدید از روی جدول')}</button>
          <button className="btn primary" style={{ whiteSpace: 'normal', maxWidth: '100%' }} data-testid="sv-paper" onClick={() => setPaperOpen(true)}>{s('New paper questionnaire (design + data entry)', 'پرسشنامهٔ کاغذی جدید (طراحی + ورود داده)')}</button>
          <button className="btn ghost" data-testid="sv-guide0" onClick={() => openGuide('sv-overview')}>{s('How it works', 'راهنما')}</button>
          <button className="btn" onClick={() => setView('data')}>{s('Go to Data', 'رفتن به بخش داده')}</button>
        </div>
        {newOpen && <TablePicker tables={tables} onPick={create} onClose={() => setNewOpen(false)} />}
        {paperOpen && <NewPaperSurvey taken={tables.map((x) => x.name)} onCreate={createPaper} onClose={() => setPaperOpen(false)} />}
      </div>
    );
  }

  const answeredAvg = (() => {
    const act = sv.questions.filter((q) => q.type !== 'skip');
    if (!t || !act.length || !rows.length) return 0;
    return (act.reduce((sum, q) => sum + questionCells(t, rows, q).filter((c) => toText(c) !== null).length, 0) / (act.length * rows.length)) * 100;
  })();
  const filterQ = sv.filter ? sv.questions.find((q) => q.col === sv.filter!.col) : undefined;
  const filterOptions = filterQ && t ? frequencies(questionCells(t, t.rows.map((_, i) => i), filterQ).map(toText).filter((x): x is string => x !== null)).map((f) => f.label) : [];
  const askDelete = () => askConfirm({ title: s('Delete survey', 'حذف نظرسنجی'), message: s(`Delete "${sv.name}"? The responses table stays.`, `«${sv.name}» حذف شود؟ جدول پاسخ‌ها می‌ماند.`), confirmLabel: s('Delete', 'حذف'), danger: true, onConfirm: () => deleteSurvey(sv.id) });

  return (
    <div className="survey">
      <RibbonAside><UndoBar section="surveys" /></RibbonAside>
      <RibbonTab id="sv-home" label={s('Survey', 'نظرسنجی')} order={10}>
        <RibbonGroup label={s('Current survey', 'نظرسنجی جاری')}>
          <div className="rb-fields">
            <select className="select" aria-label={s('Select survey', 'انتخاب نظرسنجی')} data-testid="sv-select" value={sv.id} dir="auto" onChange={(e) => setActiveSurvey(e.target.value)}>
              {surveys.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
            <input className="input" dir="auto" aria-label={s('Survey name', 'نام نظرسنجی')} data-testid="sv-name" value={sv.name} onChange={(e) => updateSurvey(sv.id, { name: e.target.value })} />
          </div>
        </RibbonGroup>
        <RibbonGroup label={s('Surveys', 'نظرسنجی‌ها')}>
          <RibbonBtn icon="plus" label={s('New survey', 'نظرسنجی جدید')} data-testid="sv-new" onClick={() => setNewOpen(true)} />
          <RibbonBtn glyph="✎" label={s('New paper questionnaire', 'پرسشنامهٔ کاغذی')} data-testid="sv-paper" title={s('New paper questionnaire', 'پرسشنامهٔ کاغذی جدید')} onClick={() => setPaperOpen(true)} />
          <RibbonBtn icon="trash" label={s('Delete', 'حذف')} title={s('Delete survey', 'حذف نظرسنجی')} data-testid="sv-del" onClick={askDelete} />
        </RibbonGroup>
        <RibbonGroup label={s('Create from results', 'ساخت از نتایج')}>
          <RibbonBtn icon="file" label={s('Create report', 'ساخت گزارش')} data-testid="sv-report" disabled={!(t && sv.questions.length > 0 && rows.length > 0)} onClick={() => { if (createSurveyReport(sv.id)) toast('success', s('Report created.', 'گزارش ساخته شد.')); }} />
          <RibbonBtn icon="present" label={s('Create presentation', 'ساخت ارائه')} data-testid="sv-pres" disabled={!(t && sv.questions.length > 0 && rows.length > 0)} title={s('Build a ready presentation from the survey results', 'ساخت ارائهٔ آماده از نتایج نظرسنجی')} onClick={() => {
            const ok = createSurveyPresentation(sv.id, {
              respondents: s('Respondents', 'پاسخ‌دهندگان'), score: s('Overall score', 'نمرهٔ کلی'), nps: 'NPS',
              by: (q: string) => s(`Score by ${q}`, `نمرهٔ کلی بر حسب ${q}`), summary: s('Summary', 'خلاصه'), dash: s('Dashboard', 'داشبورد'),
              slides: { subtitle: (n: number) => s(`${n} respondents`, `${n} پاسخ‌دهنده`), keys: s('Key numbers', 'اعداد کلیدی'), suffix: s('Presentation', 'ارائه') },
            });
            if (ok) toast('success', s('Presentation created.', 'ارائه ساخته شد.')); else toast('error', s('There are no valid answers yet.', 'هنوز پاسخ معتبری وجود ندارد.'));
          }} />
        </RibbonGroup>
        <RibbonGroup label={s('Help', 'راهنما')}>
          <RibbonBtn glyph="?" label={s('Survey guide', 'راهنمای نظرسنجی')} data-testid="sv-guide" onClick={() => openGuide('sv-overview')} />
        </RibbonGroup>
      </RibbonTab>
      <div className="sv-head">
        <Kpi label={s('Respondents', 'پاسخ‌دهندگان')} value={<span data-testid="sv-n">{fmt(rows.length)}</span>} sub={t && rows.length !== t.rows.length ? `${s('of', 'از')} ${fmt(t.rows.length)}` : undefined} />
        <Kpi label={s('Questions', 'پرسش‌ها')} value={fmt(sv.questions.filter((q) => q.type !== 'skip').length)} />
        <Kpi label={s('Avg. completion', 'میانگین تکمیل')} value={`${n1(answeredAvg)}%`} />
        {wi && <Kpi label={s('Weighted · effective n', 'وزنی · نمونهٔ مؤثر')} value={<span data-testid="sv-neff">{n1(wi.ne)}</span>} sub={`${s('design effect', 'اثر طرح')} ${n2(wi.deff)}`} />}
        {!!sv.checks?.length && t && <Kpi label={sv.excludeFailed ? s('Excluded (failed checks)', 'کنارگذاشته (ناقص)') : s('Flagged (failed checks)', 'نشان‌شده (ناقص)')} value={<span data-testid="sv-flagged">{fmt(flaggedN)}</span>} />}
        <div className="sv-filter">
          <label>{s('Filter respondents', 'فیلتر پاسخ‌دهندگان')}
            <select className="select" data-testid="sv-filter-col" value={sv.filter?.col ?? ''} onChange={(e) => updateSurvey(sv.id, { filter: e.target.value ? { col: e.target.value, values: [] } : undefined })}>
              <option value="">{s('— everyone —', '— همه —')}</option>
              {sv.questions.filter((q) => q.type === 'single' || q.type === 'ordinal' || q.type === 'likert').map((q) => <option key={q.id} value={q.col}>{q.label}</option>)}
            </select>
          </label>
          {sv.filter && (
            <span className="sv-chips">
              {filterOptions.slice(0, 30).map((v) => {
                const on = sv.filter!.values.includes(v);
                return <button key={v} className={`chip sv-chip${on ? ' on' : ''}`} aria-pressed={on} onClick={() => updateSurvey(sv.id, { filter: { col: sv.filter!.col, values: on ? sv.filter!.values.filter((x) => x !== v) : [...sv.filter!.values, v] } })}>{v}</button>;
              })}
            </span>
          )}
        </div>
      </div>

      <div className="seg sv-tabs" role="tablist">
        {([['setup', s('Questions', 'پرسش‌ها')], ['entry', s('Data entry', 'ورود داده')], ['import', s('Import', 'درون‌ریزی')], ['quality', s('Verification', 'راستی‌آزمایی')], ['results', s('Results', 'نتایج')], ['compare', s('Compare', 'مقایسه')], ['reliability', s('Reliability & scores', 'پایایی، نمره و همبستگی')], ['publish', s('Publish results', 'انتشار نتایج')]] as [Tab, string][]).map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'active' : ''} data-testid={`sv-tab-${k}`} onClick={() => setTab(k)}>{label}</button>
        ))}
      </div>

      <div className="sv-body">
        {tab === 'setup' && <Setup sv={sv} t={t} tables={tables} lang={lang} />}
        {tab !== 'setup' && tab !== 'entry' && tab !== 'import' && !t && <p className="sv-note warn">{s('The responses table is missing — open the Questions tab and pick one.', 'جدول پاسخ‌ها پیدا نشد — در زبانهٔ «پرسش‌ها» جدول را انتخاب کنید.')}</p>}
        {tab !== 'setup' && tab !== 'entry' && tab !== 'import' && tab !== 'publish' && tab !== 'quality' && t && rows.length === 0 && <p className="sv-note warn">{s('No respondents match (the table is empty or the filter excludes everyone).', 'هیچ پاسخ‌دهنده‌ای نیست (جدول خالی است یا فیلتر همه را حذف کرده).')}</p>}
        {tab === 'results' && t && rows.length > 0 && (
          <div className="sv-grid">{sv.questions.filter((q) => q.type !== 'skip').map((q) => <QuestionCard key={q.id} q={q} t={t} rows={rows} w={wi?.w} lang={lang} />)}</div>
        )}
        {tab === 'compare' && t && rows.length > 0 && <Compare sv={sv} t={t} rows={rows} w={wi?.w} lang={lang} />}
        {tab === 'reliability' && t && rows.length > 0 && <Reliability sv={sv} t={t} rows={rows} w={wi?.w} lang={lang} />}
        {tab === 'import' && <ImportTab sv={sv} tables={tables} />}
        {tab === 'publish' && t && <PublishTab sv={sv} t={t} tables={tables} />}
        {tab === 'entry' && <EntryTab sv={sv} tables={tables} editRow={editRow} onEditDone={() => setEditRow(null)} onSetup={() => setTab('setup')} />}
        {tab === 'quality' && t && <DataChecks sv={sv} t={t} tables={tables} onEdit={(table, row) => { setEditRow({ table, row }); setTab('entry'); }} />}
        {tab === 'quality' && t && <QualityTab sv={sv} t={t} lang={lang} />}
      </div>
      {newOpen && <TablePicker tables={tables} onPick={create} onClose={() => setNewOpen(false)} />}
      {paperOpen && <NewPaperSurvey taken={tables.map((x) => x.name)} onCreate={createPaper} onClose={() => setPaperOpen(false)} />}
    </div>
  );
}

function TablePicker({ tables, onPick, onClose }: { tables: Table[]; onPick: (t: Table) => void; onClose: () => void }) {
  const s = useSx();
  const fmt = useFmt();
  return (
    <Modal title={s('Which table holds the responses?', 'پاسخ‌ها در کدام جدول است؟')} onClose={onClose} narrow>
      {tables.length === 0 ? <p>{s('There are no tables yet. Import your responses in the Data section first.', 'هنوز جدولی نیست. ابتدا پاسخ‌ها را در بخش داده وارد کنید.')}</p> : (
        <ul className="sv-pick">
          {tables.map((x) => <li key={x.name}><button className="btn" data-testid="sv-pick" onClick={() => onPick(x)}>{x.name} <small>({fmt(x.rows.length)} × {fmt(x.columns.length)})</small></button></li>)}
        </ul>
      )}
    </Modal>
  );
}

function OptionsEditor({ q, initial, onSave, onClose }: { q: SurveyQuestion; initial: string[]; onSave: (o: string[]) => void; onClose: () => void }) {
  const s = useSx();
  const [text, setText] = useState(initial.join('\n'));
  const list = [...new Set(text.split('\n').map((x) => x.trim()).filter(Boolean))];
  return (
    <Modal title={`${s('Options', 'گزینه‌ها')}: ${q.label}`} onClose={onClose} narrow
      footer={<><button className="btn" onClick={onClose}>{s('Cancel', 'انصراف')}</button><button className="btn primary" data-testid="opt-save" onClick={() => onSave(list)}>{s('Save', 'ذخیره')}</button></>}>
      <p className="sv-note">{s('One option per line, in the order printed on the paper form. During data entry you type the option number (1 for the first line…).', 'هر گزینه در یک خط، به ترتیبی که روی برگهٔ کاغذی چاپ شده است. هنگام ورود داده شمارهٔ گزینه را می‌زنید (۱ برای خط اول…).')}</p>
      <textarea className="input" dir="auto" rows={8} data-testid="opt-text" style={{ width: '100%' }} value={text} onChange={(e) => setText(e.target.value)} />
    </Modal>
  );
}
