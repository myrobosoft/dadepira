import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ButtonHTMLAttributes, KeyboardEvent, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';
import type { IconName } from './Icon';
import { useSx } from './sheet/sxText';

/**
 * Ribbon: one tab strip under the top bar. Every page (and the app itself) contributes tabs with
 * <RibbonTab>; only the active tab's buttons are in the page, grouped by <RibbonGroup>.
 * A tab renders its children through a portal into the shared panel, so buttons keep their own
 * state and dialogs next to the code that owns them.
 */
interface TabInfo { id: string; label: string; order: number }
/** A ready-made tab strip + panel that belongs to an embedded editor; the ribbon hosts them instead of the editor showing its own. */
export interface Foreign { tabs: HTMLElement; panel: HTMLElement }
const FID = '__editor';
interface Ctx {
  tabs: TabInfo[];
  active: string;
  slot: HTMLElement | null;
  aside: HTMLElement | null;
  foreign: Foreign | null;
  setForeign: (f: Foreign | null) => void;
  collapsed: boolean;
  /** the ribbon is folded, but a tab was clicked: its panel floats over the page until you click elsewhere */
  peek: boolean;
  /** the panel is on screen (unfolded, or floating) */
  open: boolean;
  /** a click on a tab: switches tab; while folded the panel only floats instead of unfolding the ribbon for good */
  activate: (id: string) => void;
  closePeek: () => void;
  setSlot: (el: HTMLElement | null) => void;
  setAside: (el: HTMLElement | null) => void;
  setActive: (id: string) => void;
  setCollapsed: (v: boolean) => void;
  register: (t: TabInfo) => () => void;
}

const RibbonCtx = createContext<Ctx | null>(null);
const KEY = 'dd-ribbon';

function loadPrefs(): { tab?: string; collapsed?: boolean } {
  let p: { tab?: string; collapsed?: boolean } = {};
  try { p = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { /* no saved choice */ }
  // a short screen (a laptop, a phone on its side) is folded until the person chooses otherwise: the work area matters more
  if (p.collapsed === undefined && typeof window !== 'undefined' && window.innerHeight > 0 && window.innerHeight < 700) p.collapsed = true;
  return p;
}
function savePrefs(p: { tab?: string; collapsed?: boolean }) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* private mode: the ribbon just forgets */ }
}

export function RibbonProvider({ children }: { children: ReactNode }) {
  const [tabs, setTabs] = useState<TabInfo[]>([]);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [aside, setAside] = useState<HTMLElement | null>(null);
  const [foreign, setForeign] = useState<Foreign | null>(null);
  const [pref, setPref] = useState(loadPrefs);
  const [peek, setPeek] = useState(false);
  const colRef = useRef(false);
  colRef.current = !!pref.collapsed;

  const register = useCallback((t: TabInfo) => {
    setTabs((cur) => [...cur.filter((x) => x.id !== t.id), t].sort((a, b) => a.order - b.order || a.id.localeCompare(b.id)));
    return () => setTabs((cur) => cur.filter((x) => x.id !== t.id));
  }, []);

  const active = tabs.some((t) => t.id === pref.tab) ? (pref.tab as string) : tabs[0]?.id ?? '';
  const setActive = useCallback((id: string) => setPref((p) => { const n = { ...p, tab: id, collapsed: false }; savePrefs(n); return n; }), []);
  const setCollapsed = useCallback((v: boolean) => { setPeek(false); setPref((p) => { const n = { ...p, collapsed: v }; savePrefs(n); return n; }); }, []);
  const closePeek = useCallback(() => setPeek(false), []);
  const activate = useCallback((id: string) => {
    if (!colRef.current) { setActive(id); return; }
    setPref((p) => ({ ...p, tab: id })); // folded: remember the tab, but do not unfold
    setPeek(true);
  }, [setActive]);

  const value = useMemo<Ctx>(() => ({ tabs, active, slot, aside, foreign, setForeign, collapsed: !!pref.collapsed, peek, open: !pref.collapsed || peek, activate, closePeek, setSlot, setAside, setActive, setCollapsed, register }), [tabs, active, slot, aside, foreign, pref.collapsed, peek, activate, closePeek, setActive, setCollapsed, register]);
  return <RibbonCtx.Provider value={value}>{children}</RibbonCtx.Provider>;
}

/** The visible strip and panel; place it once, under the top bar. */
export function Ribbon() {
  const c = useContext(RibbonCtx);
  const s = useSx();
  const tabsHost = useRef<HTMLSpanElement>(null);
  const panelHost = useRef<HTMLDivElement | null>(null);
  const fTabs = c?.foreign?.tabs;
  const fPanel = c?.foreign?.panel;
  const activate = c?.activate;
  // the editor's tab strip sits in the ribbon's own strip; clicking one of its tabs makes the editor's panel the visible one
  useEffect(() => {
    const host = tabsHost.current;
    if (!host || !fTabs) return;
    const holder = document.createElement('div');
    holder.className = 'wd-app rb-foreign-tabs';
    holder.appendChild(fTabs);
    host.appendChild(holder);
    const pick = (e: Event) => { if ((e.target as HTMLElement).closest('.wd-tab')) activate?.(FID); };
    holder.addEventListener('click', pick, true);
    return () => { holder.removeEventListener('click', pick, true); holder.remove(); };
  }, [fTabs, activate]);
  const showPanel = !!c && !!fPanel && c.active === FID && c.open && !!c.slot;
  const slotEl = c?.slot ?? null;
  useEffect(() => {
    if (!showPanel || !slotEl || !fPanel) return;
    const holder = document.createElement('div');
    holder.className = 'wd-app rb-foreign-panel';
    holder.appendChild(fPanel);
    slotEl.appendChild(holder);
    panelHost.current = holder;
    return () => { holder.remove(); panelHost.current = null; };
  }, [showPanel, slotEl, fPanel]);
  // while the editor's tab is not the active one its panel must not stay behind inside the page (that would be a second ribbon):
  // take it out of the page; the editor keeps its own reference to it and it is put back into the ribbon when its tab is opened
  useEffect(() => {
    if (fPanel && !showPanel) fPanel.remove();
  }, [fPanel, showPanel]);
  const peeking = !!c?.peek;
  const closePeek = c?.closePeek;
  useEffect(() => {
    if (!peeking || !closePeek) return;
    const down = (e: Event) => {
      const el = e.target as HTMLElement | null;
      // clicks in the ribbon itself, or in a pop-up / dialog opened from it, keep the panel
      if (el?.closest('.ribbon, .wd-pop, .shape-pop, .shape-veil, .modal, .modal-backdrop, [role="dialog"], [role="menu"], [role="listbox"]')) return;
      closePeek();
    };
    const key = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') closePeek(); };
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', down, true); document.removeEventListener('keydown', key); };
  }, [peeking, closePeek]);
  if (!c) return null;
  const visible = c.tabs.filter((t) => t.id !== FID);
  const onKey = (e: KeyboardEvent) => {
    const i = visible.findIndex((t) => t.id === c.active);
    const rtl = document.documentElement.dir === 'rtl';
    const next = e.key === 'ArrowRight' ? (rtl ? -1 : 1) : e.key === 'ArrowLeft' ? (rtl ? 1 : -1) : 0;
    if (!next) return;
    e.preventDefault();
    const t = visible[(i + next + visible.length) % visible.length];
    if (t) { c.setActive(t.id); document.getElementById(`rb-tab-${t.id}`)?.focus(); }
  };
  return (
    <div className={`ribbon${c.collapsed ? ' collapsed' : ''}${c.peek ? ' peeking' : ''}`} data-testid="ribbon">
      <div className="rb-tabs" role="tablist" aria-label={s('Ribbon', 'نوار ابزار')} onKeyDown={onKey}>
        {visible.map((t) => (
          <button
            key={t.id}
            id={`rb-tab-${t.id}`}
            type="button"
            role="tab"
            className={`rb-tab${t.id === c.active ? ' active' : ''}`}
            aria-selected={t.id === c.active && c.open}
            aria-controls="rb-panel"
            tabIndex={t.id === c.active ? 0 : -1}
            data-testid={`rb-tab-${t.id}`}
            onClick={() => (t.id === c.active && !c.collapsed ? c.setCollapsed(true) : t.id === c.active && c.peek ? c.closePeek() : c.activate(t.id))}
          >
            {t.label}
          </button>
        ))}
        <span className={`rb-ftabs${c.active === FID ? '' : ' idle'}`} ref={tabsHost} />
        <span className="rb-fill" />
        <span className="rb-aside" ref={c.setAside} />
        <button type="button" className="rb-fold" data-testid="rb-fold" aria-expanded={!c.collapsed} title={c.collapsed ? s('Show the ribbon', 'نمایش نوار ابزار') : s('Hide the ribbon', 'جمع کردن نوار ابزار')} aria-label={c.collapsed ? s('Show the ribbon', 'نمایش نوار ابزار') : s('Hide the ribbon', 'جمع کردن نوار ابزار')} onClick={() => c.setCollapsed(!c.collapsed)}>
          <Icon name={c.collapsed ? 'chevronDown' : 'chevronUp'} size={15} />
        </button>
      </div>
      {c.open && <div className={`rb-body${c.collapsed ? ' peek' : ''}`} id="rb-panel" role="tabpanel" aria-labelledby={`rb-tab-${c.active}`} ref={c.setSlot} />}
    </div>
  );
}

/** A tab. Lower `order` sits further to the start; pages use 10–90, the app itself 100+. */
export function RibbonTab({ id, label, order = 50, fit, children }: { id: string; label: string; order?: number; fit?: boolean; children: ReactNode }) {
  const c = useContext(RibbonCtx);
  const register = c?.register;
  useEffect(() => (register ? register({ id, label, order }) : undefined), [register, id, label, order]);
  if (!c || c.active !== id || !c.slot || !c.open) return null;
  return createPortal(<div className={`rb-panel${fit ? ' fit' : ''}`} key={id}>{children}</div>, c.slot);
}

/**
 * An embedded editor that brings its own tab strip and panel (the report editor): the ribbon shows them in place of the editor's own,
 * so the page has one ribbon. It sits first, so it is the tab the page opens on.
 */
export function RibbonForeign({ tabs, panel, expect = true }: { tabs: HTMLElement | null; panel: HTMLElement | null; expect?: boolean }) {
  const c = useContext(RibbonCtx);
  const register = c?.register;
  const setForeign = c?.setForeign;
  // the tab is reserved from the moment the page opens (so the ribbon does not jump when the editor finishes loading),
  // unless the page says no editor is coming (`expect` false, e.g. a form in fill mode)
  useEffect(() => (register && expect ? register({ id: FID, label: '', order: 5 }) : undefined), [register, expect]);
  useEffect(() => {
    if (!setForeign || !tabs || !panel) return;
    setForeign({ tabs, panel });
    return () => setForeign(null);
  }, [setForeign, tabs, panel]);
  return null;
}

/** Buttons that stay visible on every tab (undo / redo): they sit at the end of the tab strip. */
export function RibbonAside({ children }: { children: ReactNode }) {
  const c = useContext(RibbonCtx);
  if (!c?.aside) return null;
  return createPortal(children, c.aside);
}

export function RibbonGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="rb-group" role="group" aria-label={label}>
      <div className="rb-items">{children}</div>
      <div className="rb-glabel">{label}</div>
    </div>
  );
}

/** A ribbon button: icon (or a glyph such as ↶) above its label. */
export function RibbonBtn({ icon, glyph, label, small, children, className, ...rest }: { icon?: IconName; glyph?: string; label: string; small?: boolean; children?: ReactNode } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className={`rb-btn${small ? ' small' : ''}${className ? ` ${className}` : ''}`} title={rest.title ?? label} {...rest}>
      <span className="rb-ico" aria-hidden="true">{icon ? <Icon name={icon} size={small ? 16 : 20} /> : glyph}</span>
      <span className="rb-lbl">{label}</span>
      {children}
    </button>
  );
}
