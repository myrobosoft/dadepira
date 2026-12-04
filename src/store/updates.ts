// Opt-in update check (GitHub Releases). Nothing is requested unless the user presses "Check" or switches the daily check on.
import { tr } from '../i18n';
import { APP_VERSION, UPDATE_REPO, checkForUpdate, shouldAutoCheck, type UpdateResult } from '../core/version';
import { toast } from './actions';

const K_AUTO = 'dadepira.updateAuto';
const K_LAST = 'dadepira.updateLast';
const K_SEEN = 'dadepira.updateSeen';
const get = (k: string): string | null => { try { return localStorage.getItem(k); } catch { return null; } };
const put = (k: string, v: string): void => { try { localStorage.setItem(k, v); } catch { /* storage blocked */ } };

export const autoUpdateEnabled = (): boolean => get(K_AUTO) === '1';
export const setAutoUpdate = (on: boolean): void => put(K_AUTO, on ? '1' : '0');
export const updateConfigured = (): boolean => !!UPDATE_REPO;

export async function runUpdateCheck(): Promise<UpdateResult> {
  const r = await checkForUpdate({ repo: UPDATE_REPO, current: APP_VERSION, fetchFn: (u, init) => fetch(u, init as RequestInit) });
  if (r.state !== 'error') put(K_LAST, String(Date.now()));
  return r;
}

/** Called once at start: when switched on (and online) checks at most once a day and shows one toast per new version. */
export function startAutoUpdateCheck(): void {
  if (!UPDATE_REPO || typeof navigator === 'undefined' || navigator.onLine === false) return;
  if (!shouldAutoCheck(autoUpdateEnabled(), Number(get(K_LAST)), Date.now())) return;
  setTimeout(() => {
    void runUpdateCheck().then((r) => {
      if (r.state === 'new' && get(K_SEEN) !== r.latest) { put(K_SEEN, r.latest); toast('info', tr('update.toast', { v: r.latest }), 10000); }
    });
  }, 4000);
}

/** Web build: tell the user when a new service worker took over, so the open page can be reloaded. */
export function watchServiceWorkerUpdates(): void {
  const sw = typeof navigator !== 'undefined' ? navigator.serviceWorker : undefined;
  if (!sw) return;
  const had = !!sw.controller;
  let shown = false;
  sw.addEventListener('controllerchange', () => {
    if (!had || shown) return; // first install is not an update
    shown = true;
    toast('info', tr('update.reload'), 15000);
  });
}
