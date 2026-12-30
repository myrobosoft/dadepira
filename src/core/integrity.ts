// Referential integrity for relations (like Access "Enforce referential integrity"): a child value must exist in the
// parent, deleting a parent row can be refused / cascade / empty the children, changing a parent key can cascade.
import { foldLetters } from './persianLetters';
import type { Cell, Relation, Table } from './types';

export interface Integrity {
  /** Turns the rules on. Off (or missing) = the relation is only a join hint, as before. */
  enforce?: boolean;
  onDelete?: 'restrict' | 'cascade' | 'setnull';
  onUpdate?: 'restrict' | 'cascade';
}

const key = (v: Cell | undefined): string => (v === null || v === undefined || v === '' ? '' : typeof v === 'string' ? foldLetters(v.trim()) : String(v));
const isEmpty = (v: Cell | undefined) => key(v) === '';

export interface Ends { parent: { table: string; column: string }; child: { table: string; column: string } }
/** Which end of a relation is the "one" (parent): N:1 (default) and 1:1 → the `to` side; 1:N → the `from` side; N:N has none. */
export function ends(r: Relation): Ends | null {
  if (r.card === 'N:N') return null;
  const from = { table: r.fromTable, column: r.fromColumn };
  const to = { table: r.toTable, column: r.toColumn };
  return r.card === '1:N' ? { parent: from, child: to } : { parent: to, child: from };
}

interface Rule { rel: Relation; parentTable: string; parentCol: number; childTable: string; childCol: number; onDelete: NonNullable<Integrity['onDelete']>; onUpdate: NonNullable<Integrity['onUpdate']> }
function rules(tables: Table[], relations: Relation[]): Rule[] {
  const out: Rule[] = [];
  for (const rel of relations) {
    if (!rel.integrity?.enforce || rel.off) continue;
    const e = ends(rel);
    if (!e) continue;
    const p = tables.find((t) => t.name === e.parent.table);
    const c = tables.find((t) => t.name === e.child.table);
    if (!p || !c) continue;
    const pc = p.columns.findIndex((x) => x.name === e.parent.column);
    const cc = c.columns.findIndex((x) => x.name === e.child.column);
    if (pc < 0 || cc < 0) continue;
    out.push({ rel, parentTable: p.name, parentCol: pc, childTable: c.name, childCol: cc, onDelete: rel.integrity.onDelete ?? 'restrict', onUpdate: rel.integrity.onUpdate ?? 'restrict' });
  }
  return out;
}
export const hasIntegrity = (relations: Relation[]): boolean => relations.some((r) => r.integrity?.enforce && !r.off);

const label = (r: Rule) => `${r.childTable}.${r.rel && ends(r.rel)!.child.column} → ${r.parentTable}.${ends(r.rel)!.parent.column}`;

/** Problems of one row of `table` as a child: values that do not exist in the parent. */
export function orphanErrors(tables: Table[], relations: Relation[], table: string, cells: Cell[], fa = false): string[] {
  const out: string[] = [];
  for (const r of rules(tables, relations)) {
    if (r.childTable !== table) continue;
    const v = cells[r.childCol];
    if (isEmpty(v)) continue;
    const p = tables.find((t) => t.name === r.parentTable)!;
    const k = key(v);
    if (!p.rows.some((row) => key(row[r.parentCol]) === k)) {
      out.push(fa ? `مقدار «${String(v)}» در «${r.parentTable}.${p.columns[r.parentCol].name}» وجود ندارد (${label(r)})` : `“${String(v)}” does not exist in ${r.parentTable}.${p.columns[r.parentCol].name} (${label(r)})`);
    }
  }
  return out;
}

export interface DeletePlan { tables: Table[]; cascaded: Record<string, number>; nulled: number; blocked: string | null }
/** Deleting rows (by index) of `table`: refuse, cascade into children (recursively) or empty their key, per the rules. */
export function planDelete(tables: Table[], relations: Relation[], table: string, idx: number[], fa = false): DeletePlan {
  const rs = rules(tables, relations);
  let cur = tables;
  const cascaded: Record<string, number> = {};
  let nulled = 0;
  const start = tables.find((x) => x.name === table);
  if (!start) return { tables, cascaded, nulled, blocked: null };
  // rows are followed by identity, so removing rows of one table never shifts the rows queued for another
  const work: { table: string; rows: Set<Cell[]> }[] = [{ table, rows: new Set(idx.map((i) => start.rows[i]).filter(Boolean)) }];
  let guard = 0;
  while (work.length && guard++ < 10_000) {
    const { table: tn, rows } = work.shift()!;
    const t = cur.find((x) => x.name === tn);
    if (!t || !rows.size) continue;
    const gone = t.rows.filter((r) => rows.has(r));
    const left = t.rows.filter((r) => !rows.has(r));
    for (const r of rs.filter((x) => x.parentTable === tn)) {
      const keys = new Set(gone.map((x) => key(x[r.parentCol])).filter((k) => k !== ''));
      for (const x of left) keys.delete(key(x[r.parentCol])); // another parent row still has this key
      if (!keys.size) continue;
      const ch = cur.find((x) => x.name === r.childTable)!;
      const hit = ch.rows.filter((x) => keys.has(key(x[r.childCol])));
      if (!hit.length) continue;
      if (r.onDelete === 'restrict') {
        return { tables, cascaded: {}, nulled: 0, blocked: fa ? `نمی‌شود حذف کرد: ${hit.length} ردیف در «${r.childTable}» به آن وابسته است (${label(r)})` : `Cannot delete: ${hit.length} row(s) in “${r.childTable}” depend on it (${label(r)})` };
      }
      if (r.onDelete === 'setnull') {
        const cname = ch.columns[r.childCol].name;
        if (ch.columns[r.childCol].spec?.required || ch.pk?.includes(cname)) {
          return { tables, cascaded: {}, nulled: 0, blocked: fa ? `ستون «${cname}» الزامی است و نمی‌شود خالی شود` : `Column “${cname}” is required and cannot be emptied` };
        }
        const set = new Set(hit);
        const swap = new Map<Cell[], Cell[]>();
        cur = cur.map((x) => (x.name === ch.name ? { ...x, rows: x.rows.map((row) => { if (!set.has(row)) return row; const n = row.map((v, c) => (c === r.childCol ? null : v)); swap.set(row, n); return n; }) } : x));
        for (const w of work) for (const [o, n] of swap) if (w.rows.delete(o)) w.rows.add(n);
        nulled += hit.length;
      } else {
        cascaded[ch.name] = (cascaded[ch.name] ?? 0) + hit.length;
        work.push({ table: ch.name, rows: new Set(hit) });
      }
    }
    cur = cur.map((x) => (x.name === tn ? { ...x, rows: x.rows.filter((row) => !rows.has(row)) } : x));
  }
  return { tables: cur, cascaded, nulled, blocked: null };
}

export interface KeyPlan { tables: Table[]; updated: number; blocked: string | null }
/** Changing a parent key value: refused or copied into the children, per the rules. */
export function planKeyChange(tables: Table[], relations: Relation[], table: string, row: number, col: number, value: Cell, fa = false): KeyPlan {
  const t = tables.find((x) => x.name === table);
  if (!t) return { tables, updated: 0, blocked: null };
  const old = t.rows[row]?.[col];
  let cur = tables;
  let updated = 0;
  for (const r of rules(tables, relations).filter((x) => x.parentTable === table && x.parentCol === col)) {
    const k = key(old);
    if (k === '' || k === key(value)) continue;
    if (t.rows.some((x, i) => i !== row && key(x[col]) === k)) continue; // the key survives in another row
    const ch = cur.find((x) => x.name === r.childTable)!;
    const hit = ch.rows.filter((x) => key(x[r.childCol]) === k).length;
    if (!hit) continue;
    if (r.onUpdate === 'restrict') return { tables, updated: 0, blocked: fa ? `نمی‌شود تغییر داد: ${hit} ردیف در «${r.childTable}» به آن وابسته است (${label(r)})` : `Cannot change: ${hit} row(s) in “${r.childTable}” depend on it (${label(r)})` };
    cur = cur.map((x) => (x.name === ch.name ? { ...x, rows: x.rows.map((x2) => (key(x2[r.childCol]) === k ? x2.map((v, c) => (c === r.childCol ? value : v)) : x2)) } : x));
    updated += hit;
  }
  return { tables: cur, updated, blocked: null };
}

export interface Orphan { relation: string; table: string; row: number; value: Cell }
/** Existing child values that have no parent, for the rules that are switched on. */
export function auditIntegrity(tables: Table[], relations: Relation[]): Orphan[] {
  const out: Orphan[] = [];
  for (const r of rules(tables, relations)) {
    const p = tables.find((t) => t.name === r.parentTable)!;
    const have = new Set(p.rows.map((row) => key(row[r.parentCol])));
    tables.find((t) => t.name === r.childTable)!.rows.forEach((row, i) => {
      if (!isEmpty(row[r.childCol]) && !have.has(key(row[r.childCol]))) out.push({ relation: label(r), table: r.childTable, row: i, value: row[r.childCol] });
    });
  }
  return out;
}

/** For action queries: rows that would be left without a parent / parents that would lose children. */
export function integrityViolations(tables: Table[], relations: Relation[], table: string, before: Table, after: Table, fa = false, skipParentLoss = false): string[] {
  const out: string[] = [];
  const next = tables.map((t) => (t.name === table ? after : t));
  const beforeKeys = (r: Rule) => new Set(before.rows.map((x) => key(x[r.parentCol])));
  const old = new Set(before.rows.map((r) => JSON.stringify(r)));
  after.rows.forEach((row, i) => {
    if (old.has(JSON.stringify(row))) return;
    for (const m of orphanErrors(next, relations, table, row, fa)) if (out.length < 20) out.push(`${fa ? 'ردیف' : 'Row'} ${i + 1}: ${m}`);
  });
  for (const r of skipParentLoss ? [] : rules(tables, relations).filter((x) => x.parentTable === table)) {
    const now = new Set(after.rows.map((x) => key(x[r.parentCol])));
    const lost = [...beforeKeys(r)].filter((k) => k !== '' && !now.has(k));
    if (!lost.length) continue;
    const ch = tables.find((x) => x.name === r.childTable)!;
    const n = ch.rows.filter((x) => lost.includes(key(x[r.childCol]))).length;
    if (n && out.length < 20) out.push(fa ? `${n} ردیف در «${r.childTable}» بی‌والد می‌شود (${label(r)}). از صفحهٔ داده (حذف آبشاری) استفاده کنید.` : `${n} row(s) in “${r.childTable}” would lose their parent (${label(r)}). Use the Data page for cascading changes.`);
  }
  return out;
}
