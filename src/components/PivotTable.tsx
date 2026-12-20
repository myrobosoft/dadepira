import type { PivotData } from '../core/pivot';
import { useT } from '../i18n';
import { useNumberFormats } from './charts/chartUtils';

/** Cross-tab with totals. Cells carry a faint bar-colour wash proportional to their size; the numbers stay in text colour. */
export function PivotTable({ data, rowLabel, colLabel, percent }: { data: PivotData; rowLabel: string; colLabel: string; percent?: boolean }) {
  const t = useT();
  const fmt = useNumberFormats();
  let max = 0;
  for (const r of data.cells) for (const v of r) if (v !== null && Math.abs(v) > max) max = Math.abs(v);
  const show = (v: number | null) => (v === null ? '' : percent ? `${fmt.full(Math.round(v * 10) / 10)}%` : fmt.full(Math.abs(v) >= 1000 ? Math.round(v) : v));
  const hasCols = data.cols.length > 1 || colLabel !== '';

  return (
    <div className="pivot-wrap">
      <table className="pivot">
        <thead>
          <tr>
            <th className="pivot-corner" dir="auto">{rowLabel}{hasCols && colLabel ? ` ╲ ${colLabel}` : ''}</th>
            {hasCols && data.cols.map((c) => <th key={c} dir="auto">{c}</th>)}
            <th className="pivot-total">{t('pivot.total')}</th>
          </tr>
        </thead>
        <tbody>
          {data.rows.map((r, ri) => (
            <tr key={r}>
              <th scope="row" dir="auto">{r}</th>
              {hasCols && data.cells[ri].map((v, ci) => (
                <td key={ci} dir="ltr" style={v !== null && max > 0 ? { background: `color-mix(in srgb, var(--series-1) ${Math.round((Math.abs(v) / max) * 28)}%, transparent)` } : undefined}>{show(v)}</td>
              ))}
              <td className="pivot-total" dir="ltr">{show(data.rowTotals[ri])}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">{t('pivot.total')}</th>
            {hasCols && data.colTotals.map((v, i) => <td key={i} dir="ltr">{show(v)}</td>)}
            <td className="pivot-total" dir="ltr">{show(data.grandTotal)}</td>
          </tr>
        </tfoot>
      </table>
      {data.colsTruncated && <div className="hint">{t('pivot.truncated')}</div>}
    </div>
  );
}
