// Cuts a project down to what ONE dashboard / presentation / app needs, so it can be saved as its own offline HTML file.
import { querySelect } from './sqlExport';
import type { ProjectSnapshot } from './storage';
import type { QueryDef, Table } from './types';

export type SubsetKind = 'dashboard' | 'present' | 'apps' | 'forms';

function tablesOf(q: QueryDef, tables: Table[]): string[] {
  let sql = '';
  try {
    sql = querySelect(q, tables).toLowerCase();
  } catch {
    return tables.map((t) => t.name);
  }
  const extra = [q.base ?? '', ...q.joins.map((j) => j.source ?? j.table), ...(q.with ?? []).map((c) => c.name)].map((x) => x.toLowerCase());
  // Substring test on purpose: it may keep one table too many (never one too few), and works for Persian names where \b does not.
  return tables.filter((t) => sql.includes(t.name.toLowerCase()) || extra.includes(t.name.toLowerCase())).map((t) => t.name);
}

/** The pruned project for one item. `open` makes the exported page start on that item. */
export function subsetProject(s: ProjectSnapshot, kind: SubsetKind, id: string): ProjectSnapshot | null {
  const dashIds = new Set<string>();
  const queryIds = new Set<string>();
  const tableNames = new Set<string>();
  const appIds = new Set<string>();
  let presentations = s.presentations;
  let name = s.name;

  const addApp = (appId: string | null | undefined) => appId && appIds.add(appId);
  if (kind === 'dashboard') {
    const d = s.dashboards.find((x) => x.id === id);
    if (!d) return null;
    dashIds.add(d.id);
    name = d.name;
  } else if (kind === 'present') {
    const p = s.presentations.find((x) => x.id === id);
    if (!p) return null;
    presentations = [p];
    name = p.name;
    for (const sl of p.slides)
      for (const e of sl.elements) {
        if (e.kind === 'chart' && e.dashboardId) dashIds.add(e.dashboardId);
        if (e.kind === 'app') addApp(e.appId);
      }
  } else if (kind === 'forms') {
    const f = s.forms.find((x) => x.id === id);
    if (!f) return null;
    name = f.name;
    if (f.queryId) queryIds.add(f.queryId);
    for (const fs of f.sources ?? []) if (fs.queryId) queryIds.add(fs.queryId);
  } else {
    const a = s.apps.find((x) => x.id === id);
    if (!a) return null;
    addApp(a.id);
    name = a.name;
  }
  if (kind !== 'present') presentations = [];

  const apps = s.apps.filter((a) => appIds.has(a.id));
  const dashboards = s.dashboards.filter((d) => dashIds.has(d.id));
  for (const d of dashboards) for (const w of d.widgets) if (w.queryId) queryIds.add(w.queryId);
  for (const a of apps)
    for (const src of a.sources ?? []) {
      if (src.kind === 'query') queryIds.add(src.ref);
      else tableNames.add(src.ref);
    }
  const queries = s.queries.filter((x) => queryIds.has(x.id));
  for (const qd of queries) for (const t of tablesOf(qd, s.tables)) tableNames.add(t);
  const tables = s.tables.filter((t) => tableNames.has(t.name));
  const keep = new Set(tables.map((t) => t.name));
  return {
    name,
    tables,
    relations: s.relations.filter((r) => keep.has(r.fromTable) && keep.has(r.toTable)),
    queries,
    layout: Object.fromEntries(Object.entries(s.layout).filter(([k]) => keep.has(k))),
    dashboards,
    presentations,
    reports: [],
    forms: kind === 'apps' ? s.forms : kind === 'forms' ? s.forms.filter((x) => x.id === id) : [],
    apps,
    themes: s.themes,
    sheets: [],
    functions: s.functions,
    open: { view: kind, id },
  };
}
