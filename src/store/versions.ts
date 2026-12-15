// Storage side of automatic versions (core/versions.ts has the policy). Everything stays in this browser's IndexedDB,
// next to the auto-save, and is deleted together with it.
import { idbGet, idbWriteMany, serializeProject } from '../core/storage';
import type { ProjectSnapshot } from '../core/storage';
import { packText, unpackText } from '../core/standalone';
import { DEFAULT_INTERVAL_MIN, INTERVALS, MAX_AUTO_CHARS, autoDue, newVersionId, pruneVersions, signature } from '../core/versions';
import type { VersionMeta, VersionReason } from '../core/versions';
import { getState } from './store';
import type { AppState } from './store';

const INTERVAL_KEY = 'dadepira.versionsEvery';
const indexKey = (key: string) => `${key}:v:index`;
const dataKey = (key: string, id: string) => `${key}:v:${id}`;

export function getInterval(): number {
  try {
    const v = Number(localStorage.getItem(INTERVAL_KEY));
    return (INTERVALS as readonly number[]).includes(v) && localStorage.getItem(INTERVAL_KEY) !== null ? v : DEFAULT_INTERVAL_MIN;
  } catch { return DEFAULT_INTERVAL_MIN; }
}
export function setIntervalMin(m: number): void {
  try { localStorage.setItem(INTERVAL_KEY, String(m)); } catch { /* storage blocked */ }
}

export function stateSnapshot(cur: AppState): ProjectSnapshot {
  return {
    name: cur.projectName, tables: cur.tables, relations: cur.relations, queries: cur.queries, layout: cur.layout, dashboards: cur.dashboards,
    presentations: cur.presentations, reports: cur.reports, forms: cur.forms, apps: cur.apps, surveys: cur.surveys, decisions: cur.decisions,
    sheets: cur.sheets, themes: cur.themes, functions: cur.functions, access: cur.accessConfig ?? undefined,
  };
}

/** Versions never hold a password-protected project's plain text. */
export const versionsAllowed = (): boolean => getState().autosaveOn && !getState().protectedProject;

export async function listVersions(key: string): Promise<VersionMeta[]> {
  const v = await idbGet<VersionMeta[]>(indexKey(key));
  return Array.isArray(v) ? v.sort((a, b) => b.at - a.at) : [];
}

let chain: Promise<unknown> = Promise.resolve();
const serial = <T,>(fn: () => Promise<T>): Promise<T> => { const p = chain.then(fn, fn); chain = p.catch(() => undefined); return p; };

/** Stores the current project as a version (no-op when identical to the newest one). Returns the new meta or null. */
export function takeVersion(key: string, reason: VersionReason, label?: string, force = false): Promise<VersionMeta | null> {
  return serial(async () => {
    if (!versionsAllowed() && reason === 'auto') return null;
    const s = getState();
    const text = serializeProject(stateSnapshot(s));
    if (reason === 'auto' && text.length > MAX_AUTO_CHARS) return null;
    const list = await listVersions(key);
    const sig = signature(text);
    if (!force && list[0]?.sig === sig) return null;
    const now = Date.now();
    const packed = await packText(text);
    const meta: VersionMeta = { id: newVersionId(now), at: now, reason, name: s.projectName, ...(label ? { label } : {}), bytes: packed.length, tables: s.tables.length, rows: s.tables.reduce((n, t) => n + t.rows.length, 0), sig };
    const next = [meta, ...list];
    const drop = pruneVersions(next, now);
    const keep = next.filter((m) => !drop.includes(m.id));
    const ok = await idbWriteMany([[dataKey(key, meta.id), packed], [indexKey(key), keep]], drop.map((id) => dataKey(key, id)));
    return ok ? meta : null;
  });
}

export async function readVersion(key: string, id: string): Promise<string | null> {
  const p = await idbGet<string>(dataKey(key, id));
  return typeof p === 'string' ? unpackText(p) : null;
}

export function deleteVersion(key: string, id: string): Promise<boolean> {
  return serial(async () => {
    const list = await listVersions(key);
    return idbWriteMany([[indexKey(key), list.filter((m) => m.id !== id)]], [dataKey(key, id)]);
  });
}

// ---- automatic scheduling, driven by persistence.ts
let lastAt: number | null = null;
let dirty = false;

/** Call once after the project is loaded: remembers the newest version and stores the opened state as a baseline. */
export async function startVersions(key: string): Promise<void> {
  const list = await listVersions(key);
  lastAt = list[0]?.at ?? null;
  dirty = false;
  if (versionsAllowed() && getInterval() > 0) {
    const m = await takeVersion(key, 'auto');
    if (m) lastAt = m.at;
  }
}
/** Call when the project changed (after the browser copy was written). */
export function noteChange(key: string): void {
  dirty = true;
  if (!versionsAllowed()) return;
  if (!autoDue({ now: Date.now(), lastAt, changed: dirty, intervalMin: getInterval() })) return;
  dirty = false;
  void takeVersion(key, 'auto').then((m) => { if (m) lastAt = m.at; });
}
