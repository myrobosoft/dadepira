// Saved import templates: how a kind of file (one instrument, one lab export) should be read.
// Kept in this browser (localStorage); the file layout, delimiter, header rows and column types are remembered.
import type { ColType } from './types';

export interface ImportTemplate {
  name: string;
  delimiter: string;
  hasHeader: boolean;
  skipLines: number;
  headerRows: number;
  /** column names produced by this layout: used to recognise the same kind of file next time */
  headers: string[];
  types: Record<string, ColType>;
  /** original column name → name the user chose */
  renames?: Record<string, string>;
  /** original names of columns not to import */
  skips?: string[];
}

const KEY = 'dadepira.importTemplates';

export function loadTemplates(): ImportTemplate[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((t) => t && typeof t.name === 'string' && Array.isArray(t.headers)) : [];
  } catch {
    return [];
  }
}

export function saveTemplate(t: ImportTemplate): ImportTemplate[] {
  const all = loadTemplates().filter((x) => x.name !== t.name);
  all.push(t);
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* storage may be blocked */ }
  return all;
}

export function deleteTemplate(name: string): ImportTemplate[] {
  const all = loadTemplates().filter((x) => x.name !== name);
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* ignore */ }
  return all;
}

/** Share of the template's column names found in these headers (case-insensitive). */
export function overlap(t: ImportTemplate, headers: string[]): number {
  if (!t.headers.length) return 0;
  const have = new Set(headers.map((h) => h.trim().toLowerCase()));
  return t.headers.filter((h) => have.has(h.trim().toLowerCase())).length / t.headers.length;
}

/** The best template for a file with these headers, if it is a clear match. */
export function matchTemplate(all: ImportTemplate[], headers: string[]): ImportTemplate | null {
  let best: ImportTemplate | null = null;
  let score = 0.8;
  for (const t of all) { const o = overlap(t, headers); if (o >= score) { best = t; score = o; } }
  return best;
}
