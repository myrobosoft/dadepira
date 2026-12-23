import { useMemo, useRef, useState } from 'react';
import { useSx } from '../components/sheet/sxText';
import { suggestSpecs, tableVars } from '../core/advisor';
import type { AdvisorEvent, Out, Report, Roadmap, Spec, StepView, Verdict } from '../core/advisor';
import { startAnalysis } from '../core/analysisRunner';
import { looksSideBySide, maybeBlocks, sampleColumns, stackBlocks, stackColumns } from '../core/stack';
import type { Session } from '../core/analysisRunner';
import { chartSvg } from '../core/anChart';
import { chartHtml, runHtml } from '../core/anReportHtml';
import { queueHandoff, tableToTsv } from '../core/analyzeHandoff';
import { addColumnWithValues, appendToActiveReport, newReport, setView, toast, upsertTable } from '../store/actions';
import { getState, useStore } from '../store/store';
import type { Table } from '../core/types';

type Mode = 'auto' | 'guided';

interface Run {
  roadmap: Roadmap;
  history: Roadmap[];
  done: StepView[];
  report: Report | null;
  running: boolean;
  error?: string;
}

const VERDICT: Record<Verdict, [string, string, string]> = {
  ok: ['Reliable', 'قابل‌اعتماد', 'ok'],
  caution: ['Use with caution', 'با احتیاط', 'warn'],
  inconclusive: ['Inconclusive', 'نامطمئن', 'warn'],
  cannot: ['Could not be completed', 'کامل نشد', 'fail'],
};

function OutTable({ t }: { t: Out }) {
  return (
    <div className="an-tablewrap">
      {t.title && <div className="an-tt">{t.title}</div>}
      <table className="an-table">
        <thead><tr>{t.head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
        <tbody>{t.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

export function AnalysisView() {
  const s = useSx();
  const lang = useStore((x) => x.lang);
  const tables = useStore((x) => x.tables);
  const selected = useStore((x) => x.selectedTable);
  const [tname, setTname] = useState<string>(selected ?? tables[0]?.name ?? '');
  const table = tables.find((t) => t.name === tname) ?? tables[0];
  const vars = useMemo(() => (table ? tableVars(table) : []), [table]);
  const [outcome, setOutcome] = useState('');
  const [preds, setPreds] = useState<string[]>([]);
  const [rep, setRep] = useState<string[]>([]);
  const [time, setTime] = useState('');
  const [event, setEvent] = useState('');
  const [counts, setCounts] = useState(false);
  const [ordinal, setOrdinal] = useState(false);
  const [alpha, setAlpha] = useState(0.05);
  const [mode, setMode] = useState<Mode>('auto');
  const [run, setRun] = useState<Run | null>(null);
  const [stackSel, setStackSel] = useState<string[]>([]);
  const sampleCols = useMemo(() => (table ? sampleColumns(table) : []), [table]);
  const blocksPossible = useMemo(() => (table ? maybeBlocks(table) : false), [table]);
  const sideBySide = useMemo(() => (table ? looksSideBySide(table) : false), [table]);
  const sess = useRef<Session | null>(null);
  const L = lang === 'fa' ? 'fa' : 'en';

  const spec = (): Spec => ({ outcome: outcome || undefined, predictors: preds, repeated: rep, time: time || undefined, event: event || undefined, counts: counts || undefined, ordinal: ordinal || undefined, alpha, lang: L });
  const suggestions = useMemo(() => suggestSpecs(vars, L), [vars, L]);

  const apply = (sp: Spec) => {
    setOutcome(sp.outcome ?? '');
    setPreds(sp.predictors);
    setRep(sp.repeated);
    setTime(sp.time ?? '');
    setEvent(sp.event ?? '');
    setCounts(!!sp.counts);
    setOrdinal(!!sp.ordinal);
  };

  const reduce = (r: Run, ev: AdvisorEvent): Run => {
    if (ev.kind === 'plan') return { ...r, roadmap: ev.roadmap, history: [ev.roadmap], running: true };
    if (ev.kind === 'revise') return { ...r, roadmap: ev.roadmap, history: [...r.history, ev.roadmap], running: true };
    return { ...r, done: [...r.done, ev.step], running: true };
  };

  const start = (sp: Spec, m: Mode, on: Table | undefined = table) => {
    if (!on) return;
    sess.current?.cancel();
    setRun({ roadmap: { version: 0, reason: '', steps: [] }, history: [], done: [], report: null, running: true });
    // the analysis runs in a Web Worker: the page stays usable while heavy steps (permutations, clustering…) compute
    sess.current = startAnalysis(on, sp, m === 'auto', {
      onEvent: (ev) => setRun((r) => (r ? reduce(r, ev) : r)),
      onDone: (report) => setRun((r) => (r ? { ...r, running: false, report } : r)),
      onError: (message) => setRun((r) => (r ? { ...r, running: false, error: message } : r)),
    });
  };
  const next = () => sess.current?.next();
  const rest = () => sess.current?.rest();
  const cancel = () => { sess.current?.cancel(); setRun((r) => (r ? { ...r, running: false, error: s('Cancelled.', 'لغو شد.') } : r)); };

  const addCluster = (rp: Report) => {
    if (!rp.labels || !table) return;
    const base = rp.labels.name;
    let name = base;
    let k = 2;
    while (table.columns.some((c) => c.name.toLowerCase() === name.toLowerCase())) name = `${base}_${k++}`;
    const vals = new Map<number, number>();
    rp.labels.rows.forEach((row, i) => vals.set(row, rp.labels!.values[i]));
    if (addColumnWithValues(table.name, name, 'integer', vals)) toast('success', s(`Column “${name}” added to ${table.name}.`, `ستون «${name}» به ${table.name} افزوده شد.`));
  };

  /** Hands the table to the report editor's data assistant (more tests, cleaning, scientific graphs, insert into a report). */
  const toReport = () => {
    if (!table) return;
    queueHandoff(tableToTsv(table.columns.map((c) => c.name), table.rows.slice(0, 20000)));
    if (getState().reports.length === 0) newReport(s('Analysis report', 'گزارش تحلیل'));
    setView('report');
  };

  const addToReport = (html: string) => {
    appendToActiveReport(html, s('Analysis report', 'گزارش تحلیل'));
    toast('success', s('Added to the report.', 'به گزارش افزوده شد.'));
    setView('report');
  };

  const blocksToLong = () => {
    if (!table) return;
    const r = stackBlocks(table, `${table.name}_blocks`, L === 'fa' ? 'گروه' : 'group');
    if (!r || r.table.rows.length === 0) { toast('error', s('No blocks of numbers found.', 'بلوک عددی پیدا نشد.')); return; }
    const nm = upsertTable(r.table);
    toast('success', s(`${r.blocks} block(s), ${r.headerRows} header row(s) → table “${nm}”.`, `${r.blocks} بلوک و ${r.headerRows} ردیف سرستون → جدول «${nm}».`));
    setTname(nm);
    apply({ predictors: [], repeated: [] });
    setRun(null);
  };

  const stackAndRun = () => {
    if (!table) return;
    const cols = stackSel.length >= 2 ? stackSel : sampleCols;
    if (cols.length < 2) return;
    const stacked = stackColumns(table, cols, { table: `${table.name}_long`, value: L === 'fa' ? 'مقدار' : 'value', group: L === 'fa' ? 'نمونه' : 'sample' });
    const nm = upsertTable(stacked);
    toast('success', s(`Stacked ${cols.length} columns into table “${nm}”.`, `${cols.length} ستون در جدول «${nm}» زیر هم قرار گرفت.`));
    setTname(nm);
    const sp: Spec = { outcome: L === 'fa' ? 'مقدار' : 'value', predictors: [L === 'fa' ? 'نمونه' : 'sample'], repeated: [], alpha, lang: L };
    apply(sp);
    start(sp, mode, { ...stacked, name: nm });
  };

  const copyText = (rp: Report) => {
    const lines = [rp.designLabel, rp.headline, ...rp.bullets.map((b) => '• ' + b), ''];
    rp.executed.forEach((st) => {
      lines.push(`# ${st.title}: ${st.out?.summary ?? ''}`);
      st.out?.tables?.forEach((t) => { lines.push(t.head.join('\t')); t.rows.forEach((r) => lines.push(r.join('\t'))); });
    });
    void navigator.clipboard?.writeText(lines.join('\n')).then(() => toast('success', s('Report copied.', 'گزارش کپی شد.')));
  };

  const colOpts = vars.map((v) => <option key={v.name} value={v.name}>{v.name}</option>);
  const multi = (val: string[], set: (x: string[]) => void, testid: string) => (
    <select multiple size={Math.min(5, Math.max(3, vars.length))} data-testid={testid} value={val} onChange={(e) => set([...e.target.selectedOptions].map((o) => o.value))}>{colOpts}</select>
  );

  if (!table) {
    return <div className="empty" data-testid="an-empty">{s('Add a table in the Data page first.', 'ابتدا در صفحهٔ «داده» یک جدول اضافه کنید.')}</div>;
  }

  return (
    <div className="an-wrap" data-testid="analysis">
      <aside className="an-side card">
        <h3>{s('Analysis advisor', 'مشاور تحلیل')}</h3>
        <p className="hint">{s('Pick the question; the advisor chooses the method, checks the assumptions, cross-checks the answer and revises its plan until the result holds.', 'پرسش را مشخص کنید؛ مشاور روش را انتخاب می‌کند، فرض‌ها را می‌سنجد، پاسخ را راستی‌آزمایی می‌کند و نقشه را اصلاح می‌کند تا نتیجه پایدار شود.')}</p>

        <label>{s('Table', 'جدول')}
          <select data-testid="an-table" value={table.name} onChange={(e) => { setTname(e.target.value); apply({ predictors: [], repeated: [] }); setRun(null); }}>
            {tables.map((t) => <option key={t.name}>{t.name}</option>)}
          </select>
        </label>

        {(sampleCols.length >= 2 || blocksPossible) && (
          <div className="an-stack" data-testid="an-stack">
            <div className="an-tt">{s('Samples side by side', 'نمونه‌ها کنار هم')}</div>
            <p className="hint">{sideBySide ? s('This table looks like one sample per column. Stack them into value + sample columns to compare them.', 'این جدول شبیه «هر نمونه یک ستون» است. برای مقایسه، آن‌ها را به ستون مقدار + نمونه تبدیل کنید.') : s('If some columns are separate samples, stack them to compare.', 'اگر برخی ستون‌ها نمونه‌های جدا هستند، برای مقایسه آن‌ها را زیر هم بگذارید.')}</p>
            <select multiple size={Math.min(5, Math.max(3, sampleCols.length))} data-testid="an-stack-cols" value={stackSel} onChange={(e) => setStackSel([...e.target.selectedOptions].map((o) => o.value))}>
              {sampleCols.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <button className="btn" data-testid="an-stack-run" onClick={stackAndRun}>{s('Stack and compare (independent samples)', 'زیر هم بگذار و مقایسه کن (نمونه‌های مستقل)')}</button>
            <button className="btn" data-testid="an-blocks-run" onClick={blocksToLong}>{s('Blocks side by side → one table (group + columns)', 'بلوک‌های کنار هم → یک جدول (گروه + ستون‌ها)')}</button>
            <p className="hint">{s('For blocks that each repeat the same columns (e.g. Temp, CO2, CH4 for method C and for method D), separated by empty columns, with 1–3 header rows (group, name, unit).', 'برای بلوک‌هایی که هر کدام همان ستون‌ها را تکرار می‌کنند (مثلاً Temp و CO2 و CH4 برای روش C و روش D) و با ستون خالی جدا شده‌اند، با ۱ تا ۳ ردیف سرستون (گروه، نام، واحد).')}</p>
            <p className="hint">{s('Same subjects measured several times? Use “Repeated measures” below instead. Nothing selected = all numeric columns.', 'همان آزمودنی‌ها چندبار اندازه‌گیری شده‌اند؟ به‌جای این از «اندازه‌گیری مکرر» پایین استفاده کنید. انتخاب نکنید = همهٔ ستون‌های عددی.')}</p>
          </div>
        )}

        <div className="an-sug">
          <div className="an-tt">{s('Quick questions', 'پرسش‌های آماده')}</div>
          {suggestions.map((q, i) => (
            <button key={i} className="chip an-chip" data-testid={`an-sug-${i}`} onClick={() => { apply(q.spec); start(q.spec, mode); }}>{q.text}</button>
          ))}
        </div>

        <label>{s('Outcome (what to explain)', 'پاسخ (آنچه توضیح داده می‌شود)')}
          <select data-testid="an-outcome" value={outcome} onChange={(e) => setOutcome(e.target.value)}><option value="">{s('— none (explore) —', '— هیچ (کاوش) —')}</option>{colOpts}</select>
        </label>
        {outcome && vars.find((v) => v.name === outcome)?.kind === 'num' && (
          <label className="an-check" title={s('For outcomes that are counts (0, 1, 2, …): visits, defects, events. Uses Poisson regression.', 'برای پاسخ‌هایی که شمارش‌اند (۰، ۱، ۲، …): مراجعه، خرابی، رویداد. رگرسیون پواسون به‌کار می‌رود.')}>
            <input type="checkbox" data-testid="an-counts" checked={counts} onChange={(e) => setCounts(e.target.checked)} /> {s('The outcome is a count (Poisson regression)', 'پاسخ یک شمارش است (رگرسیون پواسون)')}
          </label>
        )}
        {outcome && ['num', 'cat'].includes(vars.find((v) => v.name === outcome)?.kind ?? '') && (
          <label className="an-check" title={s('For outcomes with ordered categories (1–5 ratings, low/medium/high). The order is used, not just the labels.', 'برای پاسخ‌هایی با رسته‌های مرتب (امتیاز ۱ تا ۵، کم/متوسط/زیاد). ترتیب در نظر گرفته می‌شود، نه فقط برچسب‌ها.')}>
            <input type="checkbox" data-testid="an-ordinal" checked={ordinal} onChange={(e) => setOrdinal(e.target.checked)} /> {s('The categories are ordered (e.g. a rating scale)', 'رسته‌ها مرتب‌اند (مثلاً مقیاس رتبه‌ای)')}
          </label>
        )}
        <label>{s('Explained by (hold Ctrl for several)', 'توضیح‌دهنده‌ها (چندتا با Ctrl)')}{multi(preds, setPreds, 'an-preds')}</label>
        <label>{s('Repeated measures: 2+ columns on the same subjects', 'اندازه‌گیری مکرر: ۲ ستون یا بیشتر از همان آزمودنی‌ها')}{multi(rep, setRep, 'an-rep')}</label>
        <div className="an-row">
          <label>{s('Follow-up time', 'زمان پیگیری')}<select data-testid="an-time" value={time} onChange={(e) => setTime(e.target.value)}><option value="">–</option>{colOpts}</select></label>
          <label>{s('Event (1/0)', 'رویداد (۱/۰)')}<select data-testid="an-event" value={event} onChange={(e) => setEvent(e.target.value)}><option value="">–</option>{colOpts}</select></label>
        </div>
        <div className="an-row">
          <label>{s('Significance level', 'سطح معناداری')}
            <select data-testid="an-alpha" value={alpha} onChange={(e) => setAlpha(Number(e.target.value))}><option value={0.01}>0.01</option><option value={0.05}>0.05</option><option value={0.1}>0.10</option></select>
          </label>
          <div className="seg an-mode" role="group">
            <button className={mode === 'auto' ? 'active' : ''} data-testid="an-mode-auto" onClick={() => setMode('auto')}>{s('Automatic', 'خودکار')}</button>
            <button className={mode === 'guided' ? 'active' : ''} data-testid="an-mode-guided" onClick={() => setMode('guided')}>{s('Step by step', 'گام‌به‌گام')}</button>
          </div>
        </div>
        <button className="btn primary" data-testid="an-run" onClick={() => start(spec(), mode)}>{s('Plan and run', 'برنامه‌ریزی و اجرا')}</button>
        <button className="btn" data-testid="an-to-report" disabled={!table} title={s('Opens this table in the report editor’s data assistant: more tests, scientific graphs, insert into the report.', 'این جدول را در دستیار تحلیل داده‌ی ویرایشگر گزارش باز می‌کند: آزمون‌های بیشتر، نمودارهای علمی، درج در گزارش.')} onClick={toReport}>{s('Tests & graphs in report…', 'آزمون و نمودار در گزارش…')}</button>
      </aside>

      <section className="an-main">
        {!run && <div className="empty">{s('Choose a quick question or set the variables, then press “Plan and run”.', 'یک پرسش آماده انتخاب کنید یا متغیرها را تعیین کنید و «برنامه‌ریزی و اجرا» را بزنید.')}</div>}
        {run && (
          <>
            <div className="card an-road" data-testid="an-road">
              <div className="an-rh">
                <b>{s('Roadmap', 'نقشهٔ راه')} v{run.roadmap.version}</b>
                {run.roadmap.reason && <span className="hint">{run.roadmap.reason}</span>}
              </div>
              <ol className="an-steps">
                {run.roadmap.steps.map((st, i) => {
                  const d = run.done.filter((x) => x.id === st.id);
                  const out = st.out ?? d[d.length - 1]?.out;
                  const cls = st.state === 'pending' ? 'pend' : st.state === 'replaced' ? 'repl' : out?.status ?? 'ok';
                  return <li key={`${st.id}-${i}`} className={`an-step ${cls}`} title={st.why}><span className="dot" />{st.title}</li>;
                })}
              </ol>
              {run.history.length > 1 && (
                <details className="an-hist" data-testid="an-hist">
                  <summary>{s(`${run.history.length - 1} revision(s)`, `${run.history.length - 1} اصلاح`)}</summary>
                  <ul>{run.history.slice(1).map((m) => <li key={m.version}><b>v{m.version}</b> — {m.reason}</li>)}</ul>
                </details>
              )}
              {run.running && (
                <div className="an-working" data-testid="an-working"><span className="an-spin" />{s('Working…', 'در حال محاسبه…')} <button className="btn" data-testid="an-cancel" onClick={cancel}>{s('Cancel', 'لغو')}</button></div>
              )}
              {run.error && <div className="an-error" data-testid="an-error">{run.error}</div>}
              {run.running && mode === 'guided' && (
                <div className="an-actions">
                  <button className="btn primary" data-testid="an-next" onClick={next}>{s('Next step', 'گام بعد')}</button>
                  <button className="btn" data-testid="an-rest" onClick={rest}>{s('Run the rest', 'اجرای بقیه')}</button>
                </div>
              )}
            </div>

            {run.report && (
              <div className={`card an-final ${VERDICT[run.report.verdict as Verdict][2]}`} data-testid="an-final">
                <span className={`an-badge ${VERDICT[run.report.verdict as Verdict][2]}`} data-testid="an-verdict">{s(VERDICT[run.report.verdict as Verdict][0], VERDICT[run.report.verdict as Verdict][1])}</span>
                <div className="an-design">{run.report.designLabel}</div>
                <h3 data-testid="an-headline">{run.report.headline}</h3>
                <ul>{run.report.bullets.map((b, i) => <li key={i}>{b}</li>)}</ul>
                <div className="an-actions">
                  {run.report.labels && <button className="btn" data-testid="an-addcol" onClick={() => addCluster(run.report!)}>{s('Save clusters as a column', 'ذخیرهٔ خوشه‌ها به‌صورت ستون')}</button>}
                  <button className="btn" data-testid="an-copy" onClick={() => copyText(run.report!)}>{s('Copy report', 'کپی گزارش')}</button>
                  <button className="btn primary" data-testid="an-insert-all" onClick={() => addToReport(runHtml(run.report, run.done))}>{s('Insert everything into report', 'درج همه در گزارش')}</button>
                </div>
              </div>
            )}

            <div className="an-results">
              {run.done.map((st, i) => (
                <div key={i} className={`card an-res ${st.out?.status ?? 'ok'}`} data-testid={`an-res-${st.id}`}>
                  <div className="an-rt"><span className="dot" />{st.title}</div>
                  <div className="an-sum">{st.out?.summary}</div>
                  {st.out?.tables?.map((t, j) => <OutTable key={j} t={t} />)}
                  {st.out?.charts?.map((ch, j) => (
                    <figure key={j} className="an-chart" data-testid="an-chart">
                      <div dangerouslySetInnerHTML={{ __html: chartSvg(ch) }} />
                      <button className="btn" data-testid="an-chart-insert" onClick={() => addToReport(chartHtml(ch))}>{s('Insert chart into report', 'درج نمودار در گزارش')}</button>
                    </figure>
                  ))}
                </div>
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
