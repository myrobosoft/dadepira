// Auto-complete for the SQL editor: keywords, tables, columns (also through aliases), functions.
/** Words, quoted identifiers and punctuation; strings and comments are dropped. */
const lex = (sql: string): string[] => (sql.match(/--[^\n]*|\/\*[\s\S]*?\*\/|'(?:[^']|'')*'?|"(?:[^"]|"")*"?|[\p{L}\p{N}_$]+|[^\s]/gu) ?? []).filter((t) => !t.startsWith('--') && !t.startsWith('/*') && !t.startsWith("'"));

export interface CompleteSchema {
  tables: { name: string; columns: { name: string; type: string }[] }[];
  fns: { name: string; sig: string }[];
}
export type CompKind = 'table' | 'column' | 'fn' | 'kw';
export interface Completion { label: string; insert: string; kind: CompKind; detail?: string }
export interface CompleteResult { from: number; to: number; items: Completion[] }

export const SQL_KEYWORDS = `SELECT DISTINCT FROM WHERE GROUP BY ORDER HAVING LIMIT OFFSET AS JOIN INNER LEFT RIGHT FULL OUTER CROSS ON USING AND OR NOT IN IS NULL LIKE GLOB BETWEEN EXISTS CASE WHEN THEN ELSE END UNION ALL INTERSECT EXCEPT ASC DESC WITH OVER PARTITION VALUES ESCAPE COLLATE TRUE FALSE`.split(/\s+/);

const SIMPLE = /^[A-Za-z_][A-Za-z0-9_]*$/;
/** Quotes an identifier when it is not a plain one (spaces, Persian letters, digits first …). */
export const quoteIdent = (n: string) => (SIMPLE.test(n) ? n : `"${n.replace(/"/g, '""')}"`);

const unquote = (s: string) => (s.startsWith('"') && s.endsWith('"') ? s.slice(1, -1).replace(/""/g, '"') : s);
const WORD = /[\p{L}\p{N}_$]/u;
const TABLE_AFTER = new Set(['from', 'join', 'into', 'update', 'table']);
const NOT_ALIAS = new Set(['where', 'group', 'order', 'having', 'limit', 'on', 'using', 'join', 'inner', 'left', 'right', 'full', 'cross', 'outer', 'union', 'select', 'set', 'values', 'offset', 'except', 'intersect']);

/** Tables used in the statement around the caret and the aliases they were given. */
export function tablesInQuery(sql: string, schema: CompleteSchema): Map<string, string> {
  const out = new Map<string, string>(); // alias or name (lower case) -> table name
  const toks = lex(sql);
  const byName = new Map(schema.tables.map((t) => [t.name.toLowerCase(), t.name]));
  for (let i = 0; i < toks.length; i++) {
    const kw = toks[i].toLowerCase();
    if (!TABLE_AFTER.has(kw)) continue;
    const t = toks[i + 1];
    if (!t) continue;
    const name = unquote(t);
    const real = byName.get(name.toLowerCase());
    if (!real) continue;
    out.set(real.toLowerCase(), real);
    let a = toks[i + 2];
    if (a && a.toLowerCase() === 'as') a = toks[i + 3];
    if (a && /^[\p{L}\p{N}_$"]/u.test(a) && !NOT_ALIAS.has(a.toLowerCase())) out.set(unquote(a).toLowerCase(), real);
  }
  return out;
}

const score = (label: string, q: string): number => {
  if (q === '') return 1;
  const l = label.toLowerCase();
  if (l === q) return 0;
  if (l.startsWith(q)) return 1;
  if (l.split(/[_\s.]/).some((w) => w.startsWith(q))) return 2;
  if (l.includes(q)) return 3;
  return -1;
};

/** Suggestions for the word at `caret` (the text before it decides the context). */
export function complete(sql: string, caret: number, schema: CompleteSchema, explicit = false): CompleteResult | null {
  let from = caret;
  while (from > 0 && WORD.test(sql[from - 1])) from--;
  const prefix = sql.slice(from, caret);
  // inside a string or comment: nothing to suggest
  const before = sql.slice(0, from);
  if (((before.match(/'/g) ?? []).length % 2) === 1 || /--[^\n]*$/.test(before)) return null;
  const q = prefix.toLowerCase();
  const used = tablesInQuery(sql, schema);
  const colItems = (tbl: string, qualify: boolean): Completion[] => {
    const t = schema.tables.find((x) => x.name === tbl);
    return (t?.columns ?? []).map((c) => ({ label: c.name, insert: quoteIdent(c.name), kind: 'column' as const, detail: qualify ? `${t!.name} · ${c.type}` : c.type }));
  };
  let items: Completion[] = [];
  // "alias." / "table." -> that table's columns
  const dot = /([\p{L}\p{N}_$"]+)\.$/u.exec(before);
  if (dot) {
    const key = unquote(dot[1]).toLowerCase();
    const tbl = used.get(key) ?? schema.tables.find((t) => t.name.toLowerCase() === key)?.name;
    if (!tbl) return null;
    items = colItems(tbl, false);
  } else {
    if (prefix === '' && !explicit) return null;
    const prev = lex(before).pop();
    const afterTable = !!prev && TABLE_AFTER.has(prev.toLowerCase());
    const tableItems: Completion[] = schema.tables.map((t) => ({ label: t.name, insert: quoteIdent(t.name), kind: 'table', detail: `${t.columns.length}` }));
    if (afterTable) items = tableItems;
    else {
      const cols: Completion[] = [];
      const seen = new Set<string>();
      for (const tbl of new Set(used.values())) for (const c of colItems(tbl, true)) if (!seen.has(c.label.toLowerCase())) { seen.add(c.label.toLowerCase()); cols.push(c); }
      items = [
        ...cols,
        ...tableItems,
        ...schema.fns.map((f) => ({ label: f.name, insert: `${f.name}(`, kind: 'fn' as const, detail: f.sig })),
        ...SQL_KEYWORDS.map((k) => ({ label: k, insert: k, kind: 'kw' as const })),
      ];
    }
  }
  const ranked = items
    .map((it, i) => ({ it, s: score(it.label, q), i }))
    .filter((x) => x.s >= 0 && !(x.it.label.toLowerCase() === q && items.filter((y) => y.label.toLowerCase() === q).length === 1 && !explicit))
    .sort((a, b) => a.s - b.s || a.i - b.i)
    .slice(0, 40)
    .map((x) => x.it);
  if (!ranked.length) return null;
  return { from, to: caret, items: ranked };
}
