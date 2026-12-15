import type { Dashboard, QueryDef, Table, Widget } from './types';

/** Names of the tables a saved query reads (designer: base + joins; manual SQL: names after FROM / JOIN). */
export function queryTables(q: QueryDef, tables: Pick<Table, 'name'>[]): string[] {
  const names = new Set<string>();
  if (q.manualSql) {
    const known = new Map(tables.map((t) => [t.name.toLowerCase(), t.name]));
    for (const m of q.manualSql.matchAll(/\b(?:from|join)\s+(?:"([^"]+)"|`([^`]+)`|\[([^\]]+)\]|([\p{L}\p{N}_]+))/giu)) {
      const hit = known.get((m[1] ?? m[2] ?? m[3] ?? m[4]).toLowerCase());
      if (hit) names.add(hit);
    }
  } else {
    if (q.base) names.add(q.base);
    for (const j of q.joins) if (j.table) names.add(j.table);
  }
  return [...names];
}

export interface DashSources {
  /** Tables the dashboard's widgets read, in order of first use. */
  tables: string[];
  /** The oldest "imported on" time among those tables that were imported re-runnably (null when none were). */
  importedAt: number | null;
}

export function dashboardSources(dash: Pick<Dashboard, 'widgets'>, queries: QueryDef[], tables: Table[]): DashSources {
  const used: string[] = [];
  const seen = new Set<string>();
  for (const w of dash.widgets) {
    if (!w.queryId || seen.has(w.queryId)) continue;
    seen.add(w.queryId);
    const q = queries.find((x) => x.id === w.queryId);
    if (q) for (const n of queryTables(q, tables)) if (!used.includes(n)) used.push(n);
  }
  const ats = used.map((n) => tables.find((t) => t.name === n)?.link?.at).filter((x): x is number => typeof x === 'number' && x > 0);
  return { tables: used, importedAt: ats.length ? Math.min(...ats) : null };
}

/** Plain facts a viewer needs to understand a widget's number; the UI turns them into a sentence. */
export function widgetFacts(w: Widget, queries: QueryDef[]): { query: string | null; agg: Widget['agg']; measure: string; by: string; weight: string } | null {
  if (w.type === 'note' || w.type === 'shape' || w.type === 'diagram') return null;
  const q = w.queryId ? queries.find((x) => x.id === w.queryId) : undefined;
  return { query: q?.name ?? null, agg: w.agg, measure: w.y[0] ?? '', by: w.type === 'kpi' || w.type === 'gauge' ? '' : w.x, weight: w.weight ?? '' };
}
