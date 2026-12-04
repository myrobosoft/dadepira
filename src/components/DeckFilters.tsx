import { useState } from 'react';
import type { DashFilter } from '../core/types';
import { useT } from '../i18n';
import { useSx } from './sheet/sxText';
import { FilterModal } from './FilterModal';
import { Icon } from './Icon';

/** Chips for a list of filters with add / edit / remove, used for deck and slide filters (and live while presenting). */
export function DeckFilters({ filters, onChange, queryIds, testid }: { filters: DashFilter[]; onChange: (f: DashFilter[]) => void; queryIds: string[]; testid: string }) {
  const t = useT();
  const s = useSx();
  const [ed, setEd] = useState<{ f: DashFilter | null } | null>(null);
  return (
    <div className="dfbar" data-testid={testid}>
      {filters.map((f) => (
        <span className="filter-chip" key={f.id}>
          <button className="filter-chip-main" dir="auto" onClick={() => setEd({ f })}>
            {f.column}: {f.values.length > 2 ? `${f.values.slice(0, 2).join(', ')} +${f.values.length - 2}` : f.values.join(', ')}
          </button>
          <button className="filter-chip-x" aria-label={t('filter.remove')} onClick={() => onChange(filters.filter((x) => x.id !== f.id))}><Icon name="x" size={12} /></button>
        </span>
      ))}
      <button className="btn sm" data-testid={`${testid}-add`} disabled={queryIds.length === 0} title={queryIds.length === 0 ? s('Add a chart first', 'ابتدا یک نمودار اضافه کنید') : undefined} onClick={() => setEd({ f: null })}>
        <Icon name="filter" size={14} /> {t('filter.add')}
      </button>
      {filters.length > 0 && <button className="btn ghost sm" onClick={() => onChange([])}>{t('filter.clearAll')}</button>}
      {ed && (
        <FilterModal
          queryIds={queryIds}
          initial={ed.f}
          onClose={() => setEd(null)}
          onSave={(f) => {
            setEd(null);
            onChange(filters.some((x) => x.id === f.id) ? filters.map((x) => (x.id === f.id ? f : x)) : [...filters, f]);
          }}
        />
      )}
    </div>
  );
}
