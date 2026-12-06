import { useEffect, useMemo, useRef, useState } from 'react';
import { keyOf } from '../core/keys';
import type { PointerEvent as RPointerEvent } from 'react';
import { diagramSvg, layoutDiagram, parseDiagram, serializeDiagram } from '../core/diagram';
import { READY_CLASSES, classStyle } from '../core/diagram';
import { nearestSide, sidePoint } from '../core/diagram';
import type { Curve, DEdge, DGroup, DNode, Diagram, EdgeEnd, NodeStyle, Placed, Shape, Side } from '../core/diagram';
import { alignBoxes, boxesInRect, copyNodes, distributeBoxes, pasteNodes, removeNodes, snapTo } from '../core/diagramEdit';
import type { AlignMode, Clip } from '../core/diagramEdit';
import { applyBindings, DATA_AGGS, CHART_KINDS } from '../core/diagramData';
import type { DataAgg, DataBind, ChartBind, ChartKind } from '../core/diagramData';
import type { Table } from '../core/types';
import { BLANK_PAGE, defaultPageName, joinPages, splitPages } from '../core/diagramPages';
import type { DiagramPage } from '../core/diagramPages';
import { exportPngPages, exportSvgPages, printPages } from './diagramFiles';
import { useStore } from '../store/store';
import { fileToSlideImage } from '../core/slideImage';
import { IMG_MIME, MAX_ICON_B64 } from '../core/diagram';
import type { NodeIcon } from '../core/diagram';
import { Icon } from './Icon';
import { Modal } from './ui';
import { useSx } from './sheet/sxText';

const SHAPES: [Shape, string, string][] = [
  ['rect', 'Box', 'مستطیل'], ['round', 'Rounded', 'گرد'], ['diamond', 'Decision', 'تصمیم'], ['circle', 'Circle', 'دایره'],
  ['pill', 'Start / end', 'شروع/پایان'], ['hex', 'Prepare', 'آماده‌سازی'], ['dcircle', 'Terminator', 'پایانهٔ دوتایی'], ['trap', 'Manual step', 'مرحلهٔ دستی'], ['itrap', 'Manual (inv.)', 'دستی (وارونه)'], ['flag', 'Flag / event', 'پرچم / رویداد'], ['para', 'Input / output', 'ورودی/خروجی'], ['db', 'Database', 'پایگاه داده'], ['sub', 'Subroutine', 'زیرفرایند'],
];
/** Library shapes by area. */
const LIBRARY: [string, string, [Shape, string, string][]][] = [
  ['BPMN', 'BPMN', [['bpStart', 'Start event', 'رویداد شروع'], ['bpEnd', 'End event', 'رویداد پایان'], ['bpXor', 'Exclusive gateway', 'دروازهٔ انحصاری'], ['bpPlus', 'Parallel gateway', 'دروازهٔ موازی'], ['bpData', 'Data object', 'شیء داده']]],
  ['UML / ER', 'UML / ER', [['actor', 'Actor', 'بازیگر'], ['class', 'Class / entity', 'کلاس / موجودیت'], ['note', 'Note', 'یادداشت'], ['ellipse', 'Use case', 'مورد کاربرد']]],
  ['Network', 'شبکه', [['server', 'Server', 'سرور'], ['pc', 'Computer', 'رایانه'], ['router', 'Router', 'روتر'], ['firewall', 'Firewall', 'فایروال'], ['cloud', 'Cloud', 'ابر']]],
  ['General', 'عمومی', [['doc', 'Document', 'سند']]],
];
const ALL_SHAPES: [Shape, string, string][] = [...SHAPES, ...LIBRARY.flatMap((g) => g[2])];
const COLORS = { node: 'var(--surface-2)', stroke: 'var(--border-strong)', text: 'var(--text)', line: 'var(--text-3)', accent: 'var(--accent)', bg: 'var(--surface)' };
const MIN = 24;

type Sel = { k: 'node'; id: string } | { k: 'edge'; i: number } | null;

const clone = (d: Diagram): Diagram => ({ ...d, nodes: d.nodes.map((n) => ({ ...n, style: n.style ? { ...n.style } : undefined })), edges: d.edges.map((e) => ({ ...e })), groups: d.groups?.map((g) => ({ ...g, nodes: [...g.nodes] })), errors: [] });

/** Auto layout, then pin every node where it landed so it can be dragged. */
function pinAll(d: Diagram, fresh = false): Diagram {
  const m = clone(d);
  if (fresh) for (const n of m.nodes) { n.x = undefined; n.y = undefined; }
  const L = layoutDiagram(m);
  for (const p of L.nodes) { p.node.x = Math.round(p.x); p.node.y = Math.round(p.y); }
  return m;
}

function edgePath(pts: [number, number][]): string {
  return 'M' + pts.map((p) => p.join(' ')).join('L');
}

/** Visual flowchart designer: add shapes, drag them, draw links, set labels and colours. Produces the same text code. */
export function DiagramDesigner({ code, onApply, onClose }: { code: string; onApply: (code: string) => void; onClose: () => void }) {
  const sx = useSx();
  const fa = useStore((s) => s.lang) === 'fa';
  const tables = useStore((s) => s.tables);
  const [pages, setPages] = useState<DiagramPage[]>(() => splitPages(code));
  const [pi, setPi] = useState(0);
  const [model, setModel] = useState<Diagram>(() => pinAll(parseDiagram(pages[0].code)));
  const hist = useRef<{ past: Diagram[]; future: Diagram[] }>({ past: [], future: [] });
  const [ids, setIds] = useState<string[]>([]);
  const [edgeIdx, setEdgeIdx] = useState<number | null>(null);
  const sel: Sel = ids.length === 1 ? { k: 'node', id: ids[0] } : edgeIdx !== null && ids.length === 0 ? { k: 'edge', i: edgeIdx } : null;
  const setSel = (v: Sel) => { if (!v) { setIds([]); setEdgeIdx(null); } else if (v.k === 'node') { setIds([v.id]); setEdgeIdx(null); } else { setIds([]); setEdgeIdx(v.i); } };
  const [snap, setSnap] = useState(false);
  const GRID = 10;
  const clip = useRef<{ c: Clip; at: Map<string, [number, number]>; n: number } | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [marquee, setMarquee] = useState<{ x0: number; y0: number; x1: number; y1: number; add: boolean } | null>(null);
  const [resize, setResize] = useState<{ id: string; moved: boolean } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [autoLink, setAutoLink] = useState(true);
  const [drag, setDrag] = useState<{ sx: number; sy: number; origin: Map<string, [number, number]>; moved: boolean } | null>(null);
  const [link, setLink] = useState<{ from: string; x: number; y: number; fp?: Side } | null>(null);
  const [viaDrag, setViaDrag] = useState<{ i: number; k: number; moved: boolean } | null>(null);
  const canvas = useRef<SVGSVGElement>(null);
  const modelRef = useRef(model);
  modelRef.current = model;

  const commit = (next: Diagram) => {
    hist.current.past.push(modelRef.current);
    if (hist.current.past.length > 60) hist.current.past.shift();
    hist.current.future = [];
    setModel(next);
  };
  const undo = () => { const p = hist.current.past.pop(); if (p) { hist.current.future.push(modelRef.current); setModel(p); setSel(null); } };
  const redo = () => { const f = hist.current.future.pop(); if (f) { hist.current.past.push(modelRef.current); setModel(f); setSel(null); } };

  /** All pages as text, the open one taken from the live model. */
  const allPages = (): DiagramPage[] => pages.map((p, i) => (i === pi ? { ...p, code: serializeDiagram(modelRef.current) } : p));
  const allCode = () => joinPages(allPages().map((p, i) => ({ ...p, name: p.name || (pages.length > 1 ? defaultPageName(i, fa) : '') })));
  const openPage = (list: DiagramPage[], i: number) => {
    setPages(list); setPi(i);
    hist.current = { past: [], future: [] };
    setModel(pinAll(parseDiagram(list[i].code)));
    setSel(null);
  };
  const gotoPage = (i: number) => { if (i !== pi) openPage(allPages(), i); };
  const addPage = () => { const l = allPages(); l.push({ name: defaultPageName(l.length, fa), code: BLANK_PAGE }); openPage(l, l.length - 1); };
  const dupPage = () => { const l = allPages(); l.splice(pi + 1, 0, { name: (l[pi].name || defaultPageName(pi, fa)) + ' ' + (fa ? '(کپی)' : '(copy)'), code: l[pi].code }); openPage(l, pi + 1); };
  const delPage = () => { const l = allPages(); if (l.length < 2) return; l.splice(pi, 1); openPage(l, Math.max(0, pi - 1)); };
  const renamePage = (name: string) => setPages((l) => l.map((p, i) => (i === pi ? { ...p, name } : p)));

  const L = useMemo(() => layoutDiagram(applyBindings(model, tables)), [model, tables]);
  const bg = useMemo(() => diagramSvg(serializeDiagram(model), COLORS, 'var(--slide-font, inherit)', tables), [model, tables]);
  const byId = new Map<string, Placed>(L.nodes.map((p) => [p.node.id, p]));
  const W = Math.max(900, L.w + 160), H = Math.max(520, L.h + 160);

  const pt = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = canvas.current!.getBoundingClientRect();
    return [(e.clientX - r.left) / zoom, (e.clientY - r.top) / zoom];
  };

  const mutate = (fn: (m: Diagram) => void) => { const m = clone(modelRef.current); fn(m); commit(m); };
  const node = (id: string) => model.nodes.find((n) => n.id === id);

  const addNode = (shape: Shape) => {
    mutate((m) => {
      let k = m.nodes.length + 1;
      while (m.nodes.some((n) => n.id === 'n' + k)) k++;
      const id = 'n' + k;
      const from = sel?.k === 'node' ? byId.get(sel.id) : undefined;
      const bottom = Math.max(0, ...L.nodes.map((p) => p.y + p.h));
      const nn: DNode = { id, label: sx('Step', 'مرحله') + ' ' + k, shape, x: from ? from.x : 60, y: from ? from.y + from.h + 60 : bottom + 50 };
      m.nodes.push(nn);
      if (from && autoLink) m.edges.push({ from: from.node.id, to: id, label: '', style: 'solid', arrow: true });
      setSel({ k: 'node', id });
    });
  };

  const remove = () => {
    if (ids.length > 1) { mutate((m) => removeNodes(m, ids)); setSel(null); return; }
    if (!sel) return;
    mutate((m) => {
      if (sel.k === 'node') { m.nodes = m.nodes.filter((n) => n.id !== sel.id); m.edges = m.edges.filter((e) => e.from !== sel.id && e.to !== sel.id); m.groups?.forEach((g) => { g.nodes = g.nodes.filter((x) => x !== sel.id); }); }
      else m.edges = m.edges.filter((_, i) => i !== sel.i);
    });
    setSel(null);
  };

  const boxOf = (id: string) => { const p = byId.get(id); return p ? { id, x: p.x, y: p.y, w: p.w, h: p.h } : null; };
  const moveBy = (list: string[], dx: number, dy: number) => mutate((m) => {
    for (const id of list) { const p = byId.get(id); const n = m.nodes.find((q) => q.id === id); if (p && n) { n.x = Math.max(MIN, Math.round(p.x + dx)); n.y = Math.max(MIN, Math.round(p.y + dy)); } }
  });
  const setPositions = (pos: Map<string, [number, number]>) => mutate((m) => { for (const [id, [x, y]] of pos) { const n = m.nodes.find((q) => q.id === id); if (n) { n.x = Math.max(MIN, x); n.y = Math.max(MIN, y); } } });
  const selBoxes = () => ids.map(boxOf).filter((b): b is NonNullable<typeof b> => !!b);
  const copySel = () => {
    if (!ids.length) return;
    clip.current = { c: copyNodes(modelRef.current, ids), at: new Map(ids.map((id) => [id, [byId.get(id)!.x, byId.get(id)!.y] as [number, number]])), n: 0 };
  };
  const pasteSel = () => {
    const cb = clip.current;
    if (!cb || !cb.c.nodes.length) return;
    cb.n++;
    let fresh: string[] = [];
    mutate((m) => { fresh = pasteNodes(m, cb.c, 24 * cb.n, 24 * cb.n, (id) => cb.at.get(id)); });
    setIds(fresh); setEdgeIdx(null);
  };

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT') return;
      const ctrl = e.ctrlKey || e.metaKey;
      if ((e.key === 'Delete' || e.key === 'Backspace') && (sel || ids.length > 1)) { e.preventDefault(); remove(); }
      else if (e.key === 'Escape') setSel(null);
      else if (ctrl && keyOf(e) === 'a') { e.preventDefault(); setIds(modelRef.current.nodes.map((n) => n.id)); setEdgeIdx(null); }
      else if (ctrl && keyOf(e) === 'c') { e.preventDefault(); copySel(); }
      else if (ctrl && keyOf(e) === 'x') { e.preventDefault(); copySel(); remove(); }
      else if (ctrl && keyOf(e) === 'v') { e.preventDefault(); pasteSel(); }
      else if (ctrl && keyOf(e) === 'd') { e.preventDefault(); copySel(); pasteSel(); }
      else if (ids.length > 0 && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
        e.preventDefault();
        const st = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowLeft' ? -st : e.key === 'ArrowRight' ? st : 0, dy = e.key === 'ArrowUp' ? -st : e.key === 'ArrowDown' ? st : 0;
        moveBy(ids, dx, dy);
      }
      else if (ctrl && keyOf(e) === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
      else if (ctrl && keyOf(e) === 'y') { e.preventDefault(); redo(); }
    };
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  });

  // ---- dragging a node / drawing a link
  const downNode = (e: RPointerEvent, p: Placed) => {
    e.stopPropagation();
    let cur = ids;
    if (e.shiftKey || e.ctrlKey || e.metaKey) {
      cur = ids.includes(p.node.id) ? ids.filter((x) => x !== p.node.id) : [...ids, p.node.id];
      setIds(cur); setEdgeIdx(null);
      if (!cur.includes(p.node.id)) return;
    } else if (!ids.includes(p.node.id)) { cur = [p.node.id]; setIds(cur); setEdgeIdx(null); }
    const [x, y] = pt(e);
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    setDrag({ sx: x, sy: y, origin: new Map(cur.map((id) => [id, [byId.get(id)!.x, byId.get(id)!.y] as [number, number]])), moved: false });
  };
  const moveNode = (e: RPointerEvent) => {
    if (!drag) return;
    const [x, y] = pt(e);
    let dx = x - drag.sx, dy = y - drag.sy;
    if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 3) return;
    const first = [...drag.origin.values()][0];
    if (snap && first) { dx = snapTo(first[0] + dx, GRID) - first[0]; dy = snapTo(first[1] + dy, GRID) - first[1]; }
    const m = clone(modelRef.current);
    for (const [id, [ox, oy]] of drag.origin) {
      const n = m.nodes.find((q) => q.id === id)!;
      n.x = Math.max(MIN, Math.round(ox + dx)); n.y = Math.max(MIN, Math.round(oy + dy));
    }
    if (!drag.moved) { hist.current.past.push(modelRef.current); hist.current.future = []; setDrag({ ...drag, moved: true }); }
    setModel(m);
  };
  const upNode = () => { setDrag(null); };

  const moveVia = (e: RPointerEvent) => {
    if (!viaDrag) return;
    let [x, y] = pt(e);
    if (snap) { x = snapTo(x, GRID); y = snapTo(y, GRID); }
    const m = clone(modelRef.current);
    const ed = m.edges[viaDrag.i];
    if (!ed?.via?.[viaDrag.k]) return;
    ed.via = ed.via.map((q, j) => (j === viaDrag.k ? [Math.round(x), Math.round(y)] as [number, number] : q));
    if (!viaDrag.moved) { hist.current.past.push(modelRef.current); hist.current.future = []; setViaDrag({ ...viaDrag, moved: true }); }
    setModel(m);
  };

  const startResize = (e: RPointerEvent, p: Placed) => {
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    setResize({ id: p.node.id, moved: false });
  };
  const moveResize = (e: RPointerEvent) => {
    if (!resize) return;
    const p = byId.get(resize.id);
    if (!p) return;
    const [x, y] = pt(e);
    let w = Math.max(40, Math.round(x - p.x)), h = Math.max(28, Math.round(y - p.y));
    if (snap) { w = Math.max(40, snapTo(w, GRID)); h = Math.max(28, snapTo(h, GRID)); }
    if (w === Math.round(p.w) && h === Math.round(p.h)) return;
    const m = clone(modelRef.current);
    const n = m.nodes.find((q) => q.id === resize.id)!;
    n.x = Math.round(p.x); n.y = Math.round(p.y); n.w = w; n.h = h;
    if (!resize.moved) { hist.current.past.push(modelRef.current); hist.current.future = []; setResize({ ...resize, moved: true }); }
    setModel(m);
  };
  const endResize = () => setResize(null);

  const downBg = (e: RPointerEvent) => {
    const [x, y] = pt(e);
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    setMarquee({ x0: x, y0: y, x1: x, y1: y, add: e.shiftKey });
    if (!e.shiftKey) setSel(null);
  };
  const moveBg = (e: RPointerEvent) => {
    if (marquee) { const [x, y] = pt(e); setMarquee({ ...marquee, x1: x, y1: y }); }
    else moveLink(e);
  };
  const upBg = (e: RPointerEvent) => {
    if (marquee) {
      const r = { x: Math.min(marquee.x0, marquee.x1), y: Math.min(marquee.y0, marquee.y1), w: Math.abs(marquee.x1 - marquee.x0), h: Math.abs(marquee.y1 - marquee.y0) };
      if (r.w > 3 || r.h > 3) {
        const hit = boxesInRect(L.nodes.map((q) => ({ id: q.node.id, x: q.x, y: q.y, w: q.w, h: q.h })), r);
        setIds(marquee.add ? [...new Set([...ids, ...hit])] : hit); setEdgeIdx(null);
      }
      setMarquee(null);
    } else endLink(e);
  };

  const fit = () => {
    const el = scroller.current;
    if (!el) return;
    setZoom(Math.max(0.2, Math.min(2, Math.min((el.clientWidth - 20) / W, (el.clientHeight - 20) / H))));
  };
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const wh = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      setZoom((z) => Math.min(3, Math.max(0.2, +(z * (e.deltaY < 0 ? 1.1 : 1 / 1.1)).toFixed(3))));
    };
    el.addEventListener('wheel', wh, { passive: false });
    return () => el.removeEventListener('wheel', wh);
  }, []);

  const startLink = (e: RPointerEvent, p: Placed, fp?: Side) => {
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const [x, y] = pt(e);
    setLink({ from: p.node.id, x, y, fp });
  };
  const moveLink = (e: RPointerEvent) => { if (link) { const [x, y] = pt(e); setLink({ ...link, x, y }); } };
  const endLink = (e: RPointerEvent) => {
    if (!link) return;
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const to = el?.getAttribute('data-node');
    const from = link.from, fp = link.fp;
    const [px, py] = pt(e);
    const tgt = to ? byId.get(to) : undefined;
    setLink(null);
    if (to) mutate((m) => { m.edges.push({ from, to, label: '', style: 'solid', arrow: true, ...(fp ? { fp, tp: tgt ? nearestSide(tgt, [px, py]) : undefined } : {}) }); setSel({ k: 'edge', i: m.edges.length - 1 }); });
  };

  const selNode = sel?.k === 'node' ? node(sel.id) : undefined;
  const selNodeId = selNode?.id;
  const selEdge = sel?.k === 'edge' ? model.edges[sel.i] : undefined;
  const setStyle = (patch: Partial<NodeStyle>) => selNode && mutate((m) => { const n = m.nodes.find((q) => q.id === selNode.id)!; n.style = { ...n.style, ...patch }; });
  const patchEdge = (patch: Partial<DEdge>) => sel?.k === 'edge' && mutate((m) => { Object.assign(m.edges[sel.i], patch); });
  const hex = (v?: string) => (v && /^#[0-9a-f]{6}$/i.test(v) ? v : '#ffffff');

  return (
    <Modal
      title={sx('Flowchart designer', 'طراحی گرافیکی فلوچارت')}
      wide
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>{sx('Cancel', 'انصراف')}</button>
          <button className="btn primary" data-testid="dg-apply" onClick={() => onApply(allCode())}>{sx('Apply to flowchart', 'اعمال روی فلوچارت')}</button>
        </>
      }
    >
      <div className="dgd-pages row" data-testid="dg-pages" style={{ gap: 4, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
        {pages.map((p, i) => <button key={i} className={'btn sm' + (i === pi ? ' primary' : '')} data-testid="dg-page-tab" onClick={() => gotoPage(i)}>{p.name || defaultPageName(i, fa)}</button>)}
        <button className="btn sm" data-testid="dg-page-add" title={sx('Add page', 'افزودن صفحه')} onClick={addPage}>＋ {sx('Page', 'صفحه')}</button>
        <input className="input sm" data-testid="dg-page-name" dir="auto" aria-label="page name" style={{ width: 130 }} placeholder={defaultPageName(pi, fa)} value={pages[pi].name} onChange={(e) => renamePage(e.target.value.replace(/;/g, ' '))} />
        <button className="btn sm" data-testid="dg-page-dup" onClick={dupPage}>{sx('Duplicate page', 'تکثیر صفحه')}</button>
        <button className="btn sm danger" data-testid="dg-page-del" disabled={pages.length < 2} onClick={delPage}>{sx('Delete page', 'حذف صفحه')}</button>
        <span style={{ flex: 1 }} />
        <button className="btn sm" data-testid="dg-export-svg" onClick={() => exportSvgPages(allCode(), fa, tables)}>SVG</button>
        <button className="btn sm" data-testid="dg-export-png" onClick={() => exportPngPages(allCode(), fa, tables)}>PNG</button>
        <button className="btn sm" data-testid="dg-export-pdf" onClick={() => printPages(allCode(), fa, tables)}>PDF</button>
      </div>
      <div className="dgd" data-testid="dg-designer">
        <div className="dgd-side">
          <div className="label">{sx('Add a shape', 'افزودن شکل')}</div>
          <div className="dgd-shapes">
            {SHAPES.map(([s, en, fa]) => <button key={s} className="btn sm" data-testid={`dg-add-${s}`} onClick={() => addNode(s)}>{sx(en, fa)}</button>)}
          </div>
          {LIBRARY.map(([en, fa, list]) => (
            <div key={en} className="dgd-box" data-testid={`dg-lib-${en}`}>
              <div className="label">{sx(en, fa)}</div>
              <div className="dgd-shapes">{list.map(([k, e2, f2]) => <button key={k} className="btn sm" data-testid={`dg-add-${k}`} onClick={() => addNode(k)}>{sx(e2, f2)}</button>)}</div>
            </div>
          ))}
          <label className="check"><input type="checkbox" checked={autoLink} onChange={(e) => setAutoLink(e.target.checked)} /> {sx('Link from the selected shape', 'اتصال خودکار از شکل انتخاب‌شده')}</label>
          <p className="hint">{sx('Drag shapes to move them. Drag the round handle of a selected shape onto another to draw a link. Drag on empty space to select several (Shift adds); arrow keys nudge (Shift = 10 px); drag the square corner to resize; Ctrl+C / V / D copy, paste, duplicate; Ctrl+wheel zooms; Delete removes; Ctrl+Z undoes.', 'شکل‌ها را بکشید تا جابه‌جا شوند. دستگیرهٔ گرد شکل انتخاب‌شده را روی شکل دیگر بکشید تا خط وصل شود. روی فضای خالی بکشید تا چند شکل انتخاب شود (Shift اضافه می‌کند)؛ کلیدهای جهت‌دار جابه‌جا می‌کنند (Shift = ۱۰ پیکسل)؛ مربع گوشه را بکشید تا اندازه عوض شود؛ Ctrl+C / V / D کپی، چسباندن و تکثیر؛ Ctrl+چرخ ماوس زوم؛ Delete حذف؛ Ctrl+Z برگردان.')}</p>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            <button className="btn sm" onClick={undo} disabled={hist.current.past.length === 0}>↶ {sx('Undo', 'برگردان')}</button>
            <button className="btn sm" onClick={redo} disabled={hist.current.future.length === 0}>↷ {sx('Redo', 'تکرار')}</button>
            <button className="btn sm" data-testid="dg-auto" onClick={() => commit(pinAll(modelRef.current, true))}>{sx('Auto layout', 'چیدمان خودکار')}</button>
          </div>
          <div className="row" style={{ gap: 6, alignItems: 'center' }}>
            <select className="select sm" aria-label="direction" value={model.dir} onChange={(e) => commit(pinAll({ ...modelRef.current, dir: e.target.value as Diagram['dir'] }, true))}>
              <option value="TD">{sx('Top → down', 'بالا به پایین')}</option><option value="LR">{sx('Left → right', 'چپ به راست')}</option>
              <option value="RL">{sx('Right → left', 'راست به چپ')}</option><option value="BT">{sx('Bottom → up', 'پایین به بالا')}</option>
            </select>
            <button className="btn sm" onClick={() => setZoom(Math.max(0.2, +(zoom - 0.15).toFixed(2)))} aria-label="zoom out">−</button>
            <span className="hint">{Math.round(zoom * 100)}%</span>
            <button className="btn sm" onClick={() => setZoom(Math.min(3, +(zoom + 0.15).toFixed(2)))} aria-label="zoom in">+</button>
            <button className="btn sm" data-testid="dg-fit" onClick={fit}>{sx('Fit', 'اندازهٔ صفحه')}</button>
          </div>

          <div className="row" style={{ gap: 6, alignItems: 'center' }}>
            <span className="hint">{sx('Lines', 'خط‌ها')}</span>
            <select className="select sm" data-testid="dg-curve" aria-label="curve" value={model.curve ?? 'smooth'} onChange={(e) => mutate((m) => { m.curve = e.target.value as Curve; })}>
              <option value="smooth">{sx('Curved', 'منحنی')}</option><option value="straight">{sx('Straight', 'مستقیم')}</option><option value="step">{sx('Right angles', 'زاویه‌دار')}</option>
            </select>
          </div>
          <label className="check" title={sx('A line that crosses an earlier right-angled line hops over it', 'خطی که از روی خط زاویه‌دار قبلی می‌گذرد، با یک قوس از روی آن می‌پرد')}><input type="checkbox" data-testid="dg-jumps" checked={!!model.jumps} onChange={(e) => mutate((m) => { m.jumps = e.target.checked || undefined; })} /> {sx('Line jumps at crossings', 'پرش خط در تقاطع')}</label>
          <label className="check" title={sx('Right-angled links go around the other shapes (links you bent by hand are left alone)', 'خط‌های زاویه‌دار دور شکل‌های دیگر می‌گردند (خط‌هایی که دستی شکسته‌اید دست نمی‌خورند)')}><input type="checkbox" data-testid="dg-avoid" checked={!!model.avoid} onChange={(e) => mutate((m) => { m.avoid = e.target.checked || undefined; })} /> {sx('Route links around shapes', 'مسیریابی خودکار دور شکل‌ها')}</label>
          <label className="check"><input type="checkbox" data-testid="dg-snap" checked={snap} onChange={(e) => setSnap(e.target.checked)} /> {sx('Grid and snap (10 px)', 'شبکه و چسبیدن (۱۰ پیکسل)')}</label>
          <div className="dgd-box" data-testid="dg-multi">
            <div className="label">{sx('Selected shapes', 'شکل‌های انتخاب‌شده')}: {ids.length}</div>
            <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
              <button className="btn sm" data-testid="dg-all" onClick={() => { setIds(model.nodes.map((n) => n.id)); setEdgeIdx(null); }}>{sx('Select all', 'انتخاب همه')}</button>
              <button className="btn sm" data-testid="dg-dup" disabled={!ids.length} onClick={() => { copySel(); pasteSel(); }}>{sx('Duplicate', 'تکثیر')}</button>
              <button className="btn sm" data-testid="dg-copy" disabled={!ids.length} onClick={copySel}>{sx('Copy', 'کپی')}</button>
              <button className="btn sm" data-testid="dg-paste" onClick={pasteSel}>{sx('Paste', 'چسباندن')}</button>
            </div>
            <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
              {([['left', '⇤', 'Align left', 'تراز چپ'], ['centerX', '↔', 'Align centre', 'تراز وسط افقی'], ['right', '⇥', 'Align right', 'تراز راست'], ['top', '⤒', 'Align top', 'تراز بالا'], ['centerY', '↕', 'Align middle', 'تراز وسط عمودی'], ['bottom', '⤓', 'Align bottom', 'تراز پایین']] as [AlignMode, string, string, string][]).map(([m, ic, en, fa]) => (
                <button key={m} className="btn sm" data-testid={`dg-align-${m}`} title={sx(en, fa)} aria-label={sx(en, fa)} disabled={ids.length < 2} onClick={() => setPositions(alignBoxes(selBoxes(), m))}>{ic}</button>
              ))}
              <button className="btn sm" data-testid="dg-dist-x" disabled={ids.length < 3} onClick={() => setPositions(distributeBoxes(selBoxes(), 'x'))}>{sx('Space across', 'فاصلهٔ افقی برابر')}</button>
              <button className="btn sm" data-testid="dg-dist-y" disabled={ids.length < 3} onClick={() => setPositions(distributeBoxes(selBoxes(), 'y'))}>{sx('Space down', 'فاصلهٔ عمودی برابر')}</button>
            </div>
            {sel?.k === 'node' && (model.nodes.find((n) => n.id === sel.id)?.w) ? <button className="btn sm" onClick={() => mutate((m) => { const n = m.nodes.find((q) => q.id === sel.id)!; n.w = undefined; n.h = undefined; })}>{sx('Reset size', 'اندازهٔ خودکار')}</button> : null}
          </div>
          <div className="dgd-box" data-testid="dg-groups">
            <div className="label">{sx('Groups (boxes around shapes)', 'گروه‌ها (کادر دور شکل‌ها)')}</div>
            {(model.groups ?? []).map((g) => (
              <div key={g.id} className="row" style={{ gap: 4, alignItems: 'center' }}>
                <input className="input sm" dir="auto" data-testid="dg-group-title" aria-label="group title" value={g.title} onChange={(e) => mutate((m) => { const q = m.groups!.find((o) => o.id === g.id)!; q.title = e.target.value; })} />
                <label className="check" title={sx('Swimlane', 'راهرو (swimlane)')}><input type="checkbox" data-testid="dg-group-lane" checked={!!g.lane} onChange={(e) => mutate((m) => { m.groups!.find((o) => o.id === g.id)!.lane = e.target.checked || undefined; })} /> {sx('Lane', 'راهرو')}</label>
                <button className="btn ghost sm" aria-label="delete group" onClick={() => mutate((m) => { m.groups = (m.groups ?? []).filter((o) => o.id !== g.id).map((o) => (o.parent === g.id ? { ...o, parent: g.parent } : o)); if (!m.groups.length) m.groups = undefined; })}>×</button>
              </div>
            ))}
            <button className="btn sm" data-testid="dg-group-add" onClick={() => mutate((m) => {
              m.groups = m.groups ?? [];
              let k = m.groups.length + 1;
              while (m.groups.some((g) => g.id === 'g' + k)) k++;
              const g: DGroup = { id: 'g' + k, title: sx('Group', 'گروه') + ' ' + k, nodes: [] };
              m.groups.forEach((o) => { if (selNodeId) o.nodes = o.nodes.filter((x) => x !== selNodeId); });
              if (selNodeId) g.nodes.push(selNodeId);
              m.groups.push(g);
            })}>+ {sx('New group', 'گروه تازه')}{sel?.k === 'node' ? ' ' + sx('(with the selected shape)', '(با شکل انتخاب‌شده)') : ''}</button>
          </div>

          {selNode && (
            <div className="dgd-box" data-testid="dg-node-props">
              <div className="label">{sx('Selected shape', 'شکل انتخاب‌شده')}</div>
              <textarea className="input" data-testid="dg-label" dir="auto" rows={2} value={selNode.label} onChange={(e) => mutate((m) => { m.nodes.find((n) => n.id === selNode.id)!.label = e.target.value; })} />
              <select className="select sm" aria-label="shape" value={selNode.shape} onChange={(e) => mutate((m) => { m.nodes.find((n) => n.id === selNode.id)!.shape = e.target.value as Shape; })}>
                {ALL_SHAPES.map(([s, en, fa]) => <option key={s} value={s}>{sx(en, fa)}</option>)}
              </select>
              {([['fill', 'Fill', 'پرکننده'], ['stroke', 'Border', 'کادر'], ['color', 'Text', 'متن']] as const).map(([k, en, fa]) => (
                <label key={k} className="row" style={{ gap: 6, alignItems: 'center' }}>
                  <input type="color" value={hex(selNode.style?.[k])} onChange={(e) => setStyle({ [k]: e.target.value })} />
                  <span className="hint" style={{ flex: 1 }}>{sx(en, fa)}</span>
                  {selNode.style?.[k] && <button className="btn ghost sm" onClick={() => setStyle({ [k]: undefined })}>×</button>}
                </label>
              ))}
              <div className="row" style={{ gap: 4, flexWrap: 'wrap' }} role="group" aria-label={sx('Ready colours', 'رنگ‌های آماده')}>
                {READY_CLASSES.map((k) => { const cs = classStyle(k)!; return <button key={k} className="btn sm" data-testid={`dg-ready-${k}`} title={k} style={{ background: cs.fill, borderColor: cs.stroke, color: cs.color, minWidth: 28 }} onClick={() => setStyle({ fill: cs.fill, stroke: cs.stroke, color: cs.color })}>A</button>; })}
              </div>
              <div className="row" style={{ gap: 6, alignItems: 'center' }}>
                <select className="select sm" aria-label="border width" value={selNode.style?.width ?? 0} onChange={(e) => setStyle({ width: Number(e.target.value) || undefined })}>
                  <option value={0}>{sx('Border: auto', 'کادر: خودکار')}</option><option value={1}>1</option><option value={3}>3</option><option value={5}>5</option>
                </select>
                <label className="check"><input type="checkbox" checked={selNode.style?.dash === true} onChange={(e) => setStyle({ dash: e.target.checked || undefined })} /> {sx('Dashed', 'خط‌چین')}</label>
              </div>
              <select className="select sm" data-testid="dg-group-select" aria-label="group" value={(model.groups ?? []).find((g) => g.nodes.includes(selNode.id))?.id ?? ''} onChange={(e) => mutate((m) => {
                m.groups?.forEach((g) => { g.nodes = g.nodes.filter((x) => x !== selNode.id); });
                const g = m.groups?.find((q) => q.id === e.target.value);
                if (g) g.nodes.push(selNode.id);
              })}>
                <option value="">{sx('No group', 'بدون گروه')}</option>
                {(model.groups ?? []).map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
              </select>
              <IconPick node={selNode} sx={sx} onChange={(ic) => mutate((m) => { m.nodes.find((n) => n.id === selNode.id)!.icon = ic; })} />
              <ChartLink node={selNode} tables={tables} sx={sx} onChange={(b) => mutate((m) => { m.nodes.find((n) => n.id === selNode.id)!.chart = b; })} />
              <DataLink node={selNode} tables={tables} sx={sx} onChange={(b) => mutate((m) => { m.nodes.find((n) => n.id === selNode.id)!.data = b; })} />
              <input className="input sm" dir="ltr" data-testid="dg-href" placeholder={sx('Link when clicked (https://…)', 'لینک هنگام کلیک (https://…)')} value={selNode.href ?? ''} onChange={(e) => mutate((m) => { m.nodes.find((n) => n.id === selNode.id)!.href = e.target.value.trim() || undefined; })} />
              <button className="btn sm danger" data-testid="dg-delete" onClick={remove}><Icon name="trash" size={13} /> {sx('Delete shape', 'حذف شکل')}</button>
            </div>
          )}
          {selEdge && (
            <div className="dgd-box" data-testid="dg-edge-props">
              <div className="label">{sx('Selected link', 'خط انتخاب‌شده')}</div>
              <input className="input sm" data-testid="dg-edge-label" dir="auto" placeholder={sx('Label (e.g. yes)', 'برچسب (مثلاً بله)')} value={selEdge.label} onChange={(e) => patchEdge({ label: e.target.value })} />
              <select className="select sm" aria-label="line" value={selEdge.style} onChange={(e) => patchEdge({ style: e.target.value as DEdge['style'] })}>
                <option value="solid">{sx('Solid', 'ساده')}</option><option value="dash">{sx('Dashed', 'خط‌چین')}</option><option value="thick">{sx('Thick', 'ضخیم')}</option>
              </select>
              {(['start', 'end'] as const).map((k) => {
                const cur = k === 'end' ? (selEdge.end ?? (selEdge.arrow ? 'arrow' : 'none')) : (selEdge.start ?? 'none');
                return (
                  <label key={k} className="row" style={{ gap: 6, alignItems: 'center' }}>
                    <span className="hint" style={{ minWidth: 54 }}>{k === 'start' ? sx('Start', 'ابتدا') : sx('End', 'انتها')}</span>
                    <select className="select sm" data-testid={`dg-edge-${k}`} value={cur} onChange={(e) => {
                      const v = e.target.value as EdgeEnd | 'none';
                      if (k === 'start') patchEdge({ start: v === 'none' ? undefined : v });
                      else patchEdge({ arrow: v === 'arrow', end: v === 'circle' || v === 'cross' ? v : undefined });
                    }}>
                      <option value="none">{sx('Plain', 'ساده')}</option><option value="arrow">{sx('Arrow', 'پیکان')}</option><option value="circle">{sx('Circle', 'دایره')}</option><option value="cross">{sx('Cross', 'ضربدر')}</option>
                    </select>
                  </label>
                );
              })}
              <label className="row" style={{ gap: 6, alignItems: 'center' }}>
                <input type="color" value={hex(selEdge.color)} onChange={(e) => patchEdge({ color: e.target.value })} />
                <span className="hint" style={{ flex: 1 }}>{sx('Line colour', 'رنگ خط')}</span>
                {selEdge.color && <button className="btn ghost sm" onClick={() => patchEdge({ color: undefined })}>×</button>}
                <select className="select sm" aria-label="width" value={selEdge.width ?? 0} onChange={(e) => patchEdge({ width: Number(e.target.value) || undefined })}>
                  <option value={0}>{sx('Width: auto', 'ضخامت: خودکار')}</option><option value={1}>1</option><option value={2}>2</option><option value={3}>3</option><option value={5}>5</option>
                </select>
              </label>
              <div className="row" style={{ gap: 6 }}>
                {(['fp', 'tp'] as const).map((k) => (
                  <label key={k} className="row" style={{ gap: 4, alignItems: 'center' }}>
                    <span className="hint">{k === 'fp' ? sx('Leaves from', 'خروج از') : sx('Enters at', 'ورود به')}</span>
                    <select className="select sm" data-testid={`dg-side-sel-${k}`} value={selEdge[k] ?? ''} onChange={(e) => patchEdge({ [k]: (e.target.value || undefined) as Side | undefined })}>
                      <option value="">{sx('Auto', 'خودکار')}</option><option value="T">{sx('Top', 'بالا')}</option><option value="R">{sx('Right', 'راست')}</option><option value="B">{sx('Bottom', 'پایین')}</option><option value="L">{sx('Left', 'چپ')}</option>
                    </select>
                  </label>
                ))}
                {selEdge.via?.length ? <button className="btn sm" data-testid="dg-via-reset" onClick={() => patchEdge({ via: undefined })}>{sx('Straighten (remove bends)', 'صاف کردن (حذف شکست‌ها)')}</button> : null}
                <p className="hint">{sx('Drag the small circle on a selected link to bend it; double-click a bend to remove it. Drag from a side dot of a shape to glue the link to that side.', 'دایرهٔ کوچک روی خط انتخاب‌شده را بکشید تا خط بشکند؛ دوبار کلیک روی شکست آن را برمی‌دارد. از نقطهٔ کنار شکل بکشید تا خط به همان ضلع بچسبد.')}</p>
                <button className="btn sm" onClick={() => patchEdge({ from: selEdge.to, to: selEdge.from, fp: selEdge.tp, tp: selEdge.fp, via: selEdge.via ? [...selEdge.via].reverse() : undefined })}>⇄ {sx('Reverse', 'برعکس')}</button>
                <button className="btn sm danger" data-testid="dg-delete" onClick={remove}><Icon name="trash" size={13} /> {sx('Delete link', 'حذف خط')}</button>
              </div>
            </div>
          )}
        </div>

        <div className="dgd-scroll" ref={scroller}>
          <div style={{ width: W * zoom, height: H * zoom, position: 'relative' }}>
            <div style={{ position: 'absolute', left: 0, top: 0, width: W, height: H, transform: `scale(${zoom})`, transformOrigin: '0 0' }}>
              <div style={{ position: 'absolute', left: 0, top: 0, width: L.w, height: L.h, pointerEvents: 'none' }} dangerouslySetInnerHTML={{ __html: bg.svg }} />
              <svg ref={canvas} width={W} height={H} style={{ position: 'absolute', left: 0, top: 0 }} data-testid="dg-canvas" onPointerDown={downBg} onPointerMove={moveBg} onPointerUp={upBg}>
                {snap && <><defs><pattern id="dg-grid" width={GRID} height={GRID} patternUnits="userSpaceOnUse"><circle cx={0.5} cy={0.5} r={0.7} fill="var(--border-strong)" /></pattern></defs><rect width={W} height={H} fill="url(#dg-grid)" pointerEvents="none" /></>}
                {L.edges.map((r, i) => (
                  <g key={i}>
                    <path d={edgePath(r.pts)} fill="none" stroke="transparent" strokeWidth={14} style={{ cursor: 'pointer' }} data-testid="dg-edge" onPointerDown={(e) => { e.stopPropagation(); setSel({ k: 'edge', i: model.edges.indexOf(r.edge) }); }} />
                    {sel?.k === 'edge' && model.edges[sel.i] === r.edge && <path d={edgePath(r.pts)} fill="none" stroke="var(--accent)" strokeWidth={4} opacity={0.35} pointerEvents="none" />}
                  </g>
                ))}
                {sel?.k === 'edge' && (() => {
                  const r = L.edges.find((q) => q.edge === model.edges[sel.i]);
                  if (!r) return null;
                  const e = model.edges[sel.i];
                  const addAt = (ev: RPointerEvent) => {
                    ev.stopPropagation();
                    const s0 = r.pts[0];
                    const dist = (q: [number, number]) => Math.hypot(q[0] - s0[0], q[1] - s0[1]);
                    const at = (e.via ?? []).filter((q) => dist(q) < dist([r.lx, r.ly])).length;
                    mutate((m) => { const ed = m.edges[sel.i]; ed.via = [...(ed.via ?? [])]; ed.via.splice(at, 0, [Math.round(r.lx), Math.round(r.ly)]); });
                    (ev.currentTarget as Element).releasePointerCapture?.(ev.pointerId);
                    setViaDrag({ i: sel.i, k: at, moved: true });
                  };
                  return (
                    <g>
                      {(e.via ?? []).map((q, k) => (
                        <circle key={k} cx={q[0]} cy={q[1]} r={6} fill="var(--accent)" stroke="var(--surface)" strokeWidth={2} style={{ cursor: 'move' }} data-testid="dg-via"
                          onPointerDown={(ev) => { ev.stopPropagation(); (ev.currentTarget as Element).setPointerCapture(ev.pointerId); setViaDrag({ i: sel.i, k, moved: false }); }}
                          onPointerMove={moveVia} onPointerUp={() => setViaDrag(null)} onPointerCancel={() => setViaDrag(null)}
                          onDoubleClick={() => mutate((m) => { const ed = m.edges[sel.i]; ed.via = (ed.via ?? []).filter((_, j) => j !== k); if (!ed.via.length) ed.via = undefined; })} />
                      ))}
                      <circle cx={r.lx} cy={r.ly} r={5} fill="var(--surface)" stroke="var(--accent)" strokeWidth={2} style={{ cursor: 'copy' }} data-testid="dg-via-add" onPointerDown={addAt} />
                    </g>
                  );
                })()}
                {L.nodes.map((p) => {
                  const on = ids.includes(p.node.id);
                  const single = on && ids.length === 1;
                  return (
                    <g key={p.node.id}>
                      <rect x={p.x} y={p.y} width={p.w} height={p.h} fill="transparent" data-node={p.node.id} data-testid="dg-node" style={{ cursor: 'move' }}
                        onPointerDown={(e) => downNode(e, p)} onPointerMove={moveNode} onPointerUp={upNode} onPointerCancel={upNode} />
                      {on && <rect x={p.x - 4} y={p.y - 4} width={p.w + 8} height={p.h + 8} rx={8} fill="none" stroke="var(--accent)" strokeWidth={2} strokeDasharray="5 3" pointerEvents="none" />}
                      {single && <rect x={p.x + p.w - 5} y={p.y + p.h - 5} width={10} height={10} fill="var(--surface)" stroke="var(--accent)" strokeWidth={2} style={{ cursor: 'nwse-resize' }} data-testid="dg-resize" onPointerDown={(e) => startResize(e, p)} onPointerMove={moveResize} onPointerUp={endResize} onPointerCancel={endResize} />}
                      {single && (['T', 'R', 'B', 'L'] as Side[]).map((sd) => { const q = sidePoint(p, sd); return <circle key={sd} cx={q[0]} cy={q[1]} r={4.5} fill="var(--surface)" stroke="var(--accent)" strokeWidth={1.8} style={{ cursor: 'crosshair' }} data-testid={`dg-side-${sd}`} onPointerDown={(e) => startLink(e, p, sd)} onPointerMove={moveLink} onPointerUp={endLink} />; })}
                      {single && <circle cx={p.x + p.w + 14} cy={p.y + p.h / 2} r={8} fill="var(--accent)" stroke="var(--surface)" strokeWidth={2} style={{ cursor: 'crosshair' }} data-testid="dg-handle" onPointerDown={(e) => startLink(e, p)} onPointerMove={moveLink} onPointerUp={endLink} />}
                    </g>
                  );
                })}
                {marquee && <rect x={Math.min(marquee.x0, marquee.x1)} y={Math.min(marquee.y0, marquee.y1)} width={Math.abs(marquee.x1 - marquee.x0)} height={Math.abs(marquee.y1 - marquee.y0)} fill="var(--accent)" fillOpacity={0.08} stroke="var(--accent)" strokeDasharray="4 3" pointerEvents="none" data-testid="dg-marquee" />}
                {link && byId.get(link.from) && (
                  <line x1={byId.get(link.from)!.x + byId.get(link.from)!.w + 14} y1={byId.get(link.from)!.y + byId.get(link.from)!.h / 2} x2={link.x} y2={link.y} stroke="var(--accent)" strokeWidth={2} strokeDasharray="5 4" pointerEvents="none" />
                )}
              </svg>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}

/** "Chart in shape": draws a real column / bar / line / pie chart inside the shape from a table. */
function ChartLink({ node, tables, sx, onChange }: { node: DNode; tables: Table[]; sx: (en: string, fa: string) => string; onChange: (b: ChartBind | undefined) => void }) {
  const b = node.chart;
  const t = tables.find((x) => x.name === b?.table);
  const set = (patch: Partial<ChartBind>) => b && onChange({ ...b, ...patch });
  const KIND: Record<ChartKind, [string, string]> = { column: ['Column', 'ستونی'], bar: ['Bar', 'میله‌ای'], line: ['Line', 'خطی'], pie: ['Pie', 'دایره‌ای'] };
  return (
    <div className="col" style={{ gap: 4 }} data-testid="dg-chart">
      <label className="label">{sx('Chart from data', 'نمودار از داده')}</label>
      <select className="select sm" data-testid="dg-chart-table" aria-label="table" value={b?.table ?? ''} onChange={(e) => onChange(e.target.value ? { table: e.target.value, agg: 'sum', kind: 'column', top: 8, cat: tables.find((x) => x.name === e.target.value)?.columns[0]?.name } : undefined)}>
        <option value="">{sx('— no chart —', '— بدون نمودار —')}</option>
        {tables.map((x) => <option key={x.name} value={x.name}>{x.name}</option>)}
      </select>
      {b && t && (
        <>
          <div className="row" style={{ gap: 4 }}>
            <select className="select sm" data-testid="dg-chart-kind" aria-label="kind" value={b.kind} onChange={(e) => set({ kind: e.target.value as ChartKind })}>
              {CHART_KINDS.map((k) => <option key={k} value={k}>{sx(KIND[k][0], KIND[k][1])}</option>)}
            </select>
            <select className="select sm" data-testid="dg-chart-agg" aria-label="function" value={b.agg} onChange={(e) => set({ agg: e.target.value as DataAgg })}>
              {DATA_AGGS.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          </div>
          <select className="select sm" data-testid="dg-chart-cat" aria-label="categories" value={b.cat ?? ''} onChange={(e) => set({ cat: e.target.value || undefined })}>
            <option value="">{sx('Categories: row numbers', 'دسته‌ها: شمارهٔ ردیف')}</option>
            {t.columns.map((c) => <option key={c.name} value={c.name}>{sx('Categories: ', 'دسته‌ها: ') + c.name}</option>)}
          </select>
          <select className="select sm" data-testid="dg-chart-val" aria-label="values" value={b.val ?? ''} onChange={(e) => set({ val: e.target.value || undefined })}>
            <option value="">{sx('Values: count rows', 'مقدار: شمارش ردیف‌ها')}</option>
            {t.columns.map((c) => <option key={c.name} value={c.name}>{sx('Values: ', 'مقدار: ') + c.name}</option>)}
          </select>
          <div className="row" style={{ gap: 4 }}>
            <input className="input sm" data-testid="dg-chart-title" dir="auto" placeholder={sx('Title', 'عنوان')} value={b.title ?? ''} onChange={(e) => set({ title: e.target.value || undefined })} />
            <input className="input sm" data-testid="dg-chart-top" dir="ltr" type="number" min={1} max={30} style={{ width: 64 }} aria-label="top" value={b.top} onChange={(e) => set({ top: Math.max(1, Math.min(30, Math.floor(Number(e.target.value)) || 8)) })} />
          </div>
          <p className="hint">{sx('Drag the corner handle to make the chart bigger. The chart follows the table when it changes.', 'برای بزرگ‌تر کردن، دستگیرهٔ گوشه را بکشید. با تغییر جدول، نمودار هم به‌روز می‌شود.')}</p>
        </>
      )}
    </div>
  );
}

/** "Link to data": the shape shows one number from a table (count / sum / average …) and can turn green / amber / red. */
function DataLink({ node, tables, sx, onChange }: { node: DNode; tables: Table[]; sx: (en: string, fa: string) => string; onChange: (b: DataBind | undefined) => void }) {
  const b = node.data;
  const t = tables.find((x) => x.name === b?.table);
  const set = (patch: Partial<DataBind>) => b && onChange({ ...b, ...patch });
  const num = (v: string) => (v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : undefined);
  return (
    <div className="col" style={{ gap: 4 }} data-testid="dg-data">
      <label className="label">{sx('Data link', 'اتصال به داده')}</label>
      <select className="select sm" data-testid="dg-data-table" aria-label="table" value={b?.table ?? ''} onChange={(e) => onChange(e.target.value ? { table: e.target.value, agg: 'count' } : undefined)}>
        <option value="">{sx('— none —', '— بدون اتصال —')}</option>
        {tables.map((x) => <option key={x.name} value={x.name}>{x.name}</option>)}
      </select>
      {b && t && (
        <>
          <div className="row" style={{ gap: 4 }}>
            <select className="select sm" data-testid="dg-data-agg" aria-label="function" value={b.agg} onChange={(e) => set({ agg: e.target.value as DataAgg })}>
              {DATA_AGGS.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
            <select className="select sm" data-testid="dg-data-col" aria-label="column" value={b.col ?? ''} onChange={(e) => set({ col: e.target.value || undefined })}>
              <option value="">{sx('(rows)', '(ردیف‌ها)')}</option>
              {t.columns.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
            </select>
          </div>
          <div className="row" style={{ gap: 4 }}>
            <select className="select sm" data-testid="dg-data-wc" aria-label="where column" value={b.whereCol ?? ''} onChange={(e) => set({ whereCol: e.target.value || undefined })}>
              <option value="">{sx('all rows', 'همهٔ ردیف‌ها')}</option>
              {t.columns.map((c) => <option key={c.name} value={c.name}>{sx('only where ', 'فقط وقتی ') + c.name + ' ='}</option>)}
            </select>
            {b.whereCol && <input className="input sm" data-testid="dg-data-wv" dir="auto" aria-label="where value" value={b.whereVal ?? ''} onChange={(e) => set({ whereVal: e.target.value })} />}
          </div>
          <input className="input sm" data-testid="dg-data-pre" dir="auto" placeholder={sx('Text before the number', 'متن پیش از عدد')} value={b.prefix ?? ''} onChange={(e) => set({ prefix: e.target.value || undefined })} />
          <div className="row" style={{ gap: 4 }}>
            <input className="input sm" data-testid="dg-data-good" dir="ltr" placeholder={sx('green at', 'سبز از')} value={b.good ?? ''} onChange={(e) => set({ good: num(e.target.value) })} />
            <input className="input sm" data-testid="dg-data-bad" dir="ltr" placeholder={sx('red at', 'قرمز از')} value={b.bad ?? ''} onChange={(e) => set({ bad: num(e.target.value) })} />
          </div>
          <p className="hint">{sx('Green at or above the first number, red at or below the second. If the red number is larger, lower is better.', 'سبز از عدد اول به بالا، قرمز از عدد دوم به پایین. اگر عدد قرمز بزرگ‌تر باشد، کمتر بهتر است.')}</p>
        </>
      )}
    </div>
  );
}

/** A small badge on the shape's corner: a glyph (emoji) or a picture, scaled down to 96 px. */
function IconPick({ node, sx, onChange }: { node: DNode; sx: (en: string, fa: string) => string; onChange: (ic: NodeIcon | undefined) => void }) {
  const ic = node.icon;
  const [err, setErr] = useState('');
  const pick = async (f: File | undefined) => {
    if (!f) return;
    try {
      const r = await fileToSlideImage(f, 96);
      const m = /^data:image\/(png|jpeg|svg\+xml|gif|webp);base64,(.+)$/.exec(r.src);
      if (!m || m[2].length > MAX_ICON_B64) { setErr(sx('Picture too large or not supported', 'تصویر بزرگ است یا پشتیبانی نمی‌شود')); return; }
      setErr('');
      onChange({ ...ic, img: { mime: (m[1] === 'svg+xml' ? 'svg' : m[1]) as 'png', b64: m[2] } });
    } catch { setErr(sx('Could not read the picture', 'تصویر خوانده نشد')); }
  };
  return (
    <div className="col" style={{ gap: 4 }} data-testid="dg-icon">
      <label className="label">{sx('Corner badge', 'نشان گوشه')}</label>
      <div className="row" style={{ gap: 4 }}>
        <input className="input sm" data-testid="dg-icon-glyph" dir="auto" style={{ width: 70 }} placeholder="🏭" aria-label="glyph" value={ic?.glyph ?? ''} onChange={(e) => { const g = Array.from(e.target.value.replace(/[;\r\n]/g, '')).slice(0, 4).join(''); onChange(g || ic?.img ? { ...ic, glyph: g || undefined } : undefined); }} />
        <label className="btn sm" style={{ cursor: 'pointer' }}>{sx('Picture…', 'تصویر…')}<input type="file" accept={Object.values(IMG_MIME).join(',')} data-testid="dg-icon-file" style={{ display: 'none' }} onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} /></label>
        {ic && <button className="btn sm" data-testid="dg-icon-clear" onClick={() => onChange(undefined)}>{sx('Remove', 'حذف')}</button>}
      </div>
      {err && <p className="hint" style={{ color: 'var(--danger, #dc2626)' }}>{err}</p>}
      <p className="hint">{sx('A picture replaces the glyph when both are set.', 'اگر هر دو باشند، تصویر جای نویسه را می‌گیرد.')}</p>
    </div>
  );
}
