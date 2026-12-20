import { UndoBar } from '../components/UndoBar';
import { saveItemHtml } from '../components/projectIO';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as RPointerEvent } from 'react';
import { filterRows } from '../core/chartData';
import { downloadBytes, downloadText, safeFileName, toCsv } from '../core/exporters';
import { GRID_COLS, applyRect, clampRect, findFreeSpot } from '../core/gridLayout';
import { uid } from '../core/ids';
import type { DashFilter, GridRect, Widget, WidgetType } from '../core/types';
import { CATEGORY_TYPES, WidgetBody } from '../components/WidgetBody';
import { DEFAULT_SIZE, WidgetEditor, autoColumns } from '../components/WidgetEditor';
import { FilterModal } from '../components/FilterModal';
import { Modal } from '../components/ui';
import { Icon } from '../components/Icon';
import { RibbonAside, RibbonBtn, RibbonGroup, RibbonTab } from '../components/AppRibbon';
import { useSx } from '../components/sheet/sxText';
import { useSize } from '../components/charts/chartUtils';
import { useT } from '../i18n';
import { askConfirm, toast, deleteDashboard, duplicateDashboard, newDashboard, setActiveDashboard, updateDashboard, setView } from '../store/actions';
import { getState, useStore } from '../store/store';
import { useQueryResults } from './useQueryResults';
import { filterText } from '../core/filterLabel';
import { canvasBytes, domToCanvas, pageBackground } from '../components/domImage';
import { jpegToPdf } from '../core/imagePdf';
import { TAKEAWAY_TYPES } from '../core/takeaway';
import { dashboardSources } from '../core/dashInfo';
import { WidgetHelp } from '../components/WidgetHelp';

const GAP = 12;
const ROW_H = 56;

function blankWidget(type: WidgetType, rect: GridRect): Widget {
  // charts get the one-line summary by default (the author can switch it off in the widget editor)
  return { id: uid('w'), type, title: '', queryId: null, x: '', y: [], agg: 'sum', stacked: false, sort: 'none', limit: 0, ...(TAKEAWAY_TYPES.has(type) ? { takeaway: true } : {}), rect };
}

export function DashboardView() {
  const t = useT();
  const sx = useSx();
  const dashboards = useStore((s) => s.dashboards);
  const activeId = useStore((s) => s.activeDashboardId);
  const queries = useStore((s) => s.queries);
  const dash = dashboards.find((d) => d.id === activeId) ?? dashboards[0] ?? null;
  const [editing, setEditing] = useState(() => !getState().kiosk);
  const [editor, setEditor] = useState<{ widget: Widget; isNew: boolean } | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [filterEd, setFilterEd] = useState<{ f: DashFilter | null } | null>(null);
  const exportRef = useRef<HTMLDivElement>(null);
  const [exporting, setExporting] = useState(false);
  const [tableView, setTableView] = useState<Set<string>>(new Set());

  const queryIds = useMemo(() => (dash ? dash.widgets.map((w) => w.queryId) : []), [dash]);
  const uniqueIds = useMemo(() => [...new Set(queryIds.filter((x): x is string => !!x))], [queryIds]);
  const results = useQueryResults(uniqueIds);

  const tables = useStore((s) => s.tables);
  const lang = useStore((s) => s.lang);
  const srcInfo = useMemo(() => dashboardSources(dash ?? { widgets: [] }, queries, tables), [dash, queries, tables]);
  const calcAt = useMemo(() => Date.now(), [results]);
  const stamp = (ms: number) => new Date(ms).toLocaleString(lang === 'fa' ? 'fa-IR' : undefined, { dateStyle: 'medium', timeStyle: 'short' });

  const exportAs = async (kind: 'png' | 'pdf') => {
    const el = exportRef.current;
    if (!el || !dash || exporting) return;
    setExporting(true);
    try {
      const c = await domToCanvas(el, {
        scale: 2,
        background: pageBackground(),
        title: dash.name,
        // the live page may scroll inside a fixed-height pane; the picture needs the whole grid
        fixClone: (clone) => clone.querySelectorAll<HTMLElement>('.dash-grid-wrap').forEach((n) => { n.style.flex = 'none'; n.style.height = 'auto'; n.style.overflow = 'visible'; }),
        fullHeight: (el) => el.scrollHeight,
      });
      const base = safeFileName(dash.name || 'dashboard');
      if (kind === 'png') downloadBytes(`${base}.png`, await canvasBytes(c, 'image/png'), 'image/png');
      else downloadBytes(`${base}.pdf`, jpegToPdf(await canvasBytes(c, 'image/jpeg'), Math.round(c.width / 2), Math.round(c.height / 2)), 'application/pdf');
    } catch {
      toast('error', t('dash.exportFail'));
    } finally {
      setExporting(false);
    }
  };

  if (!dash) {
    return (
      <div className="empty-state">
        <Icon name="dashboard" size={40} />
        <h2>{t('dash.emptyTitle')}</h2>
        <p>{queries.length === 0 ? t('dash.needQuery') : t('dash.emptyText')}</p>
        <div className="row" style={{ gap: 8 }}>
          {queries.length === 0 && <button className="btn" onClick={() => setView('query')}>{t('nav.query')}</button>}
          <button className="btn primary" onClick={() => newDashboard(t('dash.defaultName', { n: 1 }))}>
            <Icon name="plus" size={16} /> {t('dash.new')}
          </button>
        </div>
      </div>
    );
  }

  const upd = (fn: (d: typeof dash) => typeof dash) => updateDashboard(dash.id, fn);

  const saveWidget = (w: Widget) => {
    setEditor(null);
    upd((d) => (d.widgets.some((x) => x.id === w.id) ? { ...d, widgets: d.widgets.map((x) => (x.id === w.id ? w : x)) } : { ...d, widgets: [...d.widgets, w] }));
  };

  const addWidget = () => {
    const size = DEFAULT_SIZE.column;
    const rect = findFreeSpot(dash.widgets, size.w, size.h);
    const q = queries[0];
    const w = blankWidget('column', rect);
    setEditor({ widget: { ...w, queryId: q?.id ?? null }, isNew: true });
  };

  const duplicateWidget = (w: Widget) =>
    upd((d) => {
      const rect = findFreeSpot(d.widgets, w.rect.w, w.rect.h);
      return { ...d, widgets: [...d.widgets, { ...w, id: uid('w'), rect, y: [...w.y] }] };
    });

  const removeWidget = (w: Widget) =>
    upd((d) => ({ ...d, widgets: d.widgets.filter((x) => x.id !== w.id), filters: d.filters.filter((f) => f.sourceWidgetId !== w.id) }));

  const expandedWidget = dash?.widgets.find((x) => x.id === expanded) ?? null;
  const exportCsv = (w: Widget) => {
    const st = w.queryId ? results.get(w.queryId) : undefined;
    if (st?.status !== 'ok' || !dash) return;
    downloadText(`${safeFileName(w.title || dash.name)}.csv`, toCsv(st.result.columns, filterRows(st.result, dash.filters, w.id)), 'text/csv');
  };
  const pick = (w: Widget, category: string) =>
    upd((d) => {
      const existing = d.filters.find((f) => f.sourceWidgetId === w.id && f.column === w.x);
      if (!existing) return { ...d, filters: [...d.filters, { id: uid('flt'), column: w.x, values: [category], sourceWidgetId: w.id }] };
      const values = existing.values.includes(category) ? existing.values.filter((v) => v !== category) : [...existing.values, category];
      return { ...d, filters: values.length === 0 ? d.filters.filter((f) => f !== existing) : d.filters.map((f) => (f === existing ? { ...f, values } : f)) };
    });

  const askDelete = () =>
    askConfirm({
      title: t('dash.delete'),
      message: t('dash.deleteConfirm', { name: dash.name }),
      confirmLabel: t('common.delete'),
      danger: true,
      onConfirm: () => deleteDashboard(dash.id),
    });

  return (
    <div className="dash">
      <RibbonAside><UndoBar section="dashboards" /></RibbonAside>
      <RibbonTab id="dash-home" label={sx('Dashboard', 'داشبورد')} order={10}>
        <RibbonGroup label={sx('Current dashboard', 'داشبورد جاری')}>
          <div className="rb-fields">
            <select className="select" aria-label={t('dash.select')} data-testid="dash-select" value={dash.id} dir="auto" onChange={(e) => setActiveDashboard(e.target.value)}>
              {dashboards.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
            <input className="input" dir="auto" aria-label={t('dash.name')} data-testid="dash-name" value={dash.name} onChange={(e) => upd((d) => ({ ...d, name: e.target.value }))} />
          </div>
          <RibbonBtn icon="plus" label={t('dash.new')} data-testid="dash-new" onClick={() => newDashboard(t('dash.defaultName', { n: dashboards.length + 1 }))} />
          <RibbonBtn icon="copy" label={t('dash.duplicate')} data-testid="dash-dup" onClick={() => duplicateDashboard(dash.id, t('dash.copyName', { name: dash.name }))} />
          <RibbonBtn icon="trash" label={t('dash.delete')} data-testid="dash-del" onClick={askDelete} />
        </RibbonGroup>
        <RibbonGroup label={sx('Mode', 'حالت')}>
          <RibbonBtn icon={editing ? 'eye' : 'edit'} label={editing ? t('dash.view') : t('dash.editMode')} aria-pressed={!editing} className={!editing ? 'primary' : ''} onClick={() => setEditing((e) => !e)} data-testid="dash-mode" />
        </RibbonGroup>
        <RibbonGroup label={sx('Add', 'افزودن')}>
          {editing && <RibbonBtn icon="plus" label={t('widget.add')} className="primary" data-testid="add-widget" onClick={addWidget} />}
          <RibbonBtn icon="filter" label={t('filter.add')} data-testid="dash-filter-add" disabled={dash.widgets.length === 0} onClick={() => setFilterEd({ f: null })} />
        </RibbonGroup>
      </RibbonTab>
      <RibbonTab id="dash-output" label={sx('Output', 'خروجی')} order={20}>
        <RibbonGroup label={sx('Save as', 'ذخیره به‌صورت')}>
          <RibbonBtn icon="download" label="PNG" data-testid="dash-png" disabled={exporting || dash.widgets.length === 0} title={t('dash.pngHint')} onClick={() => void exportAs('png')} />
          <RibbonBtn icon="download" label="PDF" data-testid="dash-pdf" disabled={exporting || dash.widgets.length === 0} title={t('dash.pdfHint')} onClick={() => void exportAs('pdf')} />
          <RibbonBtn icon="globe" label={t('export.html')} data-testid="dash-html" title={t('export.htmlHint')} onClick={() => saveItemHtml('dashboard', dash.id)} />
        </RibbonGroup>
      </RibbonTab>

      <div ref={exportRef} className="dash-export" data-testid="dash-export">
      {dash.filters.length > 0 && (
        <div className="filter-bar" data-testid="filter-bar">
          <Icon name="filter" size={14} />
          {dash.filters.map((f) => (
            <span className="filter-chip" key={f.id}>
              <button className="filter-chip-main" dir="auto" onClick={() => !f.sourceWidgetId && setFilterEd({ f })}>
                <b>{f.column}</b>: {filterText(f, t)}
              </button>
              <button className="filter-chip-x" aria-label={t('filter.remove')} onClick={() => upd((d) => ({ ...d, filters: d.filters.filter((x) => x.id !== f.id) }))}><Icon name="x" size={12} /></button>
            </span>
          ))}
          <button className="btn ghost sm" onClick={() => upd((d) => ({ ...d, filters: [] }))}>{t('filter.clearAll')}</button>
        </div>
      )}

      {dash.widgets.length === 0 ? (
        <div className="empty-state compact">
          <p>{queries.length === 0 ? t('dash.needQuery') : t('dash.noWidgets')}</p>
        </div>
      ) : (
        <Grid
          widgets={dash.widgets}
          editing={editing}
          onRects={(id, rect) => upd((d) => ({ ...d, widgets: applyRect(d.widgets, id, rect) }))}
          render={(w) => (
            <WidgetBody
              widget={w}
              state={w.queryId ? results.get(w.queryId) : undefined}
              filters={dash.filters}
              asTable={tableView.has(w.id)}
              onPick={CATEGORY_TYPES.has(w.type) ? (c) => pick(w, c) : undefined}
            />
          )}
          actions={(w) => (
            <>
              <WidgetHelp widget={w} filterCount={dash.filters.filter((f) => !f.sourceWidgetId || f.sourceWidgetId !== w.id).length} />
              {w.type !== 'note' && w.type !== 'diagram' && w.type !== 'shape' && w.queryId && results.get(w.queryId)?.status === 'ok' && (
                <button className="btn ghost icon-only sm" data-testid="widget-csv" title={t('widget.exportCsv')} aria-label={t('widget.exportCsv')} onClick={() => exportCsv(w)}><Icon name="download" size={14} /></button>
              )}
              <button className="btn ghost icon-only sm" data-testid="widget-expand" title={t('widget.expand')} aria-label={t('widget.expand')} onClick={() => setExpanded(w.id)}><Icon name="expand" size={14} /></button>
              {w.type !== 'table' && w.type !== 'kpi' && w.type !== 'note' && w.type !== 'diagram' && w.type !== 'shape' && (
                <button className={`btn ghost icon-only sm${tableView.has(w.id) ? ' on' : ''}`} title={t('widget.tableView')} aria-label={t('widget.tableView')} aria-pressed={tableView.has(w.id)} onClick={() => setTableView((p) => { const n = new Set(p); if (n.has(w.id)) n.delete(w.id); else n.add(w.id); return n; })}><Icon name="table" size={14} /></button>
              )}
              {editing && (
                <>
                  <button className="btn ghost icon-only sm" title={t('widget.edit')} aria-label={t('widget.edit')} onClick={() => setEditor({ widget: w, isNew: false })}><Icon name="edit" size={14} /></button>
                  <button className="btn ghost icon-only sm" title={t('dash.duplicate')} aria-label={t('dash.duplicate')} onClick={() => duplicateWidget(w)}><Icon name="copy" size={14} /></button>
                  <button className="btn ghost icon-only sm" title={t('common.delete')} aria-label={t('common.delete')} onClick={() => removeWidget(w)}><Icon name="trash" size={14} /></button>
                </>
              )}
            </>
          )}
        />
      )}

      {dash.widgets.length > 0 && (
        <div className="dash-foot" data-testid="dash-foot">
          {editing ? (
            <input className="input" data-testid="dash-source" dir="auto" aria-label={t('dash.source')} placeholder={t('dash.sourcePh')} value={dash.source ?? ''} onChange={(e) => upd((d) => ({ ...d, source: e.target.value || undefined }))} />
          ) : (
            dash.source && <span dir="auto" data-testid="dash-foot-source"><b>{t('dash.footSource')}:</b> {dash.source}</span>
          )}
          {srcInfo.tables.length > 0 && <span dir="auto"><b>{t('dash.footTables')}:</b> {srcInfo.tables.join('، ')}</span>}
          {srcInfo.importedAt && <span dir="auto" data-testid="dash-foot-imported"><b>{t('dash.footImported')}:</b> {stamp(srcInfo.importedAt)}</span>}
          <span dir="auto" data-testid="dash-foot-calc"><b>{t('dash.footCalc')}:</b> {stamp(calcAt)}</span>
        </div>
      )}

      </div>

      {expandedWidget && (
        <Modal title={expandedWidget.title} onClose={() => setExpanded(null)} wide>
          <div className="widget-expanded" data-testid="widget-expanded">
            <WidgetBody
              widget={expandedWidget}
              state={expandedWidget.queryId ? results.get(expandedWidget.queryId) : undefined}
              filters={dash.filters}
              asTable={tableView.has(expandedWidget.id)}
              onPick={CATEGORY_TYPES.has(expandedWidget.type) ? (c) => pick(expandedWidget, c) : undefined}
            />
          </div>
        </Modal>
      )}
      {editor && <WidgetEditor key={editor.widget.id} initial={withDefaults(editor.widget, editor.isNew, results)} isNew={editor.isNew} onSave={saveWidget} onClose={() => setEditor(null)} />}
      {filterEd && (
        <FilterModal
          queryIds={queryIds}
          initial={filterEd.f}
          onClose={() => setFilterEd(null)}
          onSave={(f) => {
            setFilterEd(null);
            upd((d) => ({ ...d, filters: d.filters.some((x) => x.id === f.id) ? d.filters.map((x) => (x.id === f.id ? f : x)) : [...d.filters, f] }));
          }}
        />
      )}
    </div>
  );
}

function withDefaults(w: Widget, isNew: boolean, results: ReturnType<typeof useQueryResults>): Widget {
  if (!isNew || !w.queryId) return w;
  const st = results.get(w.queryId);
  return st?.status === 'ok' ? { ...w, ...autoColumns(w.type, st.result) } : w;
}

// ------------------------------------------------------------------- grid

type Drag = { id: string; mode: 'move' | 'resize'; startX: number; startY: number; rect: GridRect; cur: GridRect };

function Grid({ widgets, editing, onRects, render, actions }: { widgets: Widget[]; editing: boolean; onRects: (id: string, r: GridRect) => void; render: (w: Widget) => React.ReactNode; actions: (w: Widget) => React.ReactNode }) {
  const t = useT();
  const [ref, { w: width }] = useSize<HTMLDivElement>();
  const colW = width > 0 ? (width - GAP * (GRID_COLS - 1)) / GRID_COLS : 0;
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  dragRef.current = drag;

  const start = (e: RPointerEvent, w: Widget, mode: Drag['mode']) => {
    if (!editing || colW === 0 || width < 560) return;
    if (mode === 'move' && (e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDrag({ id: w.id, mode, startX: e.clientX, startY: e.clientY, rect: w.rect, cur: w.rect });
  };
  const move = (e: RPointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const rtl = document.documentElement.dir === 'rtl';
    const dx = (rtl ? -1 : 1) * Math.round((e.clientX - d.startX) / (colW + GAP));
    const dy = Math.round((e.clientY - d.startY) / (ROW_H + GAP));
    const r = d.rect;
    const cur = d.mode === 'move' ? clampRect({ ...r, x: r.x + dx, y: r.y + dy }) : clampRect({ ...r, w: Math.min(r.w + dx, GRID_COLS - r.x), h: r.h + dy });
    if (cur.x !== d.cur.x || cur.y !== d.cur.y || cur.w !== d.cur.w || cur.h !== d.cur.h) setDrag({ ...d, cur });
  };
  const end = () => {
    const d = dragRef.current;
    setDrag(null);
    if (d && (d.cur.x !== d.rect.x || d.cur.y !== d.rect.y || d.cur.w !== d.rect.w || d.cur.h !== d.rect.h)) onRects(d.id, d.cur);
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && setDrag(null);
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);

  // Phones: the widgets stack (moving/resizing needs a wider screen) in one full-width column, in reading order
  const stacked = width > 0 && width < 560;
  const stackRects = new Map<string, GridRect>();
  if (stacked) {
    let y = 0;
    [...widgets].sort((a, b) => a.rect.y - b.rect.y || a.rect.x - b.rect.x).forEach((w) => {
      const h = Math.max(4, w.rect.h);
      stackRects.set(w.id, { x: 0, y, w: GRID_COLS, h });
      y += h;
    });
  }
  const rectOf = (w: Widget): GridRect => stackRects.get(w.id) ?? (drag?.id === w.id ? drag.cur : w.rect);
  const rows = Math.max(1, ...widgets.map((w) => rectOf(w).y + rectOf(w).h));
  const height = rows * ROW_H + (rows - 1) * GAP;

  return (
    <div className="dash-grid-wrap">
      {/* The grid itself is always laid out left-to-right; the card contents follow the document direction. */}
      <div ref={ref} className={`dash-grid${editing && !stacked ? ' editing' : ''}${stacked ? ' stacked' : ''}`} style={{ height, direction: document.documentElement.dir === 'rtl' ? 'rtl' : 'ltr' }}>
        {colW > 0 &&
          widgets.map((w) => {
            const r = rectOf(w);
            const left = document.documentElement.dir === 'rtl' ? undefined : r.x * (colW + GAP);
            const right = document.documentElement.dir === 'rtl' ? r.x * (colW + GAP) : undefined;
            return (
              <section
                key={w.id}
                className={`widget card${drag?.id === w.id ? ' dragging' : ''}`}
                data-testid="widget"
                style={{ left, right, top: r.y * (ROW_H + GAP), width: r.w * colW + (r.w - 1) * GAP, height: r.h * ROW_H + (r.h - 1) * GAP }}
              >
                <header className={`widget-head${editing ? ' draggable' : ''}`} onPointerDown={(e) => start(e, w, 'move')} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
                  {editing && <Icon name="grip" size={14} />}
                  <span className="widget-title" dir="auto">{w.title}</span>
                  <span className="spacer" />
                  <span className="widget-actions">{actions(w)}</span>
                </header>
                <div className="widget-body">{render(w)}</div>
                {editing && <div className="resize-handle" role="presentation" aria-label={t('widget.resize')} onPointerDown={(e) => start(e, w, 'resize')} onPointerMove={move} onPointerUp={end} onPointerCancel={end} />}
              </section>
            );
          })}
      </div>
    </div>
  );
}
