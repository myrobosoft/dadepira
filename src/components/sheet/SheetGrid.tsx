import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent as RKeyboardEvent, MouseEvent as RMouseEvent, PointerEvent as RPointerEvent, ReactNode } from 'react';
import { colName, isErr, normRect, rectContains } from '../../core/a1';
import type { Rect } from '../../core/a1';
import { tableLook } from '../../core/tables';
import { linkOf } from '../../core/keys';
import { groupCollapsed, borderSides, fmtKey, mergeAt } from '../../core/sheet';
import type { Sheet, SheetFmt, Workbook } from '../../core/sheet';
import type { CfStyle } from '../../core/sheetRules';
import type { SheetChart } from '../../core/sheetCharts';
import { indexAt } from './layout';
import type { Layout } from './layout';

export interface Sel {
  anchor: { r: number; c: number };
  active: { r: number; c: number };
  rect: Rect;
  /** earlier ranges of a multi-range selection (Ctrl+click / Ctrl+drag); `rect` is the one being extended */
  extra?: Rect[];
}

/** Every range of a (possibly multi-range) selection, the current one last. */
export const allRects = (s: Sel): Rect[] => [...(s.extra ?? []), s.rect];

export interface EditState {
  r: number;
  c: number;
  text: string;
  source: 'cell' | 'bar';
}

export type Hit = { kind: 'cell'; r: number; c: number } | { kind: 'col'; c: number } | { kind: 'row'; r: number } | { kind: 'corner' } | { kind: 'none' };

export interface GridHandle {
  scrollToCell(r: number, c: number): void;
  pageRows(): number;
  focus(): void;
  focusEditor(caret?: number): void;
}

interface Props {
  /** colour cells by role (input / calculation / output) when given */
  roleOf?: (r: number, c: number) => 'input' | 'calc' | 'output' | 'loose';
  /** another member of a shared project is on this cell */
  peerAt?: (r: number, c: number) => { name: string; color: string } | undefined;
  sheet: Sheet;
  wb: Workbook;
  si: number;
  layout: Layout;
  sel: Sel;
  edit: EditState | null;
  /** extra highlighted rect (copy marquee, fill preview) */
  marquee: Rect | null;
  fillPreview: Rect | null;
  /** formula auditing outlines */
  traces?: { rect: Rect; kind: 'prec' | 'dep' }[];
  onSelect: (s: Sel) => void;
  onEditChange: (text: string) => void;
  onEditKey: (e: RKeyboardEvent<HTMLTextAreaElement>) => void;
  onEditBlur: () => void;
  onDoubleClick: (r: number, c: number) => void;
  onContext: (hit: Hit, x: number, y: number) => void;
  onResizeCol: (c: number, w: number) => void;
  onResizeRow: (r: number, h: number) => void;
  onAutoFitCol: (c: number) => void;
  onAutoFitRow: (r: number) => void;
  onFillDone: (src: Rect, dst: Rect, copy?: boolean) => void;
  /** the selection was dragged by its border to a new place (Ctrl held: copy instead of move) */
  onMoveDone?: (src: Rect, dst: Rect, copy: boolean) => void;
  /** text typed into a cell -> the full text of an earlier entry in the same column that starts with it (AutoComplete), or null */
  autoComplete?: (typed: string) => string | null;
  /** Ctrl + mouse wheel / pinch: +1 zoom in, -1 zoom out */
  onZoom?: (dir: 1 | -1) => void;
  /** double-click on the fill handle: fill down as far as the neighbouring column has data */
  onFillDouble?: () => void;
  onGroupToggle?: (g: NonNullable<Sheet['groups']>[number]) => void;
  onFilterButton: (c: number, x: number, y: number) => void;
  /** formula point mode: return true if the event was consumed */
  intercept: (hit: Hit, phase: 'down' | 'move' | 'up', e: { shift: boolean }) => boolean;
  onKeyDown: (e: RKeyboardEvent<HTMLDivElement>) => void;
  onViewport?: (v: { rows: number }) => void;
  /** conditional formatting lookup for the sheet */
  cf?: ((r: number, c: number) => CfStyle | undefined) | null;
  /** true for cells that have a drop-down list (validation) */
  hasDropdown?: (r: number, c: number) => boolean;
  onDropdown?: (r: number, c: number, x: number, y: number) => void;
  /** floating charts */
  charts?: SheetChart[];
  selChart?: string | null;
  /** other selected floating objects (Shift/Ctrl+click) */
  chartExtra?: string[];
  onChartSelect?: (id: string | null, additive?: boolean) => void;
  /** several objects dragged together */
  onChartsMove?: (ids: string[], dx: number, dy: number) => void;
  onChartChange?: (id: string, geo: { x: number; y: number; w: number; h: number }) => void;
  onChartOpen?: (id: string) => void;
  renderChart?: (ch: SheetChart, w: number, h: number) => ReactNode;
}

const ALIGN: Record<string, CSSProperties['textAlign']> = { l: 'left', c: 'center', r: 'right' };

function Spark({ info, w, h }: { info: { type: string; vals: number[]; color?: string }; w: number; h: number }) {
  const v = info.vals;
  if (v.length === 0 || w < 8 || h < 6) return null;
  const col = info.color || 'var(--accent, #2563eb)';
  const lo = Math.min(...v, info.type === 'column' ? 0 : Infinity);
  const hi = Math.max(...v, info.type === 'column' ? 0 : -Infinity);
  const span = hi - lo || 1;
  const X = (i: number) => (v.length === 1 ? w / 2 : 1 + (i * (w - 2)) / (v.length - 1));
  const Y = (x: number) => h - 1 - ((x - lo) / span) * (h - 2);
  let body;
  if (info.type === 'column' || info.type === 'winloss') {
    const bw = Math.max(1, (w / v.length) * 0.7);
    const zero = info.type === 'winloss' ? h / 2 : Y(0);
    body = v.map((x, i) => {
      const cx = (i + 0.5) * (w / v.length);
      if (info.type === 'winloss') return x === 0 ? null : <rect key={i} x={cx - bw / 2} width={bw} y={x > 0 ? h / 2 - h * 0.35 : h / 2} height={h * 0.35} fill={x > 0 ? col : '#e5484d'} />;
      const y = Y(x);
      return <rect key={i} x={cx - bw / 2} width={bw} y={Math.min(y, zero)} height={Math.max(1, Math.abs(zero - y))} fill={x >= 0 ? col : '#e5484d'} />;
    });
  } else {
    const pts = v.map((x, i) => `${X(i).toFixed(1)},${Y(x).toFixed(1)}`).join(' ');
    const mi = v.indexOf(Math.max(...v));
    body = <><polyline points={pts} fill="none" stroke={col} strokeWidth="1.5" strokeLinejoin="round" /><circle cx={X(mi)} cy={Y(v[mi])} r="2" fill={col} /></>;
  }
  return <svg className="sx-spark" width={w} height={h} data-testid="sx-spark" aria-hidden="true">{body}</svg>;
}

export const SheetGrid = forwardRef<GridHandle, Props>(function SheetGrid(p, ref) {
  const { sheet: sh, wb, si, layout: L, sel } = p;
  const scroller = useRef<HTMLDivElement>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const [view, setView] = useState({ w: 800, h: 500 });
  const [scroll, setScroll] = useState({ x: 0, y: 0 });
  const [cdrag, setCdrag] = useState<{ id: string; x: number; y: number; w: number; h: number } | null>(null);
  const [gdelta, setGdelta] = useState<{ ids: string[]; dx: number; dy: number } | null>(null);
  const [guide, setGuide] = useState<{ kind: 'col' | 'row'; pos: number } | null>(null);
  const rtl = sh.rtl;
  const dragRef = useRef<{ kind: 'select' | 'fill' | 'move'; src?: Rect; from?: Hit['kind']; grab?: { r: number; c: number } } | null>(null);
  const propsRef = useRef(p);
  propsRef.current = p;
  const scrollRef = useRef(scroll);
  scrollRef.current = scroll;

  // ---- viewport size
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const measure = () => setView({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    p.onViewport?.({ rows: Math.max(1, Math.floor((view.h - L.headH) / (26 * L.z))) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.h, L.z, L.headH]);

  const onScroll = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    setScroll({ x: Math.abs(el.scrollLeft), y: el.scrollTop });
  }, []);

  // keep the scroll position valid when the sheet shrinks
  useEffect(() => onScroll(), [L.totalW, L.totalH, rtl, onScroll]);

  const bodyW = Math.max(0, view.w - L.headW);
  const bodyH = Math.max(0, view.h - L.headH);

  // ---- coordinate helpers (stage coordinates)
  const xIn = (c: number, edge: 'l' | 'r' = 'l') => {
    const k = edge === 'l' ? c : c + 1;
    return c < L.fc ? L.colX[k] : L.colX[k] - scroll.x - L.frozenW;
  };
  const yIn = (r: number, edge: 't' | 'b' = 't') => {
    const k = edge === 't' ? r : r + 1;
    return r < L.fr ? L.rowY[k] : L.rowY[k] - scroll.y - L.frozenH;
  };
  const stageX = (c: number, edge: 'l' | 'r' = 'l') => L.headW + (c < L.fc ? 0 : L.frozenW) + xIn(c, edge);
  const stageY = (r: number, edge: 't' | 'b' = 't') => L.headH + (r < L.fr ? 0 : L.frozenH) + yIn(r, edge);

  const hitTest = (clientX: number, clientY: number): Hit => {
    const el = scroller.current;
    if (!el) return { kind: 'none' };
    const b = el.getBoundingClientRect();
    let x = rtl ? b.right - clientX : clientX - b.left;
    const y = clientY - b.top;
    if (x < 0 || y < 0) return { kind: 'none' };
    x = Math.max(0, x);
    const inHeadX = x < L.headW;
    const inHeadY = y < L.headH;
    if (inHeadX && inHeadY) return { kind: 'corner' };
    const colContent = x - L.headW < L.frozenW ? x - L.headW : x - L.headW + scroll.x;
    const rowContent = y - L.headH < L.frozenH ? y - L.headH : y - L.headH + scroll.y;
    const c = Math.min(L.cols - 1, indexAt(L.colX, Math.max(0, colContent)));
    const r = Math.min(L.rows - 1, indexAt(L.rowY, Math.max(0, rowContent)));
    if (inHeadY) return { kind: 'col', c };
    if (inHeadX) return { kind: 'row', r };
    return { kind: 'cell', r, c };
  };

  // while dragging, the pointer may leave the grid (status bar, side panels, other windows): keep it on the nearest edge row/column
  // so the selection follows the edge instead of jumping far away or freezing
  const dragHit = (clientX: number, clientY: number): Hit => {
    const el = scroller.current;
    const from = dragRef.current?.from;
    if (!el || !from) return hitTest(clientX, clientY);
    const b = el.getBoundingClientRect();
    const w = el.clientWidth, h = el.clientHeight;
    let x = rtl ? b.right - clientX : clientX - b.left;
    let y = clientY - b.top;
    const minX = from === 'row' ? Math.min(L.headW / 2, Math.max(0, w - 1)) : Math.min(L.headW + 1, Math.max(0, w - 1));
    const minY = from === 'col' ? Math.min(L.headH / 2, Math.max(0, h - 1)) : Math.min(L.headH + 1, Math.max(0, h - 1));
    const maxX = from === 'row' ? minX : Math.max(minX, w - 1), maxY = from === 'col' ? minY : Math.max(minY, h - 1);
    x = Math.min(maxX, Math.max(minX, x));
    y = Math.min(maxY, Math.max(minY, y));
    return hitTest(rtl ? b.right - x : b.left + x, b.top + y);
  };

  const dragHitRef = useRef(dragHit);
  dragHitRef.current = dragHit; // handlers live for the whole drag, so they must always see the current scroll position

  const selFromHit = (hit: Hit, anchor: Sel['anchor'], extend: boolean, base: Sel, add = false): Sel | null => {
    const r = selFromHit0(hit, anchor, extend, base);
    if (!r) return r;
    if (add && !extend) return { ...r, extra: allRects(base) };
    if (extend && base.extra?.length) return { ...r, extra: base.extra };
    return r;
  };
  const selFromHit0 = (hit: Hit, anchor: Sel['anchor'], extend: boolean, base: Sel): Sel | null => {
    switch (hit.kind) {
      case 'cell': {
        const a = extend ? anchor : { r: hit.r, c: hit.c };
        return { anchor: a, active: extend ? base.active : { r: hit.r, c: hit.c }, rect: normRect(a, { r: hit.r, c: hit.c }) };
      }
      case 'col': {
        const a = extend ? anchor : { r: 0, c: hit.c };
        const rc = { r1: 0, r2: L.rows - 1, c1: Math.min(a.c, hit.c), c2: Math.max(a.c, hit.c) };
        return { anchor: { r: 0, c: a.c }, active: extend ? base.active : { r: 0, c: hit.c }, rect: rc };
      }
      case 'row': {
        const a = extend ? anchor : { r: hit.r, c: 0 };
        const rc = { c1: 0, c2: L.cols - 1, r1: Math.min(a.r, hit.r), r2: Math.max(a.r, hit.r) };
        return { anchor: { r: a.r, c: 0 }, active: extend ? base.active : { r: hit.r, c: 0 }, rect: rc };
      }
      case 'corner':
        return { anchor: { r: 0, c: 0 }, active: { r: 0, c: 0 }, rect: { r1: 0, c1: 0, r2: L.rows - 1, c2: L.cols - 1 } };
      default:
        return null;
    }
  };

  // ---- pointer handling
  const onMouseDown = (e: RMouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const t = e.target as HTMLElement;
    if (t === scroller.current || t.closest('[data-nosel]')) return;
    const hit = hitTest(e.clientX, e.clientY);
    if (hit.kind === 'none') return;
    if ((e.ctrlKey || e.metaKey) && hit.kind === 'cell') {
      const url = linkOf(sh.data[hit.r]?.[hit.c] ?? '');
      if (url) { window.open(url, '_blank', 'noopener,noreferrer'); e.preventDefault(); return; }
    }
    const cur = propsRef.current;
    cur.onChartSelect?.(null);
    if (cur.intercept(hit, 'down', { shift: e.shiftKey })) {
      dragRef.current = { kind: 'select', from: hit.kind };
      e.preventDefault();
      startDocDrag();
      return;
    }
    e.preventDefault();
    const add = (e.ctrlKey || e.metaKey) && !e.shiftKey;
    const next = selFromHit(hit, cur.sel.anchor, e.shiftKey, cur.sel, add);
    if (next) cur.onSelect(next);
    dragRef.current = { kind: 'select', from: hit.kind };
    startDocDrag();
    scroller.current?.focus({ preventScroll: true });
  };

  const startFill = (e: RPointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragRef.current = { kind: 'fill', src: propsRef.current.sel.rect };
    startDocDrag();
  };

  const fillTargetRef = useRef<Rect | null>(null);
  const [fillLocal, setFillLocal] = useState<Rect | null>(null);

  /** extends the fill preview to the hovered cell (also re-run while the grid auto-scrolls under a still mouse) */
  function updateFill(hit: Hit) {
    const d = dragRef.current;
    if (!d || d.kind !== 'fill' || !d.src || hit.kind !== 'cell') return;
    const s = d.src;
    // extend in the dominant direction
    const dr = hit.r > s.r2 ? hit.r - s.r2 : hit.r < s.r1 ? hit.r - s.r1 : 0;
    const dc = hit.c > s.c2 ? hit.c - s.c2 : hit.c < s.c1 ? hit.c - s.c1 : 0;
    let dst: Rect | null = null;
    if (Math.abs(dr) >= Math.abs(dc) && dr !== 0) dst = dr > 0 ? { r1: s.r2 + 1, r2: s.r2 + dr, c1: s.c1, c2: s.c2 } : { r1: s.r1 + dr, r2: s.r1 - 1, c1: s.c1, c2: s.c2 };
    else if (dc !== 0) dst = dc > 0 ? { c1: s.c2 + 1, c2: s.c2 + dc, r1: s.r1, r2: s.r2 } : { c1: s.c1 + dc, c2: s.c1 - 1, r1: s.r1, r2: s.r2 };
    fillTargetRef.current = dst;
    setFillLocal(dst);
  }

  const moveTargetRef = useRef<Rect | null>(null);
  const [moveLocal, setMoveLocal] = useState<Rect | null>(null);

  /** pressing the border of the selection starts moving it (Excel: drag the edge; Ctrl copies) */
  const startMove = (e: RPointerEvent) => {
    if (e.button !== 0 || e.pointerType === 'touch') return;
    e.preventDefault();
    e.stopPropagation();
    const src = propsRef.current.sel.rect;
    const hit = dragHitRef.current(e.clientX, e.clientY);
    const grab = hit.kind === 'cell' ? { r: Math.max(src.r1, Math.min(src.r2, hit.r)), c: Math.max(src.c1, Math.min(src.c2, hit.c)) } : { r: src.r1, c: src.c1 };
    dragRef.current = { kind: 'move', src, grab };
    moveTargetRef.current = null;
    startDocDrag();
  };

  /** the rectangle the dragged selection would land on, drawn as a dashed outline */
  function updateMove(hit: Hit) {
    const d = dragRef.current;
    if (!d || d.kind !== 'move' || !d.src || !d.grab || hit.kind !== 'cell') return;
    const s0 = d.src;
    const dr = Math.max(-s0.r1, Math.min(L.rows - 1 - s0.r2, hit.r - d.grab.r));
    const dc = Math.max(-s0.c1, Math.min(L.cols - 1 - s0.c2, hit.c - d.grab.c));
    const dst = dr === 0 && dc === 0 ? null : { r1: s0.r1 + dr, r2: s0.r2 + dr, c1: s0.c1 + dc, c2: s0.c2 + dc };
    moveTargetRef.current = dst;
    setMoveLocal(dst);
  }

  function startDocDrag() {
    const move = (ev: MouseEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const cur = propsRef.current;
      const hit = dragHitRef.current(ev.clientX, ev.clientY);
      autoScroll(ev);
      if (d.kind === 'fill' && d.src) {
        updateFill(hit);
        return;
      }
      if (d.kind === 'move') {
        updateMove(hit);
        return;
      }
      if (cur.intercept(hit, 'move', { shift: ev.shiftKey })) return;
      if (hit.kind === 'none') return;
      const next = selFromHit(hit, cur.sel.anchor, true, cur.sel);
      if (next && (next.rect.r1 !== cur.sel.rect.r1 || next.rect.r2 !== cur.sel.rect.r2 || next.rect.c1 !== cur.sel.rect.c1 || next.rect.c2 !== cur.sel.rect.c2)) cur.onSelect(next);
    };
    const up = (ev: MouseEvent) => {
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', up);
      document.removeEventListener('pointercancel', cancel);
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', up);
      const d = dragRef.current;
      dragRef.current = null;
      stopAuto();
      if (d?.kind === 'move') {
        const dst = moveTargetRef.current;
        moveTargetRef.current = null;
        setMoveLocal(null);
        if (dst && d.src) propsRef.current.onMoveDone?.(d.src, dst, ev.ctrlKey || ev.metaKey);
        return;
      }
      if (d?.kind === 'fill') {
        const dst = fillTargetRef.current;
        fillTargetRef.current = null;
        setFillLocal(null);
        if (dst && d.src) propsRef.current.onFillDone(d.src, dst, ev.ctrlKey || ev.metaKey);
        return;
      }
      propsRef.current.intercept(dragHitRef.current(ev.clientX, ev.clientY), 'up', { shift: ev.shiftKey });
    };
    // the system took the touch over (scrolling, a call…): drop a fill instead of applying it
    const cancel = () => {
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', up);
      document.removeEventListener('pointercancel', cancel);
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', up);
      dragRef.current = null;
      fillTargetRef.current = null;
      setFillLocal(null);
      moveTargetRef.current = null;
      setMoveLocal(null);
      stopAuto();
    };
    // Pointer events cover mouse, pen and finger (a finger sends no mouse events while it drags). A mouse sends both kinds; the
    // second copy of the same position is harmless, and mouse listeners stay for the drags that began with a plain mousedown.
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', cancel);
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
  }

  // auto-scroll while dragging outside the viewport
  const autoRef = useRef<number | null>(null);
  const lastPtr = useRef<{ x: number; y: number } | null>(null);
  function autoScroll(ev: MouseEvent) {
    lastPtr.current = { x: ev.clientX, y: ev.clientY };
    if (autoRef.current !== null) return;
    const tick = () => {
      const el = scroller.current;
      const pt = lastPtr.current;
      if (!el || !pt || !dragRef.current) {
        autoRef.current = null;
        return;
      }
      const b = el.getBoundingClientRect();
      // edges of the visible cells: the scrollbars (on the left in RTL) are not part of them
      const vTop = b.top;
      const vBottom = b.top + el.clientHeight;
      const vLeft = rtl ? b.right - el.clientWidth : b.left;
      const vRight = rtl ? b.right : b.left + el.clientWidth;
      const step = (d: number) => Math.min(80, d / 3 + 6);
      let dx = 0;
      let dy = 0;
      if (pt.y > vBottom - 10) dy = step(pt.y - vBottom + 10);
      else if (pt.y < vTop + L.headH + 4) dy = -step(vTop + L.headH + 4 - pt.y);
      // dx > 0 scrolls toward later columns (to the right in LTR, to the left in RTL), dx < 0 back toward column A
      const toEnd = rtl ? vLeft + 10 : vRight - 10;
      const toStart = rtl ? vRight - L.headW - 4 : vLeft + L.headW + 4;
      if (!rtl && pt.x > toEnd) dx = step(pt.x - toEnd);
      else if (rtl && pt.x < toEnd) dx = step(toEnd - pt.x);
      else if (!rtl && pt.x < toStart) dx = -step(toStart - pt.x);
      else if (rtl && pt.x > toStart) dx = -step(pt.x - toStart);
      if (dx || dy) {
        el.scrollTop += dy;
        el.scrollLeft += rtl ? -dx : dx;
        const hit = dragHitRef.current(pt.x, pt.y);
        const cur = propsRef.current;
        if (dragRef.current.kind === 'fill') updateFill(hit);
        if (dragRef.current.kind === 'move') updateMove(hit);
        if (dragRef.current.kind === 'select' && hit.kind !== 'none') {
          const next = selFromHit(hit, cur.sel.anchor, true, cur.sel);
          if (next) cur.onSelect(next);
        }
      }
      autoRef.current = requestAnimationFrame(tick);
    };
    autoRef.current = requestAnimationFrame(tick);
  }
  function stopAuto() {
    if (autoRef.current !== null) cancelAnimationFrame(autoRef.current);
    autoRef.current = null;
    lastPtr.current = null;
  }
  useEffect(() => stopAuto, []);

  // Ctrl + wheel (also a trackpad pinch) zooms the sheet instead of the whole page
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let acc = 0;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey) || !propsRef.current.onZoom) return;
      e.preventDefault();
      acc += e.deltaY;
      if (Math.abs(acc) < 40) return;
      propsRef.current.onZoom(acc < 0 ? 1 : -1);
      acc = 0;
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // ---- resizing
  const startResize = (kind: 'col' | 'row', idx: number, e: RPointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const start = kind === 'col' ? e.clientX : e.clientY;
    const startSize = kind === 'col' ? L.colX[idx + 1] - L.colX[idx] : L.rowY[idx + 1] - L.rowY[idx];
    const edgePos = kind === 'col' ? stageX(idx, 'r') : stageY(idx, 'b');
    let size = startSize;
    const move = (ev: MouseEvent) => {
      const d = kind === 'col' ? (rtl ? start - ev.clientX : ev.clientX - start) : ev.clientY - start;
      size = Math.max(kind === 'col' ? 24 * L.z : 14 * L.z, startSize + d);
      setGuide({ kind, pos: edgePos + (size - startSize) });
    };
    const up = () => {
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', up);
      document.removeEventListener('pointercancel', up);
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', up);
      setGuide(null);
      if (size !== startSize) (kind === 'col' ? propsRef.current.onResizeCol : propsRef.current.onResizeRow)(idx, Math.round(size / L.z));
    };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', up);
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
  };

  // ---- touch: press and hold a cell, then drag to select a range (a plain drag still scrolls the sheet)
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const block = (e: TouchEvent) => { if (dragRef.current) e.preventDefault(); };
    el.addEventListener('touchmove', block, { passive: false });
    return () => el.removeEventListener('touchmove', block);
  }, []);
  const ctxLater = useRef<{ hit: Hit; x: number; y: number } | null>(null);
  const onPointerDown = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'touch') return;
    const t = e.target as HTMLElement;
    if (t === scroller.current || t.closest('[data-nosel]')) return;
    const x = e.clientX, y = e.clientY;
    const hit0 = hitTest(x, y);
    if (hit0.kind !== 'cell') return;
    let timer: number | undefined;
    const stop = () => { window.clearTimeout(timer); window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', stop); window.removeEventListener('pointercancel', stop); };
    const mv = (ev: PointerEvent) => { if (Math.hypot(ev.clientX - x, ev.clientY - y) > 8) stop(); };
    timer = window.setTimeout(() => {
      stop();
      const cur = propsRef.current;
      const next = selFromHit(hit0, cur.sel.anchor, false, cur.sel, false);
      if (next) cur.onSelect(next);
      dragRef.current = { kind: 'select', from: 'cell' };
      try { navigator.vibrate?.(15); } catch { /* not every device has it */ }
      ctxLater.current = null;
      window.addEventListener('pointerup', (up) => { const c = ctxLater.current; ctxLater.current = null; // the phone's own long-press menu only opens when the finger stayed put: after a drag-select it would just cover the selection
        if (c && Math.hypot(up.clientX - x, up.clientY - y) < 12) propsRef.current.onContext(c.hit, c.x, c.y); }, { once: true });
      startDocDrag();
    }, 350);
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
  };

  // ---- imperative API
  useImperativeHandle(ref, () => ({
    scrollToCell(r, c) {
      const el = scroller.current;
      if (!el) return;
      let nx = scrollRef.current.x;
      let ny = scrollRef.current.y;
      if (c >= L.fc) {
        const left = L.colX[c];
        const right = L.colX[c + 1];
        if (left - L.frozenW < nx) nx = left - L.frozenW;
        else if (right > nx + bodyW) nx = right - bodyW;
      }
      if (r >= L.fr) {
        const top = L.rowY[r];
        const bottom = L.rowY[r + 1];
        if (top - L.frozenH < ny) ny = top - L.frozenH;
        else if (bottom > ny + bodyH) ny = bottom - bodyH;
      }
      nx = Math.max(0, nx);
      ny = Math.max(0, ny);
      if (nx !== scrollRef.current.x) el.scrollLeft = rtl ? -nx : nx;
      if (ny !== scrollRef.current.y) el.scrollTop = ny;
    },
    pageRows: () => Math.max(1, Math.floor(bodyH / (26 * L.z)) - 1),
    focus: () => scroller.current?.focus({ preventScroll: true }),
    focusEditor: (caret) => {
      const ta = editor.current;
      if (!ta) return;
      ta.focus();
      const n = caret ?? ta.value.length;
      ta.setSelectionRange(n, n);
    },
  }));

  // focus the in-cell editor when editing starts from the cell
  useEffect(() => {
    if (p.edit && p.edit.source === 'cell') {
      const ta = editor.current;
      if (ta && document.activeElement !== ta) {
        ta.focus();
        ta.setSelectionRange(ta.value.length, ta.value.length);
      }
    }
  }, [p.edit?.r, p.edit?.c, p.edit?.source, p.edit !== null]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- visible index ranges
  const visCols = (frozen: boolean): [number, number] => {
    if (frozen) return [0, L.fc - 1];
    const a = indexAt(L.colX, scroll.x + L.frozenW);
    const b = Math.min(L.cols - 1, indexAt(L.colX, scroll.x + L.frozenW + bodyW - L.frozenW) + 1);
    return [Math.max(L.fc, a), b];
  };
  const visRows = (frozen: boolean): [number, number] => {
    if (frozen) return [0, L.fr - 1];
    const a = indexAt(L.rowY, scroll.y + L.frozenH);
    const b = Math.min(L.rows - 1, indexAt(L.rowY, scroll.y + L.frozenH + bodyH - L.frozenH) + 1);
    return [Math.max(L.fr, a), b];
  };

  const colRegions = L.fc > 0 ? [true, false] : [false];
  const rowRegions = L.fr > 0 ? [true, false] : [false];

  const side = (x: number): CSSProperties => ({ insetInlineStart: x });

  const cellEl = (r: number, c: number, ox: number, oy: number) => {
    const mg = sh.merges?.length ? mergeAt(sh, r, c) : undefined;
    if (mg && (mg.r1 !== r || mg.c1 !== c)) return null;
    const w = L.colX[(mg ? mg.c2 : c) + 1] - L.colX[c];
    const h = L.rowY[(mg ? mg.r2 : r) + 1] - L.rowY[r];
    if (w === 0 || h === 0) return null;
    const f: SheetFmt | undefined = sh.fmt[fmtKey(r, c)];
    const raw = sh.data[r]?.[c] ?? '';
    let cls = 'sx-cell' + (mg ? ' mg' : '');
    if (p.roleOf && raw !== '') { const k = p.roleOf(r, c); if (k !== 'loose') cls += ' role-' + k; }
    let text = '';
    let kind = 'empty';
    const spilled = raw === '' && wb.spilled(si, r, c);
    if (raw !== '' || spilled) {
      text = wb.text(si, r, c);
      const v = sh.showFormulas && raw[0] === '=' ? raw : wb.get(si, r, c);
      kind = isErr(v) ? 'err' : typeof v === 'number' ? 'num' : typeof v === 'boolean' ? 'bool' : 'text';
      if (kind === 'err') cls += ' err';
    }
    const st: CSSProperties = { ...side(L.colX[c] - ox), top: L.rowY[r] - oy, width: w, height: h };
    const cs = p.cf ? p.cf(r, c) : undefined;
    const tl = sh.tables ? tableLook(sh, r, c) : null;
    if (tl) {
      if (tl.b) st.fontWeight = 700;
      if (tl.fg) st.color = tl.fg;
      if (tl.bg) st.background = tl.bg;
      if (tl.topLine) st.boxShadow = 'inset 0 2px 0 0 var(--text-2)';
    }
    if (f) {
      if (f.b) st.fontWeight = 700;
      if (f.i) st.fontStyle = 'italic';
      if (f.u || f.s) st.textDecoration = `${f.u ? 'underline' : ''} ${f.s ? 'line-through' : ''}`.trim();
      if (f.ff) st.fontFamily = f.ff;
      if (f.va) { st.display = 'flex'; st.alignItems = f.va === 't' ? 'flex-start' : f.va === 'm' ? 'center' : 'flex-end'; }
      if (f.ind) st.paddingInlineStart = 4 + f.ind * 9 * L.z;
      if (f.fg) st.color = f.fg;
      if (f.bg) st.background = f.bg;
      if (f.fs) st.fontSize = f.fs * L.z;
      if (f.wrap) st.whiteSpace = 'pre-wrap';
      const sides = borderSides(f);
      if (sides) {
        const w = (f.bdw ?? 1) * 1;
        const col = f.bdc ?? 'var(--text-2)';
        const sh2: string[] = [];
        if (sides.includes('t')) sh2.push(`inset 0 ${w}px 0 0 ${col}`);
        if (sides.includes('b')) sh2.push(`inset 0 -${w}px 0 0 ${col}`);
        if (sides.includes('l')) sh2.push(`inset ${w}px 0 0 0 ${col}`);
        if (sides.includes('r')) sh2.push(`inset -${w}px 0 0 0 ${col}`);
        st.boxShadow = sh2.join(',');
      }
    }
    if (cs) {
      if (cs.bg) st.background = cs.bg;
      if (cs.fg) st.color = cs.fg;
      if (cs.b) st.fontWeight = 700;
    }
    const al = f?.al ? ALIGN[f.al] : kind === 'num' ? (rtl ? 'right' : 'right') : kind === 'bool' || kind === 'err' ? 'center' : undefined;
    if (al) st.textAlign = al;
    if (f?.va) st.justifyContent = al === 'center' ? 'center' : al === 'right' ? 'flex-end' : al === 'left' ? 'flex-start' : undefined;
    else if (kind === 'text' || kind === 'empty') st.textAlign = 'start';
    const isLink = raw !== '' && raw[0] === '=' && !sh.showFormulas && linkOf(raw) !== null;
    if (isLink) { st.color = '#0563c1'; st.textDecoration = 'underline'; }
    const spark = raw !== '' && raw[0] === '=' && !sh.showFormulas && /^=\s*SPARKLINE\s*\(/i.test(raw) ? wb.sparkAt(si, r, c) : undefined;
    const isImage = raw !== '' && raw[0] === '=' && !sh.showFormulas && /^=\s*IMAGE\s*\(/i.test(raw) && /^(https?:\/\/|data:image\/)/i.test(text);
    const peer = p.peerAt?.(r, c);
    if (peer) { st.outline = `2px solid ${peer.color}`; st.outlineOffset = -2; }
    const filt = sh.filter && r === sh.filter.row && c >= sh.filter.c1 && c <= sh.filter.c2;
    const filtActive = filt && ((sh.filter!.hidden[c]?.length ?? 0) > 0 || !!sh.filter!.linked?.[c] || !!sh.filter!.colors?.[c]);
    return (
      <div key={`${r},${c}`} className={cls} style={st} data-r={r} data-c={c} title={peer?.name} data-peer={peer ? peer.name : undefined}>
        {cs?.bar && <span className="sx-bar" style={{ width: `${cs.bar.pct}%`, background: cs.bar.color }} />}
        {cs?.icon && <span className="sx-icon" style={{ color: cs.icon.color }} aria-hidden data-testid="sx-icon">{cs.icon.glyph}</span>}
        {spark ? <Spark info={spark} w={w - 8} h={h - 6} /> : isImage ? <img className="sx-img" data-testid="sx-img" src={text} alt="" loading="lazy" referrerPolicy="no-referrer" draggable={false} onError={(e) => { e.currentTarget.style.display = 'none'; }} /> : text !== '' && !cs?.icon?.only && <span className="sx-txt" dir="auto">{text}</span>}
        {sh.notes?.[fmtKey(r, c)] !== undefined && <span className="sx-note" title={sh.notes[fmtKey(r, c)]} data-testid="sx-note" />}
        {p.hasDropdown && !p.edit && r === sel.active.r && c === sel.active.c && p.hasDropdown(r, c) && (
          <button type="button" className="sx-dd" data-nosel data-testid="sx-dropdown" aria-label="list" onMouseDown={(e) => { e.stopPropagation(); e.preventDefault(); const b = (e.currentTarget as HTMLElement).getBoundingClientRect(); p.onDropdown?.(r, c, b.left, b.bottom); }}>
            ▾
          </button>
        )}
        {filt && (
          <button type="button" className={`sx-filter${filtActive ? ' on' : ''}`} data-nosel aria-label="filter" onMouseDown={(e) => { e.stopPropagation(); e.preventDefault(); const b = (e.currentTarget as HTMLElement).getBoundingClientRect(); p.onFilterButton(c, b.left, b.bottom); }}>
            ▾
          </button>
        )}
      </div>
    );
  };

  const selRectIn = (rc: Rect, cls: string, cr: [number, number], rr: [number, number], ox: number, oy: number, key: string) => {
    const c1 = Math.max(rc.c1, cr[0]);
    const c2 = Math.min(rc.c2, cr[1]);
    const r1 = Math.max(rc.r1, rr[0]);
    const r2 = Math.min(rc.r2, rr[1]);
    if (c1 > c2 || r1 > r2) return null;
    const x1 = L.colX[c1] - ox;
    const x2 = L.colX[c2 + 1] - ox;
    const y1 = L.rowY[r1] - oy;
    const y2 = L.rowY[r2 + 1] - oy;
    return <div key={key} className={cls} style={{ ...side(x1), top: y1, width: Math.max(0, x2 - x1), height: Math.max(0, y2 - y1) }} />;
  };

  /** the selection can be dragged by its border: one block, no whole rows / columns, not while typing */
  const canMove = !p.edit && !sel.extra?.length && !(sel.rect.c1 === 0 && sel.rect.c2 === L.cols - 1) && !(sel.rect.r1 === 0 && sel.rect.r2 === L.rows - 1) && !!p.onMoveDone;
  const moveStrips = (rc: Rect, cr: [number, number], rr: [number, number], ox: number, oy: number): ReactNode[] => {
    const T = 6; // thickness of the grab zone around each edge (px)
    const x1 = L.colX[rc.c1] - ox;
    const x2 = L.colX[rc.c2 + 1] - ox;
    const y1 = L.rowY[rc.r1] - oy;
    const y2 = L.rowY[rc.r2 + 1] - oy;
    const inC = (c: number) => c >= cr[0] && c <= cr[1];
    const inR = (r: number) => r >= rr[0] && r <= rr[1];
    const out: ReactNode[] = [];
    const strip = (key: string, st: CSSProperties, ns: boolean) => out.push(<div key={key} className={`sx-mv ${ns ? 'ns' : 'ew'}`} data-nosel data-testid={`sx-mv-${key}`} style={st} onPointerDown={startMove} />);
    const w = Math.max(0, x2 - x1);
    const h = Math.max(0, y2 - y1);
    if (inR(rc.r1)) strip('t', { ...side(x1), top: y1 - T / 2, width: w, height: T }, true);
    if (inR(rc.r2)) strip('b', { ...side(x1), top: y2 - T / 2, width: w, height: T }, true);
    if (inC(rc.c1)) strip('l', { ...side(x1 - T / 2), top: y1, width: T, height: h }, false);
    if (inC(rc.c2)) strip('r', { ...side(x2 - T / 2), top: y1, width: T, height: h }, false);
    return out;
  };

  const quadrants = [] as ReactNode[];
  for (const fr of rowRegions) {
    for (const fc of colRegions) {
      const [c0, c1] = visCols(fc);
      const [r0, r1] = visRows(fr);
      // content-coordinate origin of the quadrant, so children use content offsets minus (scroll + frozen) shifts
      const ox = fc ? 0 : scroll.x + L.frozenW;
      const oy = fr ? 0 : scroll.y + L.frozenH;
      const left = L.headW + (fc ? 0 : L.frozenW);
      const top = L.headH + (fr ? 0 : L.frozenH);
      const width = fc ? L.frozenW : Math.max(0, bodyW - L.frozenW);
      const height = fr ? L.frozenH : Math.max(0, bodyH - L.frozenH);
      const cells: ReactNode[] = [];
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) cells.push(cellEl(r, c, ox, oy));
      }
      // merged blocks whose top-left cell is scrolled out of view still need drawing
      if (sh.merges?.length)
        for (const m of sh.merges) {
          if (m.r2 < r0 || m.r1 > r1 || m.c2 < c0 || m.c1 > c1) continue;
          if (m.r1 >= r0 && m.r1 <= r1 && m.c1 >= c0 && m.c1 <= c1) continue;
          cells.push(cellEl(m.r1, m.c1, ox, oy));
        }
      const cr: [number, number] = [c0, c1];
      const rr: [number, number] = [r0, r1];
      const active = { r1: sel.active.r, r2: sel.active.r, c1: sel.active.c, c2: sel.active.c };
      quadrants.push(
        <div key={`q${fr ? 1 : 0}${fc ? 1 : 0}`} className={`sx-quad${sh.showGrid ? '' : ' nogrid'}`} style={{ ...side(left), top, width, height }}>
          {cells}
          {(sel.extra ?? []).map((x, i) => selRectIn(x, 'sx-sel', cr, rr, ox, oy, `sx${i}`))}
          {selRectIn(sel.rect, 'sx-sel', cr, rr, ox, oy, 'sel')}
          {selRectIn(active, 'sx-active', cr, rr, ox, oy, 'act')}
          {p.marquee && selRectIn(p.marquee, 'sx-marquee', cr, rr, ox, oy, 'mq')}
          {p.traces?.map((t, i) => selRectIn(t.rect, `sx-trace sx-trace-${t.kind}`, cr, rr, ox, oy, `tr${i}`))}
          {(fillLocal ?? p.fillPreview) && selRectIn((fillLocal ?? p.fillPreview)!, 'sx-fillprev', cr, rr, ox, oy, 'fp')}
          {moveLocal && selRectIn(moveLocal, 'sx-moveprev', cr, rr, ox, oy, 'mv')}
          {canMove && moveStrips(sel.rect, cr, rr, ox, oy)}
          {rectContains(sel.rect, sel.rect.r2, sel.rect.c2) && sel.rect.r2 >= rr[0] && sel.rect.r2 <= rr[1] && sel.rect.c2 >= cr[0] && sel.rect.c2 <= cr[1] && !p.edit && (
            <div className="sx-handle" data-nosel style={{ ...side(L.colX[sel.rect.c2 + 1] - ox - 4), top: L.rowY[sel.rect.r2 + 1] - oy - 4 }} onPointerDown={startFill} onDoubleClick={(e) => { e.stopPropagation(); propsRef.current.onFillDouble?.(); }} />
          )}
        </div>,
      );
    }
  }

  // headers
  const colHeaders = colRegions.map((fc) => {
    const [c0, c1] = visCols(fc);
    const ox = fc ? 0 : scroll.x + L.frozenW;
    const left = L.headW + (fc ? 0 : L.frozenW);
    const width = fc ? L.frozenW : Math.max(0, bodyW - L.frozenW);
    const items: ReactNode[] = [];
    for (let c = c0; c <= c1; c++) {
      const w = L.colX[c + 1] - L.colX[c];
      if (w === 0) continue;
      const on = c >= sel.rect.c1 && c <= sel.rect.c2;
      const whole = on && sel.rect.r1 === 0 && sel.rect.r2 >= L.rows - 1;
      items.push(
        <div key={c} className={`sx-ch${on ? ' on' : ''}${whole ? ' whole' : ''}`} style={{ ...side(L.colX[c] - ox), width: w, height: L.headH }}>
          {colName(c)}
          {(sh.groups ?? []).filter((g) => g.axis === 'col' && g.rect.c2 + 1 === c).map((g) => (
            <button key={g.rect.c1} type="button" className="sx-gtog" data-nosel data-testid="sx-gtog" aria-label="group" onMouseDown={(e) => { e.stopPropagation(); e.preventDefault(); p.onGroupToggle?.(g); }}>{groupCollapsed(sh, g) ? '+' : '−'}</button>
          ))}
          <i className="sx-rs" data-nosel onPointerDown={(e) => startResize('col', c, e)} onDoubleClick={() => p.onAutoFitCol(c)} />
        </div>,
      );
    }
    return (
      <div key={fc ? 'f' : 'u'} className="sx-hq" style={{ ...side(left), top: 0, width, height: L.headH }}>
        {items}
      </div>
    );
  });
  const rowHeaders = rowRegions.map((fr) => {
    const [r0, r1] = visRows(fr);
    const oy = fr ? 0 : scroll.y + L.frozenH;
    const top = L.headH + (fr ? 0 : L.frozenH);
    const height = fr ? L.frozenH : Math.max(0, bodyH - L.frozenH);
    const items: ReactNode[] = [];
    for (let r = r0; r <= r1; r++) {
      const h = L.rowY[r + 1] - L.rowY[r];
      if (h === 0) continue;
      const on = r >= sel.rect.r1 && r <= sel.rect.r2;
      const whole = on && sel.rect.c1 === 0 && sel.rect.c2 >= L.cols - 1;
      items.push(
        <div key={r} className={`sx-rh${on ? ' on' : ''}${whole ? ' whole' : ''}`} style={{ top: L.rowY[r] - oy, height: h, width: L.headW }}>
          {r + 1}
          {(sh.groups ?? []).filter((g) => g.axis === 'row' && g.rect.r2 + 1 === r).map((g) => (
            <button key={g.rect.r1} type="button" className="sx-gtog" data-nosel data-testid="sx-gtog" aria-label="group" onMouseDown={(e) => { e.stopPropagation(); e.preventDefault(); p.onGroupToggle?.(g); }}>{groupCollapsed(sh, g) ? '+' : '−'}</button>
          ))}
          <i className="sx-rs row" data-nosel onPointerDown={(e) => startResize('row', r, e)} onDoubleClick={() => p.onAutoFitRow(r)} />
        </div>,
      );
    }
    return (
      <div key={fr ? 'f' : 'u'} className="sx-hq" style={{ ...side(0), top, width: L.headW, height }}>
        {items}
      </div>
    );
  });

  const acSel = useRef<{ from: number; to: number } | null>(null);
  useLayoutEffect(() => {
    const a = acSel.current;
    acSel.current = null;
    const el = editor.current;
    if (a && el && document.activeElement === el && el.value.length === a.to) el.setSelectionRange(a.from, a.to);
  });

  // in-cell editor
  let editorEl: ReactNode = null;
  if (p.edit && p.edit.source === 'cell') {
    const { r, c } = p.edit;
    const f = sh.fmt[fmtKey(r, c)];
    const w = Math.max(L.colX[c + 1] - L.colX[c], Math.min(bodyW, (p.edit.text.length + 2) * 8 * L.z));
    const lines = p.edit.text.split('\n').length;
    const h = Math.max(L.rowY[r + 1] - L.rowY[r], lines * 18 * L.z + 8);
    editorEl = (
      <textarea
        ref={editor}
        className="sx-editor"
        data-nosel
        dir={p.edit.text.startsWith('=') ? 'ltr' : rtl ? 'rtl' : 'auto'}
        spellCheck={false}
        value={p.edit.text}
        style={{ ...(rtl ? { right: stageX(c) } : { left: stageX(c) }), textAlign: rtl && p.edit.text.startsWith('=') ? 'right' : undefined, top: stageY(r), width: w, height: h, fontSize: (f?.fs ?? 13) * L.z, fontWeight: f?.b ? 700 : undefined, fontStyle: f?.i ? 'italic' : undefined }}
        onChange={(e) => {
          const el = e.target;
          const typed = el.value;
          const ne = e.nativeEvent as InputEvent;
          // AutoComplete: the rest of a matching earlier entry appears selected; Enter / Tab / → keep it, Backspace / Delete drops it
          const sug = p.autoComplete && ne.inputType === 'insertText' && !ne.isComposing && el.selectionStart === typed.length ? p.autoComplete(typed) : null;
          if (sug) acSel.current = { from: typed.length, to: sug.length };
          p.onEditChange(sug ?? typed);
        }}
        onKeyDown={p.onEditKey}
        onBlur={p.onEditBlur}
        onMouseDown={(e) => e.stopPropagation()}
      />
    );
  }

  const startChartDrag = (ch: SheetChart, mode: 'move' | 'se' | 'sw', e: RPointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const additive = e.shiftKey || e.ctrlKey || e.metaKey;
    const extra = p.chartExtra ?? [];
    const inGroup = !additive && extra.length > 0 && (p.selChart === ch.id || extra.includes(ch.id));
    p.onChartSelect?.(ch.id, additive);
    if (additive) return;
    const groupIds = inGroup ? [...new Set([...(p.selChart ? [p.selChart] : []), ...extra])] : [];
    const sx = e.clientX;
    const sy = e.clientY;
    const dir = rtl ? -1 : 1;
    let last = { x: ch.x, y: ch.y, w: ch.w, h: ch.h };
    let moved = false;
    const move = (ev: MouseEvent) => {
      const dx = ((ev.clientX - sx) * dir) / L.z;
      const dy = (ev.clientY - sy) / L.z;
      if (Math.abs(dx) + Math.abs(dy) > 2) moved = true;
      if (mode === 'move') last = { x: Math.max(0, ch.x + dx), y: Math.max(0, ch.y + dy), w: ch.w, h: ch.h };
      else if (mode === 'se') last = { x: ch.x, y: ch.y, w: Math.max(ch.shape ? 12 : 160, ch.w + dx), h: Math.max(ch.shape ? 8 : 110, ch.h + dy) };
      else {
        const w = Math.max(ch.shape ? 12 : 160, ch.w - dx);
        last = { x: Math.max(0, ch.x + ch.w - w), y: ch.y, w, h: Math.max(ch.shape ? 8 : 110, ch.h + dy) };
      }
      setCdrag({ id: ch.id, ...last });
      if (inGroup && mode === 'move') setGdelta({ ids: groupIds, dx: last.x - ch.x, dy: last.y - ch.y });
    };
    const up = () => {
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', up);
      document.removeEventListener('pointercancel', up);
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', up);
      setCdrag(null);
      setGdelta(null);
      if (moved && inGroup && mode === 'move') propsRef.current.onChartsMove?.(groupIds, last.x - ch.x, last.y - ch.y);
      else if (moved) propsRef.current.onChartChange?.(ch.id, last);
    };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', up);
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
  };

  const chartLayer = p.charts?.length ? (
    <div className="sx-charts" data-nosel style={{ ...side(L.headW), top: L.headH, width: bodyW, height: bodyH }}>
      {p.charts.map((ch) => {
        let g = cdrag?.id === ch.id ? cdrag : ch;
        if (gdelta && cdrag?.id !== ch.id && gdelta.ids.includes(ch.id)) g = { ...ch, x: Math.max(0, ch.x + gdelta.dx), y: Math.max(0, ch.y + gdelta.dy) };
        const sel = p.selChart === ch.id || (p.chartExtra ?? []).includes(ch.id);
        return (
          <div
            key={ch.id}
            className={`sx-chart${sel ? ' sel' : ''}${ch.shape ? ' sx-shape' : ''}`}
            data-nosel
            data-testid="sheet-chart"
            style={{ ...side(g.x * L.z - scroll.x), top: g.y * L.z - scroll.y, width: g.w * L.z, height: g.h * L.z }}
            onPointerDown={(e) => startChartDrag(ch, 'move', e)}
            onDoubleClick={() => p.onChartOpen?.(ch.id)}
          >
            <div className="sx-chart-body">{p.renderChart?.(ch, g.w * L.z, g.h * L.z)}</div>
            {sel && (
              <>
                <i className="sx-ch-h se" data-testid="chart-resize" onPointerDown={(e) => startChartDrag(ch, 'se', e)} />
                <i className="sx-ch-h sw" onPointerDown={(e) => startChartDrag(ch, 'sw', e)} />
              </>
            )}
          </div>
        );
      })}
    </div>
  ) : null;

  return (
    <div
      ref={scroller}
      className={`sx-scroller${rtl ? ' rtl' : ''}`}
      dir={rtl ? 'rtl' : 'ltr'}
      tabIndex={0}
      onScroll={onScroll}
      onMouseDown={onMouseDown}
      onPointerDown={onPointerDown}
      onDoubleClick={(e) => {
        if ((e.target as HTMLElement).closest('[data-nosel]')) return;
        const hit = hitTest(e.clientX, e.clientY);
        if (hit.kind === 'cell') p.onDoubleClick(hit.r, hit.c);
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        // a finger held on a cell makes the browser send this event in the middle of our press-and-drag: show the menu when the finger lifts
        if (dragRef.current) { ctxLater.current = { hit: hitTest(e.clientX, e.clientY), x: e.clientX, y: e.clientY }; return; }
        p.onContext(hitTest(e.clientX, e.clientY), e.clientX, e.clientY);
      }}
      onKeyDown={p.onKeyDown}
      data-testid="sheet-grid"
    >
      <div className="sx-stage" style={{ width: view.w, height: view.h, marginBottom: -view.h }}>
        {quadrants}
        {colHeaders}
        {rowHeaders}
        <div className="sx-corner" style={{ ...side(0), top: 0, width: L.headW, height: L.headH }} />
        {chartLayer}
        {editorEl}
        {guide && <div className={`sx-guide ${guide.kind}`} style={guide.kind === 'col' ? { ...side(guide.pos) } : { top: guide.pos }} />}
      </div>
      <div style={{ width: L.headW + L.totalW, height: L.headH + L.totalH }} />
    </div>
  );
});
