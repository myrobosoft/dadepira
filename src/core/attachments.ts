// Attachment columns (type 'file'): the cell holds a readable list of file names ("a.pdf; b.png"), so SQL, CSV and
// Excel exports show names. The bytes live in Table.files, keyed by the exact (unique) name in the cell.
import type { Cell, Table } from './types';

export const ATTACH_MAX_BYTES = 3 * 1024 * 1024;
export const ATTACH_MAX_FILES = 5;
export const ATTACH_SEP = '; ';

export interface StoredFile { type: string; data: string }
export interface NewFile { name: string; type: string; data: string; size: number }
export type AttachError = 'too_big' | 'too_many' | 'bad_col' | 'bad_cell';
export type AttachResult = { ok: true; table: Table; names: string[] } | { ok: false; error: AttachError; name?: string };

/** Names in a cell, in order. */
export function parseNames(v: Cell | undefined): string[] {
  if (v === null || v === undefined) return [];
  return String(v).split(';').map((s) => s.trim()).filter(Boolean);
}

/** A file name safe to keep inside a "; "-separated cell: no separators, control or path characters. */
export function cleanName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? name;
  const s = base.replace(/[;\u0000-\u001f]/g, '_').replace(/\s+/g, ' ').trim();
  return (s || 'file').slice(0, 120);
}

/** Makes `name` unique among `taken` by inserting " (2)", " (3)"… before the extension. */
export function uniqueName(name: string, taken: Iterable<string>): string {
  const set = new Set(taken);
  if (!set.has(name)) return name;
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : '';
  for (let i = 2; ; i++) {
    const c = `${stem} (${i})${ext}`;
    if (!set.has(c)) return c;
  }
}

/** Every file name that some cell of a 'file' column still points at. */
export function referencedNames(t: Table): Set<string> {
  const out = new Set<string>();
  t.columns.forEach((c, ci) => {
    if (c.type !== 'file') return;
    for (const r of t.rows) for (const n of parseNames(r[ci])) out.add(n);
  });
  return out;
}

/** Drops stored files no cell refers to any more (after a row or cell was deleted). Returns the same table if nothing changed. */
export function gcFiles(t: Table): Table {
  if (!t.files) return t;
  const used = referencedNames(t);
  const keys = Object.keys(t.files);
  if (keys.every((k) => used.has(k))) return t;
  const files: Record<string, StoredFile> = {};
  for (const k of keys) if (used.has(k)) files[k] = t.files[k];
  const { files: _drop, ...rest } = t;
  void _drop;
  return keys.some((k) => used.has(k)) ? { ...rest, files } : rest;
}

/** Adds files to one cell. Refuses (without changing anything) when a file is too big or the cell would hold too many. */
export function addFiles(t: Table, row: number, col: number, add: NewFile[]): AttachResult {
  if (t.columns[col]?.type !== 'file') return { ok: false, error: 'bad_col' };
  if (row < 0 || row >= t.rows.length) return { ok: false, error: 'bad_cell' };
  const cur = parseNames(t.rows[row][col]);
  if (cur.length + add.length > ATTACH_MAX_FILES) return { ok: false, error: 'too_many' };
  for (const f of add) if (f.size > ATTACH_MAX_BYTES) return { ok: false, error: 'too_big', name: f.name };
  const files: Record<string, StoredFile> = { ...(t.files ?? {}) };
  const names = [...cur];
  for (const f of add) {
    const n = uniqueName(cleanName(f.name), Object.keys(files));
    files[n] = { type: f.type, data: f.data };
    names.push(n);
  }
  const rows = t.rows.slice();
  rows[row] = rows[row].map((v, i) => (i === col ? names.join(ATTACH_SEP) : v));
  return { ok: true, table: { ...t, rows, files }, names };
}

/** Removes one file from a cell (and its bytes, if no other cell shares the name). */
export function removeFile(t: Table, row: number, col: number, name: string): Table {
  const names = parseNames(t.rows[row]?.[col]).filter((n) => n !== name);
  const rows = t.rows.slice();
  rows[row] = rows[row].map((v, i) => (i === col ? (names.length ? names.join(ATTACH_SEP) : null) : v));
  return gcFiles({ ...t, rows });
}

/** Size of one stored file, from its base64 payload (the "data:...;base64," prefix is not counted). */
export function fileBytes(f: StoredFile): number {
  const i = f.data.indexOf(',');
  const b64 = i >= 0 ? f.data.slice(i + 1) : f.data;
  const pad = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - pad);
}

/** Total stored bytes (approx., from the base64 length) — shown in the UI. */
export function filesBytes(t: Table): number {
  let n = 0;
  for (const f of Object.values(t.files ?? {})) n += fileBytes(f);
  return n;
}

export function humanSize(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
