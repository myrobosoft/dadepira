// Simple access levels stored with the project. HONEST LIMIT: this is a guard against accidents and casual edits, not
// security. The data is still readable in the file and a technical person can bypass the check. Real secrecy = save the
// project with a password (encryption). Levels: viewer (default when the project opens), entry (can change data, not the
// structure), admin (everything). A PIN unlocks entry or admin.
export type Level = 'viewer' | 'entry' | 'admin';

export interface Cred { salt: string; hash: string }
export interface AccessConfig { v: 1; admin: Cred; entry?: Cred }

export const MIN_PIN = 4;
const ITER = 120_000;

const hex = (b: ArrayBuffer): string => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('');
const fromHex = (h: string): Uint8Array => new Uint8Array((h.match(/../g) ?? []).map((x) => parseInt(x, 16)));

export async function hashPin(pin: string, saltHex: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const salt = fromHex(saltHex);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as unknown as BufferSource, iterations: ITER }, key, 256);
  return hex(bits);
}

export async function makeCred(pin: string): Promise<Cred> {
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)).buffer as ArrayBuffer);
  return { salt, hash: await hashPin(pin, salt) };
}

async function matches(c: Cred | undefined, pin: string): Promise<boolean> {
  if (!c) return false;
  const h = await hashPin(pin, c.salt);
  let d = h.length ^ c.hash.length;
  for (let i = 0; i < Math.min(h.length, c.hash.length); i++) d |= h.charCodeAt(i) ^ c.hash.charCodeAt(i);
  return d === 0;
}

/** The level a PIN unlocks, or null. The admin PIN wins if both PINs are equal. */
export async function unlock(cfg: AccessConfig, pin: string): Promise<Level | null> {
  if (await matches(cfg.admin, pin)) return 'admin';
  if (await matches(cfg.entry, pin)) return 'entry';
  return null;
}

export async function makeConfig(adminPin: string, entryPin?: string): Promise<AccessConfig | { error: 'short' | 'same' }> {
  if (adminPin.length < MIN_PIN || (entryPin !== undefined && entryPin.length > 0 && entryPin.length < MIN_PIN)) return { error: 'short' };
  if (entryPin && entryPin === adminPin) return { error: 'same' };
  return { v: 1, admin: await makeCred(adminPin), ...(entryPin ? { entry: await makeCred(entryPin) } : {}) };
}

/** Accepts only well-formed configs from a file. */
export function normalizeAccess(x: unknown): AccessConfig | undefined {
  const o = x as Partial<AccessConfig> | null;
  const ok = (c: unknown): c is Cred => !!c && typeof (c as Cred).salt === 'string' && typeof (c as Cred).hash === 'string' && /^[0-9a-f]+$/.test((c as Cred).salt) && (c as Cred).hash.length > 0;
  if (!o || !ok(o.admin)) return undefined;
  return { v: 1, admin: o.admin, ...(ok(o.entry) ? { entry: o.entry } : {}) };
}

// ---------------------------------------------------------------- the guard (applied to every store change)
/** everything that is the user's project (changing it is "editing") */
export const DATA_KEYS = ['tables', 'tablesVersion', 'relations', 'queries', 'layout', 'dashboards', 'presentations', 'reports', 'forms', 'apps', 'surveys', 'decisions', 'sheets', 'themes', 'functions', 'projectName'] as const;
/** the parts "entry" may not touch: they define how the project is built */
export const STRUCT_KEYS = ['relations', 'queries', 'layout', 'dashboards', 'presentations', 'reports', 'forms', 'apps', 'surveys', 'decisions', 'sheets', 'themes', 'functions', 'projectName'] as const;

interface TableLike { name: string; columns: unknown; pk?: unknown; rules?: unknown; link?: unknown }

/** Same tables, same columns, same keys: only the rows (and attachments) differ. */
export function sameStructure(a: readonly TableLike[], b: readonly TableLike[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i]) continue;
    if (a[i].name !== b[i].name) return false;
    if (a[i].columns !== b[i].columns && JSON.stringify(a[i].columns) !== JSON.stringify(b[i].columns)) return false;
    if (JSON.stringify(a[i].pk ?? null) !== JSON.stringify(b[i].pk ?? null)) return false;
    if (JSON.stringify(a[i].rules ?? null) !== JSON.stringify(b[i].rules ?? null)) return false;
    if (JSON.stringify(a[i].link ?? null) !== JSON.stringify(b[i].link ?? null)) return false;
  }
  return true;
}

/** Removes from `patch` what `level` may not change. `blocked` tells whether anything was removed. */
export function guardPatch<S extends { tables: readonly TableLike[] }>(level: Level, cur: S, patch: Partial<S>): { patch: Partial<S>; blocked: boolean } {
  if (level === 'admin') return { patch, blocked: false };
  const out: Record<string, unknown> = { ...patch };
  let blocked = false;
  const drop = (k: string) => { if (k in out) { delete out[k]; blocked = true; } };
  if (level === 'viewer') {
    for (const k of DATA_KEYS) {
      if (k === 'tablesVersion') continue;
      if (k in out && (out as Record<string, unknown>)[k] !== (cur as unknown as Record<string, unknown>)[k]) drop(k);
    }
    if (blocked) delete out.tablesVersion;
    return { patch: out as Partial<S>, blocked };
  }
  // entry
  for (const k of STRUCT_KEYS) if (k in out && out[k] !== (cur as unknown as Record<string, unknown>)[k]) drop(k);
  const nt = out.tables as readonly TableLike[] | undefined;
  if (nt && nt !== cur.tables && !sameStructure(cur.tables, nt)) { drop('tables'); delete out.tablesVersion; }
  return { patch: out as Partial<S>, blocked };
}
