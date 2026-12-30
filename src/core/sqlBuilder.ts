import { faLetters } from './persianLetters';
import { looseNumber, normalizeDigits, normalizeJdate } from './typeDetect';
import type { ColType, QFilter, QField, QJoin, QueryDef, Table } from './types';

/** Quotes an SQL identifier. */
export function qi(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

export function qref(table: string, column: string): string {
  return `${qi(table)}.${qi(column)}`;
}

function quoteString(v: string): string {
  return `'${v.replace(/'/g, "''")}'`;
}

const NUM_RE = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;

/** Turns user text into a safe SQL literal, guided by the column type. */
export function sqlLiteral(value: string, type: ColType | undefined): string {
  const v = value.trim();
  if (type === 'integer' || type === 'real') {
    const n = normalizeDigits(v);
    if (NUM_RE.test(n)) return String(Number(n));
    const loose = looseNumber(v); // "1,000", "۱٬۰۰۰", "50%"
    return loose === null ? quoteString(value) : String(loose);
  }
  if (type === 'boolean') {
    const l = v.toLowerCase();
    if (l === 'true' || l === 'yes' || l === '1') return '1';
    if (l === 'false' || l === 'no' || l === '0') return '0';
    return quoteString(value);
  }
  if (type === 'jdate') return quoteString(normalizeJdate(v) ?? normalizeDigits(v));
  return quoteString(type === 'date' ? normalizeDigits(v) : value);
}

function escapeLike(v: string): string {
  return quoteString(v.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_'));
}

/**
 * Tables that can be referenced: the base plus every join that is complete and
 * attached to an already-included table. Order is the SQL order.
 */
export function activeJoins(q: QueryDef): QJoin[] {
  if (!q.base) return [];
  const included = new Set([q.base.toLowerCase()]);
  const out: QJoin[] = [];
  for (const j of q.joins) {
    if (!j.table || !j.leftTable) continue;
    if (j.rawOn ? safeExpr(j.onRaw) === null : !j.leftColumn || !j.rightColumn) continue;
    if (included.has(j.table.toLowerCase())) continue;
    if (!included.has(j.leftTable.toLowerCase())) continue;
    included.add(j.table.toLowerCase());
    out.push(j);
  }
  return out;
}

/** The project tables plus a copy for every alias used by a self-join, so lookups by reference name just work. */
export function queryTables(q: QueryDef, tables: Table[]): Table[] {
  const extra: Table[] = (q.with ?? []).map((c) => ({ name: c.name, columns: c.columns.map((x) => ({ name: x.name, type: x.type })), rows: [] }));
  for (const j of q.joins) {
    if (!j.source || j.source === j.table) continue;
    const real = [...tables, ...extra].find((t) => t.name === j.source);
    if (real) extra.push({ ...real, name: j.table });
  }
  return extra.length ? [...tables, ...extra] : tables;
}

function fromItem(name: string, source?: string): string {
  return source && source !== name ? `${qi(source)} AS ${qi(name)}` : qi(name);
}

export function activeTableNames(q: QueryDef): string[] {
  if (!q.base) return [];
  return [q.base, ...activeJoins(q).map((j) => j.table)];
}

const AGG_NAME: Record<string, string> = {
  COUNT: 'count',
  COUNT_DISTINCT: 'count_distinct',
  SUM: 'sum',
  AVG: 'avg',
  MIN: 'min',
  MAX: 'max',
};

export function isFormula(f: QField): boolean {
  return typeof f.expr === 'string';
}

/**
 * A formula can only be one expression: no statement separators or comments that could swallow the rest of the query.
 * Returns the trimmed expression, or null when it is empty or not allowed.
 */
export function safeExpr(expr: string | undefined): string | null {
  const e = (expr ?? '').trim();
  if (!e || /;|--|\/\*|\*\//.test(e)) return null;
  // parentheses must balance, otherwise the wrapped "(expr)" could break out of its slot
  let depth = 0;
  for (const ch of e.replace(/'(?:[^']|'')*'|"(?:[^"]|"")*"/g, '')) {
    if (ch === '(') depth++;
    else if (ch === ')' && --depth < 0) return null;
  }
  return depth === 0 ? e : null;
}

/** SQLite divides two whole numbers as whole numbers (25/4 = 6); a calculated field means 6.25. */
export function realDivision(expr: string): string {
  return expr.replace(/'(?:[^']|'')*'|"(?:[^"]|"")*"|`[^`]*`|\[[^\]]*\]|(?:\s*\*\s*1\.0(?![\d.]))?\s*\//g, (m) => (m.endsWith('/') ? ' * 1.0 /' : m));
}

/** The fields that make it into the SQL: real columns of included tables, and valid formulas. */
export function usableFields(q: QueryDef): QField[] {
  const present = new Set(activeTableNames(q).map((s) => s.toLowerCase()));
  return q.fields.filter((f) => (isFormula(f) ? safeExpr(f.expr) !== null : present.has(f.table.toLowerCase()) && !!f.column));
}

/** Result-column name for each field: user alias, else derived; always unique. */
export function fieldAliases(fields: QField[]): Map<string, string> {
  const used = new Set<string>();
  const out = new Map<string, string>();
  for (const f of fields) {
    const col = isFormula(f) ? 'formula' : f.column;
    const derived = f.agg ? `${AGG_NAME[f.agg]}_${col}` : col;
    const base = f.alias.trim() || derived;
    let name = base;
    let k = 2;
    while (used.has(name.toLowerCase())) name = `${base}_${k++}`;
    used.add(name.toLowerCase());
    out.set(f.id, name);
  }
  return out;
}

export function fieldRef(f: QField): string {
  return isFormula(f) ? `(${realDivision(safeExpr(f.expr) ?? 'NULL')})` : qref(f.table, f.column);
}

function fieldExpr(f: QField): string {
  const ref = fieldRef(f);
  switch (f.agg) {
    case 'COUNT':
      return `COUNT(${ref})`;
    case 'COUNT_DISTINCT':
      return `COUNT(DISTINCT ${ref})`;
    case '':
      return ref;
    default:
      return `${f.agg}(${ref})`;
  }
}

function columnType(tables: Table[], table: string, column: string): ColType | undefined {
  return tables.find((t) => t.name === table)?.columns.find((c) => c.name === column)?.type;
}

/** A value typed with an Arabic keyboard (ي ك) must find both the Persian and the Arabic spelling. */
const spellings = (v: string): string[] => (faLetters(v) === v ? [v] : [faLetters(v), v]);

/** Returns the SQL condition for a filter, or null when it is incomplete. */
export function filterCondition(f: QFilter, tables: Table[]): string | null {
  if (f.op === 'raw') {
    const e = safeExpr(f.value);
    return e ? `(${e})` : null;
  }
  if (!f.table || !f.column) return null;
  const type = columnType(tables, f.table, f.column);
  const ref = qref(f.table, f.column);
  const v = f.value;
  switch (f.op) {
    case 'isNull':
      return `${ref} IS NULL`;
    case 'notNull':
      return `${ref} IS NOT NULL`;
    case 'eq':
    case 'neq':
    case 'gt':
    case 'gte':
    case 'lt':
    case 'lte': {
      if (v.trim() === '') return null;
      const op = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=' }[f.op];
      if ((f.op === 'eq' || f.op === 'neq') && spellings(v).length > 1) return `${ref} ${f.op === 'eq' ? 'IN' : 'NOT IN'} (${spellings(v).map((s) => sqlLiteral(s, type)).join(', ')})`;
      return `${ref} ${op} ${sqlLiteral(v, type)}`;
    }
    case 'contains':
    case 'startsWith':
    case 'endsWith': {
      if (v === '') return null;
      const target = type === 'text' || type === 'date' || type === 'jdate' ? ref : `CAST(${ref} AS TEXT)`;
      // numbers and dates are stored with Latin digits and no thousands separators
      const typed = type === 'integer' || type === 'real' ? [normalizeDigits(v).replace(/[,،]/g, '')] : type === 'date' || type === 'jdate' ? [normalizeDigits(v)] : spellings(v);
      const likes = typed.map((x) => {
        const esc = escapeLike(x);
        const pattern = f.op === 'contains' ? `'%' || ${esc} || '%'` : f.op === 'startsWith' ? `${esc} || '%'` : `'%' || ${esc}`;
        return `${target} LIKE ${pattern} ESCAPE '\\'`;
      });
      return likes.length > 1 ? `(${likes.join(' OR ')})` : likes[0];
    }
    case 'between': {
      if (v.trim() === '' || f.value2.trim() === '') return null;
      return `${ref} BETWEEN ${sqlLiteral(v, type)} AND ${sqlLiteral(f.value2, type)}`;
    }
    case 'in': {
      const items = v
        .split(/[,،;\n]/)
        .map((s) => s.trim())
        .filter((s) => s !== '');
      if (items.length === 0) return null;
      return `${ref} IN (${items.flatMap(spellings).map((s) => sqlLiteral(s, type)).join(', ')})`;
    }
  }
}

/**
 * Generates readable SQL from the visual designer state.
 * Incomplete parts (joins without columns, filters without values) are skipped
 * rather than producing invalid SQL.
 */
export function buildSql(q: QueryDef, tables: Table[]): string {
  if (!q.base) return '';
  const joins = activeJoins(q);
  const present = new Set([q.base, ...joins.map((j) => j.table)].map((s) => s.toLowerCase()));

  const fields = usableFields(q);
  const aliases = fieldAliases(fields);

  const lines: string[] = [];
  const ctes = (q.with ?? []).filter((c) => safeExpr(c.sql) !== null);
  if (ctes.length) lines.push(`WITH ${ctes.map((c) => `${qi(c.name)} AS (\n  ${safeExpr(c.sql)}\n)`).join(',\n')}`);
  if (fields.length === 0) {
    lines.push(q.distinct ? 'SELECT DISTINCT *' : 'SELECT *');
  } else {
    lines.push(q.distinct ? 'SELECT DISTINCT' : 'SELECT');
    lines.push(
      fields.map((f) => `  ${fieldExpr(f)} AS ${qi(aliases.get(f.id)!)}`).join(',\n'),
    );
  }

  lines.push(`FROM ${qi(q.base)}`);
  for (const j of joins) {
    if (j.rawOn) {
      lines.push(`${j.type} JOIN ${fromItem(j.table, j.source)} ON (${safeExpr(j.onRaw)})`);
      continue;
    }
    const on = [`${qref(j.leftTable, j.leftColumn)} = ${qref(j.table, j.rightColumn)}`];
    for (const m of j.more ?? []) {
      if (m.leftTable && m.leftColumn && m.rightColumn && present.has(m.leftTable.toLowerCase())) on.push(`${qref(m.leftTable, m.leftColumn)} = ${qref(j.table, m.rightColumn)}`);
    }
    const onRaw = safeExpr(j.onRaw);
    if (onRaw) on.push(`(${onRaw})`);
    lines.push(`${j.type} JOIN ${fromItem(j.table, j.source)} ON ${on.join(' AND ')}`);
  }

  const conds: { sql: string; conj: 'AND' | 'OR' }[] = [];
  const qt = queryTables(q, tables);
  for (const f of q.filters) {
    if (f.op !== 'raw' && !present.has(f.table.toLowerCase())) continue;
    const sql = filterCondition(f, qt);
    if (sql) conds.push({ sql, conj: f.conj });
  }
  if (conds.length > 0) {
    lines.push('WHERE');
    lines.push(conds.map((c, i) => (i === 0 ? `  ${c.sql}` : `  ${c.conj} ${c.sql}`)).join('\n'));
  }

  // A calculated field may itself contain an aggregate (CASE WHEN COUNT(x) > 3 ...): it is an aggregate, never a GROUP BY key.
  const exprAgg = (f: QField) => !!f.expr && /\b(count|sum|avg|min|max|total|group_concat|sumif|avgif|averageif|minif|maxif|countif)\s*\(/i.test(f.expr);
  const hasAgg = fields.some((f) => f.agg !== '' || exprAgg(f));
  if (hasAgg) {
    const groups = fields.filter((f) => f.agg === '' && !exprAgg(f)).map((f) => `  ${fieldRef(f)}`);
    if (groups.length > 0) {
      lines.push('GROUP BY');
      lines.push(groups.join(',\n'));
    }
  }

  const having = safeExpr(q.having);
  if (having && hasAgg) {
    lines.push('HAVING');
    lines.push(`  ${realDivision(having)}`);
  }

  const orders = q.orders
    .map((o) => {
      const alias = aliases.get(o.fieldId);
      return alias ? `  ${qi(alias)} ${o.dir}` : null;
    })
    .filter((s): s is string => s !== null);
  const orderRaw = safeExpr(q.orderRaw);
  if (orderRaw) orders.push(`  ${orderRaw}`);
  if (orders.length > 0) {
    lines.push('ORDER BY');
    lines.push(orders.join(',\n'));
  }

  if (q.limit !== null && Number.isFinite(q.limit) && q.limit > 0) {
    lines.push(`LIMIT ${Math.floor(q.limit)}`);
  }
  if (q.offset && Number.isFinite(q.offset) && q.offset > 0) {
    if (q.limit === null || !(q.limit > 0)) lines.push('LIMIT -1');
    lines.push(`OFFSET ${Math.floor(q.offset)}`);
  }
  const union = safeExpr(q.union);
  if (union && /^(UNION|INTERSECT|EXCEPT)\b/i.test(union)) lines.push(union);
  return lines.join('\n');
}

export function emptyQuery(id: string, name: string): QueryDef {
  return {
    id,
    name,
    base: null,
    joins: [],
    fields: [],
    filters: [],
    orders: [],
    limit: null,
    distinct: false,
    manualSql: null,
  };
}
