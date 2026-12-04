// Live link between the open workbook and a shared project folder (see docs/COLLAB.md).
// Local edits: every change of `sheets` in the store is diffed against what we last mirrored and sent as ONE transaction.
// Remote edits: a timer polls the folder; when new transactions arrive the workbook is rebuilt from the merged state.
import { useSyncExternalStore } from 'react';
import { PERMISSION, Replica } from '../core/collab/merge';
import type { Rejected, Txn } from '../core/collab/merge';
import { makeAuthorize, permOf } from '../core/collab/permissions';
import type { Perm } from '../core/collab/permissions';
import { appendTxn, poll, readPresence, refresh, writePresence, writeSnapshot } from '../core/collab/secure';
import type { Problem, Session } from '../core/collab/secure';
import { commitDiff, reapply } from '../core/collab/sheetSync';
import { COLLECTIONS, build, flatten, newRowId, trackIds } from '../core/collab/projectSync';
import type { Pos, RowIds, Snap } from '../core/collab/projectSync';
import { getState, setState, subscribe } from './store';
import type { AppState } from './store';
import { toast } from './actions';
import { clearUndo } from './undo';
import { sheetActive } from './sheetActive';
import { cellName } from '../core/a1';
import { sheetUndo } from './sheetUndo';

export interface CollabView {
  active: boolean;
  status: 'off' | 'ok' | 'sending' | 'error';
  role: string;
  project: string;
  problems: Problem[];
  rejected: Rejected[];
  /** other members who are active now and where */
  here: { id: string; name: string; sheet?: string; cell?: string }[];
  error: string;
  /** bumps whenever something above changes */
  rev: number;
}

let session: Session | null = null;
let replica: Replica | null = null;
let ids: RowIds = new Map();
let pos: Pos = new Map();
let lastTables: Snap['tables'] = [];
let mirror = new Map<string, import('../core/collab/merge').Json>();
let seen = new Set<string>();
let timer: ReturnType<typeof setInterval> | null = null;
let unsub: (() => void) | null = null;
let applying = false;
let sinceSnapshot = 0;
let tickNo = 0;
const live = new Map<string, { n: number; at: number }>();
const SNAP_EVERY = 300;
/** packs the log into one bundle once enough new files have piled up (writers only; failures are harmless) */
async function maybeSnapshot(n: number) {
  sinceSnapshot += n;
  if (sinceSnapshot < SNAP_EVERY || !session || (session.role !== 'admin' && session.role !== 'editor')) return;
  sinceSnapshot = 0;
  try { await writeSnapshot(session); } catch { /* try again later */ }
}
let queue: Promise<void> = Promise.resolve();
let notified = new Set<string>();
let view: CollabView = { active: false, status: 'off', role: '', project: '', problems: [], rejected: [], here: [], error: '', rev: 0 };
const listeners = new Set<() => void>();
const set = (p: Partial<CollabView>) => { view = { ...view, ...p, rev: view.rev + 1 }; listeners.forEach((l) => l()); };

export const collabView = () => view;
export function useCollab(): CollabView {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => view, () => view);
}
export const collabSession = () => session;
export function setCollabSession(s: Session) { session = s; set({ role: s.role }); }

function send(t: Txn) {
  const s = session!;
  set({ status: 'sending' });
  queue = queue.then(async () => {
    try { await appendTxn(s, t); set({ status: 'ok', error: '' }); }
    catch (e) { set({ status: 'error', error: String((e as Error).message || e) }); }
  });
}

const ACTIVE: Record<string, keyof AppState> = { queries: 'activeQueryId', dashboards: 'activeDashboardId', presentations: 'activePresentationId', reports: 'activeReportId', forms: 'activeFormId', apps: 'activeAppId', surveys: 'activeSurveyId', decisions: 'activeDecisionId' };
const snapNow = (): Snap => {
  const st = getState() as unknown as Record<string, { id: string }[]>;
  const colls: Snap['colls'] = {};
  for (const c of COLLECTIONS) colls[c] = st[c] ?? [];
  return { sheets: getState().sheets, tables: getState().tables, colls };
};
/** the current project as shared keys; row ids follow the edits made since the last call */
function mirrorNow() {
  const snap = snapNow();
  ids = trackIds(lastTables, ids, snap.tables, () => newRowId(session?.me.id ?? 'x'));
  lastTables = snap.tables;
  return flatten(snap, ids, pos);
}

function applyRemote() {
  const { snap, ids: nids, pos: npos } = build(replica!.view().state, snapNow());
  applying = true;
  try {
    ids = nids;
    pos = npos;
    lastTables = snap.tables;
    sheetUndo.clear();
    clearUndo();
    const st = getState() as unknown as Record<string, unknown>;
    const patch: Record<string, unknown> = { sheets: snap.sheets, tables: snap.tables, tablesVersion: getState().tablesVersion + 1 };
    for (const c of COLLECTIONS) {
      patch[c] = snap.colls[c];
      const a = ACTIVE[c];
      if (a && !snap.colls[c].some((x) => x.id === st[a])) patch[a] = snap.colls[c][0]?.id ?? null;
    }
    if (!snap.sheets.some((x) => x.id === getState().activeSheetId)) patch.activeSheetId = snap.sheets[0]?.id ?? null;
    if (getState().selectedTable && !snap.tables.some((t) => t.name === getState().selectedTable)) patch.selectedTable = snap.tables[0]?.name ?? null;
    setState(patch as Partial<AppState>);
    mirror = flatten(snapNow(), ids, pos);
  } finally { applying = false; }
}

function onLocalChange() {
  if (applying || !replica || !session) return;
  const next = mirrorNow();
  if (session.role === 'viewer') {
    if (JSON.stringify([...next]) !== JSON.stringify([...mirror])) { toast('error', 'You have read-only access to this shared project. / دسترسی شما فقط‌خواندنی است.'); applyRemote(); }
    return;
  }
  const t = commitDiff(replica, mirror, next, 'edit');
  mirror = next;
  if (t && replica.view().rejected.some((r) => r.txn.id === t.id && r.keys.includes(PERMISSION))) {
    toast('error', 'You are not allowed to change that part of the project (permissions set by the admin). / مجاز به تغییر این بخش نیستید (دسترسی را مدیر تعیین کرده).', 6000);
    queueMicrotask(applyRemote);
    return;
  }
  if (t) send(t);
}

async function presenceTick() {
  const s = session;
  if (!s) return;
  try {
    const a = sheetActive.get();
    const sh = getState().sheets.find((x) => x.id === a?.sheetId);
    if (tickNo % 2 === 0) await writePresence(s, { sheet: sh?.name, cell: a ? cellName(a.r, a.c) : undefined }, Date.now());
    const now = Date.now();
    const others = await readPresence(s);
    for (const p of others) { const o = live.get(p.id); if (!o || o.n !== p.n) live.set(p.id, { n: p.n, at: now }); }
    const here = others.filter((p) => now - (live.get(p.id)?.at ?? 0) < 20_000).map(({ id, name, sheet, cell }) => ({ id, name, sheet, cell }));
    if (JSON.stringify(here) !== JSON.stringify(view.here)) set({ here });
  } catch { /* presence is only a convenience */ }
}

async function tick() {
  if (!session || !replica) return;
  tickNo++;
  void presenceTick();
  try {
    try { session = await refresh(session); } catch (e) { set({ error: String((e as Error).message), status: 'error' }); return; }
    const p = await poll(session, seen);
    seen = p.seen;
    const n = replica.receive(p.txns);
    void maybeSnapshot(p.txns.length);
    set({ role: session.role, problems: p.problems.length ? p.problems : view.problems });
    if (n) {
      applyRemote();
      const rej = replica.myRejected();
      const fresh = rej.filter((r) => !notified.has(r.txn.id) && !r.keys.includes(PERMISSION));
      const denied = rej.filter((r) => r.keys.includes(PERMISSION) && !notified.has(r.txn.id));
      for (const r of denied) notified.add(r.txn.id);
      if (denied.length) toast('error', 'You are not allowed to change that part of the project (permissions set by the admin); your change was not kept. / مجاز به تغییر این بخش نیستید (دسترسی را مدیر تعیین کرده)؛ تغییر شما نگه داشته نشد.', 7000);
      for (const r of fresh) notified.add(r.txn.id);
      set({ rejected: rej.filter((r) => !dismissed.has(r.txn.id) && !r.keys.includes(PERMISSION)) });
      if (fresh.length) toast('error', 'Someone else changed the same cells first: your edit was not applied (see Share ▸ Rejected edits). / ویرایش شما اعمال نشد چون کس دیگری زودتر همان سلول‌ها را تغییر داده (اشتراک ◂ ویرایش‌های ردشده).', 7000);
    }
    if (view.status === 'error') set({ status: 'ok', error: '' });
  } catch (e) { set({ status: 'error', error: String((e as Error).message || e) }); }
}
const dismissed = new Set<string>();

/** Starts syncing. `create`: this workbook becomes the project's first content. Otherwise the shared content replaces the local sheets. */
export async function startCollab(s: Session, create: boolean, projectName: string): Promise<void> {
  stopCollab();
  session = s;
  replica = new Replica(s.me.id, makeAuthorize(s.manifest.adminId));
  notified = new Set();
  seen = new Set();
  const p = await poll(s, seen);
  seen = p.seen;
  replica.receive(p.txns);
  sinceSnapshot = 0;
  void maybeSnapshot(p.txns.length);
  if (create) {
    mirror = new Map();
    ids = new Map(); pos = new Map(); lastTables = [];
    const all = mirrorNow();
    const keys = [...all.keys()];
    const CH = 2000;
    for (let i = 0; i < keys.length; i += CH) {
      const part = new Map(keys.slice(i, i + CH).map((k) => [k, all.get(k)!]));
      const t = commitDiff(replica, new Map(), part, 'initial content');
      if (t) await appendTxn(s, t);
      for (const [k, v] of part) mirror.set(k, v);
    }
  } else { ids = new Map(); pos = new Map(); lastTables = []; applyRemote(); }
  set({ active: true, status: 'ok', role: s.role, project: projectName, problems: p.problems, rejected: [], here: [], error: '' });
  unsub = subscribe(onLocalChange);
  timer = setInterval(() => { void tick(); }, 3000);
}

export function stopCollab(): void {
  if (timer) clearInterval(timer);
  if (unsub) unsub();
  timer = null; unsub = null; session = null; replica = null;
  set({ active: false, status: 'off', role: '', project: '', problems: [], rejected: [], here: [], error: '' });
  live.clear();
}

export const syncNow = () => tick();

/** Re-applies an edit that lost a conflict on top of what is there now. */
export function reapplyRejected(id: string): void {
  if (!replica || !session) return;
  const r = replica.myRejected().find((x) => x.txn.id === id);
  if (!r) return;
  const t = reapply(replica, r.txn.writes, 're-applied');
  dismissed.add(id);
  if (t) send(t);
  applyRemote();
  set({ rejected: replica.myRejected().filter((x) => !dismissed.has(x.txn.id)) });
}
export function dismissRejected(id: string): void {
  dismissed.add(id);
  set({ rejected: view.rejected.filter((x) => x.txn.id !== id) });
}

/** highest Lamport time of any transaction by this member (a revoked member's later transactions are ignored) */
export const lastLamportOf = (id: string): number => Math.max(0, ...(replica?.all() ?? []).filter((t) => t.client === id).map((t) => t.lamport));

/** current permissions (empty = everybody may edit everything) */
export const currentPerm = (): Perm => (replica ? permOf(replica.view().state) : { sheets: {} });
/** Admin only: replaces the permissions for everybody. */
export function setPermissions(perm: Perm): void {
  if (!replica || !session || session.role !== 'admin') return;
  const t = replica.begin('permissions').set('perm', perm as never).commit();
  if (t) send(t);
  set({});
}
