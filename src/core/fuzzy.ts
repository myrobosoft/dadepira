// Finds spellings of the same thing in a text column ("Tehran", "tehran ", "Tehrann", "تهران" / "تهـران").
import type { Cell, Table } from './types';

/** Letters and digits unified for comparison: case, spaces, Arabic/Persian yeh-kaf, tatweel, diacritics, digits. */
export function normalizeText(s: string): string {
  return s
    .normalize('NFKD').replace(/[̀-ًͯ-ٰٟـ]/g, '')
    .replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/ۀ/g, 'ه').replace(/[أإآ]/g, 'ا')
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .toLowerCase().replace(/[\s_\-.,]+/g, ' ').trim();
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

export const similarity = (a: string, b: string): number => { const m = Math.max(a.length, b.length); return m === 0 ? 1 : 1 - levenshtein(a, b) / m; };

export interface Cluster { canonical: string; members: { value: string; count: number }[] }

/** Groups values that are the same after normalizing, or at least `threshold` similar (default 0.85). Only groups with 2+ spellings are returned. */
export function findClusters(table: Table, col: number, threshold = 0.85, maxValues = 2000): Cluster[] {
  const counts = new Map<string, number>();
  for (const r of table.rows) { const v = r[col]; if (typeof v === 'string' && v.trim() !== '') counts.set(v, (counts.get(v) ?? 0) + 1); }
  const vals = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, maxValues); // most frequent first = canonical
  const norm = vals.map(([v]) => normalizeText(v));
  const group: number[] = vals.map((_, i) => i);
  const root = (i: number): number => (group[i] === i ? i : (group[i] = root(group[i])));
  for (let i = 0; i < vals.length; i++) for (let j = i + 1; j < vals.length; j++) {
    if (root(i) === root(j)) continue;
    const a = norm[i], b = norm[j];
    if (a === b || (Math.min(a.length, b.length) >= 4 && Math.abs(a.length - b.length) <= 2 && similarity(a, b) >= threshold)) group[root(j)] = root(i);
  }
  const byRoot = new Map<number, Cluster>();
  vals.forEach(([v, n], i) => {
    const r = root(i);
    const c = byRoot.get(r) ?? { canonical: vals[r][0], members: [] };
    c.members.push({ value: v, count: n }); byRoot.set(r, c);
  });
  return [...byRoot.values()].filter((c) => c.members.length > 1);
}

/** Replaces every member of the clusters by the canonical spelling (the canonical can be edited by the caller). */
export function applyClusters(table: Table, col: number, clusters: Cluster[]): { rows: Cell[][]; changed: number } {
  const map = new Map<string, string>();
  for (const c of clusters) for (const m of c.members) if (m.value !== c.canonical) map.set(m.value, c.canonical);
  let changed = 0;
  const rows = table.rows.map((r) => {
    const v = r[col];
    const to = typeof v === 'string' ? map.get(v) : undefined;
    if (to === undefined) return r;
    changed++;
    const c = r.slice(); c[col] = to; return c;
  });
  return { rows, changed };
}
