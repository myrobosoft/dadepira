// Maps a workbook (Sheet[]) onto the shared key/value state of merge.ts and back.
//   book              -> ordered list of sheet ids
//   sheet:<id>        -> everything about a sheet except cells and cell formats (name, widths, rules, charts ...)
//   cell:<id>:<r>:<c> -> raw text of a non-empty cell
//   fmt:<id>:<r>:<c>  -> format of a cell
import type { Sheet } from '../sheet';
import type { Json, Write, Replica } from './merge';

const HEAVY = new Set(['data', 'fmt', 'history']);

export const cellKey = (id: string, r: number, c: number) => `cell:${id}:${r}:${c}`;
export const fmtKey = (id: string, r: number, c: number) => `fmt:${id}:${r}:${c}`;

/** The whole workbook as shared keys. */
export function flatten(sheets: Sheet[]): Map<string, Json> {
  const m = new Map<string, Json>();
  m.set('book', sheets.map((s) => s.id));
  for (const s of sheets) {
    const meta: Record<string, Json> = {};
    for (const [k, v] of Object.entries(s)) if (!HEAVY.has(k) && v !== undefined) meta[k] = v as Json;
    m.set('sheet:' + s.id, meta);
    s.data.forEach((row, r) => row.forEach((v, c) => { if (v !== '' && v != null) m.set(cellKey(s.id, r, c), v); }));
    for (const [k, f] of Object.entries(s.fmt ?? {})) {
      const [r, c] = k.split(',');
      if (f && Object.keys(f).length) m.set(fmtKey(s.id, +r, +c), f as unknown as Json);
    }
  }
  return m;
}

const same = (a: Json | undefined, b: Json | undefined) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** Keys that differ between two flattened workbooks (value undefined = removed). */
export function diff(before: Map<string, Json>, after: Map<string, Json>): { key: string; value: Json | undefined }[] {
  const out: { key: string; value: Json | undefined }[] = [];
  for (const [k, v] of after) if (!same(before.get(k), v)) out.push({ key: k, value: v });
  for (const k of before.keys()) if (!after.has(k)) out.push({ key: k, value: undefined });
  return out;
}

/** Applies a diff to the replica as one transaction (null when nothing changed). */
export function commitDiff(r: Replica, before: Map<string, Json>, after: Map<string, Json>, note?: string) {
  const d = diff(before, after);
  if (!d.length) return null;
  const b = r.begin(note);
  for (const x of d) b.set(x.key, x.value);
  return b.commit();
}

/** Rebuilds the sheets from the shared state. Local-only things (history) are carried over from `prev` by sheet id. */
export function build(state: Map<string, Json>, prev: Sheet[] = []): Sheet[] {
  const ids = (state.get('book') as string[] | undefined) ?? [];
  const old = new Map(prev.map((s) => [s.id, s]));
  const sheets: Sheet[] = [];
  for (const id of ids) {
    const meta = state.get('sheet:' + id) as Record<string, Json> | undefined;
    if (!meta) continue;
    sheets.push({ ...(meta as unknown as Sheet), id, data: [], fmt: {}, history: old.get(id)?.history });
  }
  const byId = new Map(sheets.map((s) => [s.id, s]));
  for (const [k, v] of state) {
    if (k.startsWith('cell:')) {
      const [, id, r, c] = k.split(':');
      const s = byId.get(id);
      if (!s) continue;
      const ri = +r, ci = +c;
      while (s.data.length <= ri) s.data.push([]);
      const row = s.data[ri];
      while (row.length <= ci) row.push('');
      row[ci] = String(v);
    } else if (k.startsWith('fmt:')) {
      const [, id, r, c] = k.split(':');
      const s = byId.get(id);
      if (s) s.fmt[`${r},${c}`] = v as never;
    }
  }
  for (const s of sheets) {
    const w = Math.max(s.cols ?? 0, ...s.data.map((r) => r.length));
    for (let r = 0; r < Math.max(s.rows ?? 0, s.data.length); r++) {
      const row = s.data[r] ?? (s.data[r] = []);
      while (row.length < w) row.push('');
    }
  }
  return sheets;
}

/** Re-applies an aborted transaction on top of the current state: every write is redone with the current version as its base. */
export function reapply(r: Replica, writes: Write[], note?: string) {
  const b = r.begin(note);
  for (const w of writes) b.set(w.key, w.value);
  return b.commit();
}
