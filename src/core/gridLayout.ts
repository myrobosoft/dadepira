import type { GridRect } from './types';

export const GRID_COLS = 12;

export interface Placed {
  id: string;
  rect: GridRect;
}

export function overlaps(a: GridRect, b: GridRect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** Keeps a rectangle inside the grid and at least 1x1. */
export function clampRect(r: GridRect, minW = 2, minH = 2): GridRect {
  const w = Math.min(GRID_COLS, Math.max(minW, Math.round(r.w)));
  const h = Math.max(minH, Math.round(r.h));
  const x = Math.min(GRID_COLS - w, Math.max(0, Math.round(r.x)));
  const y = Math.max(0, Math.round(r.y));
  return { x, y, w, h };
}

/**
 * Pushes widgets that collide with `movedId` downwards (cascading), like a spreadsheet of tiles.
 * The moved widget keeps its place; everything else yields.
 */
export function resolveCollisions<T extends Placed>(items: T[], movedId: string): T[] {
  const out = items.map((i) => ({ ...i, rect: { ...i.rect } }));
  const moved = out.find((i) => i.id === movedId);
  if (!moved) return out;
  const queue: T[] = [moved];
  let guard = 0;
  while (queue.length > 0 && guard++ < 5000) {
    const cur = queue.shift()!;
    for (const other of out) {
      if (other === cur || other.id === movedId) continue;
      if (overlaps(cur.rect, other.rect)) {
        other.rect.y = cur.rect.y + cur.rect.h;
        queue.push(other);
      }
    }
  }
  return out;
}

/** Moves every widget as far up as it can go without overlapping, so no gaps are left behind. */
export function compact<T extends Placed>(items: T[]): T[] {
  const sorted = items.map((i) => ({ ...i, rect: { ...i.rect } })).sort((a, b) => a.rect.y - b.rect.y || a.rect.x - b.rect.x);
  const placed: T[] = [];
  for (const it of sorted) {
    while (it.rect.y > 0) {
      const probe = { ...it.rect, y: it.rect.y - 1 };
      if (placed.some((p) => overlaps(probe, p.rect))) break;
      it.rect.y -= 1;
    }
    placed.push(it);
  }
  // keep the caller's order
  return items.map((i) => placed.find((p) => p.id === i.id)!);
}

/** Finds the first free spot (row by row) for a new w x h widget. */
export function findFreeSpot(items: Placed[], w: number, h: number): GridRect {
  for (let y = 0; y < 1000; y++) {
    for (let x = 0; x + w <= GRID_COLS; x++) {
      const r = { x, y, w, h };
      if (!items.some((i) => overlaps(r, i.rect))) return r;
    }
  }
  return { x: 0, y: 0, w, h };
}

/** Applies a move or resize, then resolves collisions and closes gaps. */
export function applyRect<T extends Placed>(items: T[], id: string, rect: GridRect, minW = 2, minH = 2): T[] {
  const next = items.map((i) => (i.id === id ? { ...i, rect: clampRect(rect, minW, minH) } : i));
  return compact(resolveCollisions(next, id));
}
