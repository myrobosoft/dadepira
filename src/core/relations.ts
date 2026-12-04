import { uid } from './ids';
import type { Cell, Column, JoinType, Relation, Table } from './types';

function isNumeric(c: Column): boolean {
  return c.type === 'integer' || c.type === 'real';
}

function compatible(a: Column, b: Column): boolean {
  if (isNumeric(a) && isNumeric(b)) return true;
  return a.type === b.type;
}

/** True when the column has at least one value and no duplicates (a key candidate). */
export function isUnique(table: Table, col: number): boolean {
  const seen = new Set<Cell>();
  let count = 0;
  for (const r of table.rows) {
    const v = r[col];
    if (v === null || v === undefined) continue;
    if (seen.has(v)) return false;
    seen.add(v);
    count++;
  }
  return count > 0;
}

/** Share of sampled non-null values in `from` that also exist in `to` (0..1). */
function overlap(from: Table, fc: number, to: Table, tc: number): number {
  const target = new Set<Cell>();
  for (const r of to.rows) if (r[tc] !== null && r[tc] !== undefined) target.add(r[tc]);
  let seen = 0;
  let hit = 0;
  for (const r of from.rows) {
    const v = r[fc];
    if (v === null || v === undefined) continue;
    seen++;
    if (target.has(v)) hit++;
    if (seen >= 500) break;
  }
  return seen === 0 ? 0 : hit / seen;
}

const KEYISH = /(^|[_\s-])(id|code|key|no|number)$|^(id|code|key)([_\s-]|$)|(کد|شناسه|شماره)/i;

function singular(s: string): string {
  const l = s.toLowerCase();
  if (l.endsWith('ies')) return l.slice(0, -3) + 'y';
  if (l.endsWith('s') && !l.endsWith('ss')) return l.slice(0, -1);
  return l;
}

function sameRelation(a: Relation, b: Relation): boolean {
  const eq = (x: Relation, y: Relation) =>
    x.fromTable === y.fromTable &&
    x.fromColumn === y.fromColumn &&
    x.toTable === y.toTable &&
    x.toColumn === y.toColumn;
  const flipped: Relation = {
    ...b,
    fromTable: b.toTable,
    fromColumn: b.toColumn,
    toTable: b.fromTable,
    toColumn: b.fromColumn,
  };
  return eq(a, b) || eq(a, flipped);
}

/**
 * Suggests foreign-key style relations between tables.
 *  - same column name on both sides (not just "id"), one side unique, or
 *  - `<table>_id` / `<table>id` pointing at that table's `id`/key column.
 * Candidates must also share values, so unrelated lookalikes are dropped.
 */
export function suggestRelations(tables: Table[], existing: Relation[]): Relation[] {
  const found: Relation[] = [];
  const push = (r: Relation) => {
    if (!existing.some((e) => sameRelation(e, r)) && !found.some((e) => sameRelation(e, r))) found.push(r);
  };

  for (const a of tables) {
    for (const b of tables) {
      if (a === b) continue;
      a.columns.forEach((ca, ia) => {
        b.columns.forEach((cb, ib) => {
          if (!compatible(ca, cb)) return;
          const na = ca.name.trim().toLowerCase();
          const nb = cb.name.trim().toLowerCase();
          if (!isUnique(b, ib)) return; // `to` side must identify rows
          let match = false;

          // Rule 1: identical, key-like names (customer_id <-> customer_id)
          if (na === nb && na !== 'id' && na !== 'key') {
            const aUnique = isUnique(a, ia);
            match = !aUnique || KEYISH.test(na);
          }
          // Rule 2: <table>_id -> that table's id
          if (!match && (nb === 'id' || nb === 'key' || KEYISH.test(nb))) {
            const tn = b.name.trim().toLowerCase();
            const candidates = [`${tn}_id`, `${tn}id`, `${singular(tn)}_id`, `${singular(tn)}id`, `${singular(tn)}_key`];
            match = candidates.includes(na);
          }
          if (!match) return;
          if (overlap(a, ia, b, ib) < 0.5) return;
          push({ id: uid('rel'), fromTable: a.name, fromColumn: ca.name, toTable: b.name, toColumn: cb.name });
        });
      });
    }
  }
  return found;
}

/**
 * When adding `newTable` to a query, finds a relation linking it to a table that
 * is already part of the query and returns the ready-made ON condition.
 */
export function suggestJoin(
  relations: Relation[],
  included: string[],
  newTable: string,
): { leftTable: string; leftColumn: string; rightColumn: string; join?: JoinType } | null {
  const inc = new Set(included.map((s) => s.toLowerCase()));
  for (const r of relations) {
    if (r.off) continue;
    if (r.toTable === newTable && inc.has(r.fromTable.toLowerCase())) {
      return { leftTable: r.fromTable, leftColumn: r.fromColumn, rightColumn: r.toColumn, ...(r.join ? { join: r.join } : {}) };
    }
    if (r.fromTable === newTable && inc.has(r.toTable.toLowerCase())) {
      // the stored join type is written from `from` to `to`; seen from the other side LEFT and RIGHT swap
      const j = r.join === 'LEFT' ? 'RIGHT' : r.join === 'RIGHT' ? 'LEFT' : r.join;
      return { leftTable: r.toTable, leftColumn: r.toColumn, rightColumn: r.fromColumn, ...(j ? { join: j } : {}) };
    }
  }
  return null;
}

/** Tables directly related to any of `included` but not yet in it, most-related first. */
export function relatedTables(relations: Relation[], included: string[]): string[] {
  const inc = new Set(included.map((s) => s.toLowerCase()));
  const score = new Map<string, number>();
  for (const r of relations) {
    if (r.off) continue;
    const f = inc.has(r.fromTable.toLowerCase());
    const t = inc.has(r.toTable.toLowerCase());
    if (f && !t) score.set(r.toTable, (score.get(r.toTable) ?? 0) + 1);
    if (t && !f) score.set(r.fromTable, (score.get(r.fromTable) ?? 0) + 1);
  }
  return [...score.entries()].sort((a, b) => b[1] - a[1]).map(([n]) => n);
}

export interface RelationStats {
  /** rows of the `from` table with a value in the column */
  fromRows: number;
  /** of those: rows whose value does not exist in the `to` column (broken references) */
  orphans: number;
  /** a few of the missing values */
  samples: string[];
  /** the `to` column has repeated values (so it does not identify rows) */
  toDuplicates: boolean;
  /** observed cardinality from → to */
  actual: 'N:1' | '1:1' | '1:N' | 'N:N';
  /** `to` rows that no `from` row points to */
  unusedTo: number;
}

/** Integrity report of a relation: broken references, duplicates on the key side and the cardinality the data really has. */
export function relationStats(tables: Table[], r: Relation): RelationStats | null {
  const a = tables.find((t) => t.name === r.fromTable);
  const b = tables.find((t) => t.name === r.toTable);
  const fi = a?.columns.findIndex((c) => c.name === r.fromColumn) ?? -1;
  const ti = b?.columns.findIndex((c) => c.name === r.toColumn) ?? -1;
  if (!a || !b || fi < 0 || ti < 0) return null;
  const key = (v: Cell) => String(v);
  const toSet = new Map<string, number>();
  for (const row of b.rows) { const v = row[ti]; if (v !== null && v !== undefined) toSet.set(key(v), (toSet.get(key(v)) ?? 0) + 1); }
  const fromSet = new Map<string, number>();
  let fromRows = 0;
  let orphans = 0;
  const samples: string[] = [];
  for (const row of a.rows) {
    const v = row[fi];
    if (v === null || v === undefined) continue;
    fromRows++;
    fromSet.set(key(v), (fromSet.get(key(v)) ?? 0) + 1);
    if (!toSet.has(key(v))) { orphans++; if (samples.length < 5 && !samples.includes(key(v))) samples.push(key(v)); }
  }
  const toDup = [...toSet.values()].some((n) => n > 1);
  const fromDup = [...fromSet.values()].some((n) => n > 1);
  const actual = toDup ? (fromDup ? 'N:N' : '1:N') : fromDup ? 'N:1' : '1:1';
  let unusedTo = 0;
  for (const k of toSet.keys()) if (!fromSet.has(k)) unusedTo++;
  return { fromRows, orphans, samples, toDuplicates: toDup, actual, unusedTo };
}
