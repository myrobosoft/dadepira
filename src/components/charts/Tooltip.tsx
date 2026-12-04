import type { ReactNode } from 'react';

export interface TipRow {
  color?: string;
  name: string;
  value: string;
}

/** Floating tooltip placed inside the chart container; flips to the left of the pointer in the right half. */
export function Tooltip({ x, y, width, title, rows, extra }: { x: number; y: number; width: number; title?: string; rows: TipRow[]; extra?: ReactNode }) {
  const flip = x > width / 2;
  return (
    <div className="chart-tip" style={{ left: x, top: Math.max(4, y), transform: `translate(${flip ? 'calc(-100% - 14px)' : '14px'}, -50%)` }} role="tooltip">
      {title !== undefined && title !== '' && <div className="chart-tip-title" dir="auto">{title}</div>}
      {rows.map((r, i) => (
        <div key={i} className="chart-tip-row">
          {r.color && <span className="chart-tip-dot" style={{ background: r.color }} />}
          <span className="chart-tip-name" dir="auto">{r.name}</span>
          <span className="chart-tip-val">{r.value}</span>
        </div>
      ))}
      {extra}
    </div>
  );
}
