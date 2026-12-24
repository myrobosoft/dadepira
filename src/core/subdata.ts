// Subdatasheet (like Access): under a row of a parent table, show the related rows of the child tables.
import { ends } from './integrity';
import type { Cell, Relation, Table } from './types';

const key = (v: Cell | undefined): string => (v === null || v === undefined || v === '' ? '' : typeof v === 'string' ? v.trim().toLowerCase() : String(v));

/** A child table that points to the parent through one relation. */
export interface Sub { rel: Relation; child: Table; childCol: number; parentCol: number }

/** The child tables of `parent` (relations that are on, with a "one" side and columns that exist). */
export function subLinks(tables: Table[], relations: Relation[], parent: Table): Sub[] {
  const out: Sub[] = [];
  for (const rel of relations) {
    if (rel.off) continue;
    const e = ends(rel);
    if (!e || e.parent.table !== parent.name) continue;
    const child = tables.find((t) => t.name === e.child.table);
    if (!child || child.name === parent.name) continue;
    const childCol = child.columns.findIndex((c) => c.name === e.child.column);
    const parentCol = parent.columns.findIndex((c) => c.name === e.parent.column);
    if (childCol >= 0 && parentCol >= 0) out.push({ rel, child, childCol, parentCol });
  }
  return out;
}

/** Indexes of the child rows that belong to one parent row (at most `limit` are listed, `total` counts all). An empty key has no children. */
export function subRows(parent: Table, row: number, s: Sub, limit = 50): { rows: number[]; total: number } {
  const k = key(parent.rows[row]?.[s.parentCol]);
  if (k === '') return { rows: [], total: 0 };
  const rows: number[] = [];
  let total = 0;
  s.child.rows.forEach((r, i) => {
    if (key(r[s.childCol]) !== k) return;
    total++;
    if (rows.length < limit) rows.push(i);
  });
  return { rows, total };
}
