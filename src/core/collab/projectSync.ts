// Maps the whole project onto the shared key/value state:
//   Sheets          -> sheetSync.ts keys
//   Data tables     -> tbl:<name> {columns, cf, ids:[row ids in order]} and row:<name>:<rowId> = cells
//   Other objects   -> obj:<collection>:<id> = the whole object, and ord:<collection> = [ids in order]
// Rows have no ids in the Table type, so ids are tracked here and carried across edits by aligning old and new rows.
import type { Table } from '../types';
import type { Sheet } from '../sheet';
import type { Json } from './merge';
import { build as buildSheets, flatten as flattenSheets } from './sheetSync';

export const COLLECTIONS = ['relations', 'queries', 'dashboards', 'presentations', 'reports', 'forms', 'apps', 'surveys', 'decisions', 'functions', 'themes'] as const;
export type Coll = (typeof COLLECTIONS)[number];

export interface Snap {
  sheets: Sheet[];
  tables: Table[];
  colls: Record<string, { id: string }[]>;
}
/** row ids per table name, parallel to table.rows */
export type RowIds = Map<string, string[]>;

const enc = encodeURIComponent;
let counter = 0;
export const newRowId = (client: string): string => `${client.slice(0, 6)}${Date.now().toString(36)}${(counter++).toString(36)}`;
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** Ids for `next` rows given the previous rows and their ids. Unchanged rows (top, bottom, or anywhere by content) keep their id;
 *  when the row count is unchanged, rows in between are edited in place and keep theirs. */
export function alignIds(prev: Table['rows'], prevIds: string[], next: Table['rows'], gen: () => string): string[] {
  const out: string[] = new Array(next.length);
  let i = 0;
  const n = Math.min(prev.length, next.length);
  while (i < n && same(prev[i], next[i])) { out[i] = prevIds[i]; i++; }
  let pe = prev.length, ne = next.length;
  while (pe > i && ne > i && same(prev[pe - 1], next[ne - 1])) { pe--; ne--; out[ne] = prevIds[pe]; }
  const pool = new Map<string, string[]>();
  for (let k = i; k < pe; k++) { const j = JSON.stringify(prev[k]); (pool.get(j) ?? pool.set(j, []).get(j)!).push(prevIds[k]); }
  if (pe - i === ne - i) {
    // same count: a pure reordering (sort) keeps ids by content, otherwise rows were edited in place
    const p2 = new Map([...pool].map(([k, v]) => [k, [...v]]));
    const perm: string[] = [];
    for (let k = i; k < ne; k++) { const id = p2.get(JSON.stringify(next[k]))?.shift(); if (!id) break; perm.push(id); }
    if (perm.length === ne - i) { for (let k = i; k < ne; k++) out[k] = perm[k - i]; return out; }
    for (let k = i; k < ne; k++) out[k] = prevIds[k];
    return out;
  }
  for (let k = i; k < ne; k++) out[k] = pool.get(JSON.stringify(next[k]))?.shift() ?? gen();
  return out;
}

/** Updates `ids` for every table from the previous snapshot to the new one (drops tables that are gone). */
export function trackIds(prev: Table[], ids: RowIds, next: Table[], gen: () => string): RowIds {
  const out: RowIds = new Map();
  const old = new Map(prev.map((t) => [t.name, t]));
  for (const t of next) {
    const p = old.get(t.name);
    const pi = ids.get(t.name);
    out.set(t.name, p && pi && pi.length === p.rows.length ? alignIds(p.rows, pi, t.rows, gen) : t.rows.map(() => gen()));
  }
  return out;
}

// ---- ordering without conflicts ------------------------------------------------------------------
// Every ordered list (table rows, the tables themselves, collections, item lists) stores one key per entry,
// `pos:<list>|<id>` = a position string. Two people inserting at the same time write different keys, so they do not conflict;
// the order is "by position, then by id". Positions are fractional strings (insert between two neighbours without touching them).
const ALPHA = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const BASE = ALPHA.length;
const ix = (ch: string) => ALPHA.indexOf(ch);

/** a string strictly between a and b (a may be '', b may be null = no upper bound); never ends in '0' */
export function between(a: string, b: string | null): string {
  if (b !== null) {
    let n = 0;
    while ((a[n] ?? '0') === b[n]) n++;
    if (n > 0) return b.slice(0, n) + between(a.slice(n), b.slice(n));
  }
  const da = a ? ix(a[0]) : 0;
  const db = b !== null ? ix(b[0]) : BASE;
  if (db - da > 1) return ALPHA[Math.round((da + db) / 2)];
  if (b !== null && b.length > 1) return b.slice(0, 1);
  return ALPHA[da] + between(a.slice(1), null);
}
/** the next position after `last` for appending at the end: a counter, so long appended runs stay short */
function after(last: string): string {
  if (!last) return '1111';
  const c = last.split('');
  for (let i = c.length - 1; i >= 0; i--) {
    if (c[i] !== 'z') { c[i] = ALPHA[ix(c[i]) + 1]; return c.join(''); }
    c[i] = '1';
  }
  return last + '1';
}

export type Pos = Map<string, Map<string, string>>; // list key -> id -> position

/** Positions for `order`: entries that already have an increasing position keep it; the others get one between their neighbours. */
export function assignPos(order: string[], old: Map<string, string> | undefined): Map<string, string> {
  const out = new Map<string, string>();
  const n = order.length;
  // index of the next entry (after i) that has an old position
  const nextDef = new Array<number>(n + 1).fill(n);
  for (let i = n - 1; i >= 0; i--) nextDef[i] = old?.has(order[i]) ? i : nextDef[i + 1];
  let last = '';
  for (let i = 0; i < n; i++) {
    const p = old?.get(order[i]);
    if (p !== undefined && p > last) { out.set(order[i], p); last = p; continue; }
    let nxt: string | null = null;
    for (let j = nextDef[i + 1]; j < n; j = nextDef[j + 1]) { const pj = old!.get(order[j])!; if (pj > last) { nxt = pj; break; } }
    last = nxt === null ? after(last) : between(last, nxt);
    out.set(order[i], last);
  }
  return out;
}
const posKey = (list: string, id: string) => `pos:${list}|${id}`;
function emitPos(m: Map<string, Json>, pos: Pos, list: string, order: string[]) {
  const p = assignPos(order, pos.get(list));
  pos.set(list, p);
  for (const [id, v] of p) m.set(posKey(list, id), v);
}
/** ids of one list in order, from the shared state */
function readList(posIndex: Map<string, Map<string, string>>, list: string): string[] {
  const g = posIndex.get(list);
  if (!g) return [];
  return [...g].sort((x, y) => (x[1] < y[1] ? -1 : x[1] > y[1] ? 1 : x[0] < y[0] ? -1 : 1)).map((e) => e[0]);
}

type Obj = Record<string, Json>;
const isItems = (v: unknown): v is Obj[] =>
  Array.isArray(v) && v.length > 0 && v.every((x) => x && typeof x === 'object' && !Array.isArray(x) && typeof (x as Obj).id === 'string') && new Set(v.map((x) => (x as Obj).id)).size === v.length;

/** An object is stored as its own key; every list of items that have ids (widgets, slides, elements, filters, ...) is split out into
 *  `<key>/<field>/<id>` (the item, split again) plus positions, so two people can change or add different items of one object. */
function putObj(m: Map<string, Json>, pos: Pos, key: string, o: Obj, depth: number) {
  const base: Obj = {};
  for (const [f, v] of Object.entries(o)) {
    if (depth < 3 && isItems(v)) {
      base[f] = { $split: true };
      const list = `${key}/${enc(f)}`;
      emitPos(m, pos, list, v.map((x) => x.id as string));
      for (const it of v) putObj(m, pos, `${list}/${enc(it.id as string)}`, it, depth + 1);
    } else base[f] = v;
  }
  m.set(key, base);
}
function readObj(state: Map<string, Json>, px: Map<string, Map<string, string>>, key: string): Obj | undefined {
  const base = state.get(key) as Obj | undefined;
  if (!base) return undefined;
  const o: Obj = {};
  for (const [f, v] of Object.entries(base)) {
    if (v && typeof v === 'object' && !Array.isArray(v) && (v as Obj).$split === true) {
      const list = `${key}/${enc(f)}`;
      o[f] = readList(px, list).map((id) => readObj(state, px, `${list}/${enc(id)}`)).filter(Boolean) as Json;
    } else o[f] = v;
  }
  return o;
}

export function flatten(snap: Snap, ids: RowIds, pos: Pos = new Map()): Map<string, Json> {
  const m = flattenSheets(snap.sheets);
  m.delete('book'); // the order of sheets is kept as positions too
  emitPos(m, pos, 'sheets', snap.sheets.map((x) => x.id));
  emitPos(m, pos, 'tbls', snap.tables.map((t) => enc(t.name)));
  for (const t of snap.tables) {
    const rid = ids.get(t.name) ?? [];
    const list = 'tbl:' + enc(t.name);
    m.set(list, { name: t.name, columns: t.columns, cf: (t.cf ?? null) as Json, pk: (t.pk ?? null) as Json, rules: (t.rules ?? null) as Json } as unknown as Json);
    t.rows.forEach((r, i) => { if (rid[i]) m.set(`row:${enc(t.name)}:${rid[i]}`, r as Json); });
    emitPos(m, pos, list, rid.slice(0, t.rows.length));
  }
  for (const c of COLLECTIONS) {
    const list = snap.colls[c] ?? [];
    emitPos(m, pos, 'ord:' + c, list.map((x) => x.id));
    for (const x of list) putObj(m, pos, `obj:${c}:${x.id}`, x as unknown as Record<string, Json>, 0);
  }
  return m;
}

/** Rebuilds everything from the shared state; also returns the row ids and the positions that go with it. */
export function build(state: Map<string, Json>, prev: Snap): { snap: Snap; ids: RowIds; pos: Pos } {
  const pos: Pos = new Map();
  for (const [k, v] of state) {
    if (!k.startsWith('pos:')) continue;
    const bar = k.lastIndexOf('|');
    const list = k.slice(4, bar), id = k.slice(bar + 1);
    (pos.get(list) ?? pos.set(list, new Map()).get(list)!).set(id, v as string);
  }
  const sheets = buildSheets(new Map([...state, ['book', readList(pos, 'sheets').filter((id) => state.has('sheet:' + id))]]), prev.sheets);
  const tables: Table[] = [];
  const ids: RowIds = new Map();
  for (const e of readList(pos, 'tbls')) {
    const meta = state.get('tbl:' + e) as unknown as { name: string; columns: Table['columns']; cf: Table['cf'] | null; pk?: string[] | null; rules?: Table['rules'] | null } | undefined;
    if (!meta) continue;
    const rowIds = readList(pos, 'tbl:' + e).filter((id) => state.has(`row:${e}:${id}`));
    const t: Table = { name: meta.name, columns: meta.columns, rows: rowIds.map((id) => state.get(`row:${e}:${id}`) as Table['rows'][number]) };
    if (meta.cf) t.cf = meta.cf;
    if (meta.pk?.length) t.pk = meta.pk;
    if (meta.rules?.length) t.rules = meta.rules;
    tables.push(t);
    ids.set(meta.name, rowIds);
  }
  const colls: Snap['colls'] = {};
  for (const c of COLLECTIONS) colls[c] = readList(pos, 'ord:' + c).map((id) => readObj(state, pos, `obj:${c}:${id}`) as unknown as { id: string }).filter(Boolean);
  return { snap: { sheets, tables, colls }, ids, pos };
}
