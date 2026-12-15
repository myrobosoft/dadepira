import { COL_TYPES } from './types';
import { normalizeAccess } from './access';
import type { AccessConfig } from './access';
import type { Survey } from './survey';
import type { DecisionDef } from './mcdm/decision';
import { normalizeDecision } from './mcdm/decision';
import { normalizeJdate } from './typeDetect';
import type { Sheet } from './sheet';
import type { CustomFn } from './udf';
import type { AppDef, DeckTheme, Dashboard, Form, Presentation, ProjectFile, Report, QueryDef, Relation, Table, TablePos } from './types';

// ------------------------------------------------------------ project file

export interface ProjectSnapshot {
  name: string;
  tables: Table[];
  relations: Relation[];
  queries: QueryDef[];
  layout: Record<string, TablePos>;
  dashboards: Dashboard[];
  presentations: Presentation[];
  reports: Report[];
  forms: Form[];
  apps: AppDef[];
  themes: DeckTheme[];
  sheets: Sheet[];
  /** custom JavaScript functions */
  functions?: CustomFn[];
  surveys?: Survey[];
  decisions?: DecisionDef[];
  access?: AccessConfig;
  /** where a single-item export starts */
  open?: { view: 'dashboard' | 'present' | 'apps' | 'forms'; id: string; kiosk?: boolean; lock?: boolean };
}

export function serializeProject(s: ProjectSnapshot): string {
  const file: ProjectFile = {
    format: 'dadepira-project',
    version: 1,
    name: s.name,
    savedAt: new Date().toISOString(),
    tables: s.tables,
    relations: s.relations,
    queries: s.queries,
    layout: s.layout,
    dashboards: s.dashboards,
    presentations: s.presentations,
    reports: s.reports,
    forms: s.forms,
    apps: s.apps,
    themes: s.themes,
    sheets: s.sheets,
    functions: s.functions?.length ? s.functions : undefined,
    surveys: s.surveys?.length ? s.surveys : undefined,
    decisions: s.decisions?.length ? s.decisions : undefined,
    access: s.access,
    open: s.open,
  };
  return JSON.stringify(file);
}

export class ProjectFormatError extends Error {}

/** Parses and sanity-checks a project file. Throws ProjectFormatError when it is not one of ours. */
export function parseProject(text: string): ProjectSnapshot {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ProjectFormatError('not json');
  }
  return parseProjectData(data);
}

/** Same checks as parseProject for an already-parsed object (used by the chunked auto-save loader). */
export function parseProjectData(data: unknown): ProjectSnapshot {
  const f = data as Partial<ProjectFile> | null;
  if (!f || (f.format !== 'dadepira-project' && f.format !== 'datadeck-project')) throw new ProjectFormatError('not a dadepira project');
  if (f.version !== 1) throw new ProjectFormatError('unsupported version');
  if (!Array.isArray(f.tables)) throw new ProjectFormatError('tables missing');

  const tables: Table[] = f.tables.map((t) => {
    if (!t || typeof t.name !== 'string' || !Array.isArray(t.columns) || !Array.isArray(t.rows)) {
      throw new ProjectFormatError('bad table');
    }
    for (const c of t.columns) {
      if (typeof c.name !== 'string' || !COL_TYPES.includes(c.type)) throw new ProjectFormatError('bad column');
    }
    const w = t.columns.length;
    const rows = t.rows.map((r) => {
      if (!Array.isArray(r)) throw new ProjectFormatError('bad row');
      const out = new Array(w);
      for (let i = 0; i < w; i++) { const v = r[i]; out[i] = typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' ? v : null; }
      return out;
    });
    return migrateJalali({ ...t, rows });
  });
  const o = (f as { open?: { view?: string; id?: unknown; kiosk?: unknown; lock?: unknown } }).open;
  const open = o && ['dashboard', 'present', 'apps', 'forms'].includes(o.view ?? '') && typeof o.id === 'string' ? { view: o.view as 'dashboard' | 'present' | 'apps' | 'forms', id: o.id, ...(o.kiosk === true ? { kiosk: true } : {}), ...(o.kiosk === true && o.lock === true ? { lock: true } : {}) } : undefined;
  return {
    open,
    access: normalizeAccess((f as { access?: unknown }).access),
    name: typeof f.name === 'string' && f.name.trim() ? f.name : 'Untitled',
    tables,
    relations: Array.isArray(f.relations) ? f.relations : [],
    queries: Array.isArray(f.queries) ? f.queries : [],
    layout: f.layout && typeof f.layout === 'object' ? f.layout : {},
    dashboards: Array.isArray(f.dashboards) ? f.dashboards : [],
    presentations: Array.isArray(f.presentations) ? f.presentations : [],
    reports: Array.isArray(f.reports) ? f.reports : [],
    forms: Array.isArray(f.forms) ? f.forms : [],
    surveys: Array.isArray(f.surveys) ? f.surveys.filter((x) => x && typeof x.id === 'string' && typeof x.table === 'string' && Array.isArray(x.questions)) : [],
    decisions: Array.isArray(f.decisions) ? f.decisions.filter((x) => x && typeof x.id === 'string' && Array.isArray(x.alts) && Array.isArray(x.crit)).map((x) => normalizeDecision(x)) : [],
    apps: Array.isArray(f.apps) ? f.apps : [],
    themes: Array.isArray(f.themes) ? f.themes : [],
    sheets: Array.isArray(f.sheets) ? f.sheets.filter((x) => x && typeof x.name === 'string' && Array.isArray(x.data)) : [],
    functions: Array.isArray(f.functions) ? f.functions.filter((x) => x && typeof x.name === 'string' && typeof x.code === 'string').map((x) => ({ id: String(x.id ?? x.name), name: x.kind === 'macro' || x.kind === 'lib' ? x.name : x.name.toUpperCase(), code: x.code, desc: typeof x.desc === 'string' ? x.desc : undefined, kind: x.kind === 'macro' || x.kind === 'lib' ? x.kind : undefined, onAdd: x.kind === 'macro' && typeof x.onAdd === 'string' ? x.onAdd : undefined })) : [],
  };
}

/** Older projects kept Jalali dates in a Gregorian "date" column: convert those columns to the Jalali type (canonical text). */
function migrateJalali(t: Table): Table {
  let out = t;
  t.columns.forEach((c, i) => {
    if (c.type !== 'date') return;
    const vals = t.rows.map((r) => r[i]).filter((v) => v !== null && v !== undefined && v !== '');
    if (!vals.length || !vals.every((v) => typeof v === 'string' && normalizeJdate(v) !== null)) return;
    out = {
      ...out,
      columns: out.columns.map((x, k) => (k === i ? { ...x, type: 'jdate' as const } : x)),
      rows: out.rows.map((r) => {
        const v = r[i];
        if (typeof v !== 'string') return r;
        const copy = r.slice();
        copy[i] = normalizeJdate(v);
        return copy;
      }),
    };
  });
  return out;
}

// ----------------------------------------------------------- IndexedDB (auto-save)

import { copyLegacyDb } from './migrateBrand';

const DB_NAME = 'dadepira';
const STORE = 'kv';

let dbPromise: Promise<IDBDatabase> | null = null;
function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => {
      req.result.onclose = () => (dbPromise = null);
      void copyLegacyDb(req.result, STORE).then(() => resolve(req.result));
    };
    req.onerror = () => reject(req.error);
  });
  dbPromise.catch(() => (dbPromise = null));
  return dbPromise;
}

/** Writes several keys (and deletes others) in ONE transaction: all or nothing. */
export async function idbWriteMany(puts: [string, unknown][], deletes: string[] = []): Promise<boolean> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      const os = tx.objectStore(STORE);
      for (const [k, v] of puts) os.put(v, k);
      for (const k of deletes) os.delete(k);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    return true;
  } catch {
    return false;
  }
}

export async function idbGet<T>(key: string): Promise<T | undefined> {
  try {
    const db = await openDb();
    return await new Promise<T | undefined>((resolve, reject) => {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(key);
      req.onsuccess = () => resolve(req.result as T | undefined);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return undefined;
  }
}

export async function idbSet(key: string, value: unknown): Promise<boolean> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    return true;
  } catch {
    return false;
  }
}

/** Removes one project's auto-save: its manifest and all its table chunks. Other projects' keys are left alone. */
export async function idbDeleteProject(key: string): Promise<boolean> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      const os = tx.objectStore(STORE);
      const req = os.getAllKeys();
      req.onsuccess = () => {
        for (const k of req.result) if (typeof k === 'string' && (k === key || k.startsWith(`${key}:c:`) || k.startsWith(`${key}:v:`))) os.delete(k);
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    return true;
  } catch {
    return false;
  }
}
