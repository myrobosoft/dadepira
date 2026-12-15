import { useEffect, useMemo, useState } from 'react';
import { engine } from '../core/appEngine';
import { SqlError } from '../core/engine';
import { buildSql } from '../core/sqlBuilder';
import type { QueryResult } from '../core/types';
import { useStore } from '../store/store';

export type ResultState =
  | { status: 'none' }
  | { status: 'loading' }
  | { status: 'ok'; result: QueryResult }
  | { status: 'error'; message: string };

const MAX_ROWS = 50_000;

/**
 * Runs the saved queries with the given ids against the current data and keeps their results.
 * Re-runs when a query's SQL or the table data changes.
 */
export function useQueryResults(ids: (string | null)[]): Map<string, ResultState> {
  const queries = useStore((s) => s.queries);
  const tables = useStore((s) => s.tables);
  const version = useStore((s) => s.tablesVersion);
  const [results, setResults] = useState<Map<string, ResultState>>(new Map());

  // id -> sql for the queries we need
  const jobs = useMemo(() => {
    const wanted = new Set(ids.filter((x): x is string => !!x));
    const out: { id: string; sql: string }[] = [];
    for (const q of queries) {
      if (!wanted.has(q.id)) continue;
      out.push({ id: q.id, sql: q.manualSql ?? buildSql(q, tables) });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queries, tables, ids.join('|')]);

  const key = jobs.map((j) => `${j.id}:${j.sql}`).join('\n') + `#${version}`;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      for (const j of jobs) {
        if (cancelled) return;
        if (j.sql.trim() === '') {
          setResults((p) => new Map(p).set(j.id, { status: 'none' }));
          continue;
        }
        setResults((p) => (p.get(j.id)?.status === 'ok' ? p : new Map(p).set(j.id, { status: 'loading' })));
        try {
          const result = await engine.run(j.sql, tables, version, MAX_ROWS);
          if (!cancelled) setResults((p) => new Map(p).set(j.id, { status: 'ok', result }));
        } catch (e) {
          if (!cancelled) setResults((p) => new Map(p).set(j.id, { status: 'error', message: e instanceof SqlError || e instanceof Error ? e.message : String(e) }));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return results;
}

/** Runs one saved query once against the current data (used where a hook does not fit, e.g. "refresh" buttons). */
export async function runSavedQuery(id: string, queries: import('../core/types').QueryDef[], tables: import('../core/types').Table[], version: number): Promise<QueryResult | null> {
  const q = queries.find((x) => x.id === id);
  if (!q) return null;
  const sql = q.manualSql ?? buildSql(q, tables);
  if (sql.trim() === '') return null;
  try {
    return await engine.run(sql, tables, version, MAX_ROWS);
  } catch {
    return null;
  }
}
