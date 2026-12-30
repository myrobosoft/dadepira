import { findIssues } from './audit';
import { fixLetters } from './persianLetters';
import type { Issue } from './audit';
import { auditIntegrity } from './integrity';
import { queryTables } from './dashInfo';
import { Workbook } from './sheet';
import type { Sheet } from './sheet';
import { describeError, auditTable } from './tableDesign';
import type { Cell, Dashboard, QueryDef, Relation, Table } from './types';
import { cellName } from './a1';

export type HealthKind =
  | 'sheetError' | 'sheetBrokenRef' | 'sheetTextNum' | 'sheetFormulaText' | 'sheetInconsistent' | 'sheetHardcoded'
  | 'tableDesign' | 'tableDuplicates' | 'arabicLetters' | 'orphans' | 'queryMissingTable' | 'widgetMissingQuery';

export interface HealthItem {
  kind: HealthKind;
  /** warn: numbers may be wrong; tip: worth a look */
  level: 'warn' | 'tip';
  /** where: a sheet, table, relation, query or dashboard name */
  where: string;
  /** which part of the app holds it */
  area: 'sheets' | 'data' | 'relations' | 'query' | 'dashboard';
  count: number;
  /** one example (cell name and text, a message, a value…) */
  example: string;
}

const SHEET_KIND: Record<Issue['kind'], { kind: HealthKind; level: HealthItem['level'] }> = {
  error: { kind: 'sheetError', level: 'warn' },
  brokenref: { kind: 'sheetBrokenRef', level: 'warn' },
  textnum: { kind: 'sheetTextNum', level: 'warn' },
  formulaText: { kind: 'sheetFormulaText', level: 'warn' },
  inconsistent: { kind: 'sheetInconsistent', level: 'tip' },
  hardcoded: { kind: 'sheetHardcoded', level: 'tip' },
};

const rowKey = (row: Cell[]) => JSON.stringify(row);

/**
 * One read-only look at the whole project: sheet formulas, table rules, relations, and what dashboards read.
 * Nothing is changed. Items come back worst first (warnings before tips).
 */
export function projectHealth(p: { sheets: Sheet[]; tables: Table[]; relations: Relation[]; queries: QueryDef[]; dashboards: Dashboard[] }, fa = false): HealthItem[] {
  const out: HealthItem[] = [];

  // sheets: one item per sheet and kind
  if (p.sheets.length) {
    const wb = new Workbook(p.sheets);
    p.sheets.forEach((sh, si) => {
      const by = new Map<Issue['kind'], Issue[]>();
      for (const i of findIssues(wb, si)) by.set(i.kind, [...(by.get(i.kind) ?? []), i]);
      for (const [k, list] of by) {
        const f = list[0];
        out.push({ ...SHEET_KIND[k], where: sh.name, area: 'sheets', count: list.length, example: `${cellName(f.r, f.c)}: ${f.text}` });
      }
    });
  }

  // tables: values that break the table's own rules, and rows that appear twice
  for (const t of p.tables) {
    const bad = auditTable(t, p.tables);
    if (bad.length) out.push({ kind: 'tableDesign', level: 'warn', where: t.name, area: 'data', count: bad.length, example: describeError(t, bad[0], fa) });
    const seen = new Set<string>();
    let dup = 0;
    for (const r of t.rows) {
      if (r.every((v) => v === null || v === '' || v === undefined)) continue;
      const k = rowKey(r);
      if (seen.has(k)) dup++; else seen.add(k);
    }
    if (dup) out.push({ kind: 'tableDuplicates', level: 'tip', where: t.name, area: 'data', count: dup, example: '' });
  }

  // relations with rules switched on: child values that have no parent
  const orphans = new Map<string, { n: number; first: string }>();
  for (const o of auditIntegrity(p.tables, p.relations)) {
    const e = orphans.get(o.relation);
    if (e) e.n++; else orphans.set(o.relation, { n: 1, first: `${o.table} #${o.row + 1}: ${String(o.value)}` });
  }
  for (const [rel, e] of orphans) out.push({ kind: 'orphans', level: 'warn', where: rel, area: 'relations', count: e.n, example: e.first });

  // saved queries that read a table that no longer exists
  const names = new Set(p.tables.map((t) => t.name.toLowerCase()));
  const brokenQ = new Set<string>();
  for (const q of p.queries) {
    const wanted = q.manualSql ? [] : [q.base, ...q.joins.map((j) => j.table)].filter((x): x is string => !!x);
    const gone = wanted.filter((n) => !names.has(n.toLowerCase()));
    if (gone.length) {
      brokenQ.add(q.id);
      out.push({ kind: 'queryMissingTable', level: 'warn', where: q.name, area: 'query', count: gone.length, example: gone.join(', ') });
    } else if (q.manualSql && queryTables(q, p.tables).length === 0 && /\b(from|join)\b/i.test(q.manualSql)) {
      out.push({ kind: 'queryMissingTable', level: 'warn', where: q.name, area: 'query', count: 1, example: '' });
      brokenQ.add(q.id);
    }
  }

  // widgets whose saved query was deleted
  for (const d of p.dashboards) {
    const lost = d.widgets.filter((w) => w.queryId && !p.queries.some((q) => q.id === w.queryId));
    if (lost.length) out.push({ kind: 'widgetMissingQuery', level: 'warn', where: d.name, area: 'dashboard', count: lost.length, example: lost[0].title });
  }

  // Arabic ي / ك beside Persian ی / ک: one word counted as two
  for (const t of p.tables) {
    const n = fixLetters({ tables: [t], sheets: [], queries: [] }).cells;
    if (n) out.push({ kind: 'arabicLetters', level: 'warn', where: t.name, area: 'data', count: n, example: '' });
  }
  for (const sh of p.sheets) {
    const n = fixLetters({ tables: [], sheets: [sh], queries: [] }).cells;
    if (n) out.push({ kind: 'arabicLetters', level: 'warn', where: sh.name, area: 'sheets', count: n, example: '' });
  }

  return out.sort((a, b) => (a.level === b.level ? 0 : a.level === 'warn' ? -1 : 1));
}
