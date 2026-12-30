/**
 * Arabic ي / ك and Persian ی / ک look the same but are different characters, so "علي" and "علی" are counted, searched and joined
 * as two words. New text is stored with the Persian letters; this also repairs what a project already holds.
 */
import type { QueryDef, Table } from './types';
import type { Sheet } from './sheet';

const ARABIC = /[يك]/;

export const faLetters = (s: string): string => (ARABIC.test(s) ? s.replace(/ي/g, 'ی').replace(/ك/g, 'ک') : s);

/** For comparing and searching only: letter case, ي/ى/ی and ك/ک do not matter. */
export const foldLetters = (s: string): string => faLetters(s.toLowerCase()).replace(/ى/g, 'ی');

export interface LetterFix { tables: Table[]; sheets: Sheet[]; queries: QueryDef[]; cells: number }

/** The same project with Persian letters in table cells, allowed-value lists, sheet text (not formulas) and query filters. */
export function fixLetters(p: { tables: Table[]; sheets: Sheet[]; queries: QueryDef[] }): LetterFix {
  let cells = 0;
  const fix = (s: string) => { const out = faLetters(s); if (out !== s) cells++; return out; };
  const tables = p.tables.map((t) => {
    let changed = false;
    const rows = t.rows.map((r) => {
      if (!r.some((v) => typeof v === 'string' && ARABIC.test(v))) return r;
      changed = true;
      return r.map((v, i) => (typeof v === 'string' && t.columns[i]?.type === 'text' ? fix(v) : v));
    });
    const columns = t.columns.map((c) => {
      if (!c.spec?.list?.some((x) => ARABIC.test(x))) return c;
      changed = true;
      return { ...c, spec: { ...c.spec, list: c.spec.list.map(faLetters) } };
    });
    return changed ? { ...t, rows, columns } : t;
  });
  const sheets = p.sheets.map((sh) => {
    if (!sh.data.some((r) => r.some((v) => v && v[0] !== '=' && ARABIC.test(v)))) return sh;
    return { ...sh, data: sh.data.map((r) => r.map((v) => (v && v[0] !== '=' ? fix(v) : v))) };
  });
  const queries = p.queries.map((q) => (q.filters.some((f) => ARABIC.test(f.value + f.value2)) ? { ...q, filters: q.filters.map((f) => ({ ...f, value: faLetters(f.value), value2: faLetters(f.value2) })) } : q));
  return { tables, sheets, queries, cells };
}
