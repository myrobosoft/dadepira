import { foldLetters } from '../core/persianLetters';
import { useMemo, useState } from 'react';
import { labelOf } from '../core/chartData';
import type { DashFilter, DateRange } from '../core/types';
import { RANGE_PRESETS } from '../core/dateRange';
import { dateToSerial } from '../core/sqlExtra';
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
  const lang = useStore((s) => s.lang);
  const [mode, setMode] = useState<'values' | 'date'>(initial?.range ? 'date' : 'values');
  const [range, setRange] = useState<DateRange>(initial?.range ?? { preset: 'last30', cal: lang === 'fa' ? 'j' : 'g' });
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
  const dateLike = useMemo(() => values.filter((v) => dateToSerial(v) !== null).length, [values]);
  const shown = values.filter((v) => foldLetters(v).includes(foldLetters(search.trim())));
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
          <button className="btn primary" disabled={!col || (mode === 'values' ? picked.size === 0 : range.preset === 'custom' && !range.from && !range.to)} onClick={() => onSave(mode === 'date' ? { id: initial?.id ?? uid('flt'), column: col, values: [], range } : { id: initial?.id ?? uid('flt'), column: col, values: [...picked] })}>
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
          <div className="row" role="tablist" style={{ gap: 6 }}>
            <button type="button" role="tab" aria-selected={mode === 'values'} className={`btn sm${mode === 'values' ? ' primary' : ''}`} data-testid="filter-mode-values" onClick={() => setMode('values')}>{t('filter.byValues')}</button>
            <button type="button" role="tab" aria-selected={mode === 'date'} className={`btn sm${mode === 'date' ? ' primary' : ''}`} data-testid="filter-mode-date" onClick={() => setMode('date')}>{t('filter.byDate')}</button>
          </div>
          {mode === 'date' && (
            <div className="col" style={{ gap: 10 }} data-testid="filter-date">
              {dateLike === 0 && <p className="hint" data-testid="filter-nodates">{t('range.noDates')}</p>}
              <div className="row" style={{ gap: 8 }}>
                <div className="field" style={{ flex: 1 }}>
                  <label className="label" htmlFor="f-preset">{t('filter.period')}</label>
                  <select id="f-preset" data-testid="filter-preset" className="select" value={range.preset} onChange={(e) => setRange({ ...range, preset: e.target.value as DateRange['preset'] })}>
                    {RANGE_PRESETS.map((p) => <option key={p} value={p}>{t(`range.${p}`)}</option>)}
                  </select>
                </div>
                <div className="field" style={{ width: 130 }}>
                  <label className="label" htmlFor="f-cal">{t('filter.cal')}</label>
                  <select id="f-cal" data-testid="filter-cal" className="select" value={range.cal ?? 'g'} onChange={(e) => setRange({ ...range, cal: e.target.value as 'g' | 'j' })}>
                    <option value="g">{t('filter.calG')}</option>
                    <option value="j">{t('filter.calJ')}</option>
                  </select>
                </div>
              </div>
              {range.preset === 'custom' && (
                <div className="row" style={{ gap: 8 }}>
                  <div className="field" style={{ flex: 1 }}>
                    <label className="label" htmlFor="f-from">{t('filter.from')}</label>
                    <input id="f-from" data-testid="filter-from" className="input" type="date" dir="ltr" value={range.from ?? ''} onChange={(e) => setRange({ ...range, from: e.target.value || undefined })} />
                  </div>
                  <div className="field" style={{ flex: 1 }}>
                    <label className="label" htmlFor="f-to">{t('filter.to')}</label>
                    <input id="f-to" data-testid="filter-to" className="input" type="date" dir="ltr" value={range.to ?? ''} onChange={(e) => setRange({ ...range, to: e.target.value || undefined })} />
                  </div>
                </div>
              )}
            </div>
          )}
          {mode === 'values' && <div className="field">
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
          </div>}
        </div>
      )}
    </Modal>
  );
}
