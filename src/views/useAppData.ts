import { useMemo } from 'react';
import { resultToData, tableToData } from '../core/appBuilder';
import type { AppData } from '../core/appBuilder';
import type { AppSource } from '../core/types';
import { useStore } from '../store/store';
import { useQueryResults } from './useQueryResults';

/** The data (tables with foreign-key lookups, query results) behind a list of app sources. */
export function useAppData(sources: AppSource[]): Record<string, AppData> {
  const tables = useStore((x) => x.tables);
  const relations = useStore((x) => x.relations);
  const queryIds = useMemo(() => sources.filter((x) => x.kind === 'query').map((x) => x.ref), [sources]);
  const results = useQueryResults(queryIds);
  return useMemo(() => {
    const out: Record<string, AppData> = {};
    for (const src of sources) {
      if (src.kind === 'table') {
        const tb = tables.find((x) => x.name === src.ref);
        if (tb) out[src.id] = tableToData(src.name, tb, { tables, relations });
      } else {
        const r = results.get(src.ref);
        if (r?.status === 'ok') out[src.id] = resultToData(src.name, r.result);
      }
    }
    return out;
  }, [sources, tables, relations, results]);
}
