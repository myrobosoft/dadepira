// Compare two versions of a table (a snapshot and the current one) by a key column.
import type { Cell, Table } from './types';

export interface TableDiff { added: Cell[][]; removed: Cell[][]; changed: { key: Cell; cells: { col: string; before: Cell; after: Cell }[] }[]; unchanged: number; columnsAdded: string[]; columnsRemoved: string[] }

export function diffTables(before: Table, after: Table, keyName: string): TableDiff | { error: 'no_key' | 'dup_key' } {
  const kb = before.columns.findIndex((c) => c.name === keyName), ka = after.columns.findIndex((c) => c.name === keyName);
  if (kb < 0 || ka < 0) return { error: 'no_key' };
  const common = after.columns.map((c, i) => ({ name: c.name, a: i, b: before.columns.findIndex((x) => x.name === c.name) })).filter((c) => c.b >= 0 && c.name !== keyName);
  const idx = new Map<string, Cell[]>();
  for (const r of before.rows) { const k = String(r[kb]); if (idx.has(k)) return { error: 'dup_key' }; idx.set(k, r); }
  const seen = new Set<string>(), out: TableDiff = { added: [], removed: [], changed: [], unchanged: 0, columnsAdded: after.columns.filter((c) => !before.columns.some((x) => x.name === c.name)).map((c) => c.name), columnsRemoved: before.columns.filter((c) => !after.columns.some((x) => x.name === c.name)).map((c) => c.name) };
  for (const r of after.rows) {
    const k = String(r[ka]);
    if (seen.has(k)) return { error: 'dup_key' };
    seen.add(k);
    const old = idx.get(k);
    if (!old) { out.added.push(r); continue; }
    const cells = common.filter((c) => (old[c.b] ?? null) !== (r[c.a] ?? null)).map((c) => ({ col: c.name, before: old[c.b] ?? null, after: r[c.a] ?? null }));
    if (cells.length) out.changed.push({ key: r[ka], cells }); else out.unchanged++;
  }
  for (const r of before.rows) if (!seen.has(String(r[kb]))) out.removed.push(r);
  return out;
}
