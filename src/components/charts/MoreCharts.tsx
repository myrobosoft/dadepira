import { useMemo, useState } from 'react';
import type { MouseEvent as RMouseEvent } from 'react';
import type { BoxGroup, CategoryData } from '../../core/chartData';
import { gaugeRatio } from '../../core/chartData';
import type { PivotData } from '../../core/pivot';
import { squarify } from '../../core/treemap';
import { arcPath, localPoint, seriesColor, truncate, useNumberFormats, useSize } from './chartUtils';
import { Tooltip } from './Tooltip';

const DIR_AUTO = { dir: 'auto' } as Record<string, string>;
const DIR_LTR = { dir: 'ltr' } as Record<string, string>;

type Hover = { i: number; x: number; y: number } | null;

function Empty({ refEl }: { refEl: { current: HTMLDivElement | null } }) {
  return <div ref={refEl} className="chart-body"><div className="chart-empty">—</div></div>;
}

// ------------------------------------------------------------------ funnel

export function FunnelChart({ data, selected, onSelect, label }: { data: CategoryData; selected: Set<string>; onSelect?: (c: string) => void; label: string }) {
  const [ref, { w, h }] = useSize<HTMLDivElement>();
  const fmt = useNumberFormats();
  const [hover, setHover] = useState<Hover>(null);
  const vals = data.series[0]?.values ?? [];
  const items = data.categories.map((c, i) => ({ c, v: Math.max(0, vals[i] ?? 0), i }));
  const max = Math.max(0, ...items.map((x) => x.v));
  if (items.length === 0 || max <= 0) return <Empty refEl={ref} />;

  const labelW = Math.min(150, Math.max(70, w * 0.28));
  const valueW = 74;
  const barArea = Math.max(40, w - labelW - valueW - 8);
  const rowH = Math.max(18, Math.min(52, h / items.length));
  const barH = Math.max(10, rowH - 6);
  const hasSel = selected.size > 0;
  const first = items[0].v || 1;
  const hp = hover ? items[hover.i] : null;

  const onMove = (e: RMouseEvent<SVGGElement>, i: number) => {
    const el = ref.current;
    if (!el) return;
    const p = localPoint(el, e);
    setHover({ i, x: p.x, y: p.y });
  };

  return (
    <div ref={ref} className="chart-body" onMouseLeave={() => setHover(null)}>
      {w > 0 && h > 0 && (
        <svg width={w} height={h} style={{ width: w, height: h }} role="img" aria-label={label} className="chart-svg">
          {items.map((it, k) => {
            const bw = Math.max(2, (it.v / max) * barArea);
            const x0 = labelW + (barArea - bw) / 2;
            const y = k * rowH + (rowH - barH) / 2;
            const dim = hover ? (hover.i === k ? 1 : 0.4) : hasSel && !selected.has(it.c) ? 0.35 : 1;
            return (
              <g key={k} onMouseMove={(e) => onMove(e, k)} onClick={() => onSelect?.(it.c === '(empty)' ? '' : it.c)} style={{ cursor: onSelect ? 'pointer' : 'default' }}>
                <rect x={0} y={k * rowH} width={w} height={rowH} fill="transparent" />
                <text x={labelW - 8} y={y + barH / 2 + 4} textAnchor="end" {...DIR_AUTO}>{truncate(it.c, Math.floor(labelW / 6.5))}</text>
                <rect x={x0} y={y} width={bw} height={barH} rx={3} fill={seriesColor(0)} opacity={dim * (1 - (k / Math.max(1, items.length)) * 0.45)} />
                <text x={labelW + barArea + 8} y={y + barH / 2 + 4} className="chart-value" {...DIR_LTR}>{fmt.compact(it.v)}</text>
              </g>
            );
          })}
        </svg>
      )}
      {hover && hp && (
        <Tooltip
          x={hover.x}
          y={hover.y}
          width={w}
          title={hp.c}
          rows={[
            { name: data.series[0]?.name ?? '', value: fmt.full(hp.v), color: seriesColor(0) },
            { name: '% / 1', value: `${Math.round((hp.v / first) * 100)}%` },
            ...(hover.i > 0 && items[hover.i - 1].v > 0 ? [{ name: '% / ↑', value: `${Math.round((hp.v / items[hover.i - 1].v) * 100)}%` }] : []),
          ]}
        />
      )}
    </div>
  );
}

// ----------------------------------------------------------------- treemap

export function TreemapChart({ data, selected, onSelect, label }: { data: CategoryData; selected: Set<string>; onSelect?: (c: string) => void; label: string }) {
  const [ref, { w, h }] = useSize<HTMLDivElement>();
  const fmt = useNumberFormats();
  const [hover, setHover] = useState<Hover>(null);
  const vals = data.series[0]?.values ?? [];
  const items = useMemo(() => data.categories.map((c, i) => ({ key: c, value: Math.max(0, vals[i] ?? 0), i })), [data, vals]);
  const rects = useMemo(() => squarify(items, w, h), [items, w, h]);
  const total = items.reduce((a, b) => a + b.value, 0);
  if (total <= 0) return <Empty refEl={ref} />;
  const hasSel = selected.size > 0;
  const hp = hover ? rects[hover.i] : null;

  return (
    <div ref={ref} className="chart-body" onMouseLeave={() => setHover(null)}>
      {w > 0 && h > 0 && (
        <svg width={w} height={h} style={{ width: w, height: h }} role="img" aria-label={label} className="chart-svg">
          {rects.map((r, k) => {
            const dim = hover ? (hover.i === k ? 1 : 0.55) : hasSel && !selected.has(r.item.key) ? 0.35 : 1;
            const showName = r.w > 44 && r.h > 22;
            return (
              <g
                key={r.item.i}
                style={{ cursor: onSelect ? 'pointer' : 'default' }}
                onMouseMove={(e) => {
                  const el = ref.current;
                  if (!el) return;
                  const p = localPoint(el, e);
                  setHover({ i: k, x: p.x, y: p.y });
                }}
                onClick={() => onSelect?.(r.item.key === '(empty)' ? '' : r.item.key)}
              >
                <rect x={r.x + 1} y={r.y + 1} width={Math.max(0, r.w - 2)} height={Math.max(0, r.h - 2)} rx={4} fill={seriesColor(r.item.i)} opacity={dim} />
                {showName && (
                  <text x={r.x + 8} y={r.y + 18} className="treemap-text" {...DIR_AUTO}>{truncate(r.item.key, Math.max(3, Math.floor((r.w - 16) / 6.5)))}</text>
                )}
                {showName && r.h > 38 && (
                  <text x={r.x + 8} y={r.y + 33} className="treemap-text sub" {...DIR_LTR}>{fmt.compact(r.item.value)}</text>
                )}
              </g>
            );
          })}
        </svg>
      )}
      {hover && hp && (
        <Tooltip
          x={hover.x}
          y={hover.y}
          width={w}
          title={hp.item.key}
          rows={[
            { name: data.series[0]?.name ?? '', value: fmt.full(hp.item.value), color: seriesColor(hp.item.i) },
            { name: '%', value: `${Math.round((hp.item.value / total) * 100)}%` },
          ]}
        />
      )}
    </div>
  );
}

// ----------------------------------------------------------------- heatmap

export function HeatmapChart({ data, rowLabel, colLabel, valueLabel, label }: { data: PivotData; rowLabel: string; colLabel: string; valueLabel: string; label: string }) {
  const [ref, { w, h }] = useSize<HTMLDivElement>();
  const fmt = useNumberFormats();
  const [hover, setHover] = useState<{ r: number; c: number; x: number; y: number } | null>(null);
  const nums = data.cells.flat().filter((v): v is number => v !== null);
  if (data.rows.length === 0 || data.cols.length === 0 || nums.length === 0) return <Empty refEl={ref} />;
  const lo = Math.min(...nums);
  const hi = Math.max(...nums);

  const labelW = Math.min(130, Math.max(56, w * 0.2));
  const headH = 26;
  const cw = Math.max(8, (w - labelW) / data.cols.length);
  const ch = Math.max(14, Math.min(40, (h - headH) / data.rows.length));
  const every = Math.max(1, Math.ceil(46 / cw)); // thin out column headings when they would collide
  const t = (v: number) => (hi === lo ? 1 : (v - lo) / (hi - lo));
  const hv = hover ? data.cells[hover.r][hover.c] : null;

  return (
    <div ref={ref} className="chart-body heatmap" onMouseLeave={() => setHover(null)} style={{ overflow: 'auto' }}>
      {w > 0 && h > 0 && (
        <svg width={labelW + cw * data.cols.length} height={headH + ch * data.rows.length} role="img" aria-label={label} className="chart-svg" style={{ width: labelW + cw * data.cols.length, height: headH + ch * data.rows.length }}>
          {data.cols.map((c, ci) => ci % every === 0 && (
            <text key={ci} x={labelW + ci * cw + cw / 2} y={headH - 9} textAnchor="middle" {...DIR_AUTO}>{truncate(c, Math.max(3, Math.floor((cw * every) / 6.5)))}</text>
          ))}
          {data.rows.map((r, ri) => (
            <g key={ri}>
              <text x={labelW - 8} y={headH + ri * ch + ch / 2 + 4} textAnchor="end" {...DIR_AUTO}>{truncate(r, Math.floor(labelW / 6.5))}</text>
              {data.cols.map((_, ci) => {
                const v = data.cells[ri][ci];
                const x = labelW + ci * cw;
                const y = headH + ri * ch;
                const tt = v === null ? 0 : t(v);
                return (
                  <g
                    key={ci}
                    onMouseMove={(e) => {
                      const el = ref.current;
                      if (!el) return;
                      const p = localPoint(el, e);
                      setHover({ r: ri, c: ci, x: p.x, y: p.y });
                    }}
                  >
                    <rect x={x + 1} y={y + 1} width={cw - 2} height={ch - 2} rx={3} fill={v === null ? 'var(--surface-3)' : 'var(--series-1)'} fillOpacity={v === null ? 0.6 : 0.12 + 0.88 * tt} stroke={hover && hover.r === ri && hover.c === ci ? 'var(--text)' : 'none'} />
                    {v !== null && cw > 40 && ch > 18 && (
                      <text x={x + cw / 2} y={y + ch / 2 + 4} textAnchor="middle" className="heat-val" fill={tt > 0.55 ? '#fff' : 'var(--text)'} {...DIR_LTR}>{fmt.compact(v)}</text>
                    )}
                  </g>
                );
              })}
            </g>
          ))}
        </svg>
      )}
      {hover && (
        <Tooltip
          x={hover.x}
          y={hover.y}
          width={w}
          title={`${data.rows[hover.r]} × ${data.cols[hover.c]}`}
          rows={[
            { name: valueLabel, value: hv === null ? '—' : fmt.full(hv ?? 0), color: 'var(--series-1)' },
            { name: rowLabel, value: data.rows[hover.r] },
            { name: colLabel, value: data.cols[hover.c] },
          ]}
        />
      )}
    </div>
  );
}

// ------------------------------------------------------------------- gauge

export function GaugeChart({ value, target, caption, targetLabel, tone }: { value: number | null; target: number | undefined; caption: string; targetLabel: string; tone?: string | null }) {
  const [ref, { w, h }] = useSize<HTMLDivElement>();
  const fmt = useNumberFormats();
  const ratio = gaugeRatio(value, target);
  const R = Math.max(30, Math.min(w / 2 - 8, h - 38));
  const r = R * 0.74;
  const cx = w / 2;
  const cy = Math.min(h - 30, R + 10);
  const pct = value !== null && target && target > 0 ? Math.round((value / target) * 100) : null;
  const done = pct !== null && pct >= 100;
  return (
    <div ref={ref} className="chart-body chart-gauge">
      {w > 0 && h > 0 && (
        <svg width={w} height={h} style={{ width: w, height: h }} role="img" aria-label={`${caption}: ${pct ?? '—'}%`} className="chart-svg">
          <path d={arcPath(cx, cy, R, r, -Math.PI / 2, Math.PI / 2)} fill="var(--surface-3)" />
          {ratio > 0 && <path d={arcPath(cx, cy, R, r, -Math.PI / 2, -Math.PI / 2 + ratio * Math.PI)} fill={tone ? `var(--cf-${tone})` : done ? 'var(--good, var(--series-3))' : 'var(--series-1)'} />}
          <text className="chart-center-val" x={cx} y={cy - 6} textAnchor="middle" {...DIR_LTR} style={{ fontSize: Math.max(16, R * 0.34) }}>
            {value === null ? '—' : fmt.compact(value)}
          </text>
          <text className="chart-center-sub" x={cx} y={cy + 14} textAnchor="middle" {...DIR_LTR}>
            {pct === null ? '' : `${fmt.full(pct)}%`}{target ? ` · ${targetLabel} ${fmt.compact(target)}` : ''}
          </text>
          <text className="chart-center-sub" x={cx} y={Math.min(h - 6, cy + 32)} textAnchor="middle" {...DIR_AUTO}>{truncate(caption, 40)}</text>
        </svg>
      )}
    </div>
  );
}

// ------------------------------------------------------------------- radar

export function RadarChart({ data, label }: { data: CategoryData; label: string }) {
  const [ref, { w, h }] = useSize<HTMLDivElement>();
  const fmt = useNumberFormats();
  const [hover, setHover] = useState<Hover>(null);
  const n = data.categories.length;
  const series = data.series.slice(0, 6);
  const max = Math.max(0, ...series.flatMap((s) => s.values.map((v) => v ?? 0)));
  if (n < 3 || max <= 0) return <Empty refEl={ref} />;
  const legendH = series.length > 1 ? 22 : 0;
  const cx = w / 2;
  const cy = (h - legendH) / 2;
  const R = Math.max(30, Math.min(w, h - legendH) / 2 - 38);
  const ang = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / n;
  const pt = (i: number, f: number): [number, number] => [cx + Math.cos(ang(i)) * R * f, cy + Math.sin(ang(i)) * R * f];
  const rings = [0.25, 0.5, 0.75, 1];
  const poly = (vals: (number | null)[]) => vals.map((v, i) => pt(i, Math.max(0, v ?? 0) / max).join(',')).join(' ');
  const hp = hover ? { cat: data.categories[hover.i], rows: series.map((s, k) => ({ name: s.name, v: s.values[hover.i], k })) } : null;
  return (
    <div ref={ref} className="chart-body" onMouseLeave={() => setHover(null)}>
      {w > 0 && h > 0 && (
        <svg width={w} height={h} style={{ width: w, height: h }} role="img" aria-label={label} className="chart-svg">
          {rings.map((f) => (
            <polygon key={f} points={Array.from({ length: n }, (_, i) => pt(i, f).join(',')).join(' ')} fill="none" stroke="var(--border)" strokeWidth={1} />
          ))}
          {data.categories.map((c, i) => {
            const [x, y] = pt(i, 1);
            const [lx, ly] = pt(i, 1.12);
            return (
              <g key={i} onMouseMove={(e) => { const el = ref.current; if (el) { const p = localPoint(el, e); setHover({ i, x: p.x, y: p.y }); } }}>
                <line x1={cx} y1={cy} x2={x} y2={y} stroke="var(--border)" />
                <text x={lx} y={ly + 4} textAnchor={Math.abs(lx - cx) < 6 ? 'middle' : lx > cx ? 'start' : 'end'} fontSize={11} fill="var(--text-2)" {...DIR_AUTO}>{truncate(c, 14)}</text>
                <circle cx={x} cy={y} r={14} fill="transparent" />
              </g>
            );
          })}
          <text x={cx + 4} y={cy - R * 0.5 - 2} fontSize={10} fill="var(--text-3)" {...DIR_LTR}>{fmt.compact(max / 2)}</text>
          <text x={cx + 4} y={cy - R - 2} fontSize={10} fill="var(--text-3)" {...DIR_LTR}>{fmt.compact(max)}</text>
          {series.map((s, k) => (
            <g key={k}>
              <polygon points={poly(s.values)} fill={seriesColor(k)} fillOpacity={0.16} stroke={seriesColor(k)} strokeWidth={2} strokeLinejoin="round" />
              {s.values.map((v, i) => { const [x, y] = pt(i, Math.max(0, v ?? 0) / max); return <circle key={i} cx={x} cy={y} r={hover?.i === i ? 5 : 3} fill={seriesColor(k)} stroke="var(--surface)" strokeWidth={2} />; })}
            </g>
          ))}
          {series.length > 1 && series.map((s, k) => (
            <g key={'l' + k} transform={`translate(${12 + k * 110},${h - 12})`}>
              <rect width={10} height={10} y={-9} rx={2} fill={seriesColor(k)} />
              <text x={15} y={0} fontSize={11} fill="var(--text-2)" {...DIR_AUTO}>{truncate(s.name, 14)}</text>
            </g>
          ))}
        </svg>
      )}
      {hover && hp && <Tooltip x={hover.x} y={hover.y} width={w} title={hp.cat} rows={hp.rows.map((r) => ({ color: seriesColor(r.k), name: r.name, value: r.v === null ? '—' : fmt.compact(r.v) }))} />}
    </div>
  );
}

// --------------------------------------------------------------- waterfall

/** Running total: each category adds (or subtracts) its value; the last bar is the total. */
export function WaterfallChart({ data, label, totalLabel }: { data: CategoryData; label: string; totalLabel: string }) {
  const [ref, { w, h }] = useSize<HTMLDivElement>();
  const fmt = useNumberFormats();
  const [hover, setHover] = useState<Hover>(null);
  const vals = data.series[0]?.values ?? [];
  const steps = data.categories.map((c, i) => ({ c, d: vals[i] ?? 0 }));
  if (steps.length === 0) return <Empty refEl={ref} />;
  let run = 0;
  const bars = steps.map((s) => { const from = run; run += s.d; return { c: s.c, from, to: run, d: s.d, total: false }; });
  bars.push({ c: totalLabel, from: 0, to: run, d: run, total: true });
  const lo = Math.min(0, ...bars.flatMap((b) => [b.from, b.to]));
  const hi = Math.max(0, ...bars.flatMap((b) => [b.from, b.to]));
  const span = hi - lo || 1;
  const padL = 44, padB = 34, padT = 14, padR = 10;
  const pw = Math.max(20, w - padL - padR);
  const ph = Math.max(20, h - padT - padB);
  const y = (v: number) => padT + ph - ((v - lo) / span) * ph;
  const bw = pw / bars.length;
  const barW = Math.max(6, Math.min(54, bw * 0.62));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => lo + span * f);
  const hb = hover ? bars[hover.i] : null;
  return (
    <div ref={ref} className="chart-body" onMouseLeave={() => setHover(null)}>
      {w > 0 && h > 0 && (
        <svg width={w} height={h} style={{ width: w, height: h }} role="img" aria-label={label} className="chart-svg">
          {ticks.map((t, i) => (
            <g key={i}>
              <line x1={padL} x2={w - padR} y1={y(t)} y2={y(t)} stroke="var(--border)" strokeWidth={1} />
              <text x={padL - 6} y={y(t) + 4} textAnchor="end" fontSize={10} fill="var(--text-3)" {...DIR_LTR}>{fmt.compact(t)}</text>
            </g>
          ))}
          {bars.map((b, i) => {
            const x = padL + i * bw + (bw - barW) / 2;
            const top = y(Math.max(b.from, b.to));
            const hgt = Math.max(2, Math.abs(y(b.from) - y(b.to)));
            const fill = b.total ? 'var(--text-3)' : b.d >= 0 ? seriesColor(0) : seriesColor(3);
            const nxt = bars[i + 1];
            return (
              <g key={i} onMouseMove={(e) => { const el = ref.current; if (el) { const p = localPoint(el, e); setHover({ i, x: p.x, y: p.y }); } }}>
                <rect x={padL + i * bw} y={padT} width={bw} height={ph} fill="transparent" />
                <rect x={x} y={top} width={barW} height={hgt} rx={3} fill={fill} opacity={hover && hover.i !== i ? 0.55 : 1} />
                {nxt && <line x1={x + barW} x2={padL + (i + 1) * bw + (bw - barW) / 2} y1={y(b.to)} y2={y(b.to)} stroke="var(--text-3)" strokeDasharray="3 3" />}
                {bw >= 30 && <text x={x + barW / 2} y={top - 4} textAnchor="middle" fontSize={10} className="chart-value" {...DIR_LTR}>{b.total ? fmt.compact(b.to) : (b.d > 0 ? '+' : '') + fmt.compact(b.d)}</text>}
                <text x={x + barW / 2} y={h - padB + 15} textAnchor="middle" fontSize={11} fill="var(--text-2)" {...DIR_AUTO}>{truncate(b.c, Math.max(4, Math.floor(bw / 6.5)))}</text>
              </g>
            );
          })}
        </svg>
      )}
      {hover && hb && <Tooltip x={hover.x} y={hover.y} width={w} title={hb.c} rows={[{ name: data.series[0]?.name ?? '', value: hb.total ? fmt.compact(hb.to) : (hb.d > 0 ? '+' : '') + fmt.compact(hb.d) }, ...(hb.total ? [] : [{ name: 'Σ', value: fmt.compact(hb.to) }])]} />}
    </div>
  );
}

// ---------------------------------------------------------------- box plot

/** One box per group: box = middle half of the values, line = median, whiskers = the usual range, dots = outliers. */
export function BoxChart({ groups, label, labels }: { groups: BoxGroup[]; label: string; labels: { n: string; max: string; q3: string; median: string; q1: string; min: string; outliers: string } }) {
  const [ref, { w, h }] = useSize<HTMLDivElement>();
  const fmt = useNumberFormats();
  const [hover, setHover] = useState<Hover>(null);
  if (groups.length === 0) return <Empty refEl={ref} />;
  const all = groups.flatMap((g) => [g.lo, g.hi, ...g.outliers]);
  let lo = Math.min(...all);
  let hi = Math.max(...all);
  if (lo === hi) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.05;
  lo -= pad; hi += pad;
  const padL = 48, padB = 34, padT = 14, padR = 10;
  const pw = Math.max(20, w - padL - padR);
  const ph = Math.max(20, h - padT - padB);
  const y = (v: number) => padT + ph - ((v - lo) / (hi - lo)) * ph;
  const bw = pw / groups.length;
  const boxW = Math.max(8, Math.min(70, bw * 0.55));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => lo + (hi - lo) * f);
  const hg = hover ? groups[hover.i] : null;
  return (
    <div ref={ref} className="chart-body" onMouseLeave={() => setHover(null)}>
      {w > 0 && h > 0 && (
        <svg width={w} height={h} style={{ width: w, height: h }} role="img" aria-label={label} className="chart-svg" data-testid="box-chart">
          {ticks.map((t, i) => (
            <g key={i}>
              <line x1={padL} x2={w - padR} y1={y(t)} y2={y(t)} stroke="var(--border)" strokeWidth={1} />
              <text x={padL - 6} y={y(t) + 4} textAnchor="end" fontSize={10} fill="var(--text-3)" {...DIR_LTR}>{fmt.compact(t)}</text>
            </g>
          ))}
          {groups.map((g, i) => {
            const cx = padL + i * bw + bw / 2;
            const color = seriesColor(i);
            return (
              <g key={g.name} onMouseMove={(e) => { const el = ref.current; if (el) { const p = localPoint(el, e); setHover({ i, x: p.x, y: p.y }); } }} opacity={hover && hover.i !== i ? 0.55 : 1}>
                <rect x={padL + i * bw} y={padT} width={bw} height={ph} fill="transparent" />
                <line x1={cx} x2={cx} y1={y(g.hi)} y2={y(g.lo)} stroke="var(--text-3)" strokeWidth={1.5} />
                <line x1={cx - boxW / 4} x2={cx + boxW / 4} y1={y(g.hi)} y2={y(g.hi)} stroke="var(--text-3)" strokeWidth={1.5} />
                <line x1={cx - boxW / 4} x2={cx + boxW / 4} y1={y(g.lo)} y2={y(g.lo)} stroke="var(--text-3)" strokeWidth={1.5} />
                <rect x={cx - boxW / 2} y={y(g.q3)} width={boxW} height={Math.max(2, y(g.q1) - y(g.q3))} rx={3} fill={color} fillOpacity={0.35} stroke={color} strokeWidth={1.5} />
                <line x1={cx - boxW / 2} x2={cx + boxW / 2} y1={y(g.median)} y2={y(g.median)} stroke={color} strokeWidth={3} />
                {g.outliers.slice(0, 40).map((o, k) => <circle key={k} cx={cx} cy={y(o)} r={3} fill="none" stroke={color} strokeWidth={1.5} />)}
                <text x={cx} y={h - padB + 15} textAnchor="middle" fontSize={11} fill="var(--text-2)" {...DIR_AUTO}>{truncate(g.name, Math.max(4, Math.floor(bw / 6.5)))}</text>
              </g>
            );
          })}
        </svg>
      )}
      {hover && hg && (
        <Tooltip
          x={hover.x}
          y={hover.y}
          width={w}
          title={hg.name}
          rows={[
            { name: labels.n, value: String(hg.n) },
            { name: labels.max, value: fmt.full(hg.max) },
            { name: labels.q3, value: fmt.full(hg.q3) },
            { name: labels.median, value: fmt.full(hg.median) },
            { name: labels.q1, value: fmt.full(hg.q1) },
            { name: labels.min, value: fmt.full(hg.min) },
            ...(hg.outliers.length > 0 ? [{ name: labels.outliers, value: String(hg.outliers.length) }] : []),
          ]}
        />
      )}
    </div>
  );
}
