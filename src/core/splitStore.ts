// Incremental auto-save: big tables are stored in chunks of CHUNK rows under their own IndexedDB keys, and only the
// chunks whose rows changed since the last save are written again. A small manifest (everything except table rows)
// is written last, in the same transaction, so a save is all-or-nothing.
import { idbGet, idbWriteMany, parseProjectData, serializeProject } from './storage';
import type { ProjectSnapshot } from './storage';
import type { Cell, Table } from './types';

export const CHUNK = 5000;

export interface SplitManifest {
  format: 'dadepira-split' | 'datadeck-split';
  /** JSON of the project with every table's rows emptied */
  project: string;
  tables: { name: string; rows: number }[];
}

export const isSplitManifest = (v: unknown): v is SplitManifest => !!v && typeof v === 'object' && ((v as SplitManifest).format === 'dadepira-split' || (v as SplitManifest).format === 'datadeck-split');

/** What the database currently holds, per table: the row objects of each stored chunk. */
export type SavedChunks = Map<string, Cell[][][]>;

const chunkKey = (key: string, table: string, i: number) => `${key}:c:${table}:${i}`;
const same = (a: Cell[][], b: Cell[][]) => {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
};

/** Writes only what changed. Returns the number of chunks written, or -1 on failure. */
export async function saveSplit(key: string, snap: ProjectSnapshot, saved: SavedChunks): Promise<number> {
  const puts: [string, unknown][] = [];
  const deletes: string[] = [];
  const next: SavedChunks = new Map();
  for (const t of snap.tables) {
    const n = Math.max(1, Math.ceil(t.rows.length / CHUNK));
    const old = saved.get(t.name) ?? [];
    const cur: Cell[][][] = [];
    for (let i = 0; i < n; i++) {
      const rows = t.rows.slice(i * CHUNK, (i + 1) * CHUNK);
      cur.push(rows);
      if (!old[i] || !same(old[i], rows)) puts.push([chunkKey(key, t.name, i), rows]);
    }
    for (let i = n; i < old.length; i++) deletes.push(chunkKey(key, t.name, i));
    next.set(t.name, cur);
  }
  for (const [name, old] of saved) if (!next.has(name)) for (let i = 0; i < old.length; i++) deletes.push(chunkKey(key, name, i));
  const manifest: SplitManifest = {
    format: 'dadepira-split',
    project: serializeProject({ ...snap, tables: snap.tables.map((t): Table => ({ ...t, rows: [] })) }),
    tables: snap.tables.map((t) => ({ name: t.name, rows: t.rows.length })),
  };
  puts.push([key, manifest]);
  if (!(await idbWriteMany(puts, deletes))) return -1;
  saved.clear();
  for (const [k, v] of next) saved.set(k, v);
  return puts.length - 1;
}

/** Reads a manifest and its chunks back into a project. `saved` is filled so the next save only writes real changes. */
export async function loadSplit(key: string, m: SplitManifest, saved: SavedChunks): Promise<ProjectSnapshot> {
  const file = JSON.parse(m.project) as { tables: Table[] };
  const loaded = new Map<string, Cell[][]>();
  for (const t of file.tables) {
    const info = m.tables.find((x) => x.name === t.name);
    const n = Math.max(1, Math.ceil((info?.rows ?? 0) / CHUNK));
    const chunks: Cell[][][] = [];
    for (let i = 0; i < n; i++) chunks.push((await idbGet<Cell[][]>(chunkKey(key, t.name, i))) ?? []);
    t.rows = chunks.flat();
    saved.set(t.name, chunks);
    loaded.set(t.name, t.rows);
  }
  return parseProjectData(file);
}
