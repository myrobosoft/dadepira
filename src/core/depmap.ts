// Formula dependency map: who feeds a cell (upstream), who it feeds (downstream), and how sheets depend on each other.
import { formulaRefs } from './trace';
import type { Rect } from './a1';
import type { Sheet } from './sheet';

export interface Cell { s: number; r: number; c: number }
interface Entry { s: number; r: number; c: number; hits: { s: number; rect: Rect }[] }
export interface Graph { sheets: Sheet[]; entries: Entry[]; byKey: Map<string, Entry> }

const key = (s: number, r: number, c: number) => `${s}:${r}:${c}`;
const area = (x: Rect) => (x.r2 - x.r1 + 1) * (x.c2 - x.c1 + 1);
const inRect = (x: Rect, r: number, c: number) => r >= x.r1 && r <= x.r2 && c >= x.c1 && c <= x.c2;

/** Defined names written in a formula are expanded to the references they stand for. */
function expandNames(raw: string, names: Map<string, string>): string {
  if (!names.size) return raw;
  return raw.replace(/"(?:[^"]|"")*"|[A-Za-z_؀-ۿ][\w.؀-ۿ]*(?![\w(!])/g, (m) => (m[0] === '"' ? m : names.get(m.toLowerCase()) ?? m));
}

export function buildGraph(sheets: Sheet[]): Graph {
  const idx = new Map(sheets.map((x, i) => [x.name.toLowerCase(), i]));
  const names = new Map<string, string>();
  for (const sh of sheets) if (sh.names) for (const [k, v] of Object.entries(sh.names)) names.set(k.toLowerCase(), v);
  const entries: Entry[] = [];
  const byKey = new Map<string, Entry>();
  sheets.forEach((sh, s) => {
    sh.data.forEach((row, r) => row.forEach((raw, c) => {
      if (raw[0] !== '=') return;
      const hits: Entry['hits'] = [];
      for (const h of formulaRefs(expandNames(raw, names))) {
        const t = h.sheet === null ? s : idx.get(h.sheet.toLowerCase());
        if (t !== undefined) hits.push({ s: t, rect: h.rect });
      }
      const e = { s, r, c, hits };
      entries.push(e);
      byKey.set(key(s, r, c), e);
    }));
  });
  return { sheets, entries, byKey };
}

export interface Level { depth: number; cells: Cell[]; /** true when the list was cut */ cut: boolean }
export interface Chain { levels: Level[]; /** the starting cell can reach itself */ cycle: boolean; total: number }

const CAP = 400;

/** Cells a formula cell reads (ranges expanded, capped). Constants have none. */
function reads(g: Graph, n: Cell, cap: number): { cells: Cell[]; cut: boolean } {
  const e = g.byKey.get(key(n.s, n.r, n.c));
  const cells: Cell[] = [];
  if (!e) return { cells, cut: false };
  for (const h of e.hits) {
    const sh = g.sheets[h.s];
    const r2 = Math.min(h.rect.r2, sh.data.length - 1);
    for (let r = h.rect.r1; r <= r2; r++) {
      const row = sh.data[r];
      for (let c = h.rect.c1; c <= Math.min(h.rect.c2, row.length - 1); c++) {
        if (row[c] === '' && !(h.rect.r1 === h.rect.r2 && h.rect.c1 === h.rect.c2)) continue;
        if (cells.length >= cap) return { cells, cut: true };
        cells.push({ s: h.s, r, c });
      }
    }
  }
  return { cells, cut: false };
}

/** Formula cells that read any of the given cells directly. */
function readers(g: Graph, from: Cell[], cap: number): { cells: Cell[]; cut: boolean } {
  const set = new Set(from.map((x) => key(x.s, x.r, x.c)));
  const out: Cell[] = [];
  for (const e of g.entries) {
    let hit = false;
    for (const h of e.hits) {
      if (area(h.rect) <= from.length) { for (let r = h.rect.r1; r <= h.rect.r2 && !hit; r++) for (let c = h.rect.c1; c <= h.rect.c2; c++) if (set.has(key(h.s, r, c))) { hit = true; break; } }
      else hit = from.some((x) => x.s === h.s && inRect(h.rect, x.r, x.c));
      if (hit) break;
    }
    if (hit) { if (out.length >= cap) return { cells: out, cut: true }; out.push({ s: e.s, r: e.r, c: e.c }); }
  }
  return { cells: out, cut: false };
}

/** Breadth-first levels of everything a cell depends on (dir "up") or feeds (dir "down"). */
export function chain(g: Graph, start: Cell, dir: 'up' | 'down', maxDepth = 6): Chain {
  const seen = new Set([key(start.s, start.r, start.c)]);
  const levels: Level[] = [];
  let frontier = [start];
  let cycle = false;
  let total = 0;
  for (let d = 1; d <= maxDepth && frontier.length; d++) {
    let next: Cell[] = [];
    let cut = false;
    if (dir === 'up') {
      for (const n of frontier) { const x = reads(g, n, CAP); next.push(...x.cells); cut ||= x.cut; }
    } else {
      const x = readers(g, frontier, CAP); next = x.cells; cut = x.cut;
    }
    const fresh: Cell[] = [];
    for (const n of next) {
      const k = key(n.s, n.r, n.c);
      if (k === key(start.s, start.r, start.c)) cycle = true;
      if (seen.has(k)) continue;
      seen.add(k);
      fresh.push(n);
    }
    if (!fresh.length) break;
    const kept = fresh.slice(0, CAP);
    levels.push({ depth: d, cells: kept, cut: cut || fresh.length > CAP });
    total += kept.length;
    frontier = kept;
  }
  return { levels, cycle, total };
}

export type Role = 'input' | 'calc' | 'output' | 'loose';
export interface SheetRole { name: string; inputs: number; calcs: number; outputs: number; formulas: number; constants: number }

/** Role of every non-empty cell: input = a typed value that formulas read, calc = formula others read, output = formula nobody reads. */
export function roles(g: Graph): { perSheet: SheetRole[]; role: (c: Cell) => Role } {
  const used = new Set<string>();
  for (const e of g.entries) for (const h of e.hits) {
    const sh = g.sheets[h.s];
    const r2 = Math.min(h.rect.r2, sh.data.length - 1);
    for (let r = h.rect.r1; r <= r2; r++) for (let c = h.rect.c1; c <= Math.min(h.rect.c2, (sh.data[r]?.length ?? 0) - 1); c++) used.add(key(h.s, r, c));
  }
  const role = (c: Cell): Role => {
    const raw = g.sheets[c.s].data[c.r]?.[c.c] ?? '';
    const u = used.has(key(c.s, c.r, c.c));
    if (raw[0] === '=') return u ? 'calc' : 'output';
    return u ? 'input' : 'loose';
  };
  const perSheet = g.sheets.map((sh, s) => {
    const x: SheetRole = { name: sh.name, inputs: 0, calcs: 0, outputs: 0, formulas: 0, constants: 0 };
    sh.data.forEach((row, r) => row.forEach((raw, c) => {
      if (raw === '') return;
      if (raw[0] === '=') x.formulas++; else x.constants++;
      const k = role({ s, r, c });
      if (k === 'input') x.inputs++; else if (k === 'calc') x.calcs++; else if (k === 'output') x.outputs++;
    }));
    return x;
  });
  return { perSheet, role };
}

export interface SheetEdge { from: number; to: number; formulas: number }
/** Sheet-to-sheet links: `from` reads values of `to`. */
export function sheetLinks(g: Graph): SheetEdge[] {
  const m = new Map<string, SheetEdge>();
  for (const e of g.entries) {
    const seen = new Set<number>();
    for (const h of e.hits) if (h.s !== e.s && !seen.has(h.s)) {
      seen.add(h.s);
      const k = `${e.s}>${h.s}`;
      const x = m.get(k) ?? { from: e.s, to: h.s, formulas: 0 };
      x.formulas++;
      m.set(k, x);
    }
  }
  return [...m.values()].sort((a, b) => b.formulas - a.formulas);
}
