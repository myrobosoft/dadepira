// App version and the (optional, opt-in) update check against GitHub Releases. Pure functions: no DOM, no store.
declare const __APP_VERSION__: string | undefined;
declare const __APP_REPO__: string | undefined;

/** Injected by Vite from package.json (see vite.config.ts). */
export const APP_VERSION: string = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0-dev';
/** "owner/repo" on GitHub, from package.json "repository" or the DADEPIRA_REPO environment variable at build time. Empty = update check not configured. */
export const UPDATE_REPO: string = typeof __APP_REPO__ === 'string' ? __APP_REPO__ : '';

interface Parsed { n: [number, number, number]; pre: string[] }

export function parseVersion(s: string): Parsed | null {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(String(s).trim());
  if (!m) return null;
  return { n: [Number(m[1]), Number(m[2]), Number(m[3])], pre: m[4] ? m[4].split('.') : [] };
}

/** Semantic-version comparison (1.0.0-beta < 1.0.0). Returns null when either side is not a version. */
export function compareVersions(a: string, b: string): -1 | 0 | 1 | null {
  const x = parseVersion(a), y = parseVersion(b);
  if (!x || !y) return null;
  for (let i = 0; i < 3; i++) if (x.n[i] !== y.n[i]) return x.n[i] < y.n[i] ? -1 : 1;
  if (!x.pre.length && !y.pre.length) return 0;
  if (!x.pre.length) return 1;
  if (!y.pre.length) return -1;
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    const p = x.pre[i], q = y.pre[i];
    if (p === undefined) return -1;
    if (q === undefined) return 1;
    if (p === q) continue;
    const pn = /^\d+$/.test(p), qn = /^\d+$/.test(q);
    if (pn && qn) return Number(p) < Number(q) ? -1 : 1;
    if (pn) return -1;
    if (qn) return 1;
    return p < q ? -1 : 1;
  }
  return 0;
}

/** "https://github.com/owner/repo(.git)", "git+https://…", "github:owner/repo" or "owner/repo" → "owner/repo"; anything else → "". */
export function normalizeRepo(s: string | undefined | null): string {
  if (!s) return '';
  const t = String(s).trim().replace(/^git\+/, '').replace(/\.git$/, '').replace(/\/+$/, '');
  const m = /^(?:https?:\/\/github\.com\/|git@github\.com:|github:)?([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/.exec(t);
  return m ? `${m[1]}/${m[2]}` : '';
}

export type UpdateResult =
  | { state: 'unconfigured' }
  | { state: 'none' } // the repository has no release yet
  | { state: 'current'; latest: string }
  | { state: 'new'; latest: string; url: string; notes: string }
  | { state: 'error'; message: string };

type FetchLike = (url: string, init?: Record<string, unknown>) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

/** Asks GitHub for the latest published release. Sends nothing but the request itself (no cookies, no referrer, no project data). */
export async function checkForUpdate(opts: { repo: string; current: string; fetchFn: FetchLike }): Promise<UpdateResult> {
  const repo = normalizeRepo(opts.repo);
  if (!repo) return { state: 'unconfigured' };
  try {
    const res = await opts.fetchFn(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
    });
    if (res.status === 404) return { state: 'none' };
    if (!res.ok) return { state: 'error', message: `HTTP ${res.status}` };
    const j = (await res.json()) as { tag_name?: unknown; html_url?: unknown; body?: unknown; draft?: unknown; prerelease?: unknown };
    const tag = typeof j.tag_name === 'string' ? j.tag_name : '';
    if (!parseVersion(tag) || j.draft === true) return { state: 'none' };
    const latest = tag.replace(/^v/, '');
    const cmp = compareVersions(latest, opts.current);
    if (cmp === null || cmp <= 0) return { state: 'current', latest };
    const url = typeof j.html_url === 'string' && j.html_url.startsWith(`https://github.com/${repo}/`) ? j.html_url : `https://github.com/${repo}/releases`;
    const notes = typeof j.body === 'string' ? j.body.trim().slice(0, 600) : '';
    return { state: 'new', latest, url, notes };
  } catch (e) {
    return { state: 'error', message: e instanceof Error ? e.message : String(e) };
  }
}

export const DAY_MS = 24 * 3600 * 1000;
/** Automatic check: only when switched on, at most once a day. */
export function shouldAutoCheck(enabled: boolean, lastMs: number, nowMs: number): boolean {
  return enabled && (!Number.isFinite(lastMs) || lastMs <= 0 || nowMs - lastMs >= DAY_MS || nowMs < lastMs);
}
