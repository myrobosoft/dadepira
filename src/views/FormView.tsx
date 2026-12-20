import { EditorUndoBar } from '../components/EditorUndoBar';
import { formConfig } from '../core/wordConfig';
import { ShapeTools } from '../components/ShapeView';
import { sanitizeHtml } from '../core/sanitizeHtml';
import { widgetInsert } from '../core/reportInsert';
import { useEffect, useMemo, useRef, useState } from 'react';
import { PanelToggle, usePanelClasses } from '../components/PanelToggle';
import { useUdfVersion } from '../store/useUdf';
import { fillTemplate, formTemplate, searchRows, starterTemplate, unknownFields, type TemplateKind } from '../core/forms';
import { loadWordEditor } from '../core/wordEditor';
import type { WdApp, WdEditor } from '../core/wordEditor';
import { RibbonAside, RibbonBtn, RibbonForeign, RibbonGroup, RibbonTab } from '../components/AppRibbon';
import { Icon } from '../components/Icon';
import { FormPaper, pageSetup } from '../components/FormPaper';
import { useFmt, useT } from '../i18n';
import { askConfirm, deleteForm, newForm, setActiveForm, setLang, setPrintForm, toast, updateForm } from '../store/actions';
import { getState, useStore } from '../store/store';
import { useFormData } from './useFormData';
import { uid } from '../core/ids';
import type { FormSource } from '../core/types';

type Mode = 'design' | 'fill';

export function FormView() {
  const pc = usePanelClasses(['ffields']);
  const t = useT();
  const forms = useStore((s) => s.forms);
  const activeId = useStore((s) => s.activeFormId);
  const queries = useStore((s) => s.queries);
  const lang = useStore((s) => s.lang);
  const form = forms.find((f) => f.id === activeId) ?? forms[0] ?? null;
  const formId = form?.id ?? null;
  const [mode, setMode] = useState<Mode>(() => (getState().kiosk ? 'fill' : 'design'));

  const fd = useFormData(form);
  const st = fd.main;
  const columns = st?.status === 'ok' ? st.result.columns : [];
  const rows = st?.status === 'ok' ? st.result.rows : [];

  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<WdEditor | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [parts, setParts] = useState<{ tabs: HTMLElement; panel: HTMLElement } | null>(null);
  const [html, setHtml] = useState(''); // mirrors the template for the unknown-field warning

  // Load the editor script/styles once (the styles are also needed to show filled pages); mount only in design mode.
  useEffect(() => {
    loadWordEditor().catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!formId || mode !== 'design') return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let app: WdApp | null = null;
    let ed: WdEditor | null = null;
    const save = () => {
      if (!ed) return;
      clearTimeout(timer);
      const h = ed.getHtml();
      updateForm(formId, { html: h, page: ed.getPage() });
      setHtml(h);
    };
    setStatus('loading');
    loadWordEditor()
      .then((wd) => {
        if (cancelled || !host.current) return;
        const cur = getState().forms.find((f) => f.id === formId);
        app = wd.mountWordApp(host.current, {
          html: sanitizeHtml(cur?.html ?? ''),
          page: cur?.page,
          lang,
          config: formConfig(),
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
      save();
      try {
        app?.destroy();
      } catch {
        /* ignore */
      }
      if (host.current) host.current.innerHTML = '';
      editor.current = null;
    };
  }, [formId, lang, mode]);

  useEffect(() => setHtml(form?.html ?? ''), [formId]); // eslint-disable-line react-hooks/exhaustive-deps

  // a hook below the early return would crash the app when the first form is created
  const dashboards = useStore((s) => s.dashboards);

  if (!form) {
    return (
      <div className="empty-state">
        <Icon name="form" size={40} />
        <h2>{t('form.emptyTitle')}</h2>
        <p>{t('form.emptyText')}</p>
        <button className="btn primary" data-testid="new-form" onClick={() => newForm(t('form.defaultName', { n: 1 }), queries[0]?.id ?? null)}>
          <Icon name="plus" size={16} /> {t('form.new')}
        </button>
      </div>
    );
  }

  const askDelete = () =>
    askConfirm({
      title: t('form.delete'),
      message: t('form.deleteConfirm', { name: form.name }),
      confirmLabel: t('common.delete'),
      danger: true,
      onConfirm: () => deleteForm(form.id),
    });

  /** Inserts text at the cursor of the editor; falls back to appending a paragraph when the cursor is elsewhere. */
  const insert = (text: string) => {
    const ed = editor.current;
    if (!ed) return;
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && host.current?.contains(sel.anchorNode) && document.execCommand('insertText', false, text)) return;
    ed.setHtml(`${ed.getHtml()}<p>${text}</p>`);
    updateForm(form.id, { html: ed.getHtml(), page: ed.getPage() });
    setHtml(ed.getHtml());
  };

  const diagrams = dashboards.flatMap((d) => d.widgets.filter((w) => w.type === 'diagram').map((w) => ({ id: w.id, label: `${d.name} / ${w.title || t('wtype.diagram')}`, widget: w })));
  /** Puts a flowchart widget of a dashboard into the form as a picture (the same on every record). */
  const addDiagram = (id: string) => {
    const ed = editor.current;
    const d = diagrams.find((x) => x.id === id);
    if (!ed || !d) return;
    const ins = widgetInsert(d.widget, { columns: [] }, [], { otherLabel: '', totalLabel: '', tables: getState().tables });
    if (!ins || ins.kind !== 'html') return;
    ed.setHtml(ed.getHtml() + ins.html);
    updateForm(form.id, { html: ed.getHtml(), page: ed.getPage() });
    setHtml(ed.getHtml());
  };

  const addStarter = () => {
    const ed = editor.current;
    if (!ed || columns.length === 0) return;
    ed.setHtml(ed.getHtml() + starterTemplate(form.name, columns, rows));
    updateForm(form.id, { html: ed.getHtml(), page: ed.getPage() });
    setHtml(ed.getHtml());
  };

  const addTemplate = (kind: TemplateKind) => {
    const ed = editor.current;
    if (!ed || columns.length === 0) return;
    const first = sources.find((x) => x.alias.trim() && fd.sourceColumns[x.alias.trim().toLowerCase()]?.length);
    const extra = first ? { alias: first.alias.trim(), columns: fd.sourceColumns[first.alias.trim().toLowerCase()] } : null;
    ed.setHtml(ed.getHtml() + formTemplate(kind, form.name, columns, extra, lang === 'fa'));
    updateForm(form.id, { html: ed.getHtml(), page: ed.getPage() });
    setHtml(ed.getHtml());
  };

  const unknown = columns.length > 0 && !fd.loading ? unknownFields(html, columns, fd.sourceColumns) : [];
  const sources = form.sources ?? [];
  const setSources = (next: FormSource[]) => updateForm(form.id, { sources: next });
  const patchSource = (id: string, p: Partial<FormSource>) => setSources(sources.map((x) => (x.id === id ? { ...x, ...p } : x)));
  const addSource = () => {
    const taken = new Set(sources.map((x) => x.alias.toLowerCase()));
    let n = sources.length + 2;
    while (taken.has(`q${n}`)) n++;
    setSources([...sources, { id: uid('fs'), alias: `q${n}`, queryId: null }]);
  };

  return (
    <div className="report forms">
      <RibbonForeign tabs={parts?.tabs ?? null} panel={parts?.panel ?? null} expect={mode === 'design'} />
      <RibbonAside>
        <EditorUndoBar ed={status === 'ready' ? editor.current : null} />
        <div className="seg" role="tablist">
          <button role="tab" aria-selected={mode === 'design'} className={`seg-btn${mode === 'design' ? ' active' : ''}`} data-testid="form-mode-design" onClick={() => setMode('design')}>{t('form.design')}</button>
          <button role="tab" aria-selected={mode === 'fill'} className={`seg-btn${mode === 'fill' ? ' active' : ''}`} data-testid="form-mode-fill" onClick={() => setMode('fill')}>{t('form.fill')}</button>
        </div>
      </RibbonAside>
      <RibbonTab id="form-home" label={lang === 'fa' ? 'فرم' : 'Form'} order={10}>
        <RibbonGroup label={lang === 'fa' ? 'فرم جاری' : 'Current form'}>
          <div className="rb-fields">
            <select className="select" aria-label={t('form.select')} data-testid="form-select" dir="auto" value={form.id} onChange={(e) => setActiveForm(e.target.value)}>
              {forms.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
            <input className="input" dir="auto" aria-label={t('form.name')} data-testid="form-name" value={form.name} onChange={(e) => updateForm(form.id, { name: e.target.value })} />
          </div>
          <RibbonBtn icon="plus" label={t('form.new')} data-testid="form-new" onClick={() => newForm(t('form.defaultName', { n: forms.length + 1 }), form.queryId)} />
          <RibbonBtn icon="trash" label={t('form.delete')} data-testid="form-delete" onClick={askDelete} />
        </RibbonGroup>
        <RibbonGroup label={lang === 'fa' ? 'منبع داده' : 'Data source'}>
          <div className="rb-fields">
            <select className="select" aria-label={t('form.source')} title={queries.length === 0 ? t('form.noQueries') : t('form.source')} data-testid="form-source" dir="auto" value={form.queryId ?? ''} onChange={(e) => updateForm(form.id, { queryId: e.target.value || null })}>
              <option value="">{t('form.noSource')}</option>
              {queries.map((q) => <option key={q.id} value={q.id}>{q.name}</option>)}
            </select>
          </div>
        </RibbonGroup>
      </RibbonTab>

      {mode === 'design' ? (
        <div className={`form-design ${pc}`}>
          <PanelToggle id="ffields" side="end" label={lang === 'fa' ? 'جمع/باز کردن پنل فیلدها' : 'Toggle fields panel'} />
          <div className="report-host-wrap">
            <div ref={host} className="report-host" data-testid="form-host" />
            {status === 'loading' && <div className="report-note">{t('report.loading')}</div>}
            {status === 'error' && <div className="report-note error">{t('report.loadFail')}</div>}
          </div>
          <aside className="form-fields" aria-label={t('form.fields')}>
            <div className="form-templates" data-testid="form-templates">
              <div className="label">{lang === 'fa' ? '✨ قالب‌های آماده (افزودن به سند)' : '✨ Ready-made templates (add to document)'}</div>
              <div className="form-field-list">
                {([['card', 'Record card', 'کارت رکورد'], ['invoice', 'Invoice', 'فاکتور'], ['certificate', 'Certificate', 'گواهی‌نامه'], ['letter', 'Letter', 'نامه']] as const).map(([k, en, fa]) => (
                  <button key={k} className="btn sm" data-testid={`form-tpl-${k}`} disabled={status !== 'ready' || columns.length === 0} onClick={() => addTemplate(k)}>{lang === 'fa' ? fa : en}</button>
                ))}
              </div>
            </div>
            <div className="form-templates">
              <div className="label">{lang === 'fa' ? 'شکل‌ها' : 'Shapes'}</div>
              <ShapeTools testId="form-shapes" host={host} disabled={status !== 'ready'} getEditor={() => editor.current} onSaved={() => { const ed = editor.current; if (ed) { updateForm(form.id, { html: ed.getHtml(), page: ed.getPage() }); setHtml(ed.getHtml()); } }} />
            </div>
            <div className="label" style={{ marginTop: 12 }}>{t('form.fields')}</div>
            <p className="hint">{t('form.fieldsHint')}</p>
            {columns.length === 0 && <p className="hint">{form.queryId ? t('form.loading') : t('form.pickSource')}</p>}
            <div className="form-field-list">
              {columns.map((c) => (
                <div className="form-field" key={c}>
                  <button className="btn ghost sm grow" dir="auto" data-testid="field-insert" disabled={status !== 'ready'} onMouseDown={(e) => e.preventDefault()} onClick={() => insert(`{{${c}}}`)} title={`{{${c}}}`}>{c}</button>
                  <button className="btn ghost sm icon-only" aria-label={`${t('form.check')}: ${c}`} title={`${t('form.check')} {{?${c}}}`} disabled={status !== 'ready'} onMouseDown={(e) => e.preventDefault()} onClick={() => insert(`{{?${c}}}`)}>☑</button>
                </div>
              ))}
            </div>
            <div className="label" style={{ marginTop: 12 }}>{t('form.special')}</div>
            <div className="form-field-list">
              {([['#', 'form.sp.number'], ['total', 'form.sp.total'], ['date', 'form.sp.date']] as const).map(([k, label]) => (
                <button key={k} className="btn ghost sm" disabled={status !== 'ready'} onMouseDown={(e) => e.preventDefault()} onClick={() => insert(`{{${k}}}`)}>{t(label)} <code>{`{{${k}}}`}</code></button>
              ))}
            </div>
            {diagrams.length > 0 && (
              <select className="select sm" style={{ marginTop: 8 }} data-testid="form-add-diagram" value="" disabled={status !== 'ready'} onChange={(e) => addDiagram(e.target.value)}>
                <option value="">{lang === 'fa' ? 'افزودن فلوچارت از داشبورد…' : 'Add a flowchart from a dashboard…'}</option>
                {diagrams.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
              </select>
            )}
            <div className="label" style={{ marginTop: 12 }}>{t('form.srcTitle')}</div>
            <p className="hint">{t('form.srcHint')}</p>
            {sources.map((src) => {
              const sres = src.queryId ? fd.results.get(src.queryId) : undefined;
              const scols = sres?.status === 'ok' ? sres.result.columns : [];
              const alias = src.alias.trim();
              return (
                <div className="form-source" key={src.id} data-testid="form-source-item">
                  <div className="form-source-head">
                    <input className="input sm" dir="ltr" aria-label={t('form.srcAlias')} data-testid="form-source-alias" value={src.alias} onChange={(e) => patchSource(src.id, { alias: e.target.value.replace(/[^\p{L}\p{N}_]/gu, '') })} />
                    <button className="btn ghost sm icon-only" aria-label={t('form.srcRemove')} title={t('form.srcRemove')} onClick={() => setSources(sources.filter((x) => x.id !== src.id))}><Icon name="trash" size={14} /></button>
                  </div>
                  <select className="select sm" dir="auto" aria-label={t('form.source')} data-testid="form-source-query" value={src.queryId ?? ''} onChange={(e) => patchSource(src.id, { queryId: e.target.value || null, col: undefined })}>
                    <option value="">{t('form.noSource')}</option>
                    {queries.map((q) => <option key={q.id} value={q.id}>{q.name}</option>)}
                  </select>
                  {scols.length > 0 && (
                    <div className="form-source-link">
                      <span className="hint">{t('form.srcLink')}</span>
                      <select className="select sm" dir="auto" aria-label={t('form.srcMainCol')} data-testid="form-source-maincol" value={src.mainCol ?? ''} onChange={(e) => patchSource(src.id, { mainCol: e.target.value || undefined, col: e.target.value ? src.col : undefined })}>
                        <option value="">{t('form.srcNoLink')}</option>
                        {columns.map((c) => <option key={c} value={c}>{c}</option>)}
                      </select>
                      {src.mainCol && (
                        <select className="select sm" dir="auto" aria-label={t('form.srcCol')} data-testid="form-source-col" value={src.col ?? ''} onChange={(e) => patchSource(src.id, { col: e.target.value || undefined })}>
                          <option value="">—</option>
                          {scols.map((c) => <option key={c} value={c}>{c}</option>)}
                        </select>
                      )}
                    </div>
                  )}
                  {alias && scols.length > 0 && (
                    <>
                      <div className="form-field-list">
                        {scols.map((c) => (
                          <div className="form-field" key={c}>
                            <button className="btn ghost sm grow" dir="auto" data-testid="field-insert" disabled={status !== 'ready'} onMouseDown={(e) => e.preventDefault()} onClick={() => insert(`{{${alias}.${c}}}`)} title={`{{${alias}.${c}}}`}>{c}</button>
                            <button className="btn ghost sm icon-only" aria-label={`${t('form.check')}: ${c}`} disabled={status !== 'ready'} onMouseDown={(e) => e.preventDefault()} onClick={() => insert(`{{?${alias}.${c}}}`)}>☑</button>
                          </div>
                        ))}
                      </div>
                      <div className="form-source-repeat">
                        <button className="btn sm" disabled={status !== 'ready'} title={t('form.repeatRowHint')} onMouseDown={(e) => e.preventDefault()} onClick={() => insert(`{{#each ${alias}}}`)}>{t('form.repeatRow')}</button>
                        <button className="btn sm" disabled={status !== 'ready'} title={t('form.repeatBlockHint')} onMouseDown={(e) => e.preventDefault()} onClick={() => insert(`{{#each ${alias}}}{{/each}}`)}>{t('form.repeatBlock')}</button>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
            <button className="btn sm" style={{ marginTop: 8 }} data-testid="form-add-source" onClick={addSource}>{t('form.srcAdd')}</button>
            {columns.length > 0 && (
              <>
              <button className="btn sm" style={{ marginTop: 12 }} data-testid="form-starter" title={t('form.starterHint')} disabled={status !== 'ready'} onClick={addStarter}>{t('form.starter')}</button>
              </>
            )}
            {unknown.length > 0 && <p className="form-warn" data-testid="form-unknown">{t('form.unknown', { names: unknown.join(', ') })}</p>}
            <div className="label" style={{ marginTop: 12 }}>{t('form.syntaxTitle')}</div>
            <p className="hint" dir="ltr">{t('form.syntax')}</p>
          </aside>
        </div>
      ) : (
        <FillPanel formId={form.id} />
      )}
    </div>
  );
}

function FillPanel({ formId }: { formId: string }) {
  const pc = usePanelClasses(['frecs']);
  const t = useT();
  const fmt = useFmt();
  const lang = useStore((s) => s.lang);
  const form = useStore((s) => s.forms.find((f) => f.id === formId));
  const fd = useFormData(form);
  const st = fd.main;
  const [q, setQ] = useState('');
  const [cur, setCur] = useState(0);

  const rows = st?.status === 'ok' ? st.result.rows : [];
  const columns = st?.status === 'ok' ? st.result.columns : [];
  const matches = useMemo(() => searchRows(rows, q), [rows, q]);
  const pos = Math.min(cur, Math.max(0, matches.length - 1));
  const rowIndex = matches[pos];
  const setup = pageSetup(form?.page, lang === 'fa' ? 'rtl' : 'ltr');
  const date = new Date().toLocaleDateString(lang === 'fa' ? 'fa-IR' : 'en-GB');

  useEffect(() => setCur(0), [q, formId]);

  const udfVer = useUdfVersion();
  const filled = useMemo(
    () => (form && rowIndex !== undefined ? fillTemplate(form.html, columns, rows[rowIndex], { index: rowIndex, total: rows.length, date, sources: fd.sourcesFor(columns, rows[rowIndex]) }) : ''),
    [form, columns, rows, rowIndex, date, fd, udfVer], // eslint-disable-line react-hooks/exhaustive-deps
  );

  if (!form) return null;
  if (!form.queryId) return <div className="empty-state"><p>{t('form.pickSource')}</p></div>;
  if (st?.status === 'error') return <div className="empty-state"><p>{t('form.queryError', { msg: st.message })}</p></div>;
  if (st?.status !== 'ok' || fd.loading) return <div className="empty-state"><p>{t('form.loading')}</p></div>;

  const print = (idx: number[]) => {
    if (idx.length === 0) return toast('info', t('form.noRecords'));
    setPrintForm({ formId, rows: idx });
  };
  const label = (r: (string | number | null)[]) => r.slice(0, 2).map((v) => (v === null ? '' : String(v))).filter(Boolean).join(' · ');

  return (
    <div className={`form-fill ${pc}`}>
      <PanelToggle id="frecs" side="start" label={lang === 'fa' ? 'جمع/باز کردن لیست رکوردها' : 'Toggle record list'} />
      <aside className="form-records">
        <input className="input" dir="auto" placeholder={t('form.search')} aria-label={t('form.search')} data-testid="form-search" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="hint">{t('form.count', { n: fmt(matches.length) })}</div>
        <ul className="form-record-list" data-testid="form-records">
          {matches.length === 0 && <li className="hint">{t('form.noRecords')}</li>}
          {matches.map((ri, i) => (
            <li key={ri}>
              <button className={`form-record${i === pos ? ' active' : ''}`} dir="auto" onClick={() => setCur(i)}>{label(rows[ri]) || `#${ri + 1}`}</button>
            </li>
          ))}
        </ul>
      </aside>
      <section className="form-stage">
        <div className="form-stage-bar">
          <button className="btn ghost icon-only" aria-label={t('form.prev')} title={t('form.prev')} disabled={pos <= 0} onClick={() => setCur(pos - 1)}><Icon name="chevronLeft" size={16} /></button>
          <span className="hint">{matches.length === 0 ? '0' : `${fmt(pos + 1)} / ${fmt(matches.length)}`}</span>
          <button className="btn ghost icon-only" aria-label={t('form.next')} title={t('form.next')} disabled={pos >= matches.length - 1} onClick={() => setCur(pos + 1)}><Icon name="chevronRight" size={16} /></button>
          <span className="spacer" />
          <button className="btn" data-testid="form-print-one" disabled={rowIndex === undefined} onClick={() => rowIndex !== undefined && print([rowIndex])}><Icon name="download" size={16} /> {t('form.printOne')}</button>
          <button className="btn primary" data-testid="form-print-all" disabled={matches.length === 0} onClick={() => print(matches)}><Icon name="download" size={16} /> {t('form.printAll', { n: fmt(matches.length) })}</button>
        </div>
        <div className="form-stage-scroll">
          {rowIndex !== undefined && <FormPaper html={filled} setup={setup} />}
        </div>
      </section>
    </div>
  );
}
