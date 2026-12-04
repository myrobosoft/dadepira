// Turns the value a custom function returned into a project table, so the result can be used by every module
// (queries, dashboards, presentations, reports, forms, apps).
import { coerce, detectType } from './typeDetect';
import type { Cell, Column, Table } from './types';

const str = (v: unknown): string | null => (v === null || v === undefined ? null : typeof v === 'object' ? JSON.stringify(v) : String(v));

export function safeTableName(raw: string): string {
  const n = raw.trim().replace(/[^\p{L}\p{N}_]+/gu, '_').replace(/^_+|_+$/g, '');
  return (/^\p{N}/u.test(n) ? '_' + n : n).slice(0, 60) || 'result';
}

/**
 * Accepts: an array of objects, `{columns, rows}`, a 2-D array (first row = headers when they are all text),
 * a 1-D array (one column) or a single value. Returns null when there is nothing to show.
 */
export function resultToTable(name: string, v: unknown): Table | null {
  let heads: string[] = [];
  let rows: unknown[][] = [];
  if (v && typeof v === 'object' && !Array.isArray(v) && Array.isArray((v as { columns?: unknown }).columns) && Array.isArray((v as { rows?: unknown }).rows)) {
    heads = (v as { columns: unknown[] }).columns.map((c) => String(c));
    rows = (v as { rows: unknown[][] }).rows;
  } else if (Array.isArray(v) && v.length && v.every((r) => r && typeof r === 'object' && !Array.isArray(r))) {
    const keys: string[] = [];
    for (const r of v as Record<string, unknown>[]) for (const k of Object.keys(r)) if (!keys.includes(k)) keys.push(k);
    heads = keys;
    rows = (v as Record<string, unknown>[]).map((r) => keys.map((k) => r[k]));
  } else if (Array.isArray(v) && v.length && v.every((r) => Array.isArray(r))) {
    const m = v as unknown[][];
    const w = Math.max(...m.map((r) => r.length));
    const headerRow = m.length > 1 && m[0].length > 0 && m[0].every((x) => typeof x === 'string' && x.trim() !== '');
    heads = headerRow ? m[0].map((x) => String(x)) : Array.from({ length: w }, (_, i) => 'col' + (i + 1));
    rows = headerRow ? m.slice(1) : m;
  } else if (Array.isArray(v) && v.length) {
    heads = ['value'];
    rows = v.map((x) => [x]);
  } else if (v !== null && v !== undefined && !Array.isArray(v)) {
    heads = ['value'];
    rows = [[v]];
  } else return null;
  // unique, non-empty column names
  const seen = new Set<string>();
  heads = heads.map((h, i) => {
    let base = h.trim() || 'col' + (i + 1);
    for (let k = 2; seen.has(base.toLowerCase()); k++) base = `${h.trim() || 'col' + (i + 1)}_${k}`;
    seen.add(base.toLowerCase());
    return base;
  });
  const columns: Column[] = heads.map((h, ci) => ({ name: h, type: detectType(rows.map((r) => str(r[ci]))) }));
  const out: Cell[][] = rows.map((r) => columns.map((c, ci) => coerce(typeof r[ci] === 'object' && r[ci] !== null ? str(r[ci]) : r[ci], c.type) ?? null));
  return { name: safeTableName(name), columns, rows: out };
}
