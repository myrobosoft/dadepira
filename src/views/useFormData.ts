import { useCallback } from 'react';
import { resolveSources } from '../core/forms';
import type { Cell, Form, QueryResult } from '../core/types';
import { useQueryResults } from './useQueryResults';
import type { ResultState } from './useQueryResults';

/** Results of a form's main query and of its extra sources, plus a helper that picks the linked rows for one record. */
export function useFormData(form: Form | null | undefined): {
  results: Map<string, ResultState>;
  main: ResultState | undefined;
  sourceColumns: Record<string, string[]>;
  /** an extra query has not produced its result yet */
  loading: boolean;
  sourcesFor: (columns: string[], row: Cell[]) => ReturnType<typeof resolveSources>;
} {
  const ids = [form?.queryId ?? null, ...(form?.sources ?? []).map((s) => s.queryId)];
  const results = useQueryResults(ids);
  const get = useCallback(
    (id: string): QueryResult | undefined => {
      const r = results.get(id);
      return r?.status === 'ok' ? r.result : undefined;
    },
    [results],
  );
  const sourceColumns: Record<string, string[]> = {};
  for (const s of form?.sources ?? []) {
    const r = s.queryId ? get(s.queryId) : undefined;
    if (r && s.alias.trim()) sourceColumns[s.alias.trim().toLowerCase()] = r.columns;
  }
  const sourcesFor = (columns: string[], row: Cell[]) => resolveSources(form?.sources, get, columns, row);
  const loading = (form?.sources ?? []).some((x) => x.queryId && !['ok', 'error'].includes(results.get(x.queryId)?.status ?? 'none'));
  return { results, loading, main: form?.queryId ? results.get(form.queryId) : undefined, sourceColumns, sourcesFor };
}
