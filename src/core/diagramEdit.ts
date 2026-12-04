import type { DEdge, DGroup, DNode, Diagram } from './diagram';

/** A node's box (what the designer sees on the canvas). */
export interface Box { id: string; x: number; y: number; w: number; h: number }
export type AlignMode = 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom';

/** New top-left positions that align the boxes (to the outer edge or centre of the whole selection). */
export function alignBoxes(boxes: Box[], mode: AlignMode): Map<string, [number, number]> {
  const out = new Map<string, [number, number]>();
  if (boxes.length < 2) return out;
  const l = Math.min(...boxes.map((b) => b.x)), r = Math.max(...boxes.map((b) => b.x + b.w));
  const t = Math.min(...boxes.map((b) => b.y)), bt = Math.max(...boxes.map((b) => b.y + b.h));
  for (const b of boxes) {
    let x = b.x, y = b.y;
    if (mode === 'left') x = l; else if (mode === 'right') x = r - b.w; else if (mode === 'centerX') x = (l + r) / 2 - b.w / 2;
    else if (mode === 'top') y = t; else if (mode === 'bottom') y = bt - b.h; else y = (t + bt) / 2 - b.h / 2;
    out.set(b.id, [Math.round(x), Math.round(y)]);
  }
  return out;
}

/** Equal gaps between the boxes along one axis; the outermost two stay where they are. Needs 3+ boxes. */
export function distributeBoxes(boxes: Box[], axis: 'x' | 'y'): Map<string, [number, number]> {
  const out = new Map<string, [number, number]>();
  if (boxes.length < 3) return out;
  const k = axis === 'x' ? 'x' : 'y', sz = axis === 'x' ? 'w' : 'h';
  const sorted = [...boxes].sort((a, b) => a[k] - b[k]);
  const first = sorted[0], last = sorted[sorted.length - 1];
  const total = last[k] + last[sz] - first[k];
  const gap = (total - sorted.reduce((s, b) => s + b[sz], 0)) / (sorted.length - 1);
  let cur = first[k];
  for (const b of sorted) {
    out.set(b.id, axis === 'x' ? [Math.round(cur), b.y] : [b.x, Math.round(cur)]);
    cur += b[sz] + gap;
  }
  return out;
}

export const snapTo = (v: number, grid: number): number => (grid > 0 ? Math.round(v / grid) * grid : v);

/** Ids of the boxes that touch the rectangle (marquee selection). */
export function boxesInRect(boxes: Box[], r: { x: number; y: number; w: number; h: number }): string[] {
  return boxes.filter((b) => b.x < r.x + r.w && b.x + b.w > r.x && b.y < r.y + r.h && b.y + b.h > r.y).map((b) => b.id);
}

export interface Clip { nodes: DNode[]; edges: DEdge[]; groups: DGroup[] }

/** Copy of the selected nodes with the links between them (and groups wholly inside). */
export function copyNodes(d: Diagram, ids: string[]): Clip {
  const set = new Set(ids);
  return {
    nodes: d.nodes.filter((n) => set.has(n.id)).map((n) => ({ ...n, style: n.style ? { ...n.style } : undefined })),
    edges: d.edges.filter((e) => set.has(e.from) && set.has(e.to)).map((e) => ({ ...e })),
    groups: (d.groups ?? []).filter((g) => g.nodes.length > 0 && g.nodes.every((x) => set.has(x))).map((g) => ({ ...g, nodes: [...g.nodes] })),
  };
}

/** Paste a clip into the diagram with fresh ids, shifted by (dx, dy). Returns the new ids. `at` gives the position each node had. */
export function pasteNodes(d: Diagram, clip: Clip, dx: number, dy: number, at: (id: string) => [number, number] | undefined): string[] {
  const map = new Map<string, string>();
  const used = new Set([...d.nodes.map((n) => n.id), ...(d.groups ?? []).map((g) => g.id)]);
  let k = d.nodes.length + 1;
  for (const n of clip.nodes) {
    while (used.has('n' + k)) k++;
    map.set(n.id, 'n' + k); used.add('n' + k);
  }
  for (const n of clip.nodes) {
    const p = at(n.id);
    d.nodes.push({ ...n, id: map.get(n.id)!, style: n.style ? { ...n.style } : undefined, x: p ? Math.round(p[0] + dx) : undefined, y: p ? Math.round(p[1] + dy) : undefined });
  }
  for (const e of clip.edges) d.edges.push({ ...e, from: map.get(e.from)!, to: map.get(e.to)! });
  if (clip.groups.length) {
    d.groups = d.groups ?? [];
    let gk = d.groups.length + 1;
    for (const g of clip.groups) {
      while (used.has('g' + gk)) gk++;
      used.add('g' + gk);
      d.groups.push({ id: 'g' + gk, title: g.title, nodes: g.nodes.map((x) => map.get(x)!).filter(Boolean) });
    }
  }
  return [...map.values()];
}

/** Remove nodes together with their links and group memberships (empty groups are dropped). */
export function removeNodes(d: Diagram, ids: string[]): void {
  const set = new Set(ids);
  d.nodes = d.nodes.filter((n) => !set.has(n.id));
  d.edges = d.edges.filter((e) => !set.has(e.from) && !set.has(e.to));
  if (d.groups) {
    d.groups.forEach((g) => { g.nodes = g.nodes.filter((x) => !set.has(x)); });
    const keep = d.groups.filter((g) => g.nodes.length > 0 || d.groups!.some((o) => o.parent === g.id));
    d.groups = keep.length ? keep : undefined;
  }
}
