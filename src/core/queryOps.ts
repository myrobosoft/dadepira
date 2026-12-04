import type { QueryDef } from './types';

/** Every table named by the query (base + all joins, even incomplete ones), in order. */
export function includedTables(q: QueryDef): string[] {
  return q.base ? [q.base, ...q.joins.map((j) => j.table)] : [];
}

/** Switching the base table starts the design over; nothing from the old base can stay valid. */
export function setBase(q: QueryDef, base: string | null): QueryDef {
  return { ...q, base, joins: [], fields: [], filters: [], orders: [] };
}

/**
 * Removes a joined table and every join that hangs off it (directly or transitively),
 * together with their fields, filters and sort entries.
 */
export function removeJoinCascade(q: QueryDef, table: string): QueryDef {
  const removed = new Set([table.toLowerCase()]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const j of q.joins) {
      if (!removed.has(j.table.toLowerCase()) && removed.has(j.leftTable.toLowerCase())) {
        removed.add(j.table.toLowerCase());
        grew = true;
      }
    }
  }
  const fields = q.fields.filter((f) => !removed.has(f.table.toLowerCase()));
  const keep = new Set(fields.map((f) => f.id));
  return {
    ...q,
    joins: q.joins.filter((j) => !removed.has(j.table.toLowerCase())),
    fields,
    filters: q.filters.filter((f) => !removed.has(f.table.toLowerCase())),
    orders: q.orders.filter((o) => keep.has(o.fieldId)),
  };
}

export function removeField(q: QueryDef, fieldId: string): QueryDef {
  return {
    ...q,
    fields: q.fields.filter((f) => f.id !== fieldId),
    orders: q.orders.filter((o) => o.fieldId !== fieldId),
  };
}

export function moveField(q: QueryDef, fieldId: string, delta: -1 | 1): QueryDef {
  const i = q.fields.findIndex((f) => f.id === fieldId);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= q.fields.length) return q;
  const fields = q.fields.slice();
  [fields[i], fields[j]] = [fields[j], fields[i]];
  return { ...q, fields };
}
