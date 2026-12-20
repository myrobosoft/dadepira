import { ShapeGallery, ShapeProps, ShapeWidgetBody } from './ShapeView';
import { defaultShape } from '../core/shapes';
import { SAMPLE_DIAGRAM } from '../core/diagram';
import { DiagramEditor } from './DiagramView';
import { useEffect, useMemo, useState } from 'react';
import { isNumericColumn } from '../core/chartData';
import { TAKEAWAY_TYPES } from '../core/takeaway';
import { addCalcColumn } from '../core/calcColumn';
import { CHART_AGGS, PIVOT_SHOW_AS, WIDGET_TYPES } from '../core/types';
import type { QueryResult, Widget, WidgetType } from '../core/types';
import { useT } from '../i18n';
import { useStore } from '../store/store';
import { useQueryResults } from '../views/useQueryResults';
import { WidgetBody } from './WidgetBody';
import { Icon } from './Icon';
import type { IconName } from './Icon';
import { Modal } from './ui';
import { RulesEditor } from './RulesEditor';

const DEFAULT_SHAPE = defaultShape('rect');

export const TYPE_ICON: Record<WidgetType, IconName> = {
  column: 'chartColumn',
  bar: 'chartBar',
  line: 'chartLine',
  area: 'chartArea',
  combo: 'chartColumn',
  pie: 'chartPie',
  scatter: 'chartScatter',
  kpi: 'kpi',
  table: 'table',
  pivot: 'pivot',
  histogram: 'chartHistogram',
  funnel: 'chartFunnel',
  treemap: 'chartTreemap',
  radar: 'chartArea',
  waterfall: 'chartColumn',
  box: 'chartHistogram',
  heatmap: 'chartHeatmap',
  gauge: 'chartGauge',
  gantt: 'chartBar',
  note: 'note',
  diagram: 'relations',
  shape: 'layers',
};

export const DEFAULT_SIZE: Record<WidgetType, { w: number; h: number }> = {
  column: { w: 6, h: 5 },
  bar: { w: 6, h: 5 },
  line: { w: 6, h: 5 },
  area: { w: 6, h: 5 },
  combo: { w: 6, h: 5 },
  pie: { w: 4, h: 5 },
  scatter: { w: 6, h: 5 },
  kpi: { w: 3, h: 2 },
  table: { w: 6, h: 5 },
  pivot: { w: 8, h: 5 },
  histogram: { w: 6, h: 5 },
  funnel: { w: 6, h: 5 },
  treemap: { w: 6, h: 5 },
  radar: { w: 5, h: 5 },
  waterfall: { w: 6, h: 5 },
  box: { w: 6, h: 5 },
  heatmap: { w: 8, h: 5 },
  gauge: { w: 4, h: 4 },
  gantt: { w: 12, h: 7 },
  note: { w: 4, h: 3 },
  diagram: { w: 6, h: 6 },
  shape: { w: 4, h: 4 },
};

/** Picks sensible columns for a widget type from a query result. */
export function autoColumns(type: WidgetType, r: Pick<QueryResult, 'columns' | 'rows'>): Pick<Widget, 'x' | 'y'> & { z?: string } {
  const isIdLike = (i: number) => {
    if (/(^|[_\s])id$|^id$|شناسه/i.test(r.columns[i])) return true;
    const seen = new Set<unknown>();
    for (const row of r.rows) {
      const v = row[i];
      if (typeof v !== 'number' || !Number.isInteger(v) || seen.has(v)) return false;
      seen.add(v);
    }
    return r.rows.length > 1;
  };
  const allNumeric = r.columns.map((_, i) => i).filter((i) => isNumericColumn(r, i));
  const measures = allNumeric.filter((i) => !isIdLike(i)).map((i) => r.columns[i]);
  const numeric = measures.length > 0 ? measures : allNumeric.map((i) => r.columns[i]);
  const other = r.columns.filter((_, i) => !allNumeric.includes(i));
  if (type === 'scatter') return { x: numeric[0] ?? r.columns[0] ?? '', y: [numeric[1] ?? numeric[0] ?? r.columns[1] ?? '', ...(other[0] ? [other[0]] : [])] };
  if (type === 'kpi') return { x: '', y: [numeric[0] ?? r.columns[0] ?? ''] };
  if (type === 'table') return { x: '', y: [] };
  if (type === 'gauge') return { x: '', y: [numeric[0] ?? r.columns[0] ?? ''] };
  if (type === 'gantt') return { x: other[0] ?? r.columns[0] ?? '', y: allNumeric.map((i) => r.columns[i]).slice(0, 4) };
  if (type === 'note' || type === 'diagram' || type === 'shape') return { x: '', y: [] };
  if (type === 'histogram') return { x: numeric[0] ?? r.columns[0] ?? '', y: [] };
  if (type === 'pivot') return { x: other[0] ?? r.columns[0] ?? '', z: other[1] ?? '', y: [numeric[0] ?? r.columns[2] ?? ''] };
  if (type === 'heatmap') {
    const x = other[0] ?? r.columns[0] ?? '';
    return { x, z: other[1] ?? r.columns.find((c) => c !== x && !numeric.includes(c)) ?? r.columns.find((c) => c !== x) ?? '', y: [numeric[0] ?? r.columns[2] ?? ''] };
  }
  const x = other[0] ?? r.columns[0] ?? '';
  const ys = numeric.filter((c) => c !== x);
  return { x, y: type === 'pie' ? ys.slice(0, 1) : ys.slice(0, 1) };
}

export function WidgetEditor({ initial, isNew, onSave, onClose }: { initial: Widget; isNew: boolean; onSave: (w: Widget) => void; onClose: () => void }) {
  const t = useT();
  const queries = useStore((s) => s.queries);
  const [w, setW] = useState<Widget>(initial);
  const ids = useMemo(() => [w.queryId], [w.queryId]);
  const results = useQueryResults(ids);
  const state = w.queryId ? results.get(w.queryId) : undefined;
  const result = state?.status === 'ok' ? state.result : null;
  const set = (patch: Partial<Widget>) => setW((p) => ({ ...p, ...patch }));

  // When the data source or the type changes, re-pick columns that no longer exist.
  useEffect(() => {
    if (!result) return;
    const valid = (c: string) => result.columns.includes(c) || (w.type === 'pivot' && !!w.calc && c === w.calc.name.trim());
    const needsFix = w.type === 'table' || w.type === 'note' || w.type === 'diagram' || w.type === 'shape' ? false : w.type === 'kpi' || w.type === 'gauge' ? !valid(w.y[0] ?? '') : w.type === 'histogram' ? !valid(w.x) : w.type === 'heatmap' ? !(valid(w.x) && valid(w.y[0] ?? '') && valid(w.z ?? '')) : w.type === 'pivot' ? !(valid(w.x) && valid(w.y[0] ?? '') && (!w.z || valid(w.z))) : !(valid(w.x) && w.y.length > 0 && w.y.every(valid));
    if (needsFix) setW((p) => ({ ...p, ...autoColumns(p.type, result) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result, w.type]);

  const cols = result?.columns ?? [];
  const calcOk = !!(result && w.type === 'pivot' && w.calc && addCalcColumn(result, [], w.calc));
  const numericCols = result ? cols.filter((_, i) => isNumericColumn(result, i)) : [];
  const isCat = ['column', 'bar', 'line', 'area', 'combo', 'pie', 'funnel', 'treemap', 'radar', 'waterfall'].includes(w.type);
  const isPivot = w.type === 'pivot' || w.type === 'heatmap';
  const isNote = w.type === 'note';
  const isDiagram = w.type === 'diagram';
  const isShape = w.type === 'shape';
  const isKpi = w.type === 'kpi' || w.type === 'gauge';
  const multiY = w.type === 'gantt' || w.type === 'column' || w.type === 'bar' || w.type === 'line' || w.type === 'area' || w.type === 'combo';
  const canSave =
    isNote ||
    isDiagram ||
    isShape ||
    (w.queryId !== null &&
      (w.type === 'table' ||
        (result !== null &&
          (w.type === 'kpi' ? !!w.y[0] : w.type === 'gauge' ? !!w.y[0] && (w.target ?? 0) > 0 : w.type === 'histogram' ? !!w.x : w.type === 'heatmap' ? !!w.x && !!w.y[0] && !!w.z : w.type === 'pivot' ? !!w.x && !!w.y[0] : w.type === 'gantt' ? !!w.x && w.y.length >= 2 : !!w.x && w.y.length > 0))));

  return (
    <Modal
      title={isNew ? t('widget.add') : t('widget.edit')}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button className="btn primary" disabled={!canSave} onClick={() => onSave({ ...w, title: w.title.trim() || t(`wtype.${w.type}`) })}>
            {t('common.save')}
          </button>
        </>
      }
    >
      <div className="widget-editor">
        <div className="col" style={{ gap: 14 }}>
          <div className="field">
            <span className="label">{t('widget.type')}</span>
            <div className="type-grid" role="radiogroup" aria-label={t('widget.type')}>
              {WIDGET_TYPES.map((ty) => (
                <button key={ty} role="radio" aria-checked={w.type === ty} className={`type-btn${w.type === ty ? ' active' : ''}`} onClick={() => set({ type: ty, ...(ty === 'diagram' && !w.text ? { text: SAMPLE_DIAGRAM } : {}), ...((ty === 'funnel' || ty === 'treemap') && w.sort === 'none' ? { sort: 'desc' as const } : {}) })} data-testid={`wtype-${ty}`}>
                  <Icon name={TYPE_ICON[ty]} size={20} />
                  <span>{t(`wtype.${ty}`)}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <label className="label" htmlFor="w-title">{t('widget.title')}</label>
            <input id="w-title" className="input" dir="auto" value={w.title} placeholder={t(`wtype.${w.type}`)} onChange={(e) => set({ title: e.target.value })} />
          </div>

          {isNote && (
            <div className="field">
              <label className="label" htmlFor="w-text">{t('widget.text')}</label>
              <textarea id="w-text" className="input" dir="auto" rows={6} value={w.text ?? ''} placeholder={t('widget.noteHint')} onChange={(e) => set({ text: e.target.value })} />
            </div>
          )}

          {isDiagram && <DiagramEditor code={w.text ?? ''} onCode={(c) => set({ text: c })} />}

          {isShape && (
            <div className="field" data-testid="shape-editor">
              <div style={{ height: 120, margin: '4px 0 10px' }}><ShapeWidgetBody st={w.shape ?? DEFAULT_SHAPE} /></div>
              <ShapeGallery onPick={(ty) => set({ shape: { ...(w.shape ?? DEFAULT_SHAPE), type: ty, parts: undefined, op: undefined } })} />
              <ShapeProps st={w.shape ?? DEFAULT_SHAPE} onChange={(p) => set({ shape: { ...(w.shape ?? DEFAULT_SHAPE), ...p } })} />
            </div>
          )}

          {!isNote && !isDiagram && !isShape && (
          <div className="field">
            <label className="label" htmlFor="w-query">{t('widget.query')}</label>
            <select id="w-query" className="select" dir="auto" value={w.queryId ?? ''} onChange={(e) => set({ queryId: e.target.value || null })}>
              <option value="">{t('widget.pickQuery')}</option>
              {queries.map((q) => (
                <option key={q.id} value={q.id}>{q.name || t('q.unnamed')}</option>
              ))}
            </select>
            {queries.length === 0 && <span className="hint">{t('widget.noQueries')}</span>}
          </div>
          )}

          {result && (isCat || w.type === 'gantt' || w.type === 'box') && (
            <>
              <div className="field">
                <label className="label" htmlFor="w-x">{t('widget.category')}</label>
                <select id="w-x" className="select" dir="auto" value={w.x} onChange={(e) => set({ x: e.target.value })}>
                  {cols.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div className="field">
                <span className="label">{multiY ? t('widget.values') : t('widget.value')}</span>
                <div className="chip-pick">
                  {(numericCols.length ? numericCols : cols).filter((c) => c !== w.x).map((c) => {
                    const on = w.y.includes(c);
                    return (
                      <button
                        key={c}
                        className={`pick${on ? ' on' : ''}`}
                        aria-pressed={on}
                        dir="auto"
                        onClick={() => set({ y: multiY ? (on ? w.y.filter((v) => v !== c) : [...w.y, c]) : [c] })}
                      >
                        {w.type === 'gantt' && on ? `${w.y.indexOf(c) + 1}. ` : ''}{c}
                      </button>
                    );
                  })}
                </div>
                {w.type === 'gantt' && <span className="hint">{t('widget.ganttCols')}</span>}
              </div>
            </>
          )}

          {result && w.type === 'scatter' && (
            <>
              <div className="field">
                <label className="label" htmlFor="w-sx">{t('widget.xAxis')}</label>
                <select id="w-sx" className="select" dir="auto" value={w.x} onChange={(e) => set({ x: e.target.value })}>
                  {cols.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div className="field">
                <label className="label" htmlFor="w-sy">{t('widget.yAxis')}</label>
                <select id="w-sy" className="select" dir="auto" value={w.y[0] ?? ''} onChange={(e) => set({ y: [e.target.value, ...w.y.slice(1)] })}>
                  {cols.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div className="field">
                <label className="label" htmlFor="w-sl">{t('widget.pointLabel')}</label>
                <select id="w-sl" className="select" dir="auto" value={w.y[1] ?? ''} onChange={(e) => set({ y: e.target.value ? [w.y[0] ?? '', e.target.value] : [w.y[0] ?? ''] })}>
                  <option value="">—</option>
                  {cols.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
            </>
          )}

          {result && isPivot && (
            <>
              <div className="field">
                <label className="label" htmlFor="w-px">{t('widget.pivotRows')}</label>
                <select id="w-px" className="select" dir="auto" value={w.x} onChange={(e) => set({ x: e.target.value })}>
                  {cols.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div className="field">
                <label className="label" htmlFor="w-pz">{t('widget.pivotCols')}</label>
                <select id="w-pz" className="select" dir="auto" value={w.z ?? ''} onChange={(e) => set({ z: e.target.value })}>
                  {w.type === 'pivot' && <option value="">{t('widget.pivotNoCols')}</option>}
                  {cols.filter((c) => c !== w.x).map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div className="field">
                <label className="label" htmlFor="w-pv">{t('widget.value')}</label>
                <select id="w-pv" className="select" dir="auto" value={w.y[0] ?? ''} onChange={(e) => set({ y: [e.target.value] })}>
                  {[...cols, ...(calcOk ? [w.calc!.name.trim()] : [])].map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              {w.type === 'pivot' && (
                <div className="field" data-testid="w-calc">
                  <span className="label">{t('widget.calc')}</span>
                  <input className="input" dir="auto" data-testid="w-calc-name" placeholder={t('widget.calcName')} value={w.calc?.name ?? ''} onChange={(e) => set({ calc: { name: e.target.value, expr: w.calc?.expr ?? '' } })} />
                  <input className="input" dir="ltr" data-testid="w-calc-expr" placeholder="[sales] - [cost]" value={w.calc?.expr ?? ''} onChange={(e) => set({ calc: { name: w.calc?.name ?? '', expr: e.target.value } })} />
                  <span className={`hint${w.calc?.expr && !calcOk ? ' error' : ''}`}>{w.calc?.expr && !calcOk ? t('widget.calcBad') : t('widget.calcHint')}</span>
                </div>
              )}
              {w.type === 'pivot' && (
                <div className="field">
                  <label className="label" htmlFor="w-pshow">{t('widget.showAs')}</label>
                  <select id="w-pshow" className="select" data-testid="w-showas" value={w.showAs ?? ''} onChange={(e) => set({ showAs: (e.target.value || undefined) as Widget['showAs'] })}>
                    <option value="">{t('widget.showAs.value')}</option>
                    {PIVOT_SHOW_AS.map((m) => <option key={m} value={m}>{t(`widget.showAs.${m}`)}</option>)}
                  </select>
                  {w.showAs && <span className="hint">{t('widget.showAs.hint')}</span>}
                </div>
              )}
            </>
          )}

          {result && isKpi && (
            <div className="field">
              <label className="label" htmlFor="w-kv">{t('widget.value')}</label>
              <select id="w-kv" className="select" dir="auto" value={w.y[0] ?? ''} onChange={(e) => set({ y: [e.target.value] })}>
                {cols.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
          )}

          {TAKEAWAY_TYPES.has(w.type) && (
            <label className="check">
              <input type="checkbox" data-testid="w-takeaway" checked={!!w.takeaway} onChange={(e) => set({ takeaway: e.target.checked || undefined })} />
              {t('widget.takeaway')}
            </label>
          )}

          {w.type !== 'note' && w.type !== 'shape' && (
            <div className="field">
              <label className="label" htmlFor="w-help">{t('widget.help')}</label>
              <input id="w-help" data-testid="w-help" className="input" dir="auto" value={w.help ?? ''} placeholder={t('widget.helpPh')} onChange={(e) => set({ help: e.target.value || undefined })} />
            </div>
          )}

          {result && w.type === 'kpi' && (
            <div className="field">
              <label className="label" htmlFor="w-trend">{t('widget.trend')}</label>
              <select id="w-trend" data-testid="w-trend" className="select" dir="auto" value={w.trend ?? ''} onChange={(e) => set({ trend: e.target.value || undefined })}>
                <option value="">{t('widget.trendNone')}</option>
                {cols.filter((c) => c !== w.y[0]).map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <div className="hint">{t('widget.trendHint')}</div>
              {w.trend && (
                <label className="check">
                  <input type="checkbox" data-testid="w-lowerbetter" checked={!!w.lowerBetter} onChange={(e) => set({ lowerBetter: e.target.checked || undefined })} />
                  {t('widget.lowerBetter')}
                </label>
              )}
            </div>
          )}

          {result && w.type === 'gauge' && (
            <div className="field">
              <label className="label" htmlFor="w-target">{t('widget.target')}</label>
              <input id="w-target" className="input" type="number" dir="ltr" min={0} value={w.target ?? ''} placeholder="100" onChange={(e) => set({ target: e.target.value === '' ? undefined : Number(e.target.value) })} />
            </div>
          )}

          {result && w.type === 'histogram' && (
            <>
              <div className="field">
                <label className="label" htmlFor="w-hx">{t('widget.numCol')}</label>
                <select id="w-hx" className="select" dir="auto" value={w.x} onChange={(e) => set({ x: e.target.value })}>
                  {(numericCols.length ? numericCols : cols).map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div className="field" style={{ width: 140 }}>
                <label className="label" htmlFor="w-bins">{t('widget.bins')}</label>
                <input id="w-bins" className="input" type="number" min={1} max={60} dir="ltr" value={w.limit || ''} placeholder="10" onChange={(e) => set({ limit: Math.max(0, Math.min(60, Math.floor(Number(e.target.value) || 0))) })} />
              </div>
            </>
          )}

          {result && (w.type === 'table' || isKpi || w.type === 'gantt' || w.type === 'column' || w.type === 'bar') && (
            <RulesEditor rules={w.rules ?? []} columns={w.type === 'table' ? result.columns : null} onChange={(r) => set({ rules: r.length ? r : undefined })} />
          )}

          {result && (isCat || isPivot || isKpi) && (
            <div className="row" style={{ flexWrap: 'wrap', gap: 12 }}>
              <div className="field grow">
                <label className="label" htmlFor="w-agg">{isKpi ? t('widget.combine') : t('widget.combineSame')}</label>
                <select id="w-agg" className="select" value={w.agg} onChange={(e) => set({ agg: e.target.value as Widget['agg'] })}>
                  {CHART_AGGS.map((a) => <option key={a} value={a}>{t(`chartAgg.${a}`)}</option>)}
                </select>
              </div>
              <div className="field grow">
                <label className="label" htmlFor="w-weight">{t('widget.weight')}</label>
                <select id="w-weight" data-testid="w-weight" className="select" value={w.weight ?? ''} onChange={(e) => set({ weight: e.target.value || undefined })}>
                  <option value="">{t('widget.weightNone')}</option>
                  {result.columns.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              {(isCat || isPivot) && (
                <>
                  <div className="field grow">
                    <label className="label" htmlFor="w-sort">{t('widget.sort')}</label>
                    <select id="w-sort" className="select" value={w.sort} onChange={(e) => set({ sort: e.target.value as Widget['sort'] })}>
                      <option value="none">{t('widget.sortNone')}</option>
                      <option value="desc">{t('widget.sortDesc')}</option>
                      <option value="asc">{t('widget.sortAsc')}</option>
                    </select>
                  </div>
                  {w.type === 'line' && (
                    <div className="field" data-testid="w-forecast">
                      <label className="check">
                        <input type="checkbox" checked={!!w.forecast} onChange={(e) => set({ forecast: e.target.checked ? { periods: 6, season: 0 } : undefined })} />
                        {t('forecast.on')}
                      </label>
                      {w.forecast && (
                        <div className="row">
                          <label className="label" htmlFor="w-fc-n">{t('forecast.periods')}</label>
                          <input id="w-fc-n" className="input" type="number" min={1} max={60} dir="ltr" style={{ width: 80 }} value={w.forecast.periods} onChange={(e) => set({ forecast: { ...w.forecast!, periods: Math.max(1, Math.min(60, Math.floor(Number(e.target.value) || 1))) } })} />
                          <label className="label" htmlFor="w-fc-s">{t('forecast.season')}</label>
                          <input id="w-fc-s" className="input" type="number" min={0} max={60} dir="ltr" style={{ width: 80 }} value={w.forecast.season || ''} placeholder="0" onChange={(e) => set({ forecast: { ...w.forecast!, season: Math.max(0, Math.min(60, Math.floor(Number(e.target.value) || 0))) } })} />
                        </div>
                      )}
                      {w.forecast && <span className="hint">{t('forecast.hint')}</span>}
                    </div>
                  )}
                  <div className="field" style={{ width: 110 }}>
                    <label className="label" htmlFor="w-limit">{t('widget.topN')}</label>
                    <input id="w-limit" className="input" type="number" min={0} dir="ltr" value={w.limit || ''} placeholder={w.type === 'pie' ? '8' : w.type === 'treemap' ? '24' : '∞'} onChange={(e) => set({ limit: Math.max(0, Math.floor(Number(e.target.value) || 0)) })} />
                  </div>
                </>
              )}
            </div>
          )}

          {w.type !== 'kpi' && w.type !== 'note' && w.type !== 'shape' && w.type !== 'pivot' && (
            <div className="row" style={{ gap: 8 }}>
              <div style={{ flex: 1 }}>
                <label className="label" htmlFor="w-anim">{t('widget.anim')}</label>
                <select id="w-anim" data-testid="w-anim" className="input" value={w.anim ?? 'none'} onChange={(e) => set({ anim: e.target.value as Widget['anim'] })}>
                  {(['none', 'grow', 'fade', 'rise', 'draw', 'pulse'] as const).map((k) => <option key={k} value={k}>{t(`anim.${k}`)}</option>)}
                </select>
              </div>
              <div style={{ flex: 1 }}>
                <label className="label" htmlFor="w-fx">{t('widget.fx')}</label>
                <select id="w-fx" data-testid="w-fx" className="input" value={w.fx ?? 'flat'} onChange={(e) => set({ fx: e.target.value as Widget['fx'] })}>
                  {(['flat', 'gradient', 'shadow', 'glow', 'glass'] as const).map((k) => <option key={k} value={k}>{t(`fx.${k}`)}</option>)}
                </select>
              </div>
            </div>
          )}

          {isCat && (w.type === 'column' || w.type === 'bar') && w.y.length > 1 && (
            <label className="check">
              <input type="checkbox" checked={w.stacked} onChange={(e) => set({ stacked: e.target.checked })} />
              {t('widget.stacked')}
            </label>
          )}
        </div>

        <div className="widget-preview">
          <div className="label">{t('widget.preview')}</div>
          <div className="widget-preview-box card">
            <div className="widget-card-title" dir="auto">{w.title || t(`wtype.${w.type}`)}</div>
            <div className="widget-card-body">
              <WidgetBody widget={w} state={state} filters={[]} asTable={false} />
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
