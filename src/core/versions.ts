// Automatic versions of the open project, kept in this browser only (never uploaded).
// Pure policy here (when to take one, which to keep); storage is in store/versions.ts.
export type VersionReason = 'auto' | 'manual' | 'before-restore';

export interface VersionMeta {
  id: string;
  /** ms since epoch */
  at: number;
  reason: VersionReason;
  label?: string;
  /** project name at that time (a new project replaces the old one in the same browser slot) */
  name: string;
  /** size of the stored text (compressed when it was big) */
  bytes: number;
  tables: number;
  rows: number;
  /** cheap fingerprint of the project text, so an unchanged project is not stored twice */
  sig: string;
}

export const INTERVALS = [0, 5, 10, 30, 60] as const;
export const DEFAULT_INTERVAL_MIN = 10;
/** projects bigger than this (characters of JSON) are not versioned automatically */
export const MAX_AUTO_CHARS = 30_000_000;
export const MAX_TOTAL_BYTES = 150 * 1024 * 1024;
export const MAX_MANUAL = 30;
const H = 3_600_000;
const D = 24 * H;

/** FNV-1a over the whole text: fast, good enough to tell "same" from "changed". */
export function signature(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return `${(h >>> 0).toString(16)}-${text.length}`;
}

/** An automatic version is due when the project changed since the last one and the interval has passed. */
export function autoDue(o: { now: number; lastAt: number | null; changed: boolean; intervalMin: number }): boolean {
  if (o.intervalMin <= 0 || !o.changed) return false;
  return o.lastAt === null || o.now - o.lastAt >= o.intervalMin * 60_000;
}

/**
 * Which versions to keep. Manual ones (and "before restore") are kept (newest 30).
 * Automatic ones thin out with age: every one of the last 2 hours (max 8), then one per hour up to a day,
 * then one per day up to 14 days. Finally the total size is capped by dropping the oldest automatic ones.
 * Returns the ids to delete.
 */
export function pruneVersions(list: VersionMeta[], now: number, maxBytes = MAX_TOTAL_BYTES): string[] {
  const del = new Set<string>();
  const byNew = [...list].sort((a, b) => b.at - a.at);
  const manual = byNew.filter((v) => v.reason !== 'auto');
  manual.slice(MAX_MANUAL).forEach((v) => del.add(v.id));
  const autos = byNew.filter((v) => v.reason === 'auto');
  const seenSlot = new Set<string>();
  let recent = 0;
  for (const v of autos) {
    const age = now - v.at;
    if (age > 14 * D) { del.add(v.id); continue; }
    if (age <= 2 * H) { if (++recent > 8) del.add(v.id); continue; }
    const slot = age <= D ? `h${Math.floor(v.at / H)}` : `d${Math.floor(v.at / D)}`;
    if (seenSlot.has(slot)) del.add(v.id);
    else seenSlot.add(slot);
  }
  let total = byNew.filter((v) => !del.has(v.id)).reduce((s, v) => s + v.bytes, 0);
  for (const v of [...autos].reverse()) {
    if (total <= maxBytes) break;
    if (del.has(v.id)) continue;
    del.add(v.id);
    total -= v.bytes;
  }
  return [...del];
}

export const newVersionId = (now: number, n = Math.floor(Math.random() * 1e6)): string => `${now.toString(36)}${n.toString(36)}`;

/** "5 minutes ago" in English or Persian. */
export function ago(ms: number, fa: boolean): string {
  const m = Math.max(0, Math.round(ms / 60_000));
  const L = (en: string, f: string) => (fa ? f : en);
  if (m < 1) return L('just now', 'همین الان');
  if (m < 60) return fa ? `${m} دقیقه پیش` : `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return fa ? `${h} ساعت پیش` : `${h} h ago`;
  const d = Math.round(h / 24);
  return fa ? `${d} روز پیش` : `${d} d ago`;
}
