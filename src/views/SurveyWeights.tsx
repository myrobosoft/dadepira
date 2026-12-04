// Respondent weights: pick a weight column, or rake the sample to population shares.
import { useMemo } from 'react';
import { useSx } from '../components/sheet/sxText';
import { frequencies, questionCells, respondentRows, respondentWeights, toText } from '../core/survey';
import type { Survey, SurveyWeights } from '../core/survey';
import type { Table } from '../core/types';
import { updateSurvey } from '../store/actions';

const NF = (lang: string, d = 1) => {
  const f = new Intl.NumberFormat(lang === 'fa' ? 'fa-IR' : 'en-US', { maximumFractionDigits: d });
  return (x: number) => f.format(x);
};

type Mode = 'none' | 'col' | 'rake';

export function WeightsPanel({ sv, t, lang }: { sv: Survey; t: Table | undefined; lang: string }) {
  const s = useSx();
  const n1 = NF(lang, 1);
  const n2 = NF(lang, 2);
  const cfg = sv.weights;
  const mode: Mode = !cfg ? 'none' : cfg.col !== undefined ? 'col' : 'rake';
  const set = (w: SurveyWeights | undefined) => updateSurvey(sv.id, { weights: w });
  const choice = sv.questions.filter((q) => q.type === 'single' || q.type === 'ordinal');
  const info = useMemo(() => (t && cfg ? respondentWeights(t, sv) : null), [t, sv, cfg]);
  // unweighted shares of each answer, to show next to the targets
  const sample = useMemo(() => {
    const out = new Map<string, { label: string; n: number; pct: number }[]>();
    if (!t || !cfg?.margins) return out;
    const rows = respondentRows(t, { ...sv, weights: undefined });
    for (const m of cfg.margins) {
      const q = sv.questions.find((x) => x.col === m.col);
      if (!q) continue;
      const vals = questionCells(t, rows, q).map(toText).filter((x): x is string => x !== null);
      out.set(m.col, frequencies(vals));
    }
    return out;
  }, [t, sv, cfg]);

  const setMode = (m: Mode) => {
    if (m === 'none') set(undefined);
    else if (m === 'col') set({ col: t?.columns.find((c) => c.type !== 'text')?.name ?? t?.columns[0]?.name ?? '', trim: cfg?.trim });
    else set({ margins: cfg?.margins ?? [], trim: cfg?.trim });
  };
  const setMargin = (i: number, patch: Partial<NonNullable<SurveyWeights['margins']>[number]>) =>
    set({ ...cfg, margins: (cfg?.margins ?? []).map((m, k) => (k === i ? { ...m, ...patch } : m)) });
  const unused = choice.filter((q) => !cfg?.margins?.some((m) => m.col === q.col));

  return (
    <section className="card sv-weights" data-testid="sv-weights">
      <header><h3>{s('Respondent weights', 'وزن پاسخ‌دهندگان')}</h3></header>
      <p className="sv-note">{s(
        'When the people who answered do not look like the population (for example more women than in reality), weights make each group count in its true proportion. All percentages, means, NPS, cross-tabs and comparisons then use them.',
        'وقتی کسانی که پاسخ داده‌اند شبیه جامعه نیستند (مثلاً زنان بیشتر از واقعیت)، وزن‌ها هر گروه را به نسبت واقعی‌اش حساب می‌کنند. همهٔ درصدها، میانگین‌ها، NPS، جدول‌های متقاطع و مقایسه‌ها از آن‌ها استفاده می‌کنند.',
      )}</p>
      <div className="seg" role="group">
        {([['none', s('No weights', 'بدون وزن')], ['rake', s('Match the population', 'تطبیق با جامعه')], ['col', s('Weight column', 'ستون وزن')]] as [Mode, string][]).map(([k, label]) => (
          <button key={k} data-testid={`w-mode-${k}`} className={mode === k ? 'active' : ''} onClick={() => setMode(k)}>{label}</button>
        ))}
      </div>

      {mode === 'col' && t && (
        <label className="sv-field">{s('Column with each respondent\'s weight', 'ستونِ وزن هر پاسخ‌دهنده')}
          <select className="select" data-testid="w-col" value={cfg?.col ?? ''} onChange={(e) => set({ ...cfg, col: e.target.value })}>
            {t.columns.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
          </select>
          <small className="sv-note">{s('Respondents without a positive number there are left out of the analysis.', 'پاسخ‌دهندگانی که آنجا عدد مثبت ندارند از تحلیل کنار می‌روند.')}</small>
        </label>
      )}

      {mode === 'rake' && t && (
        <>
          {(cfg?.margins ?? []).map((m, i) => {
            const q = sv.questions.find((x) => x.col === m.col);
            const rows = sample.get(m.col) ?? [];
            const sum = rows.reduce((a, r) => a + (m.targets[r.label] ?? 0), 0);
            return (
              <div key={m.col} className="sv-margin" data-testid="w-margin">
                <div className="sv-margin-h">
                  <b dir="auto">{q?.label ?? m.col}</b>
                  <button className="btn ghost sm" onClick={() => setMargin(i, { targets: Object.fromEntries(rows.map((r) => [r.label, Math.round(r.pct * 10) / 10])) })}>{s('Start from the sample', 'شروع از نمونه')}</button>
                  <button className="btn ghost sm" aria-label={s('Remove', 'حذف')} onClick={() => set({ ...cfg, margins: (cfg?.margins ?? []).filter((_, k) => k !== i) })}>×</button>
                </div>
                <table className="sv-table">
                  <thead><tr><th>{s('Answer', 'پاسخ')}</th><th>{s('In the sample %', 'در نمونه ٪')}</th><th>{s('In the population %', 'در جامعه ٪')}</th></tr></thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.label}>
                        <td dir="auto">{r.label}</td>
                        <td>{n1(r.pct)}</td>
                        <td><input className="input" type="number" min={0} step={0.1} style={{ width: 90 }} data-testid="w-target" value={m.targets[r.label] ?? ''} onChange={(e) => {
                          const targets = { ...m.targets };
                          if (e.target.value === '') delete targets[r.label]; else targets[r.label] = Number(e.target.value);
                          setMargin(i, { targets });
                        }} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className={`sv-note${Math.abs(sum - 100) > 0.5 && sum > 0 ? ' sv-warn' : ''}`}>{s(`Targets add up to ${n1(sum)}% (they are scaled to 100%).`, `جمع هدف‌ها ${n1(sum)}٪ است (به ۱۰۰٪ مقیاس می‌شوند).`)}</p>
              </div>
            );
          })}
          {unused.length > 0 && (
            <label className="sv-field">{s('Add a variable to match', 'افزودن متغیر برای تطبیق')}
              <select className="select" data-testid="w-add" value="" onChange={(e) => { if (e.target.value) set({ ...cfg, margins: [...(cfg?.margins ?? []), { col: e.target.value, targets: {} }] }); }}>
                <option value="">{s('— choose —', '— انتخاب —')}</option>
                {unused.map((q) => <option key={q.id} value={q.col}>{q.label}</option>)}
              </select>
            </label>
          )}
          <p className="sv-note">{s('One variable = post-stratification; several = raking (iterative proportional fitting) until every variable matches its target.', 'یک متغیر = پس‌طبقه‌بندی؛ چند متغیر = raking (برازش تکراری نسبت‌ها) تا همهٔ متغیرها به هدف برسند.')}</p>
        </>
      )}

      {mode !== 'none' && (
        <label className="sv-field">{s('Cap on a weight (× the average weight, empty = none)', 'سقف وزن (چند برابر میانگین وزن، خالی = بدون سقف)')}
          <input className="input" type="number" min={1} step={0.5} style={{ width: 90 }} data-testid="w-trim" value={cfg?.trim ?? ''} onChange={(e) => set({ ...cfg, trim: e.target.value === '' ? undefined : Number(e.target.value) })} />
        </label>
      )}

      {mode !== 'none' && (
        <div className="sv-wdiag" data-testid="w-diag">
          {info ? (
            <>
              <div className="sv-stats">
                <div className="sv-kpi"><div className="sv-kpi-v">{n1(info.ne)}</div><div className="sv-kpi-l">{s('Effective sample size', 'حجم نمونهٔ مؤثر')}</div><div className="sv-kpi-s">{s('of', 'از')} {info.w.length}</div></div>
                <div className="sv-kpi"><div className="sv-kpi-v">{n2(info.deff)}</div><div className="sv-kpi-l">{s('Design effect', 'اثر طرح')}</div></div>
                <div className="sv-kpi"><div className="sv-kpi-v">{n2(info.min)} – {n2(info.max)}</div><div className="sv-kpi-l">{s('Weights (min – max)', 'وزن‌ها (کمینه – بیشینه)')}</div></div>
              </div>
              {mode === 'rake' && !info.converged && <p className="sv-note sv-warn">{s('The weights could not reach every target (a target may be impossible, e.g. an answer nobody gave).', 'وزن‌ها به همهٔ هدف‌ها نرسیدند (ممکن است هدفی ناممکن باشد، مثلاً پاسخی که هیچ‌کس نداده).')}</p>}
              {(info.max > 5 || info.deff > 2) && <p className="sv-note sv-warn">{s('Very uneven weights make results unstable. Consider a cap (e.g. 5) or merging small groups.', 'وزن‌های بسیار نابرابر نتایج را ناپایدار می‌کنند. یک سقف (مثلاً ۵) بگذارید یا گروه‌های کوچک را ادغام کنید.')}</p>}
            </>
          ) : <p className="sv-note">{s('Not active yet: choose the variables and fill in the targets.', 'هنوز فعال نیست: متغیرها را انتخاب و هدف‌ها را وارد کنید.')}</p>}
        </div>
      )}
    </section>
  );
}
