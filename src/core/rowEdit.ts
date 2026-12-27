/** Saving several cells of one row at once (the edit dialog of live apps): all are checked, then all are written or none. */
import { coerce } from './typeDetect';
import { orphanErrors, hasIntegrity } from './integrity';
import { parseResult } from './planMonth';
import { checkTableRules, checkValue, describeError, hardErrors } from './tableDesign';
import type { Cell, Relation, Table } from './types';

export type RowEdit = { ok: true; row: Cell[]; changed: number } | { ok: false; error: string; fields: string[]; warn?: boolean };

/** Typed text of a number column: Persian digits, decimal comma and grouped thousands as on the results screens. */
function amount(text: string): number | null | 'bad' {
  const t = text.trim();
  const neg = t.startsWith('-') || t.startsWith('−');
  const v = parseResult(neg ? t.slice(1) : t);
  if (v === 'bad' || (neg && v === null)) return 'bad';
  return neg && v !== null ? -v : v;
}

/** `values`: column name to typed text. `before`: what the form showed, so a row that changed meanwhile is not overwritten. */
export function editRow(tables: Table[], relations: Relation[], table: string, row: number, values: Record<string, string>, before: Record<string, string>, fa: boolean, force = false): RowEdit {
  const fail = (error: string, fields: string[] = [], warn = false): RowEdit => ({ ok: false, error, fields, ...(warn ? { warn } : {}) });
  const t = tables.find((x) => x.name === table);
  const old = t?.rows[row];
  const stale = () => fail(fa ? 'این ردیف در همین فاصله عوض شده است. پنجره را ببندید و دوباره باز کنید.' : 'This row changed meanwhile. Close and open it again.');
  if (!t || !old) return stale();
  const next = old.slice();
  const changed: number[] = [];
  for (const [name, text] of Object.entries(values)) {
    const col = t.columns.findIndex((c) => c.name === name);
    if (col < 0) return stale();
    if (text === (before[name] ?? '')) continue;
    if (String(old[col] ?? '') !== (before[name] ?? '')) return stale();
    const type = t.columns[col].type;
    let value: Cell | undefined;
    if (type === 'integer' || type === 'real') {
      const n = amount(text);
      value = n === 'bad' || (type === 'integer' && n !== null && !Number.isInteger(n)) ? undefined : n;
    } else value = coerce(text, type);
    if (value === undefined) return fail(`${fa ? 'مقدار نامعتبر برای ' : 'Invalid value for '}${name}`, [name]);
    if (value === old[col]) continue;
    const isKey = t.pk?.includes(name) || relations.some((r) => r.toTable === table && r.toColumn === name);
    if (isKey || (t.columns[col].spec?.auto && old[col] !== null)) return fail(fa ? `«${name}» را فقط در خود جدول می‌توان تغییر داد.` : `"${name}" can only be changed in the table itself.`, [name]);
    next[col] = value;
    changed.push(col);
  }
  const hard = changed.flatMap((col) => [...hardErrors(checkValue(t, col, next[col], row, tables, t.rows, row, next)), ...hardErrors(checkTableRules(t, next, col))]);
  if (hard.length) return fail(hard.map((e) => describeError(t, e, fa)).join(' · '), hard.map((e) => t.columns[e.col]?.name ?? ''));
  if (!force) {
    const soft = changed.flatMap((col) => [...checkValue(t, col, next[col], row, tables, t.rows, row, next), ...checkTableRules(t, next, col)]).filter((e) => e.soft);
    if (soft.length) return fail(soft.map((e) => describeError(t, e, fa)).join(' · '), soft.map((e) => t.columns[e.col]?.name ?? ''), true);
  }
  if (changed.length && hasIntegrity(relations)) {
    const orphan = orphanErrors(tables, relations, table, next, fa);
    if (orphan.length) return fail(orphan.join(' · '));
  }
  return { ok: true, row: next, changed: changed.length };
}
