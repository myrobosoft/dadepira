import { useMemo, useState } from 'react';
import { withForecast, boxData, categoryData, filterRows, histogramData, kpiValue, scatterData } from '../core/chartData';
import type { CategoryData } from '../core/chartData';
import { addCalcColumn } from '../core/calcColumn';
import { pivotData, pivotShowAs } from '../core/pivot';
import type { DashFilter, Widget } from '../core/types';
import { useT } from '../i18n';
import { Icon } from './Icon';
import { useStore } from '../store/store';
import { PivotTable } from './PivotTable';
import { CartesianChart, KpiCard, Legend, PieChart, ScatterChart } from './charts/Charts';
import type { KpiTrendView } from './charts/Charts';
import { kpiTrend } from '../core/kpiTrend';
import { takeaway } from '../core/takeaway';
import { DiagramBody } from './DiagramView';
import { ShapeWidgetBody } from './ShapeView';
import { defaultShape } from '../core/shapes';

const DEFAULT_SHAPE = defaultShape('rect');
import { GanttChart } from './charts/GanttChart';
import { ganttData } from '../core/gantt';
import { BoxChart, FunnelChart, GaugeChart, HeatmapChart, RadarChart, TreemapChart, WaterfallChart } from './charts/MoreCharts';
import { useNumberFormats } from './charts/chartUtils';
import { ResultGrid } from './ResultGrid';
import { toneFor } from '../core/condFormat';
import type { ResultState } from '../views/useQueryResults';

const OTHER = 'Other';

/** Types that group by a category column and can drive a cross-filter. */
export const CATEGORY_TYPES = new Set(['column', 'bar', 'line', 'area', 'pie', 'funnel', 'treemap', 'radar', 'waterfall', 'combo']);

export function WidgetBody(props: {
  widget: Widget;
  state: ResultState | undefined;
  filters: DashFilter[];
  asTable: boolean;
  onPick?: (category: string) => void;
}) {
  const w = props.widget;
  const anim = w.anim ?? 'none';
  const fx = w.fx ?? 'flat';
  const t = useT();
  // A query result cut at the row limit makes every sum and average on this widget wrong, so say so on the widget itself.
  const cut = props.state?.status === 'ok' && props.state.result.truncated;
  const mark = cut ? (
    <span className="widget-trunc" role="note" tabIndex={0} title={t('widget.truncated')} aria-label={t('widget.truncated')} data-testid="widget-truncated">
      <Icon name="alert" size={14} />
    </span>
  ) : null;
  if (anim === 'none' && fx === 'flat') return <>{mark}<WidgetBodyInner {...props} /></>;
  // key restarts the entrance animation when the choice changes
  return (
    <div className={`fxwrap anim-${anim} fx-${fx}`} key={`${anim}-${fx}`} data-testid="fxwrap">
      {mark}
      <WidgetBodyInner {...props} />
    </div>
  );
}

function WidgetBodyInner({
  widget,
  state,
  filters,
  asTable,
  onPick,
}: {
  widget: Widget;
  state: ResultState | undefined;
  filters: DashFilter[];
  asTable: boolean;
  onPick?: (category: string) => void;
}) {
  const t = useT();
  const fmt = useNumberFormats();
  const lang = useStore((s) => s.lang);
  const [hidden, setHidden] = useState<Set<string>>(new Set());

  const ok = state?.status === 'ok' ? state.result : null;
  const baseRows = useMemo(() => (ok ? filterRows(ok, filters, widget.id) : []), [ok, filters, widget.id]);
  const calcResult = useMemo(() => (ok && widget.calc && widget.type === 'pivot' ? addCalcColumn(ok, baseRows, widget.calc) : null), [ok, baseRows, widget.calc, widget.type]);
  const rows = baseRows;
  const selected = useMemo(() => {
    const f = filters.find((x) => x.sourceWidgetId === widget.id && x.column === widget.x);
    return new Set(f?.values ?? []);
  }, [filters, widget.id, widget.x]);

  const cat: CategoryData | null = useMemo(() => {
    if (!ok || !CATEGORY_TYPES.has(widget.type)) return null;
    const pie = widget.type === 'pie';
    const tree = widget.type === 'treemap';
    const limit = widget.limit === 0 ? (pie ? 8 : tree ? 24 : widget.type === 'radar' ? 8 : widget.type === 'waterfall' ? 12 : 0) : widget.limit;
    return categoryData(ok, rows, { ...widget, limit }, pie || tree ? t('chart.other') || OTHER : undefined);
  }, [ok, rows, widget, t]);

  if (widget.type === 'diagram') return <div className="widget-diagram"><DiagramBody code={widget.text ?? ''} /></div>;
  if (widget.type === 'shape') return <ShapeWidgetBody st={widget.shape ?? DEFAULT_SHAPE} />;
  if (widget.type === 'note') return <div className="widget-note" dir="auto">{widget.text ?? ''}</div>;
  if (!widget.queryId) return <Note text={t('widget.noQuery')} />;
  if (!state || state.status === 'loading') return <Note text={t('q.running')} />;
  if (state.status === 'none') return <Note text={t('widget.emptyQuery')} />;
  if (state.status === 'error') return <Note text={state.message} error />;
  const calcd = calcResult;
  const result = calcd ? { ...state.result, columns: calcd.columns } : state.result;

  if (widget.type === 'table') return <div className="widget-table"><ResultGrid columns={result.columns} rows={rows} tone={widget.rules?.length ? (c, v) => toneFor(widget.rules, c, v) : undefined} /></div>;

  const need =
    widget.type === 'pivot' ? [widget.x, widget.y[0], ...(widget.z ? [widget.z] : [])]
    : widget.type === 'heatmap' ? [widget.x, widget.y[0], widget.z]
    : widget.type === 'kpi' || widget.type === 'gauge' ? [widget.y[0]]
    : widget.type === 'histogram' ? [widget.x]
    : widget.type === 'scatter' ? [widget.x, widget.y[0]]
    : [widget.x, ...widget.y];
  const needsY = widget.type !== 'kpi' && widget.type !== 'gauge' && widget.type !== 'histogram';
  if (need.some((c) => !c || !result.columns.includes(c)) || (needsY && widget.y.length === 0)) return <Note text={t('widget.badColumns')} />;

  if (widget.type === 'pivot') {
    const raw = pivotData(result, calcd ? calcd.rows : rows, { rowField: widget.x, colField: widget.z || undefined, valueField: widget.y[0], agg: widget.agg, sort: widget.sort, limit: widget.limit, weightField: widget.weight });
    return <PivotTable data={widget.showAs ? pivotShowAs(raw, widget.showAs) : raw} rowLabel={widget.x} colLabel={widget.z ?? ''} percent={!!widget.showAs} />;
  }

  if (widget.type === 'gantt') {
    const gd = ganttData(result.columns, rows, widget.x, widget.y);
    if (!gd) return <Note text={t('widget.ganttNeed')} />;
    return <GanttChart data={gd} label={widget.title} todayLabel={t('widget.today')} tone={widget.rules?.length ? (v) => toneFor(widget.rules, undefined, v) : undefined} />;
  }

  if (widget.type === 'gauge') {
    const v = kpiValue(result, rows, widget.y[0], widget.agg, widget.weight);
    if (!widget.target || widget.target <= 0) return <Note text={t('widget.needTarget')} />;
    return <GaugeChart value={v} target={widget.target} caption={`${t(`chartAgg.${widget.agg}`)} · ${widget.y[0]}`} targetLabel={t('widget.target')} tone={toneFor(widget.rules, undefined, v)} />;
  }

  if (widget.type === 'histogram') {
    const hd = histogramData(result, rows, widget.x, widget.limit || 10, t('hist.count'));
    if (asTable) {
      return (
        <div className="widget-table">
          <ResultGrid columns={[widget.x, t('hist.count')]} rows={hd.categories.map((c, i) => [c, hd.series[0].values[i]])} />
        </div>
      );
    }
    if (hd.categories.length === 0) return <Note text={t('q.noRows')} />;
    return (
      <div className="chart-root">
        <CartesianChart kind="column" data={hd} stacked={false} hidden={hidden} selected={selected} label={widget.title} />
      </div>
    );
  }

  if (widget.type === 'heatmap') {
    const hm = pivotData(result, rows, { rowField: widget.x, colField: widget.z, valueField: widget.y[0], agg: widget.agg, sort: widget.sort, limit: widget.limit, weightField: widget.weight });
    if (asTable) return <PivotTable data={hm} rowLabel={widget.x} colLabel={widget.z ?? ''} />;
    return <HeatmapChart data={hm} rowLabel={widget.x} colLabel={widget.z ?? ''} valueLabel={`${t(`chartAgg.${widget.agg}`)} · ${widget.y[0]}`} label={widget.title} />;
  }

  if (widget.type === 'kpi') {
    const v = kpiValue(result, rows, widget.y[0], widget.agg, widget.weight);
    let trend: KpiTrendView | null = null;
    if (widget.trend && result.columns.includes(widget.trend)) {
      const tr = kpiTrend(result, rows, widget.y[0], widget.trend, widget.agg, widget.weight);
      if (tr.last) {
        const good = tr.dir === null || tr.dir === 'flat' ? null : (tr.dir === 'up') !== !!widget.lowerBetter;
        trend = { dir: tr.dir, pct: tr.pct, delta: tr.delta, good, lastLabel: tr.last.label, prevLabel: tr.prev?.label ?? '', points: tr.points.map((p) => p.value), text: tr.prev ? `${t('kpi.vsPrev')} (${tr.prev.label})` : '' };
      }
    }
    return <KpiCard value={v} caption={`${t(`chartAgg.${widget.agg}`)} · ${widget.y[0]}`} tone={toneFor(widget.rules, undefined, v)} trend={trend} />;
  }

  if (widget.type === 'scatter') {
    const pts = scatterData(result, rows, widget.x, widget.y[0], widget.y[1]);
    if (asTable) {
      return (
        <div className="widget-table">
          <ResultGrid columns={[widget.y[1] || '', widget.x, widget.y[0]]} rows={pts.map((p) => [p.label, p.x, p.y])} />
        </div>
      );
    }
    return <ScatterChart points={pts} xName={widget.x} yName={widget.y[0]} label={widget.title} />;
  }

  if (widget.type === 'box') {
    const groups = boxData(result, rows, widget.x, widget.y[0], widget.limit);
    if (asTable) {
      return (
        <div className="widget-table">
          <ResultGrid columns={[widget.x, t('box.n'), t('box.min'), t('box.q1'), t('box.median'), t('box.q3'), t('box.max')]} rows={groups.map((g) => [g.name, g.n, g.min, g.q1, g.median, g.q3, g.max])} />
        </div>
      );
    }
    if (groups.length === 0) return <Note text={t('q.noRows')} />;
    return (
      <div className="chart-root">
        <BoxChart groups={groups} label={widget.title} labels={{ n: t('box.n'), max: t('box.max'), q3: t('box.q3'), median: t('box.median'), q1: t('box.q1'), min: t('box.min'), outliers: t('box.outliers') }} />
      </div>
    );
  }

  const data0 = cat!;
  const fcData = widget.type === 'line' && widget.forecast ? withForecast(data0, widget.forecast, { forecast: t('forecast.name'), low: t('forecast.low'), high: t('forecast.high'), next: (k) => `+${k}` }) : null;
  const data = fcData ?? data0;
  if (asTable) {
    return (
      <div className="widget-table">
        <ResultGrid columns={[widget.x, ...data.series.map((s) => s.name)]} rows={data.categories.map((c, i) => [c, ...data.series.map((s) => s.values[i])])} />
      </div>
    );
  }
  if (data.categories.length === 0) return <Note text={t('q.noRows')} />;
  const tk = widget.takeaway ? takeaway(data0, widget.type, widget.agg, lang, (n) => (Math.abs(n) >= 1e6 ? fmt.compact(n) : fmt.full(Math.abs(n) >= 1000 ? Math.round(n) : n))) : null;
  return (
    <div className="chart-root">
      {widget.type !== 'pie' && widget.type !== 'funnel' && widget.type !== 'treemap' && (
        <Legend
          names={data.series.map((s) => s.name)}
          hidden={hidden}
          onToggle={(n) =>
            setHidden((p) => {
              const next = new Set(p);
              if (next.has(n)) next.delete(n);
              else if (next.size < data.series.length - 1) next.add(n); // never hide the last series
              return next;
            })
          }
        />
      )}
      {widget.type === 'pie' ? (
        <PieChart data={data} otherLabel={t('chart.other')} selected={selected} onSelect={onPick} label={widget.title} />
      ) : widget.type === 'funnel' ? (
        <FunnelChart data={data} selected={selected} onSelect={onPick} label={widget.title} />
      ) : widget.type === 'radar' ? (
        <RadarChart data={data} label={widget.title} />
      ) : widget.type === 'waterfall' ? (
        <WaterfallChart data={data} label={widget.title} totalLabel={t('chart.total')} />
      ) : widget.type === 'treemap' ? (
        <TreemapChart data={data} selected={selected} onSelect={onPick} label={widget.title} />
      ) : (
        <CartesianChart kind={widget.type as 'column' | 'bar' | 'line' | 'area' | 'combo'} data={data} stacked={widget.stacked} hidden={hidden} selected={selected} onSelect={onPick} label={widget.title} tone={(widget.type === 'column' || widget.type === 'bar') && widget.rules?.length ? (v) => toneFor(widget.rules, undefined, v) : undefined} />
      )}
      {widget.type === 'line' && widget.forecast && !fcData && <div className="hint" data-testid="forecast-na">{t('forecast.na')}</div>}
      {tk && <div className="chart-takeaway" data-testid="chart-takeaway" dir="auto">{tk}</div>}
    </div>
  );
}

function Note({ text, error }: { text: string; error?: boolean }) {
  return <div className={`chart-note${error ? ' error' : ''}`}>{text}</div>;
}
