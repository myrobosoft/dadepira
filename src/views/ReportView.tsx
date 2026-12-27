import { MonthlyReportDialog } from '../components/MonthlyReportDialog';
import { monthlyMonths } from '../core/monthlyReport';
import { EditorUndoBar } from '../components/EditorUndoBar';
import { reportConfig } from '../core/wordConfig';
import { ShapeTools } from '../components/ShapeView';
import { sanitizeHtml } from '../core/sanitizeHtml';
import { useEffect, useMemo, useRef, useState } from 'react';
import { filterRows } from '../core/chartData';
import { widgetInsert } from '../core/reportInsert';
import { sourceHtml } from '../core/reportSource';
import { applyRefresh, listKeys } from '../core/reportRefresh';
import type { Replacement } from '../core/reportRefresh';
import { tagNodes } from '../core/reportRefresh';
import { queryTables } from '../core/dashInfo';
import { filterText } from '../core/filterLabel';
import type { ReportInsert } from '../core/reportInsert';
import { loadEditorPlugins, loadWordEditor } from '../core/wordEditor';
import type { WdApp, WdChartSpec, WdEditor } from '../core/wordEditor';
import type { Dashboard, QueryResult, Widget } from '../core/types';
import { engine } from '../core/appEngine';
import { buildSql } from '../core/sqlBuilder';
import { Icon } from '../components/Icon';
import { WidgetBody } from '../components/WidgetBody';
import { Modal } from '../components/ui';
import { ReportCheckPanel } from '../components/ReportCheckPanel';
import { checkReport } from '../core/reportCheck';
import type { ReportIssue } from '../core/reportCheck';
import { useSx } from '../components/sheet/sxText';
import { RibbonAside, RibbonBtn, RibbonForeign, RibbonGroup, RibbonTab } from '../components/AppRibbon';
import { useNumLocale } from '../components/charts/chartUtils';
import { useT } from '../i18n';
import type { Key } from '../i18n';
import { askConfirm, deleteReport, newReport, setActiveReport, setLang, toast, updateReport } from '../store/actions';
import { takeHandoff } from '../core/analyzeHandoff';
import { getState, useStore } from '../store/store';
import { pickableTables } from '../core/surveyIo';
import { runSavedQuery, useQueryResults } from './useQueryResults';

export function ReportView() {
  const t = useT();
  const sx = useSx();
  const reports = useStore((s) => s.reports);
  const activeId = useStore((s) => s.activeReportId);
  const lang = useStore((s) => s.lang);
  const dashboards = useStore((s) => s.dashboards);
  const report = reports.find((r) => r.id === activeId) ?? reports[0] ?? null;
  const reportId = report?.id ?? null;

  const hasMonthly = useStore((s) => monthlyMonths(s.tables).months.length > 0);
  const [monthly, setMonthly] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<WdEditor | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [parts, setParts] = useState<{ tabs: HTMLElement; panel: HTMLElement } | null>(null);
  const [inserting, setInserting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [checkIssues, setCheckIssues] = useState<ReportIssue[] | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [nonce, setNonce] = useState(0); // bump to remount the editor (plugins read their stored data at start)

  // a table queued from another page (Analysis) opens straight in the assistant
  useEffect(() => {
    if (!reportId) return;
    const tsv = takeHandoff();
    if (tsv) sendToAssistant(tsv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reportId]);

  // Mount the editor for the active report (remounts on report or language change). The editor owns the text while open.
  useEffect(() => {
    if (!reportId) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let app: WdApp | null = null;
    let ed: WdEditor | null = null;
    const save = () => {
      if (!ed) return;
      clearTimeout(timer);
      updateReport(reportId, { html: ed.getHtml(), page: ed.getPage() });
    };
    setStatus('loading');
    Promise.all([loadWordEditor(), loadEditorPlugins()])
      .then(([wd, plugins]) => {
        if (cancelled || !host.current) return;
        const cur = getState().reports.find((r) => r.id === reportId);
        app = wd.mountWordApp(host.current, {
          html: sanitizeHtml(cur?.html ?? ''),
          page: cur?.page,
          lang,
          plugins,
          // DadePira saves the report itself (project file + IndexedDB), so the editor's own localStorage copy is off,
          // and its few keys are namespaced so they never clash with the app's.
          config: reportConfig(lang, {
            insertFromDashboard: () => (getState().dashboards.length ? setInserting(true) : toast('info', t('report.noDashboards'))),
            analyze: () => setAnalyzing(true),
          }),
          onLang: (l) => (l === 'fa' || l === 'en') && l !== getState().lang && setLang(l),
          onChange: () => {
            clearTimeout(timer);
            timer = setTimeout(save, 500);
          },
        });
        ed = app.editor;
        editor.current = ed;
        // the editor hands its tab strip and panel over (config.ui.hostRibbon) and the app ribbon shows them
        if (app.ribbon) setParts({ tabs: app.ribbon.tabs, panel: app.ribbon.panel });
        else {
          // an editor without that option still draws them in the page: take them from there
          const root = host.current.querySelector<HTMLElement>('.wd-app');
          const tabs = root?.querySelector<HTMLElement>(':scope > .wd-tabs') ?? null;
          const panel = root?.querySelector<HTMLElement>(':scope > .wd-ribbon') ?? null;
          setParts(tabs && panel ? { tabs, panel } : null);
        }
        setStatus('ready');
      })
      .catch(() => !cancelled && setStatus('error'));
    return () => {
      cancelled = true;
      setParts(null);
      save(); // flush unsaved typing
      try {
        app?.destroy();
      } catch {
        /* ignore */
      }
      if (host.current) host.current.innerHTML = '';
      editor.current = null;
    };
  }, [reportId, lang, nonce]);

  if (!report) {
    return (
      <div className="empty-state">
        <Icon name="file" size={40} />
        <h2>{t('report.emptyTitle')}</h2>
        <p>{t('report.emptyText')}</p>
        <button className="btn primary" data-testid="new-report" onClick={() => newReport(t('report.defaultName', { n: 1 }))}>
          <Icon name="plus" size={16} /> {t('report.new')}
        </button>
        {hasMonthly && <button className="btn" data-testid="monthly-empty" onClick={() => setMonthly(true)}>{sx('Monthly report', 'گزارش ماهانه')}</button>}
        {monthly && <MonthlyReportDialog onClose={() => setMonthly(false)} />}
      </div>
    );
  }

  const askDelete = () =>
    askConfirm({
      title: t('report.delete'),
      message: t('report.deleteConfirm', { name: report.name }),
      confirmLabel: t('common.delete'),
      danger: true,
      onConfirm: () => deleteReport(report.id),
    });

  const doRefresh = async () => {
    const ed = editor.current;
    if (!ed || refreshing) return;
    const keys = listKeys(ed.getHtml());
    if (keys.length === 0) { toast('info', t('report.refreshNone')); return; }
    setRefreshing(true);
    try {
      const st = getState();
      const reps = new Map<string, Replacement | null>();
      const frags = new Map<string, Fragment>();
      const locale = lang === 'fa' ? 'fa-IR' : 'en-US';
      for (const key of keys) {
        const [dashId, widgetId] = key.split('/');
        const dash = st.dashboards.find((d) => d.id === dashId);
        const w = dash?.widgets.find((x) => x.id === widgetId);
        if (!dash || !w) { reps.set(key, null); continue; }
        const result = w.queryId ? await runSavedQuery(w.queryId, st.queries, st.tables, st.tablesVersion) : null;
        const f = makeFragment(dash, w, result, t, lang, locale);
        if (!f) { reps.set(key, null); continue; }
        frags.set(key, f);
        reps.set(key, f.insert.kind === 'chart' ? { kind: 'chart', spec: f.insert.spec } : { kind: 'html', html: f.insert.html });
      }
      const out = applyRefresh(ed.getHtml(), reps, { setChart: (img, spec) => ed.setChart(img, spec as WdChartSpec), source: (k) => frags.get(k)?.source ?? null });
      if (out.refreshed > 0) {
        ed.setHtml(out.html);
        updateReport(report.id, { html: ed.getHtml(), page: ed.getPage() });
      }
      toast(out.skipped > 0 ? 'info' : 'success', t('report.refreshed', { n: out.refreshed, m: out.skipped }));
    } finally {
      setRefreshing(false);
    }
  };

  const askRefresh = () =>
    askConfirm({
      title: t('report.refresh'),
      message: t('report.refreshConfirm'),
      confirmLabel: t('report.refresh'),
      onConfirm: () => void doRefresh(),
    });

  const append = (html: string) => {
    const ed = editor.current;
    if (!ed) return;
    ed.setHtml(ed.getHtml() + html);
    updateReport(report.id, { html: ed.getHtml(), page: ed.getPage() });
  };

  const sendToAssistant = (tsv: string) => {
    try {
      localStorage.setItem('wdp_wd.data-analyst_raw', tsv.slice(0, 400000));
    } catch {
      toast('error', t('report.analyzeFail'));
      return;
    }
    setNonce((n) => n + 1);
    toast('success', t('report.analyzeReady'));
    // best effort: once the editor is back, switch to the Insert tab and open the assistant
    let tries = 0;
    let popped = false;
    const iv = setInterval(() => {
      const root = host.current;
      const all = (sel: string) => Array.from(root?.querySelectorAll<HTMLElement>(sel) ?? []);
      const visible = (re: RegExp, sel: string) => all(sel).find((x) => x.offsetParent !== null && re.test((x.textContent ?? '').trim()));
      const open = visible(/دستیار تحلیل داده|Data assistant/, 'button');
      if (open) {
        clearInterval(iv);
        open.click();
      } else if (!popped) {
        const trig = visible(/^[▾\s]*(Data analysis|تحلیل داده)[▾\s]*$/, '.wd-ribbon .wd-grp');
        if (trig) {
          popped = true; // open the collapsed ribbon group once (its trigger is the group's own button)
          (trig.querySelector<HTMLElement>(':scope > .wd-b') ?? trig).click();
        } else visible(/^(Insert|درج)$/, '[role=tab], .wd-tab')?.click();
      }
      if (++tries > 30) clearInterval(iv);
    }, 300);
  };

  const runCheck = () => {
    const ed = editor.current;
    if (ed) setCheckIssues(checkReport(ed.getHtml()));
  };
  /** Scroll to the text a problem is about (best effort: finds the first heading/paragraph that starts with it). */
  const goTo = (snippet: string) => {
    const el = [...(host.current?.querySelectorAll('h1,h2,h3,h4,h5,h6,p') ?? [])].find((n) => (n.textContent ?? '').replace(/\s+/g, ' ').trim().startsWith(snippet));
    if (!el) return;
    setCheckIssues(null);
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };

  return (
    <div className="report">
      <RibbonForeign tabs={parts?.tabs ?? null} panel={parts?.panel ?? null} />
      <RibbonAside><EditorUndoBar ed={status === 'ready' ? editor.current : null} /></RibbonAside>
      <RibbonTab id="report-home" label={sx('Report', 'گزارش')} order={10}>
        <RibbonGroup label={sx('Report', 'گزارش')}>
          <div className="rb-fields">
            <select className="select" aria-label={t('report.select')} data-testid="report-select" dir="auto" value={report.id} onChange={(e) => setActiveReport(e.target.value)}>
              {reports.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
            <input className="input" dir="auto" aria-label={t('report.name')} data-testid="report-name" value={report.name} onChange={(e) => updateReport(report.id, { name: e.target.value })} />
          </div>
          <RibbonBtn icon="plus" label={t('report.new')} data-testid="report-new" onClick={() => newReport(t('report.defaultName', { n: reports.length + 1 }))} />
          <RibbonBtn icon="trash" label={t('report.delete')} data-testid="report-delete" onClick={askDelete} />
        </RibbonGroup>
        <RibbonGroup label={sx('Insert', 'درج')}>
          <RibbonBtn icon="dashboard" label={t('report.insert')} className="primary" data-testid="report-insert" disabled={status !== 'ready' || dashboards.length === 0} title={dashboards.length === 0 ? t('report.noDashboards') : undefined} onClick={() => setInserting(true)} />
          <ShapeTools ribbon testId="report-shapes" host={host} disabled={status !== 'ready'} getEditor={() => editor.current} onSaved={() => { const ed = editor.current; if (ed) updateReport(report.id, { html: ed.getHtml(), page: ed.getPage() }); }} />
          <RibbonBtn icon="chartScatter" label={t('report.analyze')} data-testid="report-analyze" disabled={status !== 'ready'} title={t('report.analyzeHint')} onClick={() => setAnalyzing(true)} />
          {dashboards.length === 0 && <span className="sv-note rb-note" data-testid="nodash-note">{lang === 'fa' ? 'نمودارها از داشبورد می‌آیند. برای داده‌های نظرسنجی: نظرسنجی ← انتشار ← «ساخت داشبورد».' : 'Charts come from dashboards. For survey data: Surveys → Publish → “Create dashboard”.'}</span>}
        </RibbonGroup>
        <RibbonGroup label={sx('Check and update', 'بررسی و به‌روزرسانی')}>
          <RibbonBtn icon="check" label={sx('Check', 'بررسی')} data-testid="report-check-btn" disabled={status !== 'ready'} title={sx('Check structure, summary, headings and long paragraphs', 'بررسی ساختار، خلاصه، عنوان‌ها و پاراگراف‌های بلند')} onClick={runCheck} />
          <RibbonBtn icon="reset" label={t('report.refresh')} data-testid="report-refresh" disabled={status !== 'ready' || refreshing} title={t('report.refreshHint')} onClick={askRefresh} />
        </RibbonGroup>
      </RibbonTab>
      <div className="report-host-wrap">
        <div ref={host} className="report-host" data-testid="report-host" />
        {status === 'loading' && <div className="report-note">{t('report.loading')}</div>}
        {status === 'error' && <div className="report-note error">{t('report.loadFail')}</div>}
      </div>
      {checkIssues && <ReportCheckPanel issues={checkIssues} onGo={goTo} onClose={() => setCheckIssues(null)} />}
      {analyzing && (
        <AnalyzeModal
          onClose={() => setAnalyzing(false)}
          onSend={(tsv) => { setAnalyzing(false); sendToAssistant(tsv); }}
        />
      )}
      {inserting && (
        <InsertModal
          dashboards={dashboards}
          onClose={() => setInserting(false)}
          onInsert={(fragments, withSource) => {
            setInserting(false);
            const ed = editor.current;
            if (!ed) return;
            const html = fragments
              .map((f) => {
                // every item carries a link to its dashboard widget so that "Refresh data" can rebuild it later
                const tail = withSource && f.source ? f.source : '';
                if (f.insert.kind === 'html') return (f.title ? `<h3>${escapeHtml(f.title)}</h3>` : '') + tagNodes(f.insert.html + tail, f.key);
                const img = document.createElement('img');
                img.className = 'wd-chart';
                ed.setChart(img, f.insert.spec);
                if (f.title) img.alt = f.title; // a description for people who cannot see the chart
                img.style.maxWidth = '100%';
                return tagNodes(`<p>${img.outerHTML}</p>${tail}`, f.key);
              })
              .join('');
            append(html);
            toast('success', t('report.added', { n: fragments.length }));
          }}
        />
      )}
    </div>
  );
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Pick a saved query or a table; hands its rows to the data-analysis plugin as tab-separated text. */
function AnalyzeModal({ onClose, onSend }: { onClose: () => void; onSend: (tsv: string) => void }) {
  const t = useT();
  const queries = useStore((s) => s.queries);
  const tables = useStore((s) => s.tables);
  const surveys = useStore((s) => s.surveys);
  const [src, setSrc] = useState(queries[0] ? `q:${queries[0].id}` : tables[0] ? `t:${tables[0].name}` : '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const go = async () => {
    setBusy(true);
    setErr('');
    try {
      const [kind, id] = [src.slice(0, 1), src.slice(2)];
      let sql = '';
      if (kind === 'q') {
        const q = queries.find((x) => x.id === id);
        sql = q ? (q.manualSql ?? buildSql(q, tables)) : '';
      } else {
        const tb = tables.find((x) => x.name === id);
        sql = tb ? `SELECT * FROM "${tb.name.replace(/"/g, '""')}"` : '';
      }
      if (!sql.trim()) throw new Error(t('report.analyzeEmpty'));
      const res = await engine.run(sql, tables, getState().tablesVersion, 20000);
      const cell = (v: unknown) => (v === null || v === undefined ? '' : String(v).replace(/[\t\r\n]+/g, ' '));
      const tsv = [res.columns.join('\t'), ...res.rows.map((r) => r.map(cell).join('\t'))].join('\n');
      onSend(tsv);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={t('report.analyze')}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>{t('common.cancel')}</button>
          <button className="btn primary" disabled={!src || busy} onClick={go} data-testid="analyze-go">{t('report.analyzeGo')}</button>
        </>
      }
    >
      <p className="hint">{t('report.analyzeHint')}</p>
      <div className="field">
        <label className="label" htmlFor="an-src">{t('report.analyzeSource')}</label>
        <select id="an-src" className="select" dir="auto" value={src} onChange={(e) => setSrc(e.target.value)} data-testid="analyze-src">
          {queries.map((q) => <option key={q.id} value={`q:${q.id}`}>{t('report.analyzeQuery')}: {q.name}</option>)}
          {pickableTables(tables, surveys).map((tb) => <option key={tb.name} value={`t:${tb.name}`}>{t('report.analyzeTable')}: {tb.name}</option>)}
        </select>
      </div>
      {err && <p className="error-text" role="alert">{err}</p>}
    </Modal>
  );
}

type Fragment = { title: string; insert: ReportInsert; source?: string; key: string };

type T = ReturnType<typeof useT>;

/** One dashboard widget as report content (+ its source line), or null when it cannot be made from the given data. */
function makeFragment(dash: Dashboard, w: Widget, result: QueryResult | null, t: T, lang: 'fa' | 'en', locale: string): Fragment | null {
  const key = `${dash.id}/${w.id}`;
  if (w.type === 'note' || w.type === 'diagram' || w.type === 'shape') {
    const ins = widgetInsert(w, { columns: [] }, [], { otherLabel: '', totalLabel: '', tables: getState().tables });
    return ins ? { title: w.title, insert: ins, key } : null;
  }
  if (!result) return null;
  const q = getState().queries.find((x) => x.id === w.queryId);
  const tables = q ? queryTables(q, getState().tables) : [];
  const filters = dash.filters.filter((f) => f.sourceWidgetId !== w.id && (f.range || f.values.length > 0)).map((f) => `${f.column}: ${filterText(f, t)}`);
  const source = sourceHtml({ dashboard: dash.name, tables, filters, date: new Date() }, lang);
  const rows = filterRows(result, dash.filters, w.id);
  const insert = widgetInsert(w, result, rows, { otherLabel: t('chart.other'), totalLabel: t('pivot.total'), locale, countLabel: t('hist.count'), targetLabel: t('widget.target') });
  return insert ? { title: w.title, insert, source, key } : null;
}

function InsertModal({ dashboards, onClose, onInsert }: { dashboards: Dashboard[]; onClose: () => void; onInsert: (f: Fragment[], withSource: boolean) => void }) {
  const t = useT();
  const lang = useStore((s) => s.lang);
  const [withSource, setWithSource] = useState(true);
  const locale = useNumLocale();
  const [dashId, setDashId] = useState(dashboards[0]?.id ?? '');
  const dash = dashboards.find((d) => d.id === dashId) ?? dashboards[0];
  const widgets = dash?.widgets ?? [];
  const [widgetId, setWidgetId] = useState('');
  const widget = widgets.find((w) => w.id === widgetId) ?? widgets[0] ?? null;

  const ids = useMemo(() => widgets.map((w) => w.queryId), [widgets]);
  const results = useQueryResults(ids);

  const build = (w: Widget): Fragment | null => {
    if (!dash) return null;
    const st = w.queryId ? results.get(w.queryId) : undefined;
    return makeFragment(dash, w, st?.status === 'ok' ? st.result : null, t, lang, locale);
  };

  const one = widget ? build(widget) : null;
  const all = () =>
    widgets
      .slice()
      .sort((a, b) => a.rect.y - b.rect.y || a.rect.x - b.rect.x)
      .map(build)
      .filter((f): f is Fragment => f !== null);
  const allFragments = all();

  return (
    <Modal
      title={t('report.insertTitle')}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>{t('common.cancel')}</button>
          <button className="btn" disabled={allFragments.length === 0} onClick={() => onInsert(allFragments, withSource)} data-testid="insert-all">{t('report.addAll', { n: allFragments.length })}</button>
          <button className="btn primary" disabled={!one} onClick={() => one && onInsert([one], withSource)} data-testid="insert-one">{t('report.add')}</button>
        </>
      }
    >
      <div className="widget-editor">
        <div className="col" style={{ gap: 14 }}>
          <div className="field">
            <label className="label" htmlFor="ri-dash">{t('slide.dashboard')}</label>
            <select id="ri-dash" className="select" dir="auto" value={dash?.id ?? ''} onChange={(e) => { setDashId(e.target.value); setWidgetId(''); }}>
              {dashboards.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </div>
          <div className="field">
            <label className="label" htmlFor="ri-widget">{t('slide.widget')}</label>
            <select id="ri-widget" className="select" dir="auto" value={widget?.id ?? ''} onChange={(e) => setWidgetId(e.target.value)}>
              {widgets.map((w) => <option key={w.id} value={w.id}>{w.title || t(`wtype.${w.type}` as Key)}</option>)}
            </select>
          </div>
          <label className="check"><input type="checkbox" data-testid="insert-source" checked={withSource} onChange={(e) => setWithSource(e.target.checked)} /> {t('report.withSource')}</label>
          <p className="hint">{t('report.insertHint')}</p>
        </div>
        <div className="widget-preview">
          <div className="label">{t('widget.preview')}</div>
          <div className="widget-preview-box card">
            {widget && dash && (
              <WidgetBody widget={widget} state={widget.queryId ? results.get(widget.queryId) : undefined} filters={dash.filters} asTable={false} />
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
