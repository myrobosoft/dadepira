import { useMemo, useState } from 'react';
import { useSx } from '../components/sheet/sxText';
import { Modal } from '../components/ui';
import { uid } from '../core/ids';
import {
  ORDINAL_PRESETS, compositeScores, defaultScores, histogram, isNumeric, letterScores, presetLabels, presetScores, quizScores, scoreOrder, summarize, toText,
  validateResponses,
} from '../core/survey';
import type { Survey, SurveyCheck, SurveyQuestion } from '../core/survey';
import type { Table } from '../core/types';
import { useFmt } from '../i18n';
import { addTables, toast, updateSurvey } from '../store/actions';

const NF = (lang: string, d = 1) => {
  const f = new Intl.NumberFormat(lang === 'fa' ? 'fa-IR' : 'en-US', { maximumFractionDigits: d });
  return (n: number) => (Number.isFinite(n) ? f.format(n) : '–');
};

/** Distinct non-empty answers of a column, most frequent first. */
export function distinctAnswers(t: Table, col: string): string[] {
  const ci = t.columns.findIndex((c) => c.name === col);
  if (ci < 0) return [];
  const m = new Map<string, number>();
  for (const r of t.rows) {
    const v = toText(r[ci]);
    if (v !== null) m.set(v, (m.get(v) ?? 0) + 1);
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1]).map((x) => x[0]);
}

// ------------------------------------------------------------ score editor

export function ScoreEditor({ q, values, onSave, onClose, lang }: { q: SurveyQuestion; values: string[]; onSave: (scores: Record<string, number>) => void; onClose: () => void; lang: string }) {
  const s = useSx();
  const [sc, setSc] = useState<Record<string, number>>(() => {
    const cur = { ...(q.scores ?? {}) };
    for (const v of values) if (!(v in cur)) cur[v] = Object.keys(cur).length + 1;
    return cur;
  });
  const [correct, setCorrect] = useState<string[]>([]);
  const [newLabel, setNewLabel] = useState('');
  const labels = Object.keys(sc);
  const sorted = useMemo(() => scoreOrder({ ...q, scores: sc }), [q, sc]);
  const applyPreset = (id: string) => {
    const r = values.length ? presetScores(id, values) : null;
    if (r) { setSc(r); return; }
    // no answers yet (a questionnaire still on paper) or they do not fit: use the scale's own labels
    const labels = presetLabels(id, lang === 'fa' ? 'fa' : 'en');
    const fresh = labels ? presetScores(id, labels) : null;
    if (fresh) { setSc(fresh); toast('info', s('The scale\'s standard labels were used.', 'برچسب‌های استاندارد مقیاس جایگزین شد.')); }
  };
  return (
    <Modal title={s('Scores of the answers', 'نمرهٔ پاسخ‌ها')} onClose={onClose} wide
      footer={<><button className="btn" onClick={onClose}>{s('Cancel', 'انصراف')}</button><button className="btn primary" data-testid="sc-save" onClick={() => onSave(sc)}>{s('Save', 'ذخیره')}</button></>}>
      <p className="sv-note">{s('Every answer gets a number. Use 1, 2, 3… for a labelled scale, any weights you like (e.g. 10, 3, 0), or 1 / 0 for a quiz. Higher means "more" in all the statistics.', 'هر پاسخ یک عدد می‌گیرد: برای مقیاس برچسبی ۱، ۲، ۳…؛ برای وزن‌های دلخواه هر عددی (مثلاً ۱۰، ۳، ۰)؛ برای آزمون ۱ و ۰. در همهٔ آمارها عدد بزرگ‌تر یعنی «بیشتر».')}</p>
      <div className="sv-controls">
        <label>{s('Ready-made scale', 'مقیاس آماده')}
          <select className="select" data-testid="sc-preset" value="" onChange={(e) => e.target.value && applyPreset(e.target.value)}>
            <option value="">{s('— choose —', '— انتخاب —')}</option>
            {ORDINAL_PRESETS.map((p) => <option key={p.id} value={p.id}>{lang === 'fa' ? p.fa : p.en}</option>)}
          </select>
        </label>
        <button className="btn" onClick={() => setSc(letterScores(values, true))}>{s('Letters: A is best', 'حروف: A بهترین')}</button>
        <button className="btn" onClick={() => setSc(letterScores(values, false))}>{s('Letters: A is lowest', 'حروف: A کمترین')}</button>
        <button className="btn" onClick={() => setSc(defaultScores(values))}>{s('1, 2, 3… alphabetical', '۱، ۲، ۳… به ترتیب الفبا')}</button>
      </div>
      <div className="sv-controls">
        <label>{s('Add an answer', 'افزودن پاسخ')}
          <input className="input" dir="auto" data-testid="sc-new" value={newLabel} onChange={(e) => setNewLabel(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && newLabel.trim() && !(newLabel.trim() in sc)) { setSc({ ...sc, [newLabel.trim()]: Math.max(0, ...Object.values(sc)) + 1 }); setNewLabel(''); } }} />
        </label>
        <button className="btn" disabled={!newLabel.trim() || newLabel.trim() in sc} onClick={() => { setSc({ ...sc, [newLabel.trim()]: Math.max(0, ...Object.values(sc)) + 1 }); setNewLabel(''); }}>+</button>
      </div>
      <table className="sv-table" data-testid="sc-table">
        <thead><tr><th>{s('Answer', 'پاسخ')}</th><th>{s('Score', 'نمره')}</th><th>{s('Correct answer', 'پاسخ صحیح')}</th></tr></thead>
        <tbody>
          {sorted.map((k) => (
            <tr key={k}>
              <td dir="auto">{k}</td>
              <td><input className="input" type="number" style={{ width: 90 }} aria-label={k} value={sc[k]} onChange={(e) => setSc({ ...sc, [k]: Number(e.target.value) })} /></td>
              <td><button className="btn ghost sm" aria-label={s('Remove answer', 'حذف پاسخ')} onClick={() => { const { [k]: _gone, ...rest } = sc; void _gone; setSc(rest); }}>✕</button> <input type="checkbox" aria-label={s('Correct', 'صحیح')} checked={correct.includes(k)} onChange={(e) => { const next = e.target.checked ? [...correct, k] : correct.filter((x) => x !== k); setCorrect(next); if (next.length) setSc(quizScores(labels, next)); }} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </Modal>
  );
}

// ------------------------------------------------------- composite score

export function CompositeCard({ sv, t, rows, w, items, lang }: { sv: Survey; t: Table; rows: number[]; w?: number[]; items: SurveyQuestion[]; lang: string }) {
  const s = useSx();
  const fmt = useFmt();
  const n1 = NF(lang, 1);
  const sc = useMemo(() => compositeScores(t, rows, items), [t, rows, items]);
  const ok = sc.filter((x): x is number => x !== null);
  const sm = summarize(ok, w?.filter((_, i) => sc[i] !== null));
  const h = histogram(ok, 10);
  const setW = (id: string, w: number) => updateSurvey(sv.id, { questions: sv.questions.map((q) => (q.id === id ? { ...q, weight: w } : q)) });
  const save = () => {
    const [name] = addTables([{
      name: (sv.name.replace(/[^\p{L}\p{N}_]+/gu, '_').replace(/^_+|_+$/g, '') || 'survey') + '_' + s('scores', 'نمره‌ها'),
      columns: [{ name: s('Row', 'ردیف'), type: 'integer' }, { name: s('Score (0–100)', 'نمره (۰ تا ۱۰۰)'), type: 'real' }],
      rows: rows.map((r, i) => [r + 1, sc[i] === null ? null : Math.round((sc[i] as number) * 100) / 100]),
    }]);
    toast('success', s(`Saved as table "${name}" in Data.`, `به‌صورت جدول «${name}» در بخش داده ذخیره شد.`));
  };
  return (
    <section className="card sv-card" data-testid="comp-card">
      <header><h3>{s('Composite score (0–100)', 'نمرهٔ ترکیبی (۰ تا ۱۰۰)')}</h3></header>
      <p className="sv-note">{s('Each selected question is rescaled to 0–100 and averaged with the weights below. A respondent needs answers covering at least half of the total weight.', 'هر پرسش انتخاب‌شده به مقیاس ۰ تا ۱۰۰ برده می‌شود و با وزن‌های زیر میانگین‌گیری می‌شود. پاسخ‌دهنده باید دست‌کم نیمی از مجموع وزن را پاسخ داده باشد.')}</p>
      <table className="sv-table">
        <thead><tr><th>{s('Question', 'پرسش')}</th><th>{s('Weight', 'وزن')}</th></tr></thead>
        <tbody>{items.map((q) => <tr key={q.id}><td dir="auto">{q.label}</td><td><input className="input" type="number" min={0} step={0.5} style={{ width: 80 }} data-testid="comp-w" aria-label={q.label} value={q.weight ?? 1} onChange={(e) => setW(q.id, Math.max(0, Number(e.target.value)))} /></td></tr>)}</tbody>
      </table>
      {sm ? (
        <>
          <div className="sv-stats">
            <div className="sv-kpi"><div className="sv-kpi-v" data-testid="comp-mean">{n1(sm.mean)}</div><div className="sv-kpi-l">{s('Mean score', 'میانگین نمره')}</div><div className="sv-kpi-s">± {n1(sm.ci)}</div></div>
            <div className="sv-kpi"><div className="sv-kpi-v">{n1(sm.median)}</div><div className="sv-kpi-l">{s('Median', 'میانه')}</div></div>
            <div className="sv-kpi"><div className="sv-kpi-v">{n1(sm.sd)}</div><div className="sv-kpi-l">{s('Std. dev.', 'انحراف معیار')}</div></div>
            <div className="sv-kpi"><div className="sv-kpi-v">{fmt(ok.length)}</div><div className="sv-kpi-l">{s('Scored respondents', 'پاسخ‌دهندهٔ نمره‌دار')}</div></div>
          </div>
          <div className="sv-bars">
            {h.map((b, i) => <div key={i} className="sv-bar"><span className="sv-bar-l">{n1(b.from)} – {n1(b.to)}</span><span className="sv-bar-t"><i style={{ width: `${(b.n / Math.max(1, ...h.map((x) => x.n))) * 100}%` }} /></span><span className="sv-bar-v">{fmt(b.n)}</span></div>)}
          </div>
        </>
      ) : <p className="sv-note">{s('No respondent answered enough of these questions.', 'هیچ پاسخ‌دهنده‌ای به‌اندازهٔ کافی پاسخ نداده است.')}</p>}
      <div><button className="btn" data-testid="comp-save" disabled={!sm} onClick={save}>{s('Save scores as a table', 'ذخیرهٔ نمره‌ها به‌صورت جدول')}</button></div>
    </section>
  );
}

// ---------------------------------------------------------- verification

type Kind = SurveyCheck['kind'];

export function QualityTab({ sv, t, lang }: { sv: Survey; t: Table; lang: string }) {
  const s = useSx();
  const fmt = useFmt();
  const checks = sv.checks ?? [];
  const res = useMemo(() => validateResponses(t, sv), [t, sv]);
  const qs = sv.questions.filter((q) => q.type !== 'skip' && q.type !== 'text' && q.type !== 'multi');
  const numQ = qs.filter(isNumeric);
  const [kind, setKind] = useState<Kind>('attention');
  const [q1, setQ1] = useState('');
  const [q2, setQ2] = useState('');
  const [expected, setExpected] = useState('');
  const [tol, setTol] = useState(1);
  const [grid, setGrid] = useState<string[]>([]);
  const [aVals, setAVals] = useState<string[]>([]);
  const [mode, setMode] = useState<'empty' | 'answered'>('empty');
  const [open, setOpen] = useState<string | null>(null);
  const label = (id: string) => sv.questions.find((q) => q.id === id)?.label ?? '?';
  const setChecks = (c: SurveyCheck[]) => updateSurvey(sv.id, { checks: c });
  const A = q1 || (kind === 'consistency' ? numQ[0]?.id : qs[0]?.id) || '';
  const B = q2 || (kind === 'consistency' ? numQ.find((q) => q.id !== A)?.id : qs.find((q) => q.id !== A)?.id) || '';
  const qa = sv.questions.find((q) => q.id === A);
  const valuesA = qa ? distinctAnswers(t, qa.col) : [];
  const describe = (c: SurveyCheck): string => {
    if (c.kind === 'attention') return s(`Trap question: "${label(c.q)}" must be "${c.expected}"`, `سؤال تله: «${label(c.q)}» باید «${c.expected}» باشد`);
    if (c.kind === 'consistency') return s(`Consistency: "${label(c.a)}" and "${label(c.b)}" may differ by at most ${c.tol} point(s) (after reverse-coding)`, `سازگاری: «${label(c.a)}» و «${label(c.b)}» حداکثر ${fmt(c.tol)} امتیاز اختلاف دارند (پس از معکوس‌کردن)`);
    if (c.kind === 'straight') return s(`Straight-lining: the same answer on all of ${c.qs.length} grid questions`, `یک‌نواخت‌جواب‌دادن: یک پاسخ یکسان در هر ${fmt(c.qs.length)} پرسش`);
    return c.mode === 'empty'
      ? s(`Logic: if "${label(c.a)}" is ${c.aValues.join(' / ')}, "${label(c.b)}" must stay empty`, `منطق: اگر «${label(c.a)}» ${c.aValues.join(' / ')} باشد، «${label(c.b)}» باید خالی بماند`)
      : s(`Logic: if "${label(c.a)}" is ${c.aValues.join(' / ')}, "${label(c.b)}" must be answered`, `منطق: اگر «${label(c.a)}» ${c.aValues.join(' / ')} باشد، «${label(c.b)}» باید پاسخ داده شود`);
  };
  const canAdd = kind === 'attention' ? !!A && expected.trim() !== '' : kind === 'consistency' ? !!A && !!B && A !== B : kind === 'straight' ? grid.length >= 3 : !!A && !!B && A !== B && aVals.length > 0;
  const add = () => {
    const id = uid('chk');
    const c: SurveyCheck = kind === 'attention' ? { id, kind, q: A, expected: expected.trim() }
      : kind === 'consistency' ? { id, kind, a: A, b: B, tol }
      : kind === 'straight' ? { id, kind, qs: grid }
      : { id, kind, a: A, aValues: aVals, b: B, mode };
    setChecks([...checks, c]);
    setExpected(''); setGrid([]); setAVals([]);
  };
  return (
    <div className="sv-compare" data-testid="quality">
      <section className="card sv-card">
        <header><h3>{s('Answer verification', 'راستی‌آزمایی پاسخ‌ها')}</h3></header>
        <p className="sv-note">{s('Add rules that catch careless or inconsistent respondents: a trap question ("choose Agree for this one"), a reworded twin of another question, the same box ticked down a whole grid, or an answer that contradicts a previous one.', 'قاعده‌هایی برای شناسایی پاسخ‌دهندگان بی‌دقت یا ناسازگار اضافه کنید: سؤال تله («در این پرسش «موافقم» را بزنید»)، پرسش هم‌معنا با بیان دیگر، زدن یک گزینه در کل جدول، یا پاسخی که با پاسخ قبلی در تضاد است.')}</p>
        <div className="sv-controls">
          <label>{s('Rule', 'قاعده')}
            <select className="select" data-testid="chk-kind" value={kind} onChange={(e) => { setKind(e.target.value as Kind); setQ1(''); setQ2(''); }}>
              <option value="attention">{s('Trap question', 'سؤال تله')}</option>
              <option value="consistency">{s('Consistency between two questions', 'سازگاری دو پرسش')}</option>
              <option value="straight">{s('Straight-lining', 'یک‌نواخت‌جواب‌دادن')}</option>
              <option value="logic">{s('If … then …', 'اگر … آنگاه …')}</option>
            </select>
          </label>
          {kind !== 'straight' && (
            <label>{kind === 'attention' ? s('Question', 'پرسش') : s('Question A', 'پرسش الف')}
              <select className="select" data-testid="chk-a" value={A} onChange={(e) => { setQ1(e.target.value); setAVals([]); }}>{(kind === 'consistency' ? numQ : qs).map((q) => <option key={q.id} value={q.id}>{q.label}</option>)}</select>
            </label>
          )}
          {kind === 'attention' && (
            <label>{s('Required answer', 'پاسخ الزامی')}
              <input className="input" dir="auto" data-testid="chk-expected" list="chk-values" value={expected} onChange={(e) => setExpected(e.target.value)} />
              <datalist id="chk-values">{valuesA.slice(0, 40).map((v) => <option key={v} value={v} />)}</datalist>
            </label>
          )}
          {(kind === 'consistency' || kind === 'logic') && (
            <label>{s('Question B', 'پرسش ب')}
              <select className="select" data-testid="chk-b" value={B} onChange={(e) => setQ2(e.target.value)}>{(kind === 'consistency' ? numQ : qs).filter((q) => q.id !== A).map((q) => <option key={q.id} value={q.id}>{q.label}</option>)}</select>
            </label>
          )}
          {kind === 'consistency' && <label>{s('Max difference (points)', 'حداکثر اختلاف (امتیاز)')}<input className="input" type="number" min={0} step={0.5} style={{ width: 90 }} value={tol} onChange={(e) => setTol(Math.max(0, Number(e.target.value)))} /></label>}
          {kind === 'logic' && (
            <label>{s('Then B must be', 'آنگاه ب باید')}
              <select className="select" value={mode} onChange={(e) => setMode(e.target.value as 'empty' | 'answered')}><option value="empty">{s('empty', 'خالی باشد')}</option><option value="answered">{s('answered', 'پاسخ داده شده باشد')}</option></select>
            </label>
          )}
          <button className="btn primary" data-testid="chk-add" disabled={!canAdd} onClick={add}>{s('Add rule', 'افزودن قاعده')}</button>
        </div>
        {kind === 'consistency' && <p className="sv-note">{s('Mark the reworded/negative twin as "Reverse" in the Questions tab; its scale is then flipped before comparing.', 'پرسش با بیان معکوس را در زبانهٔ «پرسش‌ها» «معکوس» کنید؛ پیش از مقایسه مقیاسش برگردانده می‌شود.')}</p>}
        {kind === 'straight' && (
          <div className="sv-checks">{numQ.map((q) => <label key={q.id}><input type="checkbox" checked={grid.includes(q.id)} onChange={(e) => setGrid(e.target.checked ? [...grid, q.id] : grid.filter((x) => x !== q.id))} /> {q.label}</label>)}</div>
        )}
        {kind === 'logic' && (
          <div className="sv-chips">{valuesA.slice(0, 30).map((v) => <button key={v} className={`chip sv-chip${aVals.includes(v) ? ' on' : ''}`} aria-pressed={aVals.includes(v)} onClick={() => setAVals(aVals.includes(v) ? aVals.filter((x) => x !== v) : [...aVals, v])}>{v}</button>)}</div>
        )}
      </section>

      <section className="card sv-card">
        <header><h3>{s('Rules and flagged respondents', 'قاعده‌ها و پاسخ‌دهندگان نشان‌شده')}</h3></header>
        {checks.length === 0 ? <p className="sv-note">{s('No rules yet.', 'هنوز قاعده‌ای نیست.')}</p> : (
          <table className="sv-table" data-testid="chk-list">
            <thead><tr><th>{s('Rule', 'قاعده')}</th><th>{s('Flagged', 'نشان‌شده')}</th><th /></tr></thead>
            <tbody>
              {res.results.map((r) => (
                <tr key={r.check.id}>
                  <td dir="auto">{describe(r.check)}
                    {open === r.check.id && <div className="sv-note">{s('Rows: ', 'ردیف‌ها: ')}{r.failed.slice(0, 80).map((i) => fmt(i + 1)).join('، ')}{r.failed.length > 80 ? ' …' : ''}</div>}
                  </td>
                  <td><button className="btn ghost sm" data-testid="chk-count" disabled={!r.failed.length} onClick={() => setOpen(open === r.check.id ? null : r.check.id)}>{fmt(r.failed.length)} ({NF(lang, 1)(t.rows.length ? (r.failed.length / t.rows.length) * 100 : 0)}%)</button></td>
                  <td><button className="btn ghost sm" aria-label={s('Remove rule', 'حذف قاعده')} onClick={() => setChecks(checks.filter((c) => c.id !== r.check.id))}>✕</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {checks.length > 0 && (
          <>
            <p className="sv-test"><b data-testid="chk-total">{fmt(res.failed.length)}</b> {s(`of ${fmt(t.rows.length)} respondents broke at least one rule.`, `از ${fmt(t.rows.length)} پاسخ‌دهنده دست‌کم یک قاعده را نقض کرده‌اند.`)}</p>
            <label className="sv-check1"><input type="checkbox" data-testid="chk-exclude" checked={!!sv.excludeFailed} onChange={(e) => updateSurvey(sv.id, { excludeFailed: e.target.checked })} /> {s('Leave these respondents out of every result', 'این پاسخ‌دهندگان را از همهٔ نتایج کنار بگذار')}</label>
          </>
        )}
      </section>
    </div>
  );
}

