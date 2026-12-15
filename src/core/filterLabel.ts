import type { Key } from '../i18n';
import type { DashFilter } from './types';

/** Short text for a filter chip: the chosen values, or the date range. `t` translates the range names. */
export function filterText(f: DashFilter, t: (k: Key) => string): string {
  if (f.range) {
    if (f.range.preset !== 'custom') return t(`range.${f.range.preset}` as Key);
    return `${f.range.from || '…'} → ${f.range.to || '…'}`;
  }
  return f.values.length > 2 ? `${f.values.slice(0, 2).join(', ')} +${f.values.length - 2}` : f.values.join(', ');
}

