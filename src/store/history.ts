// Separate undo history for each part of the app (dashboards, apps, presentations, queries, relations).
// A history watches a few slices of the state; whenever one changes by a normal action the previous value is remembered.
import { useSyncExternalStore } from 'react';
import { getState, setState, subscribe } from './store';
import type { AppState } from './store';

export type Section = 'dashboards' | 'apps' | 'presentations' | 'queries' | 'relations' | 'surveys' | 'decisions';

interface Def {
  keys: (keyof AppState)[];
  /** state key holding the open item; reset when undo removes it */
  active?: { id: keyof AppState; list: keyof AppState };
}
const DEFS: Record<Section, Def> = {
  dashboards: { keys: ['dashboards'], active: { id: 'activeDashboardId', list: 'dashboards' } },
  apps: { keys: ['apps'], active: { id: 'activeAppId', list: 'apps' } },
  presentations: { keys: ['presentations', 'themes'], active: { id: 'activePresentationId', list: 'presentations' } },
  queries: { keys: ['queries'], active: { id: 'activeQueryId', list: 'queries' } },
  relations: { keys: ['relations'] },
  surveys: { keys: ['surveys'], active: { id: 'activeSurveyId', list: 'surveys' } },
  decisions: { keys: ['decisions'], active: { id: 'activeDecisionId', list: 'decisions' } },
};

type Slices = Partial<Record<keyof AppState, unknown>>;
interface H { past: Slices[]; future: Slices[]; known: Slices; lastPush: number }
const LIMIT = 50;
const MERGE_MS = 700;
const hist = {} as Record<Section, H>;
let version = 0;
const watchers = new Set<() => void>();
const bump = () => { version++; watchers.forEach((w) => w()); };
let restoring = false;
let wasHydrated = false;

const pick = (s: AppState, keys: (keyof AppState)[]): Slices => Object.fromEntries(keys.map((k) => [k, s[k]]));
const same = (a: Slices, b: Slices) => Object.keys(a).every((k) => a[k as keyof AppState] === b[k as keyof AppState]);

function init(): void {
  const s = getState();
  (Object.keys(DEFS) as Section[]).forEach((id) => { hist[id] = { past: [], future: [], known: pick(s, DEFS[id].keys), lastPush: 0 }; });
}
init();

subscribe(() => {
  const s = getState();
  if (s.hydrated !== wasHydrated) { wasHydrated = s.hydrated; clearHistories(); return; }
  if (!s.hydrated || restoring) return;
  let changed = false;
  for (const id of Object.keys(DEFS) as Section[]) {
    const h = hist[id];
    const now = pick(s, DEFS[id].keys);
    if (same(now, h.known)) continue;
    const t = Date.now();
    if (t - h.lastPush > MERGE_MS || h.past.length === 0) {
      h.past.push(h.known);
      if (h.past.length > LIMIT) h.past.shift();
    }
    h.lastPush = t;
    h.future = [];
    h.known = now;
    changed = true;
  }
  if (changed) bump();
});

/** Forget all histories (a project was opened). */
export function clearHistories(): void {
  init();
  bump();
}

function apply(id: Section, slices: Slices): void {
  restoring = true;
  try {
    setState((cur) => {
      const patch: Partial<AppState> = { ...(slices as Partial<AppState>) };
      const a = DEFS[id].active;
      if (a) {
        const list = (slices[a.list] ?? cur[a.list]) as { id: string }[];
        if (!list.some((x) => x.id === cur[a.id])) (patch as Record<string, unknown>)[a.id as string] = list[0]?.id ?? null;
      }
      return patch;
    });
  } finally {
    restoring = false;
  }
  hist[id].known = pick(getState(), DEFS[id].keys);
}

export function undoSection(id: Section): boolean {
  const h = hist[id];
  const prev = h.past.pop();
  if (!prev) return false;
  h.future.push(h.known);
  h.lastPush = 0;
  apply(id, prev);
  bump();
  return true;
}

export function redoSection(id: Section): boolean {
  const h = hist[id];
  const next = h.future.pop();
  if (!next) return false;
  h.past.push(h.known);
  h.lastPush = 0;
  apply(id, next);
  bump();
  return true;
}

export function useSectionHistory(id: Section): { undo: number; redo: number } {
  useSyncExternalStore((l) => { watchers.add(l); return () => { watchers.delete(l); }; }, () => version);
  return { undo: hist[id].past.length, redo: hist[id].future.length };
}
