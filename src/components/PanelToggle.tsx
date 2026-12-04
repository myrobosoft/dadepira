import { useSyncExternalStore } from 'react';

const KEY = 'dd-collapsed-panels';
let state: Record<string, boolean> = {};
try {
  const raw = localStorage.getItem(KEY);
  if (raw) state = JSON.parse(raw) as Record<string, boolean>;
} catch {
  /* storage unavailable: panels just start open */
}
const subs = new Set<() => void>();

/** Phones / small tablets: side panels start collapsed (the sidebar menu stays) until the user opens them. */
const narrow = (): boolean => {
  try {
    return window.matchMedia('(max-width: 800px)').matches;
  } catch {
    return false;
  }
};
const isCollapsed = (id: string): boolean => (id in state ? !!state[id] : id !== 'nav' && narrow());

function toggle(id: string) {
  state = { ...state, [id]: !isCollapsed(id) };
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* ignore */
  }
  subs.forEach((f) => f());
}

/** Collapsed state of a side panel (remembered between sessions). */
export function usePanel(id: string): [boolean, () => void] {
  const c = useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => isCollapsed(id),
  );
  return [c, () => toggle(id)];
}

/** Class names for a grid container, one `c-<id>` per collapsed panel. */
export function usePanelClasses(ids: string[]): string {
  const s = useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => ids.map((i) => (isCollapsed(i) ? '1' : '0')).join(''),
  );
  return ids.filter((_, i) => s[i] === '1').map((i) => `c-${i}`).join(' ');
}

/**
 * Small handle that sits on the edge of a side panel. The container must be `position: relative` and define
 * `--pw-<id>` (the panel width, 0 when collapsed) in CSS.
 */
export function PanelToggle({ id, side, label }: { id: string; side: 'start' | 'end'; label: string }) {
  const [collapsed, flip] = usePanel(id);
  const pointsBack = (side === 'start') !== collapsed;
  return (
    <button
      className={`panel-toggle ${side}${pointsBack ? ' flip' : ''}`}
      style={side === 'start' ? { insetInlineStart: `calc(var(--pw-${id}) - 1px)` } : { insetInlineEnd: `calc(var(--pw-${id}) - 1px)` }}
      aria-label={label}
      title={label}
      aria-expanded={!collapsed}
      data-testid={`panel-toggle-${id}`}
      onClick={flip}
    >
      <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M4 2l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </button>
  );
}
