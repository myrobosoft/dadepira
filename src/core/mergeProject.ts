// Merging two project files (a serverless alternative to multi-user editing): two people work on copies, then one
// merges the other's file in. Nothing of the current project is ever overwritten unless the person chooses "replace".
import type { ProjectSnapshot } from './storage';
import type { Cell, Table } from './types';
import { cleanName, parseNames, uniqueName, ATTACH_SEP } from './attachments';

export type TableChoice = 'skip' | 'rows' | 'copy' | 'replace';
export type ItemKind = 'tables' | 'relations' | 'queries' | 'dashboards' | 'presentations' | 'reports' | 'forms' | 'apps' | 'surveys' | 'decisions' | 'sheets' | 'themes' | 'functions';
export const ITEM_KINDS: ItemKind[] = ['tables', 'relations', 'queries', 'dashboards', 'presentations', 'reports', 'forms', 'apps', 'surveys', 'decisions', 'sheets', 'themes', 'functions'];

export type Status = 'new' | 'same' | 'conflict';
export interface TablePlan {
  name: string;
  status: Status;
  /** same column names (any order) → rows can be added */
  compatible: boolean;
  newRows: number;
  suggested: TableChoice;
}
export interface MergePlan {
  tables: TablePlan[];
  /** counts for the other kinds: new / identical / differing (kept as copies) */
  items: Record<Exclude<ItemKind, 'tables'>, { new: number; same: number; conflict: number }>;
}
export interface MergeReport {
  snapshot: ProjectSnapshot;
  added: Record<ItemKind, number>;
  rowsAdded: number;
  warnings: string[];
  /** functions came from another file: the caller must re-ask for trust before they run */
  addedFunctions: boolean;
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const rowKey = (r: Cell[]): string => JSON.stringify(r);

function keyOf(kind: ItemKind, x: { id?: string; name?: string }): string {
  return kind === 'functions' ? String(x.name ?? '').toUpperCase() : String(x.id ?? x.name ?? '');
}

/** Maps the other table's rows into the current table's column order; null when the column names differ. */
function alignRows(cur: Table, other: Table): Cell[][] | null {
  const idx = cur.columns.map((c) => other.columns.findIndex((o) => o.name === c.name));
  if (idx.some((i) => i < 0) || other.columns.length !== cur.columns.length) return null;
  return other.rows.map((r) => idx.map((i) => (r[i] === undefined ? null : r[i])));
}

/** Rows of `other` that `cur` does not have: by primary key when there is one, otherwise by whole-row equality. */
function newRowsOf(cur: Table, aligned: Cell[][]): Cell[][] {
  const pk = (cur.pk ?? []).map((n) => cur.columns.findIndex((c) => c.name === n)).filter((i) => i >= 0);
  const key = (r: Cell[]) => (pk.length ? JSON.stringify(pk.map((i) => r[i])) : rowKey(r));
  const have = new Set(cur.rows.map(key));
  const out: Cell[][] = [];
  for (const r of aligned) {
    const k = key(r);
    if (have.has(k)) continue;
    have.add(k);
    out.push(r);
  }
  return out;
}

export function planMerge(cur: ProjectSnapshot, other: ProjectSnapshot): MergePlan {
  const tables: TablePlan[] = other.tables.map((o) => {
    const c = cur.tables.find((t) => t.name === o.name);
    if (!c) return { name: o.name, status: 'new', compatible: false, newRows: o.rows.length, suggested: 'copy' };
    if (same(c, o)) return { name: o.name, status: 'same', compatible: true, newRows: 0, suggested: 'skip' };
    const al = alignRows(c, o);
    const nr = al ? newRowsOf(c, al).length : 0;
    return { name: o.name, status: 'conflict', compatible: !!al, newRows: nr, suggested: al ? 'rows' : 'copy' };
  });
  const items = {} as MergePlan['items'];
  for (const k of ITEM_KINDS) {
    if (k === 'tables') continue;
    const a = ((cur as unknown as Record<string, unknown[]>)[k] ?? []) as { id?: string; name?: string }[];
    const b = ((other as unknown as Record<string, unknown[]>)[k] ?? []) as { id?: string; name?: string }[];
    const m = new Map(a.map((x) => [keyOf(k, x), x]));
    const r = { new: 0, same: 0, conflict: 0 };
    for (const x of b) {
      const c = m.get(keyOf(k, x));
      if (!c) r.new++;
      else if (same(c, x)) r.same++;
      else r.conflict++;
    }
    items[k] = r;
  }
  return { tables, items };
}

function newId(taken: Set<string>, base: string): string {
  let n = 2;
  while (taken.has(`${base}-m${n}`)) n++;
  return `${base}-m${n}`;
}

/** Brings the attachments of `other` into `cur`; names that collide with different bytes are renamed inside the incoming rows. */
function mergeAttachments(cur: Table, other: Table, rows: Cell[][]): { rows: Cell[][]; files?: Table['files'] } {
  if (!other.files) return { rows, files: cur.files };
  const files = { ...(cur.files ?? {}) };
  const fileCols = cur.columns.map((c, i) => (c.type === 'file' ? i : -1)).filter((i) => i >= 0);
  const renamed = new Map<string, string>();
  const out = rows.map((r) => {
    if (!fileCols.length) return r;
    const cp = r.slice();
    for (const ci of fileCols) {
      const names = parseNames(cp[ci]).map((n) => {
        const f = other.files?.[n];
        if (!f) return n;
        if (renamed.has(n)) return renamed.get(n) as string;
        const ex = files[n];
        if (!ex) { files[n] = f; return n; }
        if (ex.data === f.data) return n;
        const nn = uniqueName(cleanName(n), Object.keys(files));
        files[nn] = f;
        renamed.set(n, nn);
        return nn;
      });
      cp[ci] = names.length ? names.join(ATTACH_SEP) : null;
    }
    return cp;
  });
  return { rows: out, files: Object.keys(files).length ? files : undefined };
}

export function mergeProjects(cur: ProjectSnapshot, other: ProjectSnapshot, choices: Record<string, TableChoice> = {}): MergeReport {
  const plan = planMerge(cur, other);
  const warnings: string[] = [];
  const added = Object.fromEntries(ITEM_KINDS.map((k) => [k, 0])) as Record<ItemKind, number>;
  let rowsAdded = 0;
  let tables = cur.tables.slice();
  const layout = { ...cur.layout };
  const renames = new Map<string, string>();

  for (const p of plan.tables) {
    const o = other.tables.find((t) => t.name === p.name) as Table;
    if (p.status === 'same') continue;
    if (p.status === 'new') {
      tables.push(o);
      if (other.layout[o.name]) layout[o.name] = other.layout[o.name];
      added.tables++;
      continue;
    }
    const choice = choices[p.name] ?? p.suggested;
    const ci = tables.findIndex((t) => t.name === p.name);
    if (choice === 'skip') continue;
    if (choice === 'replace') {
      tables[ci] = o;
      added.tables++;
      continue;
    }
    if (choice === 'rows') {
      const c = tables[ci];
      const al = alignRows(c, o);
      if (!al) { warnings.push(`${p.name}: columns differ — rows were not added`); continue; }
      const fresh = newRowsOf(c, al);
      if (!fresh.length) continue;
      const m = mergeAttachments(c, o, fresh);
      const nt: Table = { ...c, rows: [...c.rows, ...m.rows] };
      if (m.files) nt.files = m.files;
      tables[ci] = nt;
      rowsAdded += fresh.length;
      continue;
    }
    // copy
    const taken = new Set(tables.map((t) => t.name));
    const fixed = uniqueName(`${o.name} (2)`, taken);
    tables.push({ ...o, name: fixed });
    renames.set(o.name, fixed);
    added.tables++;
    warnings.push(`${p.name} → ${fixed}: queries, forms and apps from the other file that mention “${p.name}” still point to your original table`);
  }

  const out: ProjectSnapshot = { ...cur, tables, layout };
  for (const k of ITEM_KINDS) {
    if (k === 'tables') continue;
    const a = ((cur as unknown as Record<string, unknown[]>)[k] ?? []) as { id?: string; name?: string; [x: string]: unknown }[];
    const b = ((other as unknown as Record<string, unknown[]>)[k] ?? []) as { id?: string; name?: string; [x: string]: unknown }[];
    const list = a.slice();
    const m = new Map(a.map((x) => [keyOf(k, x), x]));
    const ids = new Set(a.map((x) => String(x.id ?? '')));
    const names = new Set(a.map((x) => String(x.name ?? '')));
    for (let x of b) {
      const c = m.get(keyOf(k, x));
      if (c && same(c, x)) continue;
      if (c) {
        if (k === 'functions') { warnings.push(`function ${String(x.name)}: a different version exists here — kept yours`); continue; }
        // same id, different content: keep both, the incoming one as a copy
        x = { ...x, id: newId(ids, String(x.id)), name: uniqueName(`${String(x.name ?? x.id)} (other)`, names) };
      }
      if (x.id) ids.add(String(x.id));
      if (x.name) names.add(String(x.name));
      if (k === 'relations') {
        const rx = x as unknown as { fromTable: string; toTable: string };
        if (renames.has(rx.fromTable) || renames.has(rx.toTable)) x = { ...x, fromTable: renames.get(rx.fromTable) ?? rx.fromTable, toTable: renames.get(rx.toTable) ?? rx.toTable };
      }
      list.push(x);
      added[k]++;
    }
    if (list.length !== a.length) (out as unknown as Record<string, unknown>)[k] = list;
  }
  return { snapshot: out, added, rowsAdded, warnings, addedFunctions: added.functions > 0 };
}
