import { useState } from 'react';
import { dayTicks, dayToIso } from '../../core/gantt';
import type { GanttData } from '../../core/gantt';
import { localPoint, truncate, useNumberFormats, useSize } from './chartUtils';
import { Tooltip } from './Tooltip';

const DIR_AUTO = { dir: 'auto' } as Record<string, string>;
const DIR_LTR = { dir: 'ltr' } as Record<string, string>;

/** Task bars on a date axis: the light bar is the whole task, the dark part is its progress, the line is "today". */
export function GanttChart({ data, label, todayLabel, tone }: { data: GanttData; label: string; todayLabel: string; tone?: (pct: number) => string | null }) {
  const [ref, { w, h }] = useSize<HTMLDivElement>();
  const fmt = useNumberFormats();
  const [hover, setHover] = useState<{ i: number; x: number; y: number } | null>(null);
  const n = data.items.length;
  const labelW = Math.min(200, Math.max(90, w * 0.25));
  const top = 24, pad = 8;
  const rowH = Math.max(16, Math.min(34, (h - top - pad) / Math.max(1, n)));
  const plotW = Math.max(10, w - labelW - pad * 2);
  const sx = (d: number) => labelW + ((d - data.min) / (data.max - data.min)) * plotW;
  const ticks = dayTicks(data.min, data.max, Math.max(2, Math.floor(plotW / 90)));
  const chartH = top + pad + 14 + n * rowH;
  const it = hover ? data.items[hover.i] : null;
  const onMove = (i: number) => (e: { clientX: number; clientY: number }) => { const el = ref.current; if (!el) return; const p = localPoint(el, e); setHover({ i, x: p.x, y: p.y }); };
  return (
    <div ref={ref} className="chart-body" style={{ overflow: 'auto' }}>
      {w > 0 && h > 0 && (
        <svg width={w} height={Math.max(chartH, h)} style={{ width: w, height: Math.max(chartH, h) }} role="img" aria-label={label} className="chart-svg" {...DIR_LTR}>
          {ticks.map((d) => (
            <g key={d}>
              <line x1={sx(d)} x2={sx(d)} y1={top} y2={top + n * rowH} stroke="var(--border)" strokeWidth={1} />
              <text x={sx(d)} y={14} textAnchor="middle" className="chart-tick" fontSize={10}>{dayToIso(d).slice(5)}</text>
            </g>
          ))}
          {data.items.map((g, i) => {
            const y = top + i * rowH;
            const x1 = sx(g.start), x2 = Math.max(x1 + 3, sx(g.end));
            const bh = Math.min(16, rowH * 0.6);
            const by = y + (rowH - bh) / 2;
            return (
              <g key={i} onMouseMove={onMove(i)} onMouseLeave={() => setHover(null)}>
                <rect x={0} y={y} width={w} height={rowH} fill="transparent" />
                <text x={pad} y={y + rowH / 2 + 4} className="chart-tick" fontSize={11} {...DIR_AUTO}>{truncate(g.label, Math.max(8, Math.floor(labelW / 7)))}</text>
                <rect x={x1} y={by} width={x2 - x1} height={bh} rx={4} fill="var(--series-1)" opacity={0.28} />
                {g.pct !== null && g.pct > 0 && <rect x={x1} y={by} width={((x2 - x1) * g.pct) / 100} height={bh} rx={4} fill={tone && tone(g.pct) ? `var(--cf-${tone(g.pct)})` : g.pct >= 100 ? 'var(--good, var(--series-3))' : 'var(--series-1)'} />}
              </g>
            );
          })}
          {data.today !== null && (
            <g>
              <line x1={sx(data.today)} x2={sx(data.today)} y1={top} y2={top + n * rowH + 4} stroke="var(--bad, #d64545)" strokeWidth={1.5} strokeDasharray="4 3" />
              <text x={sx(data.today)} y={top + n * rowH + 14} textAnchor="middle" fontSize={10} fill="var(--bad, #d64545)">{todayLabel}</text>
            </g>
          )}
        </svg>
      )}
      {it && hover && (
        <Tooltip x={hover.x} y={hover.y} width={w} title={it.label} rows={[{ name: `${dayToIso(it.start)} → ${dayToIso(it.end)}`, value: it.pct === null ? '' : `${fmt.full(Math.round(it.pct))}%` }]} />
      )}
    </div>
  );
}
