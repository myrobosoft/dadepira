import { useMemo, useState } from 'react';
import { parseRangeText } from '../../core/a1';
import { SHEET_CHART_TYPES, chartContent } from '../../core/sheetCharts';
import type { SheetChart, SheetChartType } from '../../core/sheetCharts';
import { rectLabel } from '../../core/sheetRules';
import type { Workbook } from '../../core/sheet';
import { TREND_KINDS, TREND_LABEL, clampOrder, clampPeriod } from '../../core/trend';
import type { TrendKind } from '../../core/trend';
import { CartesianChart, Legend, PieChart, ScatterChart } from '../charts/Charts';
import { Modal } from '../ui';
import { useSx } from './sxText';
import { RangeInput } from './rangePick';

export const CHART_LABEL: Record<SheetChartType, [string, string]> = {
  column: ['Column', 'ستونی'],
  bar: ['Bar', 'میله‌ای'],
  line: ['Line', 'خطی'],
  area: ['Area', 'ناحیه‌ای'],
  pie: ['Pie', 'دایره‌ای'],
  scatter: ['Scatter', 'پراکندگی'],
};

/** The chart drawn from live cell values. */
export function SheetChartView({ ch, wb, si }: { ch: SheetChart; wb: Workbook; si: number }) {
  const s = useSx();
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const content = useMemo(() => chartContent(wb, si, ch), [wb, si, ch]);
  const empty = content.kind === 'cat' ? content.data.categories.length === 0 || content.data.series.length === 0 : content.points.length === 0;
  return (
    <div className="sx-chart-inner">
      {ch.title && <div className="sx-chart-title" dir="auto">{ch.title}</div>}
      {empty ? (
        <div className="chart-note">{s('No numeric data in the range', 'در محدوده داده‌ٔ عددی نیست')}</div>
      ) : content.kind === 'scatter' ? (
        <div className="chart-root"><ScatterChart points={content.points} xName={content.xName} yName={content.yName} label={ch.title} trend={ch.trend} /></div>
      ) : (
        <div className="chart-root">
          {ch.type !== 'pie' && <Legend names={content.data.series.map((x) => x.name)} hidden={hidden} onToggle={(n) => setHidden((p) => { const q = new Set(p); if (q.has(n)) q.delete(n); else if (q.size < content.data.series.length - 1) q.add(n); return q; })} />}
          {ch.type === 'pie' ? <PieChart data={content.data} otherLabel="…" selected={new Set()} label={ch.title} /> : <CartesianChart kind={ch.type as 'column' | 'bar' | 'line' | 'area'} data={content.data} stacked={ch.stacked} hidden={hidden} selected={new Set()} label={ch.title} trend={ch.trend} />}
        </div>
      )}
    </div>
  );
}

export function ChartDialog({ ch, rows, cols, onClose, onApply, onDelete }: { ch: SheetChart; rows: number; cols: number; onClose: () => void; onApply: (c: SheetChart) => void; onDelete: () => void }) {
  const s = useSx();
  const [type, setType] = useState<SheetChartType>(ch.type);
  const [title, setTitle] = useState(ch.title);
  const [range, setRange] = useState(rectLabel(ch.rect));
  const [stacked, setStacked] = useState(ch.stacked);
  const [header, setHeader] = useState(ch.header);
  const [labels, setLabels] = useState(ch.labels);
  const [tk, setTk] = useState<TrendKind | ''>(ch.trend?.kind ?? '');
  const [tOrder, setTOrder] = useState(ch.trend?.order ?? 2);
  const [tPeriod, setTPeriod] = useState(ch.trend?.period ?? 3);
  const [tEq, setTEq] = useState(ch.trend?.equation ?? true);
  const [tR2, setTR2] = useState(ch.trend?.r2 ?? true);
  const [err, setErr] = useState('');
  const trendOk = type !== 'pie' && type !== 'bar' && !(stacked && (type === 'column' || type === 'area'));
  const apply = () => {
    const rc = parseRangeText(range.trim(), rows, cols);
    if (!rc) return setErr(s('Not a valid range, e.g. A1:C10', 'محدودهٔ معتبر نیست؛ مثلاً A1:C10'));
    onApply({ ...ch, type, title: title.trim(), rect: rc, stacked, header, labels, trend: tk && trendOk ? { kind: tk, ...(tk === 'poly' ? { order: clampOrder(tOrder) } : {}), ...(tk === 'ma' ? { period: clampPeriod(tPeriod) } : {}), equation: tk !== 'ma' && tEq, r2: tk !== 'ma' && tR2 } : undefined });
  };
  return (
    <Modal title={s('Chart settings', 'تنظیمات نمودار')} onClose={onClose} narrow footer={
      <>
        <button className="btn danger" data-testid="chart-delete" onClick={onDelete}>{s('Delete chart', 'حذف نمودار')}</button>
        <span className="spacer" />
        <button className="btn" onClick={onClose}>{s('Cancel', 'انصراف')}</button>
        <button className="btn primary" data-testid="chart-ok" onClick={apply}>{s('OK', 'تأیید')}</button>
      </>
    }>
      <div className="rules-form">
        <label className="field"><span className="label">{s('Type', 'نوع')}</span>
          <select className="select" data-testid="chart-type" value={type} onChange={(e) => setType(e.target.value as SheetChartType)}>
            {SHEET_CHART_TYPES.map((k) => <option key={k} value={k}>{s(CHART_LABEL[k][0], CHART_LABEL[k][1])}</option>)}
          </select>
        </label>
        <label className="field"><span className="label">{s('Title', 'عنوان')}</span><input className="input" dir="auto" data-testid="chart-title" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <label className="field"><span className="label">{s('Data range', 'محدودهٔ داده')}</span><RangeInput testId="chart-range" value={range} onChange={setRange} /></label>
        <label className="check"><input type="checkbox" checked={header} onChange={(e) => setHeader(e.target.checked)} /> {s('First row holds series names', 'سطر اول نام سری‌هاست')}</label>
        <label className="check"><input type="checkbox" checked={labels} onChange={(e) => setLabels(e.target.checked)} /> {s('First column holds labels (X values for scatter)', 'ستون اول برچسب‌هاست (در پراکندگی: مقدار X)')}</label>
        {(type === 'column' || type === 'bar' || type === 'area') && <label className="check"><input type="checkbox" checked={stacked} onChange={(e) => setStacked(e.target.checked)} /> {s('Stacked', 'انباشته')}</label>}
        {trendOk && (
          <div className="rules-form" data-testid="chart-trend-box" style={{ gridColumn: "1 / -1", gridTemplateColumns: "2fr 1fr 1fr" }}>
            <label className="field"><span className="label">{s('Trendline', 'خط روند')}</span>
              <select className="select" data-testid="chart-trend" value={tk} onChange={(e) => setTk(e.target.value as TrendKind | '')}>
                <option value="">{s('None', 'بدون')}</option>
                {TREND_KINDS.map((k) => <option key={k} value={k}>{s(TREND_LABEL[k][0], TREND_LABEL[k][1])}</option>)}
              </select>
            </label>
            {tk === 'poly' && <label className="field"><span className="label">{s('Degree', 'درجه')}</span><input className="input" type="number" min={2} max={6} data-testid="chart-trend-order" value={tOrder} onChange={(e) => setTOrder(Number(e.target.value))} /></label>}
            {tk === 'ma' && <label className="field"><span className="label">{s('Period', 'تعداد دوره')}</span><input className="input" type="number" min={2} max={12} data-testid="chart-trend-period" value={tPeriod} onChange={(e) => setTPeriod(Number(e.target.value))} /></label>}
            {tk && tk !== 'ma' && <label className="check"><input type="checkbox" data-testid="chart-trend-eq" checked={tEq} onChange={(e) => setTEq(e.target.checked)} /> {s('Show equation', 'نمایش معادله')}</label>}
            {tk && tk !== 'ma' && <label className="check"><input type="checkbox" data-testid="chart-trend-r2" checked={tR2} onChange={(e) => setTR2(e.target.checked)} /> {s('Show R² (fit quality)', 'نمایش R² (کیفیت برازش)')}</label>}
          </div>
        )}
        {err && <div className="form-error">{err}</div>}
      </div>
    </Modal>
  );
}
