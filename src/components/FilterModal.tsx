import { useMemo, useState } from 'react';
import { labelOf } from '../core/chartData';
import type { DashFilter } from '../core/types';
import { uid } from '../core/ids';
import { useT } from '../i18n';
import { useStore } from '../store/store';
import { useQueryResults } from '../views/useQueryResults';
import { Modal } from './ui';

/** Lets the user pick a column (from the dashboard's data) and the values to keep. */
export function FilterModal({ queryIds, initial, onSave, onClose }: { queryIds: (string | null)[]; initial: DashFilter | null; onSave: (f: DashFilter) => void; onClose: () => void }) {
  const t = useT();
  const queries = useStore((s) => s.queries);
  const ids = useMemo(() => [...new Set(queryIds.filter((x): x is string => !!x))], [queryIds]);
  const results = useQueryResults(ids);
  const columns = useMemo(() => {
    const out: string[] = [];
    for (const id of ids) {
      const st = results.get(id);
      if (st?.status === 'ok') for (const c of st.result.columns) if (!out.includes(c)) out.push(c);
    }
    return out;
  }, [ids, results]);
  const [column, setColumn] = useState(initial?.column ?? '');
  const [picked, setPicked] = useState<Set<string>>(new Set(initial?.values ?? []));
  const [search, setSearch] = useState('');
  const col = column || columns[0] || '';

  const values = useMemo(() => {
    const set = new Set<string>();
    for (const id of ids) {
      const st = results.get(id);
      if (st?.status !== 'ok') continue;
      const i = st.result.columns.indexOf(col);
      if (i < 0) continue;
      for (const r of st.result.rows) {
        set.add(labelOf(r[i]));
        if (set.size > 2000) break;
      }
    }
    return [...set].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [ids, results, col]);
  const shown = values.filter((v) => v.toLowerCase().includes(search.trim().toLowerCase()));
  void queries;

  const toggle = (v: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(v)) n.delete(v);
      else n.add(v);
      return n;
    });

  return (
    <Modal
      title={initial ? t('filter.edit') : t('filter.add')}
      onClose={onClose}
      narrow
      footer={
        <>
          <button className="btn" onClick={onClose}>{t('common.cancel')}</button>
          <button className="btn primary" disabled={!col || picked.size === 0} onClick={() => onSave({ id: initial?.id ?? uid('flt'), column: col, values: [...picked] })}>
            {t('common.save')}
          </button>
        </>
      }
    >
      {columns.length === 0 ? (
        <p className="hint">{t('filter.noColumns')}</p>
      ) : (
        <div className="col" style={{ gap: 12 }}>
          <div className="field">
            <label className="label" htmlFor="f-col">{t('filter.column')}</label>
            <select id="f-col" className="select" dir="auto" value={col} onChange={(e) => { setColumn(e.target.value); setPicked(new Set()); }}>
              {columns.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div className="field">
            <span className="label">{t('filter.values')} ({picked.size})</span>
            <input className="input" dir="auto" placeholder={t('filter.search')} value={search} onChange={(e) => setSearch(e.target.value)} aria-label={t('filter.search')} />
            <div className="filter-values">
              {shown.slice(0, 300).map((v) => (
                <label key={v} className="check" dir="auto">
                  <input type="checkbox" checked={picked.has(v)} onChange={() => toggle(v)} />
                  <span>{v}</span>
                </label>
              ))}
              {shown.length === 0 && <span className="hint">{t('q.noRows')}</span>}
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
