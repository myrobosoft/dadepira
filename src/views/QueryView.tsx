import { UndoBar } from '../components/UndoBar';
import { RibbonAside, RibbonBtn, RibbonGroup, RibbonTab } from '../components/AppRibbon';
import { resultToSql } from '../core/sqlExport';
import { explainSqlError } from '../core/sqlHints';
import { parseSqlToQuery, recomputeCtes } from '../core/sqlParse';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { PanelToggle, usePanelClasses } from '../components/PanelToggle';
import { Icon } from '../components/Icon';
import { GregorianInput, JalaliInput, Modal } from '../components/ui';
import { ResultGrid } from '../components/ResultGrid';
import { SqlEditor } from '../components/SqlEditor';
import { SqlHelp } from '../components/SqlHelp';
import { engine } from '../core/appEngine';
import { bindParams, paramNames } from '../core/queryParams';
import { CrosstabWizard } from '../components/CrosstabWizard';
import { QueryWizards } from '../components/QueryWizards';
import { ActionPlanPanel } from '../components/ActionPlanPanel';
import { classifyAction, planAction } from '../core/actionQuery';
import type { ActionPlan } from '../core/actionQuery';
import { createSqlJsDriver } from '../core/sqljsDriver';
import { SqlError } from '../core/engine';
import { downloadText, safeFileName, toCsv, toJson } from '../core/exporters';
import { tableFromResult } from '../core/importers';
import { uid, uniqueName } from '../core/ids';
import { includedTables, moveField, removeField, removeJoinCascade, setBase } from '../core/queryOps';
import { suggestJoin } from '../core/relations';
import { activeTableNames, buildSql, emptyQuery, fieldAliases, isFormula, qref, queryTables, safeExpr, usableFields } from '../core/sqlBuilder';
import type {
  Agg,
  FilterOp,
  JoinType,
  QField,
  QFilter,
  QJoin,
  QueryDef,
  QueryResult,
  Relation,
  Table,
} from '../core/types';
import { AGGS, FILTER_OPS } from '../core/types';
import { useFmt, useT } from '../i18n';
import type { T } from '../i18n';
import {
  addTables,
  askConfirm,
  closeConfirm,
  deleteQuery,
  duplicateQuery,
  newQuery,
  setActiveQuery,
  setView,
  toast,
  updateQuery,
} from '../store/actions';
import { useStore } from '../store/store';

const SEP = '\t';
const enc = (table: string, column: string) => `${table}${SEP}${column}`;
const dec = (v: string): [string, string] => {
  const i = v.indexOf(SEP);
  return i < 0 ? [v, ''] : [v.slice(0, i), v.slice(i + 1)];
};

export function QueryView() {
  const t = useT();
  const tables = useStore((s) => s.tables);
  const queries = useStore((s) => s.queries);
  const activeId = useStore((s) => s.activeQueryId);
  const selected = useStore((s) => s.selectedTable);
  const q = queries.find((x) => x.id === activeId) ?? queries[0];

  if (tables.length === 0) {
    return (
      <div className="empty">
        <div className="empty-inner">
          <Icon name="query" size={44} />
          <h2>{t('q.noTablesTitle')}</h2>
          <p>{t('q.noTablesText')}</p>
          <div className="empty-actions">
            <button className="btn primary" onClick={() => setView('data')}>
              {t('nav.data')}
            </button>
          </div>
        </div>
      </div>
    );
  }
  if (!q) {
    return (
      <div className="empty">
        <div className="empty-inner">
          <Icon name="query" size={44} />
          <h2>{t('q.emptyTitle')}</h2>
          <p>{t('q.emptyText')}</p>
          <div className="empty-actions">
            <button className="btn primary" onClick={() => newQuery(t('q.defaultName', { n: 1 }), selected ?? tables[0].name)}>
              <Icon name="plus" size={16} />
              {t('q.new')}
            </button>
          </div>
        </div>
      </div>
    );
  }
  return <Workspace key={q.id} q={q} />;
}

// ---------------------------------------------------------------------------

type RunState =
  | { status: 'idle' }
  | { status: 'running' }
  | { status: 'ok'; result: QueryResult }
  | { status: 'action'; plan: ActionPlan }
  | { status: 'error'; message: string };

function Workspace({ q }: { q: QueryDef }) {
  const pc = usePanelClasses(['qleft']);
  const lang = useStore((s) => s.lang);
  const t = useT();
  const tables = useStore((s) => s.tables);
  const version = useStore((s) => s.tablesVersion);
  const relations = useStore((s) => s.relations);
  const queries = useStore((s) => s.queries);
  const selected = useStore((s) => s.selectedTable);

  const generated = useMemo(() => buildSql(q, tables), [q, tables]);
  const manual = q.manualSql !== null;
  const sql = q.manualSql ?? generated;

  const [run, setRun] = useState<RunState>({ status: 'idle' });
  const [helpOpen, setHelpOpen] = useState(false);
  const [xtOpen, setXtOpen] = useState(false);
  const [qwOpen, setQwOpen] = useState(false);
  const sqlHandle = useRef<{ insert: (text: string) => void } | null>(null);
  const seq = useRef(0);

  const pNames = useMemo(() => paramNames(sql), [sql]);
  const execute = useCallback(
    async (raw: string) => {
      const my = ++seq.current;
      if (raw.trim() === '') {
        setRun({ status: 'idle' });
        return;
      }
      let text = raw;
      const names = paramNames(raw);
      if (names.length) {
        const vals = q.params ?? {};
        const missing = names.filter((n) => !(n in vals));
        if (missing.length) { setRun({ status: 'error', message: lang === 'fa' ? `مقدار پارامتر را وارد کنید: ${missing.map((m) => ':' + m).join('، ')}` : `Enter a value for: ${missing.map((m) => ':' + m).join(', ')}` }); return; }
        text = bindParams(raw, vals);
      }
      setRun({ status: 'running' });
      try {
        if (classifyAction(text)) {
          const plan = await planAction(text, tables, createSqlJsDriver, lang === 'fa', new Date(), relations);
          if (my === seq.current) setRun({ status: 'action', plan });
          return;
        }
        const result = await engine.run(text, tables, version);
        if (my === seq.current) setRun({ status: 'ok', result });
      } catch (e) {
        if (my !== seq.current) return;
        const message =
          e instanceof SqlError && e.code !== 'engine' ? t(`q.err.${e.code}`) : e instanceof Error ? e.message : String(e);
        const hint = e instanceof SqlError && e.code !== 'engine' ? '' : explainSqlError(message, tables, lang === 'fa');
        setRun({ status: 'error', message: hint ? `${message}\n${hint}` : message });
      }
    },
    [tables, version, t, lang, relations, q.params],
  );

  // Designer mode re-runs automatically (debounced); manual SQL only runs on request.
  useEffect(() => {
    if (manual) return;
    const h = setTimeout(() => void execute(generated), 220);
    return () => clearTimeout(h);
  }, [manual, generated, execute]);

  const parsed = useMemo(() => (manual && q.manualSql!.trim() !== '' ? parseSqlToQuery(q.manualSql!, tables) : null), [manual, q.manualSql, tables]);
  const fa = lang === 'fa';
  // Hand-written SQL that the designer can read is mirrored live; the first change made in the designer takes over.
  const mirror: QueryDef | null = manual && parsed && parsed.ok ? { ...q, ...parsed.query, manualSql: null } : null;
  const droppedNotes = parsed && parsed.ok ? parsed.notes.filter((n) => n.level === 'dropped') : [];
  const designUpd = (fn: (x: QueryDef) => QueryDef) => {
    if (!mirror) return updateQuery(q.id, fn);
    const apply = () => {
      closeConfirm();
      updateQuery(q.id, () => ({ ...fn(mirror), manualSql: null }));
    };
    if (droppedNotes.length === 0) return apply();
    askConfirm({
      title: fa ? 'بخشی از SQL در طراح نمی‌گنجد' : 'Part of your SQL does not fit the designer',
      message: (fa ? 'با تغییر در طراح این بخش‌ها حذف می‌شوند:\n' : 'Changing it in the designer will lose these parts:\n') + droppedNotes.map((n) => `• ${n.text}`).join('\n'),
      confirmLabel: fa ? 'ادامه و حذف این بخش‌ها' : 'Continue anyway',
      danger: true,
      onConfirm: apply,
    });
  };
  const loadIntoDesigner = () => {
    if (!parsed || !parsed.ok) return;
    const apply = () => {
      closeConfirm();
      updateQuery(q.id, (x) => ({ ...x, ...parsed.query, manualSql: null }));
    };
    const dropped = parsed.notes.filter((n) => n.level === 'dropped');
    if (dropped.length === 0) return apply();
    askConfirm({
      title: fa ? 'بخشی از SQL در طراح نمی‌گنجد' : 'Part of your SQL does not fit the designer',
      message: (fa ? 'این بخش‌ها هنگام بارگذاری حذف می‌شوند:\n' : 'These parts will be lost when loading:\n') + dropped.map((n) => `• ${n.text}`).join('\n'),
      confirmLabel: fa ? 'بارگذاری با حذف این بخش‌ها' : 'Load anyway',
      danger: true,
      onConfirm: apply,
    });
  };

  const onEditSql = (text: string) => {
    if (text === sql) return;
    updateQuery(q.id, (x) => ({ ...x, manualSql: text }));
  };

  const backToDesigner = () => {
    const apply = () => {
      closeConfirm();
      updateQuery(q.id, (x) => ({ ...x, manualSql: null }));
    };
    if (q.manualSql !== null && q.manualSql.trim() !== generated.trim() && q.manualSql.trim() !== '') {
      askConfirm({
        title: t('q.discardTitle'),
        message: t('q.discardMsg'),
        confirmLabel: t('q.discardConfirm'),
        danger: true,
        onConfirm: apply,
      });
    } else apply();
  };

  return (
    <div className={`q-layout ${pc}`}>
      <PanelToggle id="qleft" side="start" label={lang === 'fa' ? 'جمع/باز کردن ویرایشگر کوئری' : 'Toggle query editor'} />
      <div className="q-left">
        <div className={`q-designer${manual && !mirror ? ' locked' : ''}`}>
          {manual && (
            <div className="banner" style={{ borderRadius: 10, border: '1px solid var(--border)' }}>
              <Icon name="alert" size={17} />
              <span className="grow" dir={fa ? 'rtl' : 'ltr'}>
                {mirror ? (fa ? 'SQL را دستی نوشته‌اید؛ طراح همان را نشان می‌دهد و با اولین تغییر در طراح، SQL از روی آن بازسازی می‌شود.' : 'You wrote the SQL by hand; the designer shows it, and your first change there rebuilds the SQL from the designer.') : t('q.manualBanner')}
                {parsed &&
                  (parsed.ok ? (
                    <span data-testid="sql-load-hint" style={{ display: 'block', fontSize: 12.5, marginTop: 3 }}>
                      {parsed.notes.some((n) => n.level === 'dropped')
                        ? (fa ? 'بیشتر SQL در طراح نشان داده می‌شود؛ بخش‌های ناسازگار هنگام بارگذاری گزارش می‌شوند.' : 'Most of this SQL can be shown in the designer; parts that do not fit are listed when you load it.')
                        : (fa ? 'این SQL را می‌شود کامل در طراح بارگذاری کرد.' : 'This SQL can be loaded into the designer completely.')}
                    </span>
                  ) : (
                    <span data-testid="sql-load-hint" dir="ltr" style={{ display: 'block', fontSize: 12.5, marginTop: 3, textAlign: 'start' }}>
                      {(fa ? 'در طراح نمی‌گنجد: ' : 'Not loadable into the designer: ') + parsed.reason}
                    </span>
                  ))}
              </span>
              {parsed?.ok && (
                <button className="btn sm primary" data-testid="sql-load" onClick={loadIntoDesigner}>
                  {fa ? 'بارگذاری در طراح' : 'Load into designer'}
                </button>
              )}
              <button className="btn sm" onClick={backToDesigner}>
                {t('q.backToDesigner')}
              </button>
            </div>
          )}
          <Designer q={mirror ?? q} tables={tables} relations={relations} upd={designUpd} />
        </div>
      </div>

      <RibbonAside><UndoBar section="queries" /></RibbonAside>
      <RibbonTab id="q-home" label={fa ? 'کوئری' : 'Query'} order={10}>
        <RibbonGroup label={fa ? 'کوئری جاری' : 'Current query'}>
          <QueryTabs q={q} />
        </RibbonGroup>
        <RibbonGroup label={fa ? 'کوئری‌ها' : 'Queries'}>
          <RibbonBtn icon="plus" label={t('q.new')} data-testid="q-new" onClick={() => newQuery(t('q.defaultName', { n: queries.length + 1 }), selected ?? tables[0]?.name ?? null)} />
          <RibbonBtn icon="copy" label={t('q.duplicate')} data-testid="q-dup" onClick={() => duplicateQuery(q.id, t('q.copyName', { name: q.name }))} />
          <RibbonBtn icon="trash" label={t('common.delete')} data-testid="q-del" onClick={() => askConfirm({
            title: t('q.deleteTitle'),
            message: t('q.deleteMsg', { name: q.name }),
            confirmLabel: t('common.delete'),
            danger: true,
            onConfirm: () => { closeConfirm(); deleteQuery(q.id); },
          })} />
        </RibbonGroup>
        <RibbonGroup label={fa ? 'اجرا' : 'Run'}>
          <RibbonBtn icon="play" label={t('q.run')} className="primary" data-testid="q-run" title="Ctrl+Enter" disabled={sql.trim() === '' || run.status === 'running'} onClick={() => void execute(sql)} />
          <RibbonBtn icon="copy" label={t('q.copy')} data-testid="q-copy" disabled={sql.trim() === ''} onClick={() => {
            void navigator.clipboard?.writeText(sql).then(
              () => toast('success', t('q.copied')),
              () => toast('error', t('q.copyFail')),
            );
          }} />
        </RibbonGroup>
        <RibbonGroup label={fa ? 'ابزار' : 'Tools'}>
          <RibbonBtn glyph="▦" label={fa ? 'متقاطع…' : 'Crosstab…'} data-testid="sql-crosstab" onClick={() => setXtOpen(true)} />
          <RibbonBtn glyph="⧉" label={fa ? 'تکراری / بدون جفت…' : 'Duplicates / unmatched…'} data-testid="sql-wizards" onClick={() => setQwOpen(true)} />
          <RibbonBtn glyph="ƒ" label={fa ? 'راهنمای توابع' : 'Functions'} data-testid="sql-help" onClick={() => setHelpOpen(true)} />
        </RibbonGroup>
      </RibbonTab>
      <div className="q-right">
        <div className="sql-panel">
          <div className="panel-head">
            <Icon name="query" size={16} />
            <h3>SQL</h3>
            <span className={`mode-badge${manual ? ' manual' : ''}`}>{manual ? t('q.modeManual') : t('q.modeDesigner')}</span>
            <span className="spacer" />
          </div>
          {pNames.length > 0 && (
            <div className="row" data-testid="q-params" style={{ gap: 8, flexWrap: 'wrap', padding: '4px 0' }}>
              <span className="hint">{fa ? 'پارامترها:' : 'Parameters:'}</span>
              {pNames.map((n) => (
                <label key={n} className="row" style={{ gap: 4, alignItems: 'center' }}>
                  <span className="mono">:{n}</span>
                  <input className="input sm" dir="auto" data-testid={`q-param-${n}`} value={q.params?.[n] ?? ''} placeholder={fa ? 'مقدار (خالی = NULL)' : 'value (empty = NULL)'}
                    onChange={(e) => updateQuery(q.id, (x) => ({ ...x, params: { ...(x.params ?? {}), [n]: e.target.value } }))}
                    onKeyDown={(e) => { if (e.key === 'Enter') void execute(sql); }} />
                </label>
              ))}
            </div>
          )}
          <SqlEditor value={sql} onChange={onEditSql} onRun={() => void execute(sql)} placeholder={t('q.sqlPlaceholder')} handle={sqlHandle} />
          {qwOpen && <QueryWizards onClose={() => setQwOpen(false)} onInsert={(x) => updateQuery(q.id, (y) => ({ ...y, manualSql: x }))} />}
          {xtOpen && <CrosstabWizard onClose={() => setXtOpen(false)} onInsert={(x) => updateQuery(q.id, (y) => ({ ...y, manualSql: x }))} />}
          {helpOpen && <SqlHelp onClose={() => setHelpOpen(false)} onInsert={(x) => { if (!manual) { updateQuery(q.id, (y) => ({ ...y, manualSql: sql + (sql.endsWith('\n') || sql === '' ? '' : ' ') + x })); } else sqlHandle.current?.insert(x); }} />}
        </div>

        <ResultsPanel q={q} state={run} />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- tabs row

function QueryTabs({ q }: { q: QueryDef }) {
  const t = useT();
  const queries = useStore((s) => s.queries);

  return (
    <div className="rb-fields">
      <select className="select" data-testid="q-select" value={q.id} onChange={(e) => setActiveQuery(e.target.value)} aria-label={t('q.pick')}>
        {queries.map((x) => (
          <option key={x.id} value={x.id}>
            {x.name || t('q.unnamed')}
          </option>
        ))}
      </select>
      <input
        className="input"
        data-testid="q-name"
        dir="auto"
        value={q.name}
        placeholder={t('q.unnamed')}
        onChange={(e) => updateQuery(q.id, (x) => ({ ...x, name: e.target.value }))}
        aria-label={t('q.name')}
      />
    </div>
  );
}

// ---------------------------------------------------------------- results

function ResultsPanel({ q, state }: { q: QueryDef; state: RunState }) {
  const t = useT();
  const fmt = useFmt();
  const [saving, setSaving] = useState(false);
  const result = state.status === 'ok' ? state.result : null;

  const exportAs = (kind: 'csv' | 'json' | 'sql') => {
    if (!result) return;
    const base = safeFileName(q.name || 'query');
    if (kind === 'csv') downloadText(`${base}.csv`, toCsv(result.columns, result.rows), 'text/csv');
    else if (kind === 'sql') downloadText(`${base}.sql`, resultToSql(q.name || 'query', result.columns, result.rows, { dialect: 'sqlite', data: true }), 'application/sql');
    else downloadText(`${base}.json`, toJson(result.columns, result.rows), 'application/json');
  };

  const fa = useStore((x) => x.lang) === 'fa';
  return (
    <div className="results">
      <RibbonTab id="q-output" label={fa ? 'خروجی' : 'Output'} order={20}>
        <RibbonGroup label={fa ? 'نتیجهٔ کوئری' : 'Query result'}>
          <RibbonBtn icon="layers" label={t('q.saveAsTable')} data-testid="result-save" disabled={!result} onClick={() => setSaving(true)} />
          <RibbonBtn icon="download" label="CSV" data-testid="result-csv" disabled={!result} onClick={() => exportAs('csv')} />
          <RibbonBtn icon="download" label="JSON" data-testid="result-json" disabled={!result} onClick={() => exportAs('json')} />
          <RibbonBtn icon="download" label="SQL" data-testid="result-sql" disabled={!result} onClick={() => exportAs('sql')} />
        </RibbonGroup>
      </RibbonTab>
      <div className="panel-head">
        <Icon name="table" size={16} />
        <h3>{t('q.results')}</h3>
        {result && <span className="stat">{t('q.rowCount', { n: fmt(result.rows.length) })}</span>}
        {result && <span className="stat">{t('q.ms', { n: fmt(result.elapsedMs) })}</span>}
        {state.status === 'running' && <span className="stat">{t('q.running')}</span>}
        <span className="spacer" />
      </div>

      {result?.warning && (
        <div className="banner" data-testid="sql-warning">
          <Icon name="alert" size={16} />
          <span dir="auto">{result.warning}</span>
        </div>
      )}
      {result?.truncated && (
        <div className="banner">
          <Icon name="alert" size={16} />
          {t('q.truncated', { n: fmt(result.rows.length) })}
        </div>
      )}
      {state.status === 'error' && (
        <div className="banner error" role="alert">
          <Icon name="alert" size={16} />
          <span className="grow">
            <span className="mono" dir="ltr" style={{ display: 'block', textAlign: 'start' }}>{state.message.split('\n')[0]}</span>
            {state.message.includes('\n') && <span dir="auto" data-testid="sql-hint" style={{ display: 'block', marginTop: 4 }}>{state.message.split('\n').slice(1).join(' ')}</span>}
          </span>
        </div>
      )}

      {state.status === 'action' && <ActionPlanPanel plan={state.plan} />}
      {result ? (
        <ResultGrid columns={result.columns} rows={result.rows} />
      ) : (
        state.status !== 'error' && state.status !== 'action' && <div className="results-empty">{state.status === 'running' ? t('q.running') : t('q.resultsHint')}</div>
      )}

      {saving && result && <SaveAsTable columns={result.columns} rows={result.rows} defaultName={q.name} onClose={() => setSaving(false)} />}
    </div>
  );
}

function SaveAsTable({
  columns,
  rows,
  defaultName,
  onClose,
}: {
  columns: string[];
  rows: QueryResult['rows'];
  defaultName: string;
  onClose: () => void;
}) {
  const t = useT();
  const tables = useStore((s) => s.tables);
  const [name, setName] = useState(defaultName || t('q.resultTable'));
  const final = uniqueName(name.replace(/"/g, '').trim(), tables.map((x) => x.name));
  const save = () => {
    if (name.trim() === '') return;
    addTables([tableFromResult(final, columns, rows)]);
    toast('success', t('q.savedAsTable', { name: final }));
    onClose();
  };
  return (
    <Modal
      title={t('q.saveAsTable')}
      narrow
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button className="btn primary" onClick={save} disabled={name.trim() === ''}>
            {t('common.save')}
          </button>
        </>
      }
    >
      <div className="field">
        <label className="label" htmlFor="sat-name">
          {t('import.tableName')}
        </label>
        <input
          id="sat-name"
          className="input"
          dir="auto"
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && save()}
        />
        {final !== name.trim() && name.trim() !== '' && <span className="hint">{t('import.renamed', { name: final })}</span>}
        <span className="hint">{t('q.saveAsTableHint', { rows: rows.length, cols: columns.length })}</span>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- designer

function Designer({ q, tables, relations, upd }: { q: QueryDef; tables: Table[]; relations: Relation[]; upd: (fn: (x: QueryDef) => QueryDef) => void }) {
  const t = useT();
  const lang = useStore((x) => x.lang);
  const included = includedTables(q);
  const active = new Set(activeTableNames(q).map((s) => s.toLowerCase()));
  const qt = queryTables(q, tables);
  const colsOf = (name: string) => qt.find((x) => x.name === name)?.columns ?? [];
  const cteTabs = qt.filter((x) => q.with?.some((c) => c.name === x.name));
  const baseChoices = [...tables, ...cteTabs];

  return (
    <>
      {/* 1. tables & joins */}
      <Section n={1} title={t('d.tables')}>
        <div className="field">
          <label className="label">{t('d.base')}</label>
          <select className="select" dir="auto" value={q.base ?? ''} onChange={(e) => upd((x) => setBase(x, e.target.value || null))}>
            <option value="">{t('d.pickTable')}</option>
            {baseChoices.map((x) => (
              <option key={x.name} value={x.name}>
                {x.name}
              </option>
            ))}
          </select>
        </div>
        {(q.with ?? []).map((c) => (
          <CteCard key={c.name} c={c} q={q} tables={tables} relations={relations} upd={upd} fa={lang === 'fa'} />
        ))}

        {q.joins.map((j, i) => (
          <JoinCard key={j.id} j={j} before={[q.base!, ...q.joins.slice(0, i).map((x) => x.table)]} tables={qt} onChange={(nj) => upd((x) => ({ ...x, joins: x.joins.map((y) => (y.id === nj.id ? nj : y)) }))} onRemove={() => upd((x) => removeJoinCascade(x, j.table))} />
        ))}

        {q.base && (
          <AddJoin
            candidates={baseChoices.filter((x) => !included.some((n) => n.toLowerCase() === x.name.toLowerCase()))}
            again={included.filter((n) => !q.joins.some((j) => j.table === n && j.source))}
            onAdd={(name0) => {
              // "customers (again)" joins the same table a second time under its own name (self-join)
              const isAgain = name0.startsWith('\u0001');
              const real = isAgain ? name0.slice(1) : name0;
              const refName = isAgain ? uniqueName(`${real}_2`, included) : real;
              const name = refName;
              const s = isAgain ? null : suggestJoin(relations, included, real);
              const nj: QJoin = {
                id: uid('j'),
                type: s?.join ?? 'INNER',
                table: name,
                ...(isAgain ? { source: real } : {}),
                leftTable: s?.leftTable ?? q.base!,
                leftColumn: s?.leftColumn ?? '',
                rightColumn: s?.rightColumn ?? '',
              };
              upd((x) => ({ ...x, joins: [...x.joins, nj] }));
              if (s) toast('info', t('d.autoJoined', { a: `${s.leftTable}.${s.leftColumn}`, b: `${name}.${s.rightColumn}` }));
            }}
          />
        )}
      </Section>

      {q.base && (
        <>
          {/* 2. fields */}
          <Section n={2} title={t('d.fields')} hint={q.fields.length === 0 ? t('d.fieldsAll') : undefined}>
            {included.map((tn) => (
              <TableGroup key={tn} table={tn} columns={colsOf(tn)} q={q} inactive={!active.has(tn.toLowerCase())} onChange={upd} />
            ))}
            <div>
              <button className="btn sm" data-testid="add-formula" onClick={() => upd((x) => ({ ...x, fields: [...x.fields, { id: uid('f'), table: '', column: '', agg: '', alias: '', expr: '' }] }))}>
                <Icon name="plus" size={14} /> {t('d.addFormula')}
              </button>
            </div>
            {q.fields.length > 0 && <FieldList q={q} onChange={upd} />}
          </Section>

          {/* 3. filters */}
          <Section n={3} title={t('d.filters')}>
            {q.filters.map((f, i) => (
              <FilterRow
                key={f.id}
                f={f}
                first={i === 0}
                q={q}
                tables={qt}
                onChange={(nf) => upd((x) => ({ ...x, filters: x.filters.map((y) => (y.id === nf.id ? nf : y)) }))}
                onRemove={() => upd((x) => ({ ...x, filters: x.filters.filter((y) => y.id !== f.id) }))}
              />
            ))}
            <button
              className="btn sm"
              style={{ alignSelf: 'flex-start' }}
              onClick={() => {
                const tb = included[0];
                const col = colsOf(tb)[0]?.name ?? '';
                const nf: QFilter = { id: uid('flt'), table: tb, column: col, op: 'eq', value: '', value2: '', conj: 'AND' };
                upd((x) => ({ ...x, filters: [...x.filters, nf] }));
              }}
            >
              <Icon name="plus" size={14} />
              {t('d.addFilter')}
            </button>
            <button
              className="btn sm"
              style={{ alignSelf: 'flex-start' }}
              data-testid="add-raw-filter"
              title={lang === 'fa' ? 'شرط دلخواه SQL: پرانتز، OR تودرتو، NOT، زیرکوئری…' : 'Free SQL condition: parentheses, nested OR, NOT, sub-queries…'}
              onClick={() => upd((x) => ({ ...x, filters: [...x.filters, { id: uid('flt'), table: '', column: '', op: 'raw', value: '', value2: '', conj: 'AND' }] }))}
            >
              <Icon name="plus" size={14} />
              {lang === 'fa' ? 'شرط دلخواه (SQL)' : 'Custom condition (SQL)'}
            </button>
            {(q.fields.some((f) => f.agg !== '') || q.having) && (
              <div className="field">
                <label className="label" htmlFor="q-having">{lang === 'fa' ? 'شرط روی نتیجهٔ تجمیع (HAVING)' : 'Condition on the aggregates (HAVING)'}</label>
                <input id="q-having" className="input sm" dir="ltr" spellCheck={false} data-testid="q-having" placeholder="COUNT(*) > 2" value={q.having ?? ''} onChange={(e) => upd((x) => ({ ...x, having: e.target.value || undefined }))} />
              </div>
            )}
          </Section>

          {/* 4. sort & options */}
          <Section n={4} title={t('d.sort')}>
            <SortAndLimit q={q} onChange={upd} />
          </Section>
        </>
      )}
    </>
  );
}

function Section({ n, title, hint, children }: { n: number; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="q-section">
      <div className="q-section-head">
        <span className="num">{n}</span>
        {title}
        {hint && <span className="hint" style={{ marginInlineStart: 'auto', fontWeight: 400 }}>{hint}</span>}
      </div>
      <div className="q-section-body">{children}</div>
    </section>
  );
}

function Venn({ type }: { type: JoinType }) {
  const id = useId();
  const clip = `vc-${id.replace(/:/g, '')}`;
  return (
    <svg className="venn" width="26" height="16" viewBox="0 0 26 16" aria-hidden="true">
      <defs>
        <clipPath id={clip}>
          <circle cx="9" cy="8" r="6.2" />
        </clipPath>
      </defs>
      {(type === 'LEFT' || type === 'FULL') && <circle className="on" cx="9" cy="8" r="6.2" />}
      {(type === 'RIGHT' || type === 'FULL') && <circle className="on" cx="17" cy="8" r="6.2" />}
      {type === 'INNER' && (
        <g clipPath={`url(#${clip})`}>
          <circle className="on" cx="17" cy="8" r="6.2" />
        </g>
      )}
      <circle cx="9" cy="8" r="6.2" />
      <circle cx="17" cy="8" r="6.2" />
    </svg>
  );
}

const JOIN_KEYS: Record<JoinType, 'join.inner' | 'join.left' | 'join.right' | 'join.full'> = {
  INNER: 'join.inner',
  LEFT: 'join.left',
  RIGHT: 'join.right',
  FULL: 'join.full',
};
const JOIN_DESC: Record<JoinType, 'join.innerDesc' | 'join.leftDesc' | 'join.rightDesc' | 'join.fullDesc'> = {
  INNER: 'join.innerDesc',
  LEFT: 'join.leftDesc',
  RIGHT: 'join.rightDesc',
  FULL: 'join.fullDesc',
};

function ColumnSelect({
  value,
  tables,
  names,
  onChange,
  placeholder,
}: {
  value: string;
  tables: Table[];
  names: string[];
  onChange: (table: string, column: string) => void;
  placeholder: string;
}) {
  return (
    <select
      className="select sm"
      dir="auto"
      value={value}
      onChange={(e) => {
        const [tb, c] = dec(e.target.value);
        onChange(tb, c);
      }}
    >
      <option value="">{placeholder}</option>
      {names.map((tn) => (
        <optgroup key={tn} label={tn}>
          {(tables.find((x) => x.name === tn)?.columns ?? []).map((c) => (
            <option key={c.name} value={enc(tn, c.name)}>
              {c.name}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

function JoinCard({
  j,
  before,
  tables,
  onChange,
  onRemove,
}: {
  j: QJoin;
  before: string[];
  tables: Table[];
  onChange: (j: QJoin) => void;
  onRemove: () => void;
}) {
  const t = useT();
  const fa = useStore((x) => x.lang) === 'fa';
  const rightCols = tables.find((x) => x.name === j.table)?.columns ?? [];
  const complete = j.rawOn ? !!j.onRaw && safeExpr(j.onRaw) !== null : j.leftColumn !== '' && j.rightColumn !== '';
  return (
    <div className="join-card" data-testid="join-card">
      <div className="row">
        <Icon name="link" size={15} />
        <b className="truncate grow" dir="auto">
          {j.table}
          {j.source ? <span className="hint" style={{ fontWeight: 400 }}> ← {j.source}</span> : null}
        </b>
        <button className="btn ghost danger icon-only sm" onClick={onRemove} aria-label={t('common.delete')} title={t('common.delete')}>
          <Icon name="x" size={15} />
        </button>
      </div>
      <div className="venn-seg" role="radiogroup" aria-label={t('join.type')}>
        {(['INNER', 'LEFT', 'RIGHT', 'FULL'] as JoinType[]).map((jt) => (
          <button
            key={jt}
            role="radio"
            aria-checked={j.type === jt}
            className={`venn-btn${j.type === jt ? ' active' : ''}`}
            title={t(JOIN_DESC[jt])}
            onClick={() => onChange({ ...j, type: jt })}
          >
            <Venn type={jt} />
            {t(JOIN_KEYS[jt])}
          </button>
        ))}
      </div>
      <div className="hint">{t(JOIN_DESC[j.type])}</div>
      {j.rawOn && (
        <div className="field">
          <label className="label">{fa ? 'شرط اتصال (SQL)' : 'ON condition (SQL)'}</label>
          <input className={`input sm${j.onRaw && safeExpr(j.onRaw) === null ? ' invalid' : ''}`} dir="ltr" spellCheck={false} data-testid="join-raw-on" value={j.onRaw ?? ''} onChange={(e) => onChange({ ...j, onRaw: e.target.value })} />
        </div>
      )}
      <div className="on-row" style={j.rawOn ? { display: 'none' } : undefined}>
        <ColumnSelect
          value={j.leftColumn ? enc(j.leftTable, j.leftColumn) : ''}
          tables={tables}
          names={before}
          placeholder={t('join.pickColumn')}
          onChange={(tb, c) => onChange({ ...j, leftTable: tb || j.leftTable, leftColumn: c })}
        />
        <span className="eq">=</span>
        <select className="select sm" dir="auto" value={j.rightColumn} onChange={(e) => onChange({ ...j, rightColumn: e.target.value })}>
          <option value="">{t('join.pickColumn')}</option>
          {rightCols.map((c) => (
            <option key={c.name} value={c.name}>
              {j.table}.{c.name}
            </option>
          ))}
        </select>
      </div>
      {!j.rawOn && (j.more ?? []).map((m) => (
        <div className="on-row" key={m.id} data-testid="join-more">
          <ColumnSelect
            value={m.leftColumn ? enc(m.leftTable, m.leftColumn) : ''}
            tables={tables}
            names={before}
            placeholder={t('join.pickColumn')}
            onChange={(tb, c) => onChange({ ...j, more: (j.more ?? []).map((y) => (y.id === m.id ? { ...y, leftTable: tb || y.leftTable, leftColumn: c } : y)) })}
          />
          <span className="eq">=</span>
          <select className="select sm" dir="auto" value={m.rightColumn} onChange={(e) => onChange({ ...j, more: (j.more ?? []).map((y) => (y.id === m.id ? { ...y, rightColumn: e.target.value } : y)) })}>
            <option value="">{t('join.pickColumn')}</option>
            {rightCols.map((c) => (
              <option key={c.name} value={c.name}>
                {j.table}.{c.name}
              </option>
            ))}
          </select>
          <button className="btn ghost danger icon-only sm" aria-label={t('common.delete')} onClick={() => onChange({ ...j, more: (j.more ?? []).filter((y) => y.id !== m.id) })}>
            <Icon name="x" size={14} />
          </button>
        </div>
      ))}
      {!j.rawOn && <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
        <button className="btn sm" data-testid="join-add-on" onClick={() => onChange({ ...j, more: [...(j.more ?? []), { id: uid('jm'), leftTable: j.leftTable, leftColumn: '', rightColumn: '' }] })}>
          <Icon name="plus" size={13} /> {fa ? 'شرط اتصال دیگر' : 'Another link condition'}
        </button>
        <input
          className={`input sm grow${j.onRaw && safeExpr(j.onRaw) === null ? ' invalid' : ''}`}
          dir="ltr"
          spellCheck={false}
          data-testid="join-on-raw"
          placeholder={fa ? 'شرط SQL اضافه، مثل qty > 5' : 'extra SQL condition, e.g. qty > 5'}
          value={j.onRaw ?? ''}
          onChange={(e) => onChange({ ...j, onRaw: e.target.value || undefined })}
        />
      </div>}
      {!complete && (
        <div className="hint" style={{ color: 'var(--warn)' }}>
          {t('join.incomplete')}
        </div>
      )}
    </div>
  );
}

function CteCard({ c, q, tables, relations, upd, fa }: { c: NonNullable<QueryDef['with']>[number]; q: QueryDef; tables: Table[]; relations: Relation[]; upd: (fn: (x: QueryDef) => QueryDef) => void; fa: boolean }) {
  const t = useT();
  const [text, setText] = useState(c.sql);
  const [err, setErr] = useState('');
  const [vis, setVis] = useState(false);
  useEffect(() => setText(c.sql), [c.sql]);

  // the tables this temporary table can read: the project tables and the temporary tables defined before it
  const index = (q.with ?? []).findIndex((z) => z.name === c.name);
  const before = useMemo(
    () => [...tables, ...(q.with ?? []).slice(0, Math.max(0, index)).map((z) => ({ name: z.name, columns: z.columns, rows: [] }))] as Table[],
    [tables, q.with, index],
  );
  const parsed = useMemo(() => (vis ? parseSqlToQuery(c.sql, before) : null), [vis, c.sql, before]);

  const apply = (sqlText: string) => {
    if (sqlText.trim() === c.sql.trim()) return;
    const r = recomputeCtes(q.with ?? [], c.name, sqlText, tables);
    if (!r.ok) return setErr(r.reason);
    setErr('');
    upd((x) => {
      const fresh = r.ctes;
      const cols = (n: string) => new Set((fresh.find((z) => z.name === n)?.columns ?? []).map((z) => z.name));
      const ok = (tb: string, col: string) => !fresh.some((z) => z.name === tb) || cols(tb).has(col);
      const fields = x.fields.filter((f) => f.expr !== undefined || ok(f.table, f.column));
      const ids = new Set(fields.map((f) => f.id));
      return { ...x, with: fresh, fields, filters: x.filters.filter((f) => f.op === 'raw' || ok(f.table, f.column)), orders: x.orders.filter((o) => ids.has(o.fieldId)) };
    });
  };

  const inner: QueryDef | null = parsed && parsed.ok ? { ...emptyQuery('cte', c.name), ...parsed.query, manualSql: null } : null;
  const dropped = parsed && parsed.ok ? parsed.notes.filter((n) => n.level === 'dropped') : [];
  const innerUpd = (fn: (x: QueryDef) => QueryDef) => {
    if (!inner) return;
    const go = () => {
      closeConfirm();
      const sqlText = buildSql(fn(inner), before);
      if (sqlText.trim() !== '') apply(sqlText);
    };
    if (dropped.length === 0) return go();
    askConfirm({
      title: fa ? 'بخشی از SQL در طراح نمی‌گنجد' : 'Part of this SQL does not fit the designer',
      message: (fa ? 'با تغییر در طراح این بخش‌ها حذف می‌شوند:\n' : 'Changing it in the designer will lose these parts:\n') + dropped.map((n) => `• ${n.text}`).join('\n'),
      confirmLabel: fa ? 'ادامه و حذف این بخش‌ها' : 'Continue anyway',
      danger: true,
      onConfirm: go,
    });
  };

  return (
    <div className="join-card" data-testid="cte-card">
      <div className="row">
        <Icon name="table" size={15} />
        <b className="truncate grow" dir="auto">{c.name}</b>
        <span className="hint">{fa ? 'جدول موقت (WITH)' : 'temporary table (WITH)'}</span>
        <button className={`btn sm${vis ? ' primary' : ''}`} data-testid="cte-visual" onClick={() => setVis(!vis)}>
          {vis ? (fa ? 'بستن طراح' : 'Close designer') : fa ? 'طراح بصری' : 'Visual designer'}
        </button>
        <button
          className="btn ghost danger icon-only sm"
          aria-label={t('common.delete')}
          onClick={() => upd((x) => { const y = x.base === c.name ? setBase(x, null) : removeJoinCascade(x, c.name); return { ...y, with: (y.with ?? []).filter((z) => z.name !== c.name) }; })}
        >
          <Icon name="x" size={14} />
        </button>
      </div>
      {vis && parsed && !parsed.ok && <div className="hint" style={{ color: 'var(--warn)' }} dir="ltr">{(fa ? 'در طراح نمی‌گنجد: ' : 'Not loadable into the designer: ') + parsed.reason}</div>}
      {vis && inner && (
        <div className="cte-designer" data-testid="cte-designer">
          <Designer q={inner} tables={before} relations={relations} upd={innerUpd} />
        </div>
      )}
      <textarea className={`input sm${err ? ' invalid' : ''}`} rows={vis ? 4 : 3} dir="ltr" spellCheck={false} data-testid="cte-sql" value={text} onChange={(e) => setText(e.target.value)} onBlur={() => apply(text)} />
      {err && <div className="hint" style={{ color: 'var(--warn)' }} dir="ltr">{err}</div>}
      <div className="hint" dir="ltr">{c.columns.map((x) => x.name).join(', ')}</div>
    </div>
  );
}

function AddJoin({ candidates, again, onAdd }: { candidates: Table[]; again: string[]; onAdd: (name: string) => void }) {
  const t = useT();
  const fa = useStore((x) => x.lang) === 'fa';
  if (candidates.length === 0 && again.length === 0) return null;
  return (
    <div className="field">
      <select
        className="select"
        dir="auto"
        value=""
        aria-label={t('d.addTable')}
        onChange={(e) => {
          if (e.target.value) onAdd(e.target.value);
        }}
      >
        <option value="">＋ {t('d.addTable')}</option>
        {candidates.map((x) => (
          <option key={x.name} value={x.name}>
            {x.name}
          </option>
        ))}
        {again.length > 0 && (
          <optgroup label={fa ? 'یک بار دیگر (اتصال جدول به خودش)' : 'Use again (join a table to itself)'}>
            {again.map((n) => (
              <option key={`again-${n}`} value={`\u0001${n}`}>
                {n} {fa ? '(دوباره)' : '(again)'}
              </option>
            ))}
          </optgroup>
        )}
      </select>
    </div>
  );
}

function TableGroup({
  table,
  columns,
  q,
  inactive,
  onChange,
}: {
  table: string;
  columns: Table['columns'];
  q: QueryDef;
  inactive: boolean;
  onChange: (fn: (x: QueryDef) => QueryDef) => void;
}) {
  const t = useT();
  const [open, setOpen] = useState(true);
  const has = (c: string) => q.fields.some((f) => f.table === table && f.column === c);
  const toggle = (c: string) =>
    onChange((x) => {
      if (x.fields.some((f) => f.table === table && f.column === c && f.agg === '')) {
        const ids = x.fields.filter((f) => f.table === table && f.column === c && f.agg === '').map((f) => f.id);
        let out = x;
        for (const id of ids) out = removeField(out, id);
        return out;
      }
      if (has(c)) return x; // only aggregated versions exist; leave them
      const nf: QField = { id: uid('f'), table, column: c, agg: '', alias: '' };
      return { ...x, fields: [...x.fields, nf] };
    });
  const allOn = columns.length > 0 && columns.every((c) => has(c.name));
  const toggleAll = () =>
    onChange((x) => {
      if (allOn) {
        let out = x;
        for (const f of x.fields.filter((f) => f.table === table && f.agg === '')) out = removeField(out, f.id);
        return out;
      }
      const add = columns.filter((c) => !x.fields.some((f) => f.table === table && f.column === c.name)).map((c): QField => ({ id: uid('f'), table, column: c.name, agg: '', alias: '' }));
      return { ...x, fields: [...x.fields, ...add] };
    });

  return (
    <div className="tbl-group" style={inactive ? { opacity: 0.55 } : undefined}>
      <div className="row" style={{ background: 'var(--surface-2)' }}>
        <button className="tbl-group-head" onClick={() => setOpen(!open)} aria-expanded={open}>
          <Icon name={open ? 'chevronDown' : 'chevronRight'} size={14} className={open ? '' : 'flip'} />
          <span className="truncate" dir="auto">
            {table}
          </span>
          {inactive && <span className="hint">({t('join.incompleteShort')})</span>}
        </button>
        <button className="btn ghost sm" onClick={toggleAll} style={{ marginInlineEnd: 4 }}>
          {allOn ? t('d.none') : t('d.all')}
        </button>
      </div>
      {open && (
        <div className="tbl-group-body">
          {columns.map((c) => (
            <label key={c.name} className="check" title={c.name}>
              <input type="checkbox" checked={has(c.name)} onChange={() => toggle(c.name)} />
              <span>{c.name}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

const AGG_KEY: Record<Exclude<Agg, ''>, 'agg.count' | 'agg.countDistinct' | 'agg.sum' | 'agg.avg' | 'agg.min' | 'agg.max'> = {
  COUNT: 'agg.count',
  COUNT_DISTINCT: 'agg.countDistinct',
  SUM: 'agg.sum',
  AVG: 'agg.avg',
  MIN: 'agg.min',
  MAX: 'agg.max',
};

function FieldList({ q, onChange }: { q: QueryDef; onChange: (fn: (x: QueryDef) => QueryDef) => void }) {
  const t = useT();
  const tables = useStore((s) => s.tables);
  const setField = (nf: QField) => onChange((x) => ({ ...x, fields: x.fields.map((y) => (y.id === nf.id ? nf : y)) }));
  const typeOf = (f: QField) => tables.find((x) => x.name === f.table)?.columns.find((c) => c.name === f.column)?.type;
  const numericOnly: Agg[] = ['SUM', 'AVG'];
  return (
    <div className="col" style={{ gap: 6 }}>
      <div className="label">{t('d.selected')}</div>
      {q.fields.map((f, i) => {
        if (isFormula(f)) return <FormulaRow key={f.id} f={f} q={q} index={i} onChange={onChange} setField={setField} />;
        const type = typeOf(f);
        const aggs = AGGS.filter((a) => !(numericOnly.includes(a) && type !== 'integer' && type !== 'real'));
        return (
          <div key={f.id} className="field-row" data-testid="field-row">
            <span className="truncate" dir="auto" title={`${f.table}.${f.column}`}>
              <span className="muted">{f.table}.</span>
              {f.column}
            </span>
            <select className="select sm" value={f.agg} onChange={(e) => setField({ ...f, agg: e.target.value as Agg })} aria-label={t('d.agg')}>
              {aggs.map((a) => (
                <option key={a} value={a}>
                  {a === '' ? t('agg.none') : t(AGG_KEY[a])}
                </option>
              ))}
            </select>
            <input className="input sm" dir="auto" value={f.alias} placeholder={t('d.alias')} onChange={(e) => setField({ ...f, alias: e.target.value })} aria-label={t('d.alias')} />
            <span className="row" style={{ gap: 0 }}>
              <button className="btn ghost icon-only sm" disabled={i === 0} onClick={() => onChange((x) => moveField(x, f.id, -1))} aria-label={t('d.up')}>
                <Icon name="sortAsc" size={14} />
              </button>
              <button className="btn ghost icon-only sm" disabled={i === q.fields.length - 1} onClick={() => onChange((x) => moveField(x, f.id, 1))} aria-label={t('d.down')}>
                <Icon name="sortDesc" size={14} />
              </button>
              <button
                className="btn ghost icon-only sm"
                title={t('d.dupField')}
                aria-label={t('d.dupField')}
                onClick={() =>
                  onChange((x) => {
                    const idx = x.fields.findIndex((y) => y.id === f.id);
                    const copy: QField = { ...f, id: uid('f'), alias: '' };
                    const fields = x.fields.slice();
                    fields.splice(idx + 1, 0, copy);
                    return { ...x, fields };
                  })
                }
              >
                <Icon name="plus" size={14} />
              </button>
              <button className="btn ghost danger icon-only sm" onClick={() => onChange((x) => removeField(x, f.id))} aria-label={t('common.delete')}>
                <Icon name="x" size={14} />
              </button>
            </span>
          </div>
        );
      })}
    </div>
  );
}

function FormulaRow({ f, q, index, onChange, setField }: { f: QField; q: QueryDef; index: number; onChange: (fn: (x: QueryDef) => QueryDef) => void; setField: (f: QField) => void }) {
  const t = useT();
  const tables = useStore((s) => s.tables);
  const included = new Set(activeTableNames(q).map((s) => s.toLowerCase()));
  const options = tables.filter((x) => included.has(x.name.toLowerCase())).flatMap((x) => x.columns.map((c) => qref(x.name, c.name)));
  const bad = (f.expr ?? '').trim() !== '' && safeExpr(f.expr) === null;
  return (
    <div className="field-row formula-row" data-testid="field-row">
      <div className="col" style={{ gap: 4, minWidth: 0 }}>
        <div className="row" style={{ gap: 6 }}>
          <span className="chip">ƒ</span>
          <input className="input sm grow mono" dir="ltr" spellCheck={false} value={f.expr ?? ''} placeholder={t('d.formulaHint')} aria-label={t('d.formula')} data-testid="formula-input" onChange={(e) => setField({ ...f, expr: e.target.value })} />
        </div>
        <div className="row" style={{ gap: 6 }}>
          <select className="select sm grow" value="" aria-label={t('d.insertColumn')} onChange={(e) => e.target.value && setField({ ...f, expr: `${(f.expr ?? '').trimEnd()}${(f.expr ?? '').trim() ? ' ' : ''}${e.target.value}` })}>
            <option value="">{t('d.insertColumn')}</option>
            {options.map((o) => <option key={o} value={o}>{o.replace(/"/g, '')}</option>)}
          </select>
          <input className="input sm" dir="auto" value={f.alias} placeholder={t('d.alias')} aria-label={t('d.alias')} onChange={(e) => setField({ ...f, alias: e.target.value })} />
        </div>
        {bad && <span className="field-error">{t('d.formulaBad')}</span>}
      </div>
      <select className="select sm" value={f.agg} onChange={(e) => setField({ ...f, agg: e.target.value as Agg })} aria-label={t('d.agg')}>
        {AGGS.map((a) => <option key={a} value={a}>{a === '' ? t('agg.none') : t(AGG_KEY[a])}</option>)}
      </select>
      <span className="row" style={{ gap: 0 }}>
        <button className="btn ghost icon-only sm" disabled={index === 0} onClick={() => onChange((x) => moveField(x, f.id, -1))} aria-label={t('d.up')}><Icon name="sortAsc" size={14} /></button>
        <button className="btn ghost icon-only sm" disabled={index === q.fields.length - 1} onClick={() => onChange((x) => moveField(x, f.id, 1))} aria-label={t('d.down')}><Icon name="sortDesc" size={14} /></button>
        <button className="btn ghost danger icon-only sm" onClick={() => onChange((x) => removeField(x, f.id))} aria-label={t('common.delete')}><Icon name="x" size={14} /></button>
      </span>
    </div>
  );
}

const OP_KEY: Record<FilterOp, Parameters<T>[0]> = {
  eq: 'op.eq',
  neq: 'op.neq',
  gt: 'op.gt',
  gte: 'op.gte',
  lt: 'op.lt',
  lte: 'op.lte',
  contains: 'op.contains',
  startsWith: 'op.startsWith',
  endsWith: 'op.endsWith',
  between: 'op.between',
  in: 'op.in',
  isNull: 'op.isNull',
  notNull: 'op.notNull',
  raw: 'op.eq',
};

function FilterRow({
  f,
  first,
  q,
  tables,
  onChange,
  onRemove,
}: {
  f: QFilter;
  first: boolean;
  q: QueryDef;
  tables: Table[];
  onChange: (f: QFilter) => void;
  onRemove: () => void;
}) {
  const t = useT();
  const lang = useStore((x) => x.lang);
  const type = tables.find((x) => x.name === f.table)?.columns.find((c) => c.name === f.column)?.type;
  const noValue = f.op === 'isNull' || f.op === 'notNull';

  const valueInput = (value: string, set: (v: string) => void, label: string) => {
    if (type === 'boolean') {
      return (
        <select className="select sm" value={value || 'true'} onChange={(e) => set(e.target.value)} aria-label={label}>
          <option value="true">{t('bool.true')}</option>
          <option value="false">{t('bool.false')}</option>
        </select>
      );
    }
    if (type === 'date' && f.op !== 'contains' && f.op !== 'startsWith' && f.op !== 'endsWith' && f.op !== 'in') {
      return <GregorianInput value={value} onChange={set} label={label} lang={lang === 'fa' ? 'fa' : 'en'} />;
    }
    if (type === 'jdate' && f.op !== 'contains' && f.op !== 'startsWith' && f.op !== 'endsWith' && f.op !== 'in') {
      return <JalaliInput value={value} onChange={set} label={label} />;
    }
    return (
      <input
        className="input sm"
        dir="auto"
        value={value}
        placeholder={f.op === 'in' ? t('d.inHint') : type === 'jdate' ? '1405/01/31' : t('d.value')}
        onChange={(e) => set(e.target.value)}
        aria-label={label}
      />
    );
  };

  if (f.op === 'raw') {
    return (
      <div className="filter-row" data-testid="filter-row-raw">
        {first ? (
          <span className="label" style={{ alignSelf: 'center' }}>{t('d.where')}</span>
        ) : (
          <select className="select sm" value={f.conj} onChange={(e) => onChange({ ...f, conj: e.target.value as 'AND' | 'OR' })} aria-label="AND/OR">
            <option value="AND">{t('d.and')}</option>
            <option value="OR">{t('d.or')}</option>
          </select>
        )}
        <div className="wide">
          <input
            className={`input sm grow${f.value.trim() !== '' && safeExpr(f.value) === null ? ' invalid' : ''}`}
            dir="ltr"
            spellCheck={false}
            value={f.value}
            placeholder="(a = 1 OR b = 2) AND NOT c IN (SELECT …)"
            aria-label="SQL condition"
            data-testid="raw-condition"
            onChange={(e) => onChange({ ...f, value: e.target.value })}
          />
          <button className="btn ghost danger icon-only sm" onClick={onRemove} aria-label={t('common.delete')}>
            <Icon name="x" size={15} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="filter-row" data-testid="filter-row">
      {first ? (
        <span className="label" style={{ alignSelf: 'center' }}>
          {t('d.where')}
        </span>
      ) : (
        <select className="select sm" value={f.conj} onChange={(e) => onChange({ ...f, conj: e.target.value as 'AND' | 'OR' })} aria-label="AND/OR">
          <option value="AND">{t('d.and')}</option>
          <option value="OR">{t('d.or')}</option>
        </select>
      )}
      <ColumnSelect
        value={f.column ? enc(f.table, f.column) : ''}
        tables={tables}
        names={includedTables(q)}
        placeholder={t('join.pickColumn')}
        onChange={(tb, c) => onChange({ ...f, table: tb || f.table, column: c })}
      />
      <select className="select sm" value={f.op} onChange={(e) => onChange({ ...f, op: e.target.value as FilterOp })} aria-label={t('d.operator')}>
        {FILTER_OPS.map((o) => (
          <option key={o} value={o}>
            {t(OP_KEY[o])}
          </option>
        ))}
      </select>
      <div className="wide">
        {!noValue && valueInput(f.value, (v) => onChange({ ...f, value: v }), t('d.value'))}
        {f.op === 'between' && valueInput(f.value2, (v) => onChange({ ...f, value2: v }), t('d.value2'))}
        {noValue && <span className="grow" />}
        <button className="btn ghost danger icon-only sm" onClick={onRemove} aria-label={t('common.delete')}>
          <Icon name="x" size={15} />
        </button>
      </div>
    </div>
  );
}

function SortAndLimit({ q, onChange }: { q: QueryDef; onChange: (fn: (x: QueryDef) => QueryDef) => void }) {
  const t = useT();
  const fa = useStore((x) => x.lang) === 'fa';
  const visible = usableFields(q);
  const aliases = fieldAliases(visible);
  return (
    <>
      {q.orders.map((o) => (
        <div key={o.id} className="row" data-testid="order-row">
          <select
            className="select sm grow"
            dir="auto"
            value={o.fieldId}
            onChange={(e) => onChange((x) => ({ ...x, orders: x.orders.map((y) => (y.id === o.id ? { ...y, fieldId: e.target.value } : y)) }))}
          >
            {visible.map((f) => (
              <option key={f.id} value={f.id}>
                {aliases.get(f.id)}
              </option>
            ))}
            {!visible.some((f) => f.id === o.fieldId) && <option value={o.fieldId}>—</option>}
          </select>
          <div className="seg">
            <button className={o.dir === 'ASC' ? 'active' : ''} onClick={() => onChange((x) => ({ ...x, orders: x.orders.map((y) => (y.id === o.id ? { ...y, dir: 'ASC' } : y)) }))}>
              {t('d.asc')}
            </button>
            <button className={o.dir === 'DESC' ? 'active' : ''} onClick={() => onChange((x) => ({ ...x, orders: x.orders.map((y) => (y.id === o.id ? { ...y, dir: 'DESC' } : y)) }))}>
              {t('d.desc')}
            </button>
          </div>
          <button className="btn ghost danger icon-only sm" onClick={() => onChange((x) => ({ ...x, orders: x.orders.filter((y) => y.id !== o.id) }))} aria-label={t('common.delete')}>
            <Icon name="x" size={15} />
          </button>
        </div>
      ))}
      <button
        className="btn sm"
        style={{ alignSelf: 'flex-start' }}
        disabled={visible.length === 0}
        title={visible.length === 0 ? t('d.sortNeedsFields') : undefined}
        onClick={() => onChange((x) => ({ ...x, orders: [...x.orders, { id: uid('o'), fieldId: visible[0].id, dir: 'ASC' }] }))}
      >
        <Icon name="plus" size={14} />
        {t('d.addSort')}
      </button>

      <div className="field">
        <label className="label" htmlFor="q-union">{fa ? 'ترکیب با کوئری دیگر (UNION / INTERSECT / EXCEPT)' : 'Combine with other queries (UNION / INTERSECT / EXCEPT)'}</label>
        <textarea id="q-union" className="input sm" rows={2} dir="ltr" spellCheck={false} data-testid="q-union" placeholder="UNION ALL SELECT name FROM products" value={q.union ?? ''} onChange={(e) => onChange((x) => ({ ...x, union: e.target.value || undefined }))} />
      </div>
      <div className="field">
        <label className="label" htmlFor="q-orderraw">{fa ? 'مرتب‌سازی دلخواه (SQL)' : 'Other sort terms (SQL)'}</label>
        <input id="q-orderraw" className="input sm" dir="ltr" spellCheck={false} data-testid="q-orderraw" placeholder="LENGTH(name) DESC" value={q.orderRaw ?? ''} onChange={(e) => onChange((x) => ({ ...x, orderRaw: e.target.value || undefined }))} />
      </div>
      <div className="row" style={{ marginTop: 4, flexWrap: 'wrap' }}>
        <label className="check">
          <input type="checkbox" checked={q.distinct} onChange={(e) => onChange((x) => ({ ...x, distinct: e.target.checked }))} />
          {t('d.distinct')}
        </label>
        <span className="spacer" />
        <label className="label" htmlFor="q-limit">
          {t('d.limit')}
        </label>
        <input
          id="q-limit"
          className="input sm"
          style={{ width: 96 }}
          type="number"
          min={1}
          dir="ltr"
          value={q.limit ?? ''}
          placeholder="∞"
          onChange={(e) => {
            const n = e.target.value === '' ? null : Math.max(1, Math.floor(Number(e.target.value)));
            onChange((x) => ({ ...x, limit: n !== null && Number.isFinite(n) ? n : null }));
          }}
        />
        <label className="label" htmlFor="q-offset">{fa ? 'از ردیف' : 'Skip'}</label>
        <input
          id="q-offset"
          className="input sm"
          style={{ width: 80 }}
          type="number"
          min={0}
          dir="ltr"
          data-testid="q-offset"
          value={q.offset ?? ''}
          placeholder="0"
          onChange={(e) => {
            const n = e.target.value === '' ? null : Math.max(0, Math.floor(Number(e.target.value)));
            onChange((x) => ({ ...x, offset: n !== null && Number.isFinite(n) && n > 0 ? n : null }));
          }}
        />
      </div>
    </>
  );
}
