import { useId, useMemo, useState } from 'react';
import type { MouseEvent as RMouseEvent } from 'react';
import type { CategoryData, ScatterPoint } from '../../core/chartData';
import { niceScale } from '../../core/chartData';
import { OTHER_COLOR, arcPath, localPoint, barPath, runs, seriesColor, textWidth, truncate, useNumberFormats, useSize } from './chartUtils';
import { seriesTrend, trendCurve } from '../../core/trend';
import type { TrendCurve, TrendSpec } from '../../core/trend';
import { Tooltip } from './Tooltip';
import type { TipRow } from './Tooltip';

/** `combo`: the first series as columns, every other series as lines, on one shared value axis. */
export type CartesianKind = 'column' | 'bar' | 'line' | 'area' | 'combo';

// React's SVG typings have no `dir`, but browsers honour it on <text>; spread to stay type-safe.
const DIR_AUTO = { dir: 'auto' } as Record<string, string>;
const DIR_LTR = { dir: 'ltr' } as Record<string, string>;
const GAP = 2; // surface gap between touching marks
const MAX_BAR = 24; // bars are never thicker than this

// ----------------------------------------------------------------- legend

export function Legend({ names, hidden, onToggle }: { names: string[]; hidden: Set<string>; onToggle: (n: string) => void }) {
  if (names.length < 2) return null;
  return (
    <div className="chart-legend" role="group">
      {names.map((n, i) => (
        <button key={n} className={`chart-legend-item${hidden.has(n) ? ' off' : ''}`} onClick={() => onToggle(n)} aria-pressed={!hidden.has(n)}>
          <span className="chart-legend-dot" style={{ background: seriesColor(i) }} />
          <span dir="auto">{n}</span>
        </button>
      ))}
    </div>
  );
}


/** Dashed trend curves plus their equation / R² text, clipped to the plot. */
function TrendLayer({ curves, x, y, w, h, X, Y }: { curves: { c: TrendCurve; color: string }[]; x: number; y: number; w: number; h: number; X: (v: number) => number; Y: (v: number) => number }) {
  const clipId = `tc${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  if (curves.length === 0) return null;
  const texts = curves.filter(({ c }) => c.label);
  return (
    <g className="chart-trend" data-testid="chart-trend-layer">
      <clipPath id={clipId}><rect x={x} y={y} width={w} height={h} /></clipPath>
      <g clipPath={`url(#${clipId})`}>
        {curves.map(({ c, color }, i) => (
          <polyline key={i} points={c.pts.map((p) => `${X(p.x)},${Y(p.y)}`).join(' ')} fill="none" stroke={color} strokeWidth={2} strokeDasharray="6 4" strokeLinecap="round" strokeLinejoin="round" opacity={0.95} />
        ))}
      </g>
      {texts.map(({ c, color }, i) => (
        <text key={i} className="chart-trend-label" data-testid="chart-trend-label" x={x + 8} y={y + 14 + i * 14} fill={color} fontSize={11} {...DIR_LTR}>{c.label}</text>
      ))}
    </g>
  );
}

// -------------------------------------------------------------- cartesian

interface CartesianProps {
  kind: CartesianKind;
  data: CategoryData;
  stacked: boolean;
  hidden: Set<string>;
  selected: Set<string>;
  onSelect?: (category: string) => void;
  label: string;
  /** Colour rule for a bar's value (single series only): returns good|warn|bad|info or null. */
  tone?: (v: number) => string | null;
  /** trendline over each visible series (not for horizontal bars or stacked columns) */
  trend?: TrendSpec;
}

export function CartesianChart({ kind, data, stacked, hidden, selected, onSelect, label, tone, trend }: CartesianProps) {
  const [ref, { w, h }] = useSize<HTMLDivElement>();
  const fmt = useNumberFormats();
  const [hover, setHover] = useState<{ i: number; x: number; y: number } | null>(null);

  const horizontal = kind === 'bar';
  const n = data.categories.length;
  // Series keep their colour by position in the full list, so hiding one never repaints the others.
  const visible = data.series.map((s, i) => ({ s, i })).filter(({ s }) => !hidden.has(s.name));
  const canStack = stacked && (kind === 'column' || kind === 'bar') && visible.every(({ s }) => s.values.every((v) => v === null || v >= 0));

  const model = useMemo(() => {
    let lo = Infinity;
    let hi = -Infinity;
    if (canStack) {
      for (let c = 0; c < n; c++) {
        let sum = 0;
        for (const { s } of visible) sum += s.values[c] ?? 0;
        hi = Math.max(hi, sum);
        lo = Math.min(lo, 0);
      }
    } else {
      for (const { s } of visible) for (const v of s.values) if (v !== null) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    }
    if (!Number.isFinite(lo)) { lo = 0; hi = 1; }
    const barLike = kind === 'column' || kind === 'bar' || kind === 'combo';
    return niceScale(lo, hi, 5, barLike || lo >= 0 ? true : false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, hidden, canStack, kind]);

  if (n === 0 || visible.length === 0) return <div ref={ref} className="chart-body"><div className="chart-empty">—</div></div>;

  // ---- geometry
  const maxCat = Math.max(...data.categories.map((c) => c.length));
  const yTickW = Math.max(...model.ticks.map((t) => fmt.compact(t).length)) * 6.4 + 12;
  // columns/lines: when each category has room, show up to ~28 characters (e.g. “۱۴۰۵/۰۱ فروردین”) instead of cutting at 12
  const roomChars = Math.floor(((w - yTickW - 16) / Math.max(1, n) - 8) / 6.4);
  const catLabelMax = horizontal ? Math.min(22, maxCat) : Math.max(12, Math.min(maxCat, 28, roomChars));
  const showValueLabels = !canStack && visible.length === 1 && n <= 14 && (kind === 'column' || kind === 'bar');
  const m = horizontal
    ? { t: 6, r: showValueLabels ? 46 : 16, b: 26, l: Math.min(150, textWidth('x'.repeat(catLabelMax)) + 14) }
    : { t: showValueLabels ? 20 : 10, r: 16, b: 28, l: yTickW };
  const pw = Math.max(10, w - m.l - m.r);
  const ph = Math.max(10, h - m.t - m.b);

  const vScale = (v: number) => (horizontal ? m.l + ((v - model.min) / (model.max - model.min)) * pw : m.t + ph - ((v - model.min) / (model.max - model.min)) * ph);
  const base = vScale(Math.max(model.min, Math.min(0, model.max)));
  const band = (horizontal ? ph : pw) / n;
  const cStart = (i: number) => (horizontal ? m.t : m.l) + i * band;
  const cMid = (i: number) => cStart(i) + band / 2;

  // how many category labels fit
  const labelW = horizontal ? 0 : textWidth('x'.repeat(Math.min(catLabelMax, maxCat))) + 10;
  const every = horizontal ? Math.max(1, Math.ceil(16 / band)) : Math.max(1, Math.ceil(labelW / band));

  const barVis = kind === 'combo' ? visible.slice(0, 1) : visible;
  const lineVis = kind === 'combo' ? visible.slice(1) : visible;
  const k = barVis.length;
  const groupW = canStack ? Math.min(MAX_BAR, band * 0.7) : Math.min(band * 0.72, k * MAX_BAR + (k - 1) * GAP);
  const barW = canStack ? groupW : Math.max(1, Math.min(MAX_BAR, (groupW - (k - 1) * GAP) / k));

  const tipRows = (i: number): TipRow[] =>
    visible.map(({ s, i: si }) => ({ color: seriesColor(si), name: s.name, value: s.values[i] === null ? '—' : fmt.full(s.values[i] as number) }));

  const onMove = (e: RMouseEvent<SVGRectElement>, idx?: number) => {
    const { x, y } = localPoint(ref.current!, e);
    let i = idx;
    if (i === undefined) {
      const rel = horizontal ? y - m.t : x - m.l;
      i = Math.max(0, Math.min(n - 1, Math.floor(rel / band)));
    }
    setHover({ i, x, y });
  };

  const hasSel = selected.size > 0;
  const dim = (cat: string) => (hasSel && !selected.has(cat) ? 0.35 : 1);

  return (
    <div ref={ref} className="chart-body" onMouseLeave={() => setHover(null)}>
      {w > 0 && h > 0 && (
        <svg width={w} height={h} role="img" aria-label={label} className="chart-svg">
          {/* value gridlines + ticks */}
          {model.ticks.map((t) => {
            const p = vScale(t);
            return horizontal ? (
              <g key={t}>
                <line className="chart-grid" x1={p} x2={p} y1={m.t} y2={m.t + ph} />
                <text x={p} y={m.t + ph + 16} textAnchor="middle">{fmt.compact(t)}</text>
              </g>
            ) : (
              <g key={t}>
                <line className={t === 0 ? 'chart-axis' : 'chart-grid'} x1={m.l} x2={m.l + pw} y1={p} y2={p} />
                <text x={m.l - 8} y={p + 3.5} textAnchor="end">{fmt.compact(t)}</text>
              </g>
            );
          })}
          {horizontal && <line className="chart-axis" x1={base} x2={base} y1={m.t} y2={m.t + ph} />}

          {/* category labels */}
          {data.categories.map((c, i) =>
            i % every !== 0 ? null : horizontal ? (
              <text key={i} x={m.l - 8} y={cMid(i) + 3.5} textAnchor="end" {...DIR_AUTO}>{truncate(c, catLabelMax)}</text>
            ) : (
              <text key={i} x={cMid(i)} y={m.t + ph + 17} textAnchor="middle" {...DIR_AUTO}>{truncate(c, catLabelMax)}</text>
            ),
          )}

          {/* hover band */}
          {hover && (
            <rect
              className="chart-hover-band"
              x={horizontal ? m.l : cStart(hover.i)}
              y={horizontal ? cStart(hover.i) : m.t}
              width={horizontal ? pw : band}
              height={horizontal ? band : ph}
            />
          )}

          {/* marks */}
          {(kind === 'column' || kind === 'bar' || kind === 'combo') &&
            data.categories.map((c, ci) => {
              const els: import("react").ReactNode[] = [];
              let acc = 0;
              barVis.forEach(({ s, i: si }, vi) => {
                const v = s.values[ci];
                if (v === null) return;
                let a0: number;
                let a1: number;
                let pos: number;
                if (canStack) {
                  a0 = vScale(acc);
                  acc += v;
                  a1 = vScale(acc);
                  pos = cMid(ci) - barW / 2;
                  // surface gap between stacked segments
                  const dir = horizontal ? 1 : -1;
                  if (vi > 0) a0 += dir * (GAP / 2);
                  if (vi < visible.length - 1) a1 -= dir * (GAP / 2);
                } else {
                  a0 = base;
                  a1 = vScale(v);
                  pos = cMid(ci) - groupW / 2 + vi * (barW + GAP);
                }
                const last = !canStack || vi === barVis.length - 1 || visible.slice(vi + 1).every(({ s: s2 }) => (s2.values[ci] ?? 0) === 0);
                const d = canStack && !last ? barPath(!horizontal, a0, a1, pos, barW, 0) : barPath(!horizontal, a0, a1, pos, barW, 4);
                els.push(<path key={`${ci}-${si}`} d={d} fill={tone && visible.length === 1 && tone(v) ? `var(--cf-${tone(v)})` : seriesColor(si)} opacity={dim(c)} />);
              });
              return <g key={ci}>{els}</g>;
            })}

          {/* value labels at the bar tips (single series only, never inside a mark) */}
          {showValueLabels &&
            data.categories.map((c, ci) => {
              const v = visible[0].s.values[ci];
              if (v === null) return null;
              const tip = vScale(v);
              const txt = fmt.compact(v);
              return horizontal ? (
                <text key={ci} className="chart-value" x={tip + 6} y={cMid(ci) + 3.5} {...DIR_LTR}>{txt}</text>
              ) : (
                <text key={ci} className="chart-value" x={cMid(ci)} y={(v >= 0 ? tip - 6 : tip + 14)} textAnchor="middle" {...DIR_LTR} opacity={dim(c)}>{txt}</text>
              );
            })}

          {(kind === 'line' || kind === 'area' || kind === 'combo') &&
            lineVis.map(({ s, i: si }) => {
              const pts = (i: number) => `${cMid(i)},${vScale(s.values[i] as number)}`;
              return (
                <g key={si}>
                  {kind === 'area' &&
                    runs(s.values).map((r, ri) => (
                      <polygon key={ri} points={`${cMid(r[0])},${base} ${r.map(pts).join(' ')} ${cMid(r[r.length - 1])},${base}`} fill={seriesColor(si)} fillOpacity={0.1} />
                    ))}
                  {runs(s.values).map((r, ri) =>
                    r.length === 1 ? null : (
                      <polyline key={ri} points={r.map(pts).join(' ')} fill="none" pathLength={1} stroke={seriesColor(si)} strokeWidth={s.dashed ? 1.5 : 2} strokeDasharray={s.dashed ? '6 4' : undefined} strokeLinejoin="round" strokeLinecap="round" />
                    ),
                  )}
                  {/* end dot + isolated points + selected categories */}
                  {s.values.map((v, i) => {
                    if (v === null) return null;
                    const isolated = (s.values[i - 1] ?? null) === null && (s.values[i + 1] ?? null) === null;
                    const isEnd = runs(s.values).some((r) => r[r.length - 1] === i);
                    const isSel = selected.has(data.categories[i]);
                    if (!isolated && !(isEnd && n <= 40) && !isSel && hover?.i !== i) return null;
                    return <circle key={i} cx={cMid(i)} cy={vScale(v)} r={4} fill={seriesColor(si)} stroke="var(--surface)" strokeWidth={2} />;
                  })}
                </g>
              );
            })}

          {trend && !horizontal && !canStack && (
            <TrendLayer
              curves={visible.map(({ s, i: si }) => ({ c: seriesTrend(s.values, trend), color: seriesColor(si) })).filter((t): t is { c: TrendCurve; color: string } => t.c !== null)}
              x={m.l} y={m.t} w={pw} h={ph}
              X={(v) => cMid(v - 1)} Y={vScale}
            />
          )}

          {/* crosshair for lines */}
          {hover && (kind === 'line' || kind === 'area' || kind === 'combo') && <line className="chart-cross" x1={cMid(hover.i)} x2={cMid(hover.i)} y1={m.t} y2={m.t + ph} />}

          {/* hit layer: one rect per category (bigger than the mark) */}
          {data.categories.map((c, i) => (
            <rect
              key={i}
              className="chart-hit"
              x={horizontal ? m.l : cStart(i)}
              y={horizontal ? cStart(i) : m.t}
              width={horizontal ? pw : band}
              height={horizontal ? band : ph}
              fill="transparent"
              style={{ cursor: onSelect ? 'pointer' : 'default' }}
              onMouseMove={(e: RMouseEvent<SVGRectElement>) => onMove(e, i)}
              onClick={() => onSelect?.(c === '(empty)' ? '' : c)}
            />
          ))}
        </svg>
      )}
      {hover && w > 0 && <Tooltip x={hover.x} y={hover.y} width={w} title={data.categories[hover.i]} rows={tipRows(hover.i)} />}
    </div>
  );
}

// -------------------------------------------------------------------- pie

export function PieChart({
  data,
  otherLabel,
  selected,
  onSelect,
  label,
}: {
  data: CategoryData;
  otherLabel: string;
  selected: Set<string>;
  onSelect?: (category: string) => void;
  label: string;
}) {
  const [ref, { w, h }] = useSize<HTMLDivElement>();
  const fmt = useNumberFormats();
  const [hover, setHover] = useState<number | null>(null);

  const vals = data.series[0]?.values ?? [];
  const items = data.categories
    .map((c, i) => ({ c, v: Math.max(0, vals[i] ?? 0), i }))
    .filter((x) => x.v > 0);
  const total = items.reduce((a, b) => a + b.v, 0);
  const colorOf = (it: { c: string; i: number }) => (it.c === otherLabel ? OTHER_COLOR : seriesColor(it.i));

  if (total <= 0) return <div ref={ref} className="chart-body"><div className="chart-empty">—</div></div>;

  const legendW = Math.min(190, Math.max(120, w * 0.4));
  const size = Math.max(40, Math.min(w - legendW - 8, h));
  const R = size / 2 - 4;
  const r = R * 0.62;
  const cx = size / 2;
  const cy = h / 2;
  let a = 0;
  const arcs = items.map((it) => {
    const a0 = a;
    a += (it.v / total) * Math.PI * 2;
    return { ...it, a0, a1: a };
  });
  const hasSel = selected.size > 0;
  const active = hover !== null ? items.find((x) => x.i === hover) : undefined;
  const dim = (c: string, i: number) => (hover !== null ? (hover === i ? 1 : 0.35) : hasSel && !selected.has(c) ? 0.35 : 1);

  return (
    <div ref={ref} className="chart-body chart-pie" onMouseLeave={() => setHover(null)}>
      {w > 0 && h > 0 && (
        <>
          <svg width={size} height={h} style={{ width: size, height: h }} role="img" aria-label={label} className="chart-svg">
            {arcs.map((s) => (
              <path
                key={s.i}
                d={arcPath(cx, cy, R, r, s.a0, s.a1)}
                fill={colorOf(s)}
                stroke="var(--surface)"
                strokeWidth={GAP}
                opacity={dim(s.c, s.i)}
                style={{ cursor: onSelect ? 'pointer' : 'default' }}
                onMouseEnter={() => setHover(s.i)}
                onClick={() => onSelect?.(s.c === '(empty)' ? '' : s.c)}
              />
            ))}
            <text className="chart-center-val" x={cx} y={cy + (active ? -2 : 6)} textAnchor="middle" {...DIR_LTR}>
              {fmt.compact(active ? active.v : total)}
            </text>
            {active && (
              <text className="chart-center-sub" x={cx} y={cy + 16} textAnchor="middle" {...DIR_AUTO}>
                {truncate(active.c, 14)} · {Math.round((active.v / total) * 100)}%
              </text>
            )}
          </svg>
          <ul className="chart-pie-legend" style={{ width: legendW }}>
            {arcs.map((s) => (
              <li
                key={s.i}
                className={hover === s.i ? 'hot' : ''}
                onMouseEnter={() => setHover(s.i)}
                onClick={() => onSelect?.(s.c === '(empty)' ? '' : s.c)}
                style={{ cursor: onSelect ? 'pointer' : 'default', opacity: dim(s.c, s.i) }}
              >
                <span className="chart-legend-dot" style={{ background: colorOf(s) }} />
                <span className="truncate grow" dir="auto">{s.c}</span>
                <span className="chart-pie-val" dir="ltr">{Math.round((s.v / total) * 100)}%</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- scatter

export function ScatterChart({ points, xName, yName, label, trend }: { points: ScatterPoint[]; xName: string; yName: string; label: string; trend?: TrendSpec }) {
  const [ref, { w, h }] = useSize<HTMLDivElement>();
  const fmt = useNumberFormats();
  const [hover, setHover] = useState<{ i: number; x: number; y: number } | null>(null);

  const sx = useMemo(() => niceScale(Math.min(...points.map((p) => p.x)), Math.max(...points.map((p) => p.x)), 6, false), [points]);
  const sy = useMemo(() => niceScale(Math.min(...points.map((p) => p.y)), Math.max(...points.map((p) => p.y)), 5, false), [points]);
  if (points.length === 0) return <div ref={ref} className="chart-body"><div className="chart-empty">—</div></div>;

  const yTickW = Math.max(...sy.ticks.map((t) => fmt.compact(t).length)) * 6.4 + 12;
  const m = { t: 18, r: 18, b: 38, l: yTickW + 4 };
  const pw = Math.max(10, w - m.l - m.r);
  const ph = Math.max(10, h - m.t - m.b);
  const X = (v: number) => m.l + ((v - sx.min) / (sx.max - sx.min)) * pw;
  const Y = (v: number) => m.t + ph - ((v - sy.min) / (sy.max - sy.min)) * ph;

  const onMove = (e: RMouseEvent<SVGRectElement>) => {
    const { x, y } = localPoint(ref.current!, e);
    let best = -1;
    let bd = 18 * 18; // generous hit radius, bigger than the dot
    points.forEach((p, i) => {
      const d = (X(p.x) - x) ** 2 + (Y(p.y) - y) ** 2;
      if (d < bd) { bd = d; best = i; }
    });
    setHover(best >= 0 ? { i: best, x, y } : null);
  };

  const hp = hover ? points[hover.i] : null;
  return (
    <div ref={ref} className="chart-body" onMouseLeave={() => setHover(null)}>
      {w > 0 && h > 0 && (
        <svg width={w} height={h} role="img" aria-label={label} className="chart-svg">
          {sy.ticks.map((t) => (
            <g key={`y${t}`}>
              <line className="chart-grid" x1={m.l} x2={m.l + pw} y1={Y(t)} y2={Y(t)} />
              <text x={m.l - 8} y={Y(t) + 3.5} textAnchor="end">{fmt.compact(t)}</text>
            </g>
          ))}
          {sx.ticks.map((t) => (
            <g key={`x${t}`}>
              <line className="chart-grid" x1={X(t)} x2={X(t)} y1={m.t} y2={m.t + ph} />
              <text x={X(t)} y={m.t + ph + 16} textAnchor="middle">{fmt.compact(t)}</text>
            </g>
          ))}
          <text className="chart-axis-title" x={m.l + pw / 2} y={h - 4} textAnchor="middle" {...DIR_AUTO}>{xName}</text>
          <text className="chart-axis-title" x={m.l} y={10} textAnchor="start" {...DIR_AUTO}>{yName}</text>
          {points.map((p, i) => (
            <circle key={i} cx={X(p.x)} cy={Y(p.y)} r={hover?.i === i ? 6 : 4.5} fill="var(--series-1)" fillOpacity={0.85} stroke="var(--surface)" strokeWidth={2} />
          ))}
          {trend && (() => {
            let c: TrendCurve | null = null;
            if (trend.kind === 'ma') {
              const sorted = [...points].sort((a, b) => a.x - b.x);
              const ma = seriesTrend(sorted.map((p) => p.y), trend);
              c = ma ? { label: '', pts: ma.pts.map((p) => ({ x: sorted[p.x - 1].x, y: p.y })) } : null;
            } else {
              c = trendCurve(points.map((p) => p.x), points.map((p) => p.y), trend, sx.min, sx.max, Math.max(1, 60 / (sx.max - sx.min)));
            }
            return c ? <TrendLayer curves={[{ c, color: 'var(--series-2, #ED7D31)' }]} x={m.l} y={m.t} w={pw} h={ph} X={X} Y={Y} /> : null;
          })()}
          <rect x={m.l} y={m.t} width={pw} height={ph} fill="transparent" onMouseMove={onMove} />
        </svg>
      )}
      {hover && hp && (
        <Tooltip
          x={hover.x}
          y={hover.y}
          width={w}
          title={hp.label}
          rows={[
            { name: xName, value: fmt.full(hp.x) },
            { name: yName, value: fmt.full(hp.y) },
          ]}
        />
      )}
    </div>
  );
}

// -------------------------------------------------------------------- kpi

export interface KpiTrendView { dir: 'up' | 'down' | 'flat' | null; pct: number | null; delta: number | null; good: boolean | null; lastLabel: string; prevLabel: string; points: number[]; text: string }

function Spark({ pts }: { pts: number[] }) {
  if (pts.length < 2) return null;
  const mn = Math.min(...pts), mx = Math.max(...pts), W = 100, H = 28;
  const y = (v: number) => (mx === mn ? H / 2 : H - 2 - ((v - mn) / (mx - mn)) * (H - 4));
  const d = pts.map((v, i) => `${i ? 'L' : 'M'}${((i / (pts.length - 1)) * W).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  return (
    <svg className="kpi-spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true" data-testid="kpi-spark">
      <path d={d} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      <circle cx={W} cy={y(pts[pts.length - 1])} r="2.2" fill="currentColor" />
    </svg>
  );
}

export function KpiCard({ value, caption, tone, trend }: { value: number | null; caption: string; tone?: string | null; trend?: KpiTrendView | null }) {
  const [ref, { w, h }] = useSize<HTMLDivElement>();
  const fmt = useNumberFormats();
  const text = value === null ? '—' : Math.abs(value) >= 1e6 ? fmt.compact(value) : fmt.full(Math.abs(value) >= 1000 ? Math.round(value) : value);
  const fs = Math.max(22, Math.min(64, h * 0.5, w / (Math.max(3, text.length) * 0.62)));
  return (
    <div ref={ref} className="chart-body chart-kpi">
      <div className={`kpi-value${tone ? ` cf-text-${tone}` : ''}`} style={{ fontSize: fs }} dir="ltr">{text}</div>
      <div className="kpi-caption" dir="auto">{caption}</div>
      {trend && trend.dir && (
        <div className={`kpi-delta ${trend.good === null ? 'flat' : trend.good ? 'good' : 'bad'}`} data-testid="kpi-delta" data-dir={trend.dir} title={trend.text} dir="auto">
          <span aria-hidden="true">{trend.dir === 'up' ? '▲' : trend.dir === 'down' ? '▼' : '■'}</span>
          <b dir="ltr">{trend.pct === null ? (trend.delta ?? 0) > 0 ? '+' + fmt.compact(trend.delta ?? 0) : fmt.compact(trend.delta ?? 0) : `${trend.pct > 0 ? '+' : ''}${trend.pct.toFixed(Math.abs(trend.pct) < 10 ? 1 : 0)}%`}</b>
          <span className="kpi-vs">{trend.text}</span>
        </div>
      )}
      {trend && trend.points.length > 1 && <Spark pts={trend.points} />}
    </div>
  );
}
