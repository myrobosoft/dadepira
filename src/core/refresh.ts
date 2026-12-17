// Re-runnable import ("Power Query"-style): a table remembers its cleaning steps; choosing a newer copy of the source
// file replays them. Columns are matched by NAME; the user's column types, design, colours and primary key are kept.
import type { Cell, Table } from './types';
import { applyRecipe } from './recipe';
import type { Step, StepResult } from './recipe';
import { coerce } from './typeDetect';
import { auditTable, hardErrors } from './tableDesign';

export interface RefreshReport {
  table: Table;
  results: StepResult[];
  rowsBefore: number;
  rowsAfter: number;
  /** columns in the old table that the new file no longer has (their design is dropped) */
  missing: string[];
  /** columns that are new in the file */
  added: string[];
  /** cells that could not be read as the old column type and became empty */
  unreadable: number;
  /** values in the new rows that break the table's own rules (the rows are kept: the file is the source of truth; the owner decides) */
  violations: number;
}

/** Stores (or replaces) the steps that belong to a table. */
export function linkSteps(t: Table, steps: Step[], source = t.link?.source ?? '', at = Date.now()): Table {
  return { ...t, link: { source, steps, at } };
}

export function unlink(t: Table): Table {
  const { link: _l, ...rest } = t;
  void _l;
  return rest;
}

/** Replays `old.link.steps` on `fresh` (a table read from the new file) and merges the result into `old`'s identity. */
export function refreshTable(old: Table, fresh: Table, source = old.link?.source ?? '', others: Table[] = []): RefreshReport {
  const steps = old.link?.steps ?? [];
  const run = applyRecipe(fresh, steps);
  const t = run.table;
  const oldBy = new Map(old.columns.map((c, i) => [c.name, { c, i }]));
  let unreadable = 0;
  const columns = t.columns.map((c) => {
    const o = oldBy.get(c.name);
    return o ? { ...c, type: o.c.type, ...(o.c.spec ? { spec: o.c.spec } : {}) } : c;
  });
  const rows = t.rows.map((r) =>
    r.map((v, i): Cell => {
      const want = columns[i].type;
      if (v === null || want === t.columns[i].type) return v;
      const x = coerce(String(v), want);
      if (x === undefined) { unreadable++; return null; }
      return x;
    }),
  );
  const names = new Set(t.columns.map((c) => c.name));
  const out: Table = { ...old, columns, rows, link: { source, steps, at: Date.now() } };
  if (out.pk && !out.pk.every((k) => names.has(k))) delete out.pk;
  return {
    table: out,
    results: run.results,
    rowsBefore: old.rows.length,
    rowsAfter: rows.length,
    missing: old.columns.filter((c) => !names.has(c.name)).map((c) => c.name),
    added: t.columns.filter((c) => !oldBy.has(c.name)).map((c) => c.name),
    unreadable,
    violations: columns.some((c) => c.spec) ? hardErrors(auditTable(out, others)).length : 0,
  };
}
