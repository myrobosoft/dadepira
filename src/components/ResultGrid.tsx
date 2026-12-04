import { useEffect, useState } from 'react';
import type { Cell } from '../core/types';
import { useFmt, useT } from '../i18n';
import { Icon } from './Icon';

const PAGE = 100;

export function ResultGrid({ columns, rows, tone }: { columns: string[]; rows: Cell[][]; tone?: (column: string, value: Cell) => string | null }) {
  const t = useT();
  const fmt = useFmt();
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const cur = Math.min(page, pages - 1);

  // A new result set starts from the top.
  useEffect(() => setPage(0), [columns, rows]);

  const slice = rows.slice(cur * PAGE, cur * PAGE + PAGE);
  return (
    <>
      <div className="sheet-scroll">
        <table className="sheet">
          <thead>
            <tr>
              <th className="rownum">#</th>
              {columns.map((c, i) => (
                <th key={i}>
                  <span dir="auto">{c}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {slice.map((r, ri) => (
              <tr key={ri}>
                <td className="rownum">{cur * PAGE + ri + 1}</td>
                {columns.map((_, ci) => {
                  const v = r[ci];
                  return (
                    <td key={ci}>
                      <span className={`cell${typeof v === 'number' ? ' num' : ''}${v === null ? ' null' : ''}${tone && tone(columns[ci], v) ? ` cf-${tone(columns[ci], v)}` : ''}`} title={v === null ? undefined : String(v)}>
                        {v === null ? '' : String(v)}
                      </span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <div className="results-empty" style={{ padding: 36 }}>{t('q.noRows')}</div>}
      </div>
      {pages > 1 && (
        <div className="sheet-foot">
          <span className="spacer" />
          <button className="btn sm icon-only" disabled={cur === 0} onClick={() => setPage(cur - 1)} aria-label={t('common.prev')}>
            <Icon name="chevronLeft" size={15} className="flip" />
          </button>
          <span>{t('common.pageOf', { page: fmt(cur + 1), pages: fmt(pages) })}</span>
          <button className="btn sm icon-only" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)} aria-label={t('common.next')}>
            <Icon name="chevronRight" size={15} className="flip" />
          </button>
        </div>
      )}
    </>
  );
}
