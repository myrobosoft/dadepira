// Reads hand-written SQL back into the query designer model (best effort).
// Supported: SELECT [DISTINCT] fields FROM t [alias] [x JOIN t2 [alias] ON a.c = b.c]* [WHERE flat AND/OR conditions]
//            [GROUP BY ..] [ORDER BY ..] [LIMIT n]. Anything else is reported, never silently changed.
import { uid } from './ids';
import { fieldAliases, queryTables, safeExpr, usableFields } from './sqlBuilder';
import type { Agg, ColType, FilterOp, JoinType, QCte, QField, QFilter, QJoin, QOrder, QueryDef, Table } from './types';

type TokKind = 'id' | 'qid' | 'str' | 'num' | 'op' | 'punct';
interface Tok {
  k: TokKind;
  v: string; // identifier text (unquoted), string content (unescaped), number text, operator/punct
  s: number; // start offset in the source
  e: number; // end offset
}

export interface SqlNote {
  /** 'dropped': part of the SQL cannot be shown in the designer and will be lost when it is loaded. */
  level: 'info' | 'dropped';
  text: string;
}

export type ParseResult =
  | { ok: true; query: Pick<QueryDef, 'base' | 'joins' | 'fields' | 'filters' | 'orders' | 'limit' | 'distinct' | 'having' | 'orderRaw' | 'offset' | 'union' | 'with'>; notes: SqlNote[] }
  | { ok: false; reason: string };

class Fail extends Error {}
const srcOf = (t: Table): { source?: string } => ((t as Table & { source?: string }).source ? { source: (t as Table & { source?: string }).source } : {});

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      i++;
    } else if (ch === '-' && src[i + 1] === '-') {
      while (i < n && src[i] !== '\n') i++;
    } else if (ch === '/' && src[i + 1] === '*') {
      i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) i++;
      i += 2;
    } else if (ch === "'" || ch === '"' || ch === '`') {
      const s = i++;
      let v = '';
      for (;;) {
        if (i >= n) throw new Fail(ch === "'" ? 'A text value is not closed (missing \').' : 'A quoted name is not closed.');
        if (src[i] === ch) {
          if (src[i + 1] === ch) {
            v += ch;
            i += 2;
            continue;
          }
          i++;
          break;
        }
        v += src[i++];
      }
      out.push({ k: ch === "'" ? 'str' : 'qid', v, s, e: i });
    } else if (ch === '[') {
      const s = i++;
      let v = '';
      while (i < n && src[i] !== ']') v += src[i++];
      if (i >= n) throw new Fail('A [bracketed name] is not closed.');
      i++;
      out.push({ k: 'qid', v, s, e: i });
    } else if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(src[i + 1] ?? ''))) {
      const s = i;
      while (i < n && /[0-9.]/.test(src[i])) i++;
      if (/[eE]/.test(src[i] ?? '') && /[0-9+-]/.test(src[i + 1] ?? '')) {
        i += 2;
        while (i < n && /[0-9]/.test(src[i])) i++;
      }
      out.push({ k: 'num', v: src.slice(s, i), s, e: i });
    } else if (/[\p{L}_]/u.test(ch)) {
      const s = i;
      while (i < n && /[\p{L}\p{N}_$]/u.test(src[i])) i++;
      out.push({ k: 'id', v: src.slice(s, i), s, e: i });
    } else if (ch === '<' || ch === '>' || ch === '!' || ch === '=' || ch === '|') {
      const two = src.slice(i, i + 2);
      if (['<>', '<=', '>=', '!=', '==', '||'].includes(two)) {
        out.push({ k: 'op', v: two, s: i, e: i + 2 });
        i += 2;
      } else {
        out.push({ k: 'op', v: ch, s: i, e: i + 1 });
        i++;
      }
    } else if ('(),.;'.includes(ch)) {
      out.push({ k: 'punct', v: ch, s: i, e: i + 1 });
      i++;
    } else {
      out.push({ k: 'op', v: ch, s: i, e: i + 1 });
      i++;
    }
  }
  return out;
}

const KW = new Set(['SELECT', 'FROM', 'WHERE', 'GROUP', 'ORDER', 'LIMIT', 'HAVING', 'JOIN', 'INNER', 'LEFT', 'RIGHT', 'FULL', 'OUTER', 'CROSS', 'ON', 'USING', 'UNION', 'EXCEPT', 'INTERSECT', 'OFFSET', 'AS', 'AND', 'OR', 'NOT', 'NATURAL', 'WITH', 'DISTINCT']);
const isKw = (t: Tok | undefined, w: string) => !!t && t.k === 'id' && t.v.toUpperCase() === w;
const isP = (t: Tok | undefined, v: string) => !!t && (t.k === 'punct' || t.k === 'op') && t.v === v;

const AGGS: Record<string, Agg> = { COUNT: 'COUNT', SUM: 'SUM', AVG: 'AVG', MIN: 'MIN', MAX: 'MAX' };

/** Parses `sql`; `tables` lets column references be resolved to the right table. */
export function parseSqlToQuery(sql: string, tables: Table[]): ParseResult {
  try {
    return run(sql, tables);
  } catch (e) {
    if (e instanceof Fail) return { ok: false, reason: e.message };
    throw e;
  }
}

function run(src: string, tables: Table[]): ParseResult {
  const toks = tokenize(src);
  while (toks.length && isP(toks[toks.length - 1], ';')) toks.pop();
  if (toks.length === 0) throw new Fail('The SQL is empty.');
  if (toks.some((t) => isP(t, ';'))) throw new Fail('Only one statement can be loaded.');

  // ---- temporary tables: WITH name AS (SELECT …), and sub-queries in FROM (which become the same thing)
  const notes: SqlNote[] = [];
  const ctes: QCte[] = [];
  const virtuals: Table[] = [];
  const tableByName = new Map(tables.map((t) => [t.name.toLowerCase(), t]));
  const addCte = (name: string, sql: string, fromClause: boolean): Table => {
    if (virtuals.some((v) => v.name.toLowerCase() === name.toLowerCase())) throw new Fail(`The temporary table “${name}” is defined twice.`);
    if (fromClause && tableByName.has(name.toLowerCase())) throw new Fail(`The sub-query alias “${name}” is also a table name; use another alias.`);
    if (new RegExp(`(^|[^\\p{L}\\p{N}_])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}\\p{N}_])`, 'iu').test(sql.replace(/'(?:[^']|'')*'/g, ''))) throw new Fail(`“${name}” refers to itself (recursive queries cannot be shown in the designer).`);
    const inner = parseSqlToQuery(sql, [...tables, ...virtuals]);
    if (!inner.ok) throw new Fail(`The sub-query “${name}” cannot be shown in the designer: ${inner.reason}`);
    const innerCtes: Table[] = (inner.query.with ?? []).map((c) => ({ name: c.name, columns: c.columns, rows: [] }));
    const all = [...tables, ...virtuals, ...innerCtes];
    const qd = { id: '', name: '', manualSql: null, ...inner.query } as QueryDef;
    const qt = queryTables(qd, all);
    const typeOf = (t: string, c: string): ColType => qt.find((x) => x.name === t)?.columns.find((x) => x.name === c)?.type ?? 'text';
    let columns: QCte['columns'];
    if (qd.fields.length === 0) {
      columns = [qd.base ?? '', ...qd.joins.map((j) => j.table)].flatMap((tn) => (qt.find((x) => x.name === tn)?.columns ?? []).map((c) => ({ name: c.name, type: c.type })));
    } else {
      const fs = usableFields(qd);
      const names = fieldAliases(fs);
      columns = fs.map((f) => ({
        name: names.get(f.id)!,
        type: f.agg === 'COUNT' || f.agg === 'COUNT_DISTINCT' ? 'integer' : f.agg === 'SUM' || f.agg === 'AVG' ? 'real' : f.expr !== undefined ? (/^[\d\s.+\-*/()]+$/.test(f.expr) ? 'real' : 'text') : typeOf(f.table, f.column),
      }));
    }
    if (columns.length === 0) throw new Fail(`The sub-query “${name}” has no columns the designer can use.`);
    ctes.push({ name, sql, columns });
    const v: Table = { name, columns: columns.map((c) => ({ name: c.name, type: c.type })), rows: [] };
    virtuals.push(v);
    tableByName.set(name.toLowerCase(), v);
    return v;
  };
  if (isKw(toks[0], 'WITH')) {
    let i = 1;
    if (isKw(toks[i], 'RECURSIVE')) throw new Fail('WITH RECURSIVE cannot be shown in the designer.');
    for (;;) {
      const nt = toks[i];
      if (!nt || (nt.k !== 'id' && nt.k !== 'qid')) throw new Fail('Expected the name of a temporary table after WITH.');
      i++;
      if (isP(toks[i], '(')) throw new Fail(`WITH ${nt.v} (columns) AS …: put the column names in the SELECT list instead.`);
      if (!isKw(toks[i], 'AS')) throw new Fail(`Expected AS after “${nt.v}”.`);
      i++;
      if (!isP(toks[i], '(')) throw new Fail(`Expected ( after AS for “${nt.v}”.`);
      let depth = 0;
      let j = i;
      for (; j < toks.length; j++) {
        if (isP(toks[j], '(')) depth++;
        else if (isP(toks[j], ')') && --depth === 0) break;
      }
      if (j >= toks.length || j === i + 1) throw new Fail(`The definition of “${nt.v}” is not closed or empty.`);
      addCte(nt.v, src.slice(toks[i + 1].s, toks[j - 1].e), false);
      i = j + 1;
      if (isP(toks[i], ',')) {
        i++;
        continue;
      }
      break;
    }
    toks.splice(0, i);
  }
  if (!isKw(toks[0], 'SELECT')) throw new Fail('The designer only understands SELECT queries.');
  // UNION / INTERSECT / EXCEPT: the first SELECT goes to the designer, the rest is kept as SQL text
  let unionText: string | undefined;
  {
    let depth = 0;
    for (let i = 1; i < toks.length; i++) {
      if (isP(toks[i], '(')) depth++;
      else if (isP(toks[i], ')')) depth--;
      else if (depth === 0 && toks[i].k === 'id' && ['UNION', 'EXCEPT', 'INTERSECT'].includes(toks[i].v.toUpperCase())) {
        unionText = src.slice(toks[i].s, toks[toks.length - 1].e);
        toks.length = i;
        break;
      }
    }
  }

  const alias = new Map<string, Table>(); // alias or table name (lower) -> table

  // ---- locate the top-level clause boundaries
  const clauseAt = (i: number): string | null => {
    const t = toks[i];
    if (!t || t.k !== 'id') return null;
    const u = t.v.toUpperCase();
    if (u === 'FROM' || u === 'WHERE' || u === 'HAVING' || u === 'LIMIT') return u;
    if ((u === 'GROUP' || u === 'ORDER') && isKw(toks[i + 1], 'BY')) return u;
    return null;
  };
  const marks: { name: string; at: number }[] = [];
  {
    let depth = 0;
    for (let i = 1; i < toks.length; i++) {
      if (isP(toks[i], '(')) depth++;
      else if (isP(toks[i], ')')) depth--;
      else if (depth === 0) {
        if (isKw(toks[i], 'SELECT')) throw new Fail('Sub-queries cannot be shown in the designer.');
        const c = clauseAt(i);
        if (c) marks.push({ name: c, at: i });
      }
    }
  }
  const section = (name: string): [number, number] | null => {
    const idx = marks.findIndex((m) => m.name === name);
    if (idx < 0) return null;
    const from = marks[idx].at + (name === 'GROUP' || name === 'ORDER' ? 2 : 1);
    const to = idx + 1 < marks.length ? marks[idx + 1].at : toks.length;
    return [from, to];
  };
  const order = ['FROM', 'WHERE', 'GROUP', 'HAVING', 'ORDER', 'LIMIT'];
  const seq = marks.map((m) => order.indexOf(m.name));
  if (seq.some((v, i) => i > 0 && v < seq[i - 1])) throw new Fail('The clauses are not in the usual order (SELECT, FROM, WHERE, GROUP BY, ORDER BY, LIMIT).');
  const fromSec = section('FROM');
  if (!fromSec) throw new Fail('There is no FROM clause.');
  const selEnd = marks[0].at;

  // ---- FROM + JOINs
  const fromToks = toks.slice(fromSec[0], fromSec[1]);
  let k = 0;
  const ft = (o = 0) => fromToks[k + o];
  const ident = (t: Tok | undefined, what: string): string => {
    if (!t || (t.k !== 'id' && t.k !== 'qid')) throw new Fail(`Expected ${what}.`);
    return t.v;
  };
  const included = new Set<string>();
  const tableRef = (): { table: Table; as: string } => {
    if (isP(ft(), '(')) {
      // sub-query in FROM / JOIN: becomes a temporary table named by its alias
      let depth = 0;
      let j = k;
      for (; j < fromToks.length; j++) {
        if (isP(fromToks[j], '(')) depth++;
        else if (isP(fromToks[j], ')') && --depth === 0) break;
      }
      if (j >= fromToks.length || j === k + 1) throw new Fail('A sub-query in FROM is not closed or empty.');
      const innerSql = src.slice(fromToks[k + 1].s, fromToks[j - 1].e);
      k = j + 1;
      if (isKw(ft(), 'AS')) k++;
      const at = ft();
      if (!at || (at.k !== 'id' && at.k !== 'qid') || KW.has(at.v.toUpperCase())) throw new Fail('A sub-query in FROM needs an alias: (SELECT …) AS name.');
      k++;
      const v = addCte(at.v, innerSql, true);
      alias.set(at.v.toLowerCase(), v);
      notes.push({ level: 'info', text: `The sub-query “${at.v}” became a temporary table (WITH ${at.v} AS …).` });
      return { table: v, as: at.v };
    }
    // main.table is the same as table (the only schema these projects have)
    if (isP(ft(1), '.') && ft()!.v.toLowerCase() === 'main' && (ft(2)?.k === 'id' || ft(2)?.k === 'qid')) k += 2;
    const name = ident(ft(), 'a table name');
    if (isP(ft(1), '(')) throw new Fail('Sub-queries or table functions in FROM cannot be shown in the designer.');
    if (isP(ft(1), '.')) throw new Fail('Tables of other schemas cannot be shown in the designer.');
    let table = tableByName.get(name.toLowerCase());
    if (!table) throw new Fail(`There is no table named “${name}” in this project.`);
    const again = included.has(table.name.toLowerCase());
    k++;
    let as = table.name;
    if (isKw(ft(), 'AS')) {
      k++;
      as = ident(ft(), 'an alias');
      k++;
    } else if (ft() && (ft()!.k === 'qid' || (ft()!.k === 'id' && !KW.has(ft()!.v.toUpperCase())))) {
      as = ft()!.v;
      k++;
    }
    if (again) {
      // the same table used a second time (self-join): the alias becomes its own name in the query
      if (as.toLowerCase() === table.name.toLowerCase() || tableByName.has(as.toLowerCase())) throw new Fail(`The table “${table.name}” is used twice: give each use its own alias (e.g. ${table.name} AS ${table.name}_2).`);
      table = { ...table, name: as, source: table.name } as Table & { source: string };
      tableByName.set(as.toLowerCase(), table);
    }
    alias.set(as.toLowerCase(), table);
    if (!alias.has(table.name.toLowerCase())) alias.set(table.name.toLowerCase(), table);
    return { table, as };
  };
  const base = tableRef();
  const joins: QJoin[] = [];
  included.add(base.table.name.toLowerCase());
  const commaTables: Table[] = [];
  let whereToks: Tok[] | null = null;
  while (k < fromToks.length) {
    let type: JoinType = 'INNER';
    const w = ft();
    if (isP(w, ',')) {
      k++;
      const ct = tableRef();
      included.add(ct.table.name.toLowerCase());
      commaTables.push(ct.table);
      continue;
    }
    if (isKw(w, 'NATURAL')) throw new Fail('NATURAL JOIN cannot be shown in the designer.');
    let cross = false;
    if (isKw(w, 'CROSS')) {
      cross = true;
      k++;
    } else if (isKw(w, 'INNER')) k++;
    else if (isKw(w, 'LEFT') || isKw(w, 'RIGHT') || isKw(w, 'FULL')) {
      type = w!.v.toUpperCase() as JoinType;
      k++;
      if (isKw(ft(), 'OUTER')) k++;
    }
    if (!isKw(ft(), 'JOIN')) throw new Fail(`Unexpected “${ft()?.v ?? ''}” in the FROM clause.`);
    k++;
    const jt = tableRef();
    if (cross) {
      // CROSS JOIN = INNER JOIN ON 1 = 1
      included.add(jt.table.name.toLowerCase());
      joins.push({ id: uid('j'), type: 'INNER', table: jt.table.name, leftTable: base.table.name, leftColumn: '', rightColumn: '', rawOn: true, onRaw: '1 = 1', ...srcOf(jt.table) });
      continue;
    }
    if (isKw(ft(), 'USING')) {
      if (!(isP(ft(1), '(') && (ft(2)?.k === 'id' || ft(2)?.k === 'qid') && isP(ft(3), ')'))) throw new Fail('JOIN … USING needs exactly one column: USING (col).');
      const col = ft(2)!.v;
      k += 4;
      const hasCol = (n: string) => tableByName.get(n)!.columns.some((x) => x.name.toLowerCase() === col.toLowerCase());
      const left = [...included].find((n) => hasCol(n));
      if (!left || !hasCol(jt.table.name.toLowerCase())) throw new Fail(`USING (${col}): the column must exist in both tables.`);
      included.add(jt.table.name.toLowerCase());
      joins.push({ id: uid('j'), type, table: jt.table.name, leftTable: tableByName.get(left)!.name, leftColumn: colName(tableByName.get(left)!, col), rightColumn: colName(jt.table, col), ...srcOf(jt.table) });
      continue;
    }
    if (!isKw(ft(), 'ON')) throw new Fail(`The JOIN with “${jt.table.name}” needs ON a.col = b.col.`);
    k++;
    // the ON condition: everything up to the next JOIN keyword, split at top-level AND
    const onStart = k;
    {
      let depth = 0;
      while (k < fromToks.length) {
        if (isP(ft(), '(')) depth++;
        else if (isP(ft(), ')')) depth--;
        else if (depth === 0 && (isKw(ft(), 'INNER') || isKw(ft(), 'LEFT') || isKw(ft(), 'RIGHT') || isKw(ft(), 'FULL') || isKw(ft(), 'JOIN') || isKw(ft(), 'CROSS') || isKw(ft(), 'NATURAL'))) break;
        k++;
      }
    }
    const onToks = fromToks.slice(onStart, k);
    const onParts: Tok[][] = [[]];
    let hasOr = false;
    {
      let depth = 0;
      for (let i = 0; i < onToks.length; i++) {
        const t = onToks[i];
        if (isP(t, '(')) depth++;
        else if (isP(t, ')')) depth--;
        if (depth === 0 && isKw(t, 'OR')) hasOr = true;
        const cur = onParts[onParts.length - 1];
        const inBetween = cur.some((x) => isKw(x, 'BETWEEN')) && !cur.some((x) => isKw(x, 'AND'));
        if (depth === 0 && isKw(t, 'AND') && !inBetween) onParts.push([]);
        else cur.push(t);
      }
    }
    const newName = jt.table.name.toLowerCase();
    included.add(newName);
    if (hasOr) {
      // OR in the ON clause: the whole condition stays as free SQL
      const text = safeExpr(rewrite(onToks));
      if (!text) throw new Fail(`The ON condition of “${jt.table.name}” contains ; or a comment.`);
      joins.push({ id: uid('j'), type, table: jt.table.name, leftTable: base.table.name, leftColumn: '', rightColumn: '', rawOn: true, onRaw: text, ...srcOf(jt.table) });
      continue;
    }
    type Eq = { mineCol: string; otherT: string; otherCol: string };
    const asEq = (part: Tok[]): Eq | null => {
      try {
        const a = colRefAt(part, 0);
        if (!(isP(part[a.next], '=') || (part[a.next]?.k === 'op' && part[a.next].v === '=='))) return null;
        const b = colRefAt(part, a.next + 1);
        if (b.next !== part.length) return null;
        const ra = resolveTable(a.table, a.col);
        const rb = resolveTable(b.table, b.col);
        if (ra === newName && rb && rb !== newName && included.has(rb)) return { mineCol: a.col, otherT: rb, otherCol: b.col };
        if (rb === newName && ra && ra !== newName && included.has(ra)) return { mineCol: b.col, otherT: ra, otherCol: a.col };
      } catch {
        return null;
      }
      return null;
    };
    let primary: Eq | null = null;
    const more: NonNullable<QJoin['more']> = [];
    const raws: string[] = [];
    for (const part of onParts) {
      if (part.length === 0) throw new Fail(`The ON condition of “${jt.table.name}” is empty or ends with AND.`);
      const eq = asEq(part);
      if (eq && !primary) primary = eq;
      else if (eq) more.push({ id: uid('jm'), leftTable: tableByName.get(eq.otherT)!.name, leftColumn: colName(tableByName.get(eq.otherT)!, eq.otherCol), rightColumn: colName(jt.table, eq.mineCol) });
      else {
        const text = safeExpr(rewrite(part));
        if (!text) throw new Fail(`The ON condition of “${jt.table.name}” contains ; or a comment.`);
        raws.push(text);
      }
    }
    if (!primary) throw new Fail(`The ON condition of “${jt.table.name}” needs one column = column comparison that connects it to a table already in the query.`);
    joins.push({
      id: uid('j'),
      type,
      table: jt.table.name,
      leftTable: tableByName.get(primary.otherT)!.name,
      leftColumn: colName(tableByName.get(primary.otherT)!, primary.otherCol),
      rightColumn: colName(jt.table, primary.mineCol),
      ...(more.length ? { more } : {}),
      ...(raws.length ? { onRaw: raws.join(' AND ') } : {}),
      ...srcOf(jt.table),
    });
  }

  // Comma-separated tables: each one is linked by a `a.x = b.y` condition of the WHERE clause, which becomes an INNER JOIN.
  if (commaTables.length) {
    const wsec0 = section('WHERE');
    if (!wsec0) throw new Fail('Comma-separated tables need a WHERE a.col = b.col condition that links them.');
    const w0 = toks.slice(wsec0[0], wsec0[1]);
    const spans: { from: number; to: number }[] = [];
    {
      let depth = 0;
      let from = 0;
      for (let i = 0; i <= w0.length; i++) {
        const t = w0[i];
        if (t && isP(t, '(')) depth++;
        else if (t && isP(t, ')')) depth--;
        const isConj = depth === 0 && t && (isKw(t, 'AND') || isKw(t, 'OR'));
        const betweenAnd = isConj && isKw(t, 'AND') && w0.slice(from, i).some((x) => isKw(x, 'BETWEEN')) && !w0.slice(from, i).some((x) => isKw(x, 'AND'));
        if (i === w0.length || (isConj && !betweenAnd)) {
          if (t && isKw(t, 'OR')) throw new Fail('Comma-separated tables with OR in the WHERE clause cannot be shown in the designer; use JOIN … ON ….');
          spans.push({ from, to: i });
          from = i + 1;
        }
      }
    }
    const used = new Set<number>();
    const linked = new Set([base.table.name.toLowerCase(), ...joins.map((j) => j.table.toLowerCase())]);
    for (const ct of commaTables) {
      const name = ct.name.toLowerCase();
      let done = false;
      for (let si2 = 0; si2 < spans.length && !done; si2++) {
        if (used.has(si2)) continue;
        const sp = w0.slice(spans[si2].from, spans[si2].to);
        if (sp.length < 3) continue;
        let a: ReturnType<typeof colRefAt>;
        let b: ReturnType<typeof colRefAt>;
        try {
          a = colRefAt(sp, 0);
          if (!(isP(sp[a.next], '=') || (sp[a.next]?.k === 'op' && sp[a.next].v === '=='))) continue;
          b = colRefAt(sp, a.next + 1);
        } catch {
          continue;
        }
        if (b.next !== sp.length) continue;
        const ra = resolveTable(a.table, a.col);
        const rb = resolveTable(b.table, b.col);
        const [mine, other, otherT] = ra === name && rb && linked.has(rb) ? [a, b, rb] : rb === name && ra && linked.has(ra) ? [b, a, ra] : [null, null, null];
        if (!mine || !other || !otherT) continue;
        joins.push({ id: uid('j'), type: 'INNER', table: ct.name, leftTable: tableByName.get(otherT)!.name, leftColumn: colName(tableByName.get(otherT)!, other.col), rightColumn: colName(ct, mine.col), ...srcOf(ct) });
        linked.add(name);
        used.add(si2);
        done = true;
      }
      if (!done) throw new Fail(`The table “${ct.name}” is not linked to the others by a WHERE a.col = b.col condition.`);
    }
    // the WHERE tokens that are left over, joined with AND
    whereToks = [];
    spans.forEach((sp, i) => {
      if (used.has(i)) return;
      if (whereToks!.length) whereToks!.push({ k: 'id', v: 'AND', s: 0, e: 0 });
      whereToks!.push(...w0.slice(sp.from, sp.to));
    });
  }

  // ---- column resolution
  function colRefAt(arr: Tok[], i: number): { table: string | null; col: string; next: number } {
    const t = arr[i];
    if (!t || (t.k !== 'id' && t.k !== 'qid')) throw new Fail(`Expected a column name${t ? ` but found “${t.v}”` : ''}.`);
    if (isP(arr[i + 1], '.')) {
      const c = arr[i + 2];
      if (!c || (c.k !== 'id' && c.k !== 'qid')) throw new Fail('Expected a column name after the dot.');
      return { table: t.v, col: c.v, next: i + 3 };
    }
    return { table: null, col: t.v, next: i + 1 };
  }
  function colName(t: Table, c: string): string {
    return t.columns.find((x) => x.name.toLowerCase() === c.toLowerCase())?.name ?? c;
  }
  /** lower-case real table name that owns this column reference, or null */
  function resolveTable(q: string | null, c: string): string | null {
    if (q) {
      const t = alias.get(q.toLowerCase());
      return t && t.columns.some((x) => x.name.toLowerCase() === c.toLowerCase()) ? t.name.toLowerCase() : null;
    }
    const owners = [...included].filter((n) => tableByName.get(n)!.columns.some((x) => x.name.toLowerCase() === c.toLowerCase()));
    return owners.length === 1 ? owners[0] : null;
  }
  /** Real {table, column} of a reference, or fails with a clear message. */
  const resolve = (q: string | null, c: string): { table: string; column: string } => {
    const t = resolveTable(q, c);
    if (!t) {
      if (q && !alias.has(q.toLowerCase())) throw new Fail(`“${q}” is not a table or alias of this query.`);
      const owners = [...included].filter((n) => tableByName.get(n)!.columns.some((x) => x.name.toLowerCase() === c.toLowerCase()));
      throw new Fail(owners.length > 1 ? `The column “${c}” exists in several tables; write table.column.` : `There is no column “${c}”${q ? ` in “${q}”` : ' in the tables of this query'}.`);
    }
    const tb = tableByName.get(t)!;
    return { table: tb.name, column: colName(tb, c) };
  };

  // ---- SELECT list
  const selToks = toks.slice(1, selEnd);
  let distinct = false;
  let si = 0;
  if (isKw(selToks[0], 'DISTINCT')) {
    distinct = true;
    si = 1;
  } else if (isKw(selToks[0], 'ALL')) si = 1;
  const items: Tok[][] = [[]];
  {
    let depth = 0;
    for (const t of selToks.slice(si)) {
      if (isP(t, '(')) depth++;
      if (isP(t, ')')) depth--;
      if (depth === 0 && isP(t, ',')) items.push([]);
      else items[items.length - 1].push(t);
    }
  }
  const fields: QField[] = [];
  function rewrite(arr: Tok[]): string {
    let out = '';
    let prev = arr[0]?.s ?? 0;
    for (let i = 0; i < arr.length; i++) {
      const t = arr[i];
      out += src.slice(prev, t.s);
      if ((t.k === 'id' || t.k === 'qid') && isP(arr[i + 1], '.') && alias.has(t.v.toLowerCase())) {
        out += `"${alias.get(t.v.toLowerCase())!.name.replace(/"/g, '""')}"`;
      } else out += src.slice(t.s, t.e);
      prev = t.e;
    }
    return out.replace(/ \* 1\.0 \//g, ' /'); // added back by the builder (realDivision)
  }
  for (const raw of items) {
    if (raw.length === 0) throw new Fail('There is an empty item in the SELECT list (a stray comma?).');
    if (raw.length === 1 && isP(raw[0], '*')) {
      if (items.length > 1) throw new Fail('“*” mixed with other fields: list the columns you need.');
      continue; // SELECT * -> no explicit fields
    }
    if (raw.length === 3 && isP(raw[1], '.') && isP(raw[2], '*')) {
      const t = alias.get(raw[0].v.toLowerCase());
      if (!t) throw new Fail(`“${raw[0].v}” is not a table or alias of this query.`);
      for (const c of t.columns) fields.push({ id: uid('f'), table: t.name, column: c.name, agg: '', alias: '' });
      notes.push({ level: 'info', text: `${raw[0].v}.* was expanded to its ${t.columns.length} columns.` });
      continue;
    }
    // optional alias: AS name | trailing bare identifier after a complete expression
    let body = raw;
    let al = '';
    const last = raw[raw.length - 1];
    if (raw.length >= 3 && isKw(raw[raw.length - 2], 'AS') && (last.k === 'id' || last.k === 'qid' || last.k === 'str')) {
      al = last.v;
      body = raw.slice(0, -2);
    } else if (raw.length >= 2 && (last.k === 'qid' || (last.k === 'id' && !KW.has(last.v.toUpperCase()))) && !isP(raw[raw.length - 2], '.') && !isP(raw[raw.length - 2], '(') && raw[raw.length - 2].k !== 'op') {
      al = last.v;
      body = raw.slice(0, -1);
    }
    if (body.length === 0) throw new Fail('A SELECT item has no expression.');
    // plain column
    const single = body.length === 1 || (body.length === 3 && isP(body[1], '.'));
    if (single && (body[0].k === 'id' || body[0].k === 'qid') && !(body.length === 1 && KW.has(body[0].v.toUpperCase()) && body[0].k === 'id')) {
      const c = colRefAt(body, 0);
      const r = resolve(c.table, c.col);
      fields.push({ id: uid('f'), table: r.table, column: r.column, agg: '', alias: al });
      continue;
    }
    // aggregate of a column
    const an = body[0].k === 'id' ? AGGS[body[0].v.toUpperCase()] : undefined;
    if (an && isP(body[1], '(') && isP(body[body.length - 1], ')')) {
      const inner = body.slice(2, -1);
      let agg: Agg = an;
      let arg = inner;
      if (isKw(arg[0], 'DISTINCT')) {
        if (an !== 'COUNT') throw new Fail(`${an}(DISTINCT …) cannot be shown in the designer.`);
        agg = 'COUNT_DISTINCT';
        arg = arg.slice(1);
      }
      if (arg.length === 1 && isP(arg[0], '*') && an === 'COUNT') {
        fields.push({ id: uid('f'), table: '', column: '', agg: 'COUNT', alias: al, expr: '1' });
        notes.push({ level: 'info', text: 'COUNT(*) became a calculated field “COUNT of 1”.' });
        continue;
      }
      if ((arg.length === 1 && (arg[0].k === 'id' || arg[0].k === 'qid')) || (arg.length === 3 && isP(arg[1], '.'))) {
        const c = colRefAt(arg, 0);
        const r = resolve(c.table, c.col);
        fields.push({ id: uid('f'), table: r.table, column: r.column, agg, alias: al });
        continue;
      }
      // aggregate of an expression
      const ex = safeExpr(rewrite(arg));
      if (!ex) throw new Fail('This aggregate expression cannot be used as a calculated field.');
      fields.push({ id: uid('f'), table: '', column: '', agg, alias: al, expr: ex });
      continue;
    }
    // any other expression -> calculated field
    // the builder writes a calculated field as "(expr)": drop that pair, or each round trip would add one
    let inner = body;
    if (body.length > 2 && isP(body[0], '(') && !isKw(body[1], 'SELECT')) {
      let depth = 0;
      const close = body.findIndex((t) => (isP(t, '(') ? ++depth : isP(t, ')') ? --depth : depth) === 0);
      if (close === body.length - 1) inner = body.slice(1, -1);
    }
    const ex = safeExpr(rewrite(inner));
    if (!ex) throw new Fail('A SELECT expression contains ; or a comment, which the designer cannot use.');
    fields.push({ id: uid('f'), table: '', column: '', agg: '', alias: al, expr: ex });
    notes.push({ level: 'info', text: `“${ex.length > 40 ? ex.slice(0, 40) + '…' : ex}” became a calculated field.` });
  }

  // ---- WHERE
  const filters: QFilter[] = [];
  const wsec = section('WHERE');
  if (wsec && (whereToks === null || whereToks.length > 0)) {
    const w = whereToks ?? toks.slice(wsec[0], wsec[1]);
    if (w.some((t) => isP(t, '('))) {
      // parentheses only allowed in IN (...) and CAST(... AS TEXT)
    }
    let i = 0;
    let conj: 'AND' | 'OR' = 'AND';
    while (i < w.length) {
      const r = predicate(w, i);
      if (r.filter) filters.push({ ...r.filter, conj });
      else {
        // a condition the designer has no form for stays as a free SQL condition, so nothing is lost
        const part = w.slice(i, Math.min(r.next, w.length));
        const text = safeExpr(rewrite(part));
        if (text) {
          filters.push({ id: uid('w'), table: '', column: '', op: 'raw', value: text, value2: '', conj });
          notes.push({ level: 'info', text: `WHERE: “${text.length > 50 ? text.slice(0, 50) + '…' : text}” is kept as a custom SQL condition.` });
        } else notes.push({ level: 'dropped', text: `WHERE: “${src.slice(w[i].s, w[Math.min(r.next, w.length) - 1].e)}” cannot be shown in the designer.` });
      }
      i = r.next;
      if (i >= w.length) break;
      if (isKw(w[i], 'AND') || isKw(w[i], 'OR')) {
        conj = w[i].v.toUpperCase() as 'AND' | 'OR';
        i++;
        if (i >= w.length) throw new Fail('The WHERE clause ends with AND/OR.');
      } else throw new Fail(`Unexpected “${w[i].v}” in the WHERE clause.`);
    }
    if (filters.length) filters[0].conj = 'AND';
  }
  function literal(w: Tok[], i: number): { v: string; next: number } | null {
    let t = w[i];
    let neg = '';
    if (t && t.k === 'op' && (t.v === '-' || t.v === '+') && w[i + 1]?.k === 'num') {
      neg = t.v === '-' ? '-' : '';
      i++;
      t = w[i];
    }
    if (!t) return null;
    if (t.k === 'num') return { v: neg + t.v, next: i + 1 };
    if (t.k === 'str') {
      let v = t.v;
      let j = i + 1;
      while (isP(w[j], '||') && w[j + 1]?.k === 'str') {
        v += w[j + 1].v;
        j += 2;
      }
      return { v, next: j };
    }
    return null;
  }
  function predicate(w: Tok[], i: number): { filter: QFilter | null; next: number } {
    const skipTo = (): number => {
      let depth = 0;
      let j = i;
      for (; j < w.length; j++) {
        if (isP(w[j], '(')) depth++;
        else if (isP(w[j], ')')) depth--;
        else if (depth === 0 && (isKw(w[j], 'AND') || isKw(w[j], 'OR')) && j > i) {
          // BETWEEN a AND b: the AND belongs to the predicate
          const before = w.slice(i, j).some((t) => isKw(t, 'BETWEEN'));
          const ands = w.slice(i, j).filter((t) => isKw(t, 'AND')).length;
          if (isKw(w[j], 'AND') && before && ands === 0) continue;
          break;
        }
      }
      return j;
    };
    // left side: [CAST(] col [AS TEXT)]
    let j = i;
    let cast = false;
    if (isKw(w[j], 'CAST') && isP(w[j + 1], '(')) {
      cast = true;
      j += 2;
    }
    if (!w[j] || (w[j].k !== 'id' && w[j].k !== 'qid') || KW.has(w[j].v.toUpperCase()) && w[j].k === 'id') return { filter: null, next: skipTo() };
    let c: ReturnType<typeof colRefAt>;
    try {
      c = colRefAt(w, j);
    } catch {
      return { filter: null, next: skipTo() };
    }
    j = c.next;
    if (cast) {
      if (isKw(w[j], 'AS') && w[j + 1] && isP(w[j + 2], ')')) j += 3;
      else return { filter: null, next: skipTo() };
    }
    let r: { table: string; column: string };
    try {
      r = resolve(c.table, c.col);
    } catch (e) {
      if (e instanceof Fail) throw e;
      throw e;
    }
    const mk = (op: FilterOp, value = '', value2 = ''): QFilter => ({ id: uid('w'), table: r.table, column: r.column, op, value, value2, conj: 'AND' });
    const t = w[j];
    if (!t) return { filter: null, next: skipTo() };
    // IS [NOT] NULL
    if (isKw(t, 'IS')) {
      const neg = isKw(w[j + 1], 'NOT');
      if (isKw(w[j + (neg ? 2 : 1)], 'NULL')) return { filter: mk(neg ? 'notNull' : 'isNull'), next: j + (neg ? 3 : 2) };
      return { filter: null, next: skipTo() };
    }
    // comparisons
    const cmp: Record<string, FilterOp> = { '=': 'eq', '==': 'eq', '<>': 'neq', '!=': 'neq', '<': 'lt', '<=': 'lte', '>': 'gt', '>=': 'gte' };
    if (t.k === 'op' && cmp[t.v]) {
      const lit = literal(w, j + 1);
      if (!lit) return { filter: null, next: skipTo() };
      const after = w[lit.next];
      if (after && !(isKw(after, 'AND') || isKw(after, 'OR'))) return { filter: null, next: skipTo() };
      return { filter: mk(cmp[t.v], lit.v), next: lit.next };
    }
    if (isKw(t, 'BETWEEN')) {
      const a = literal(w, j + 1);
      if (a && isKw(w[a.next], 'AND')) {
        const b = literal(w, a.next + 1);
        if (b) return { filter: mk('between', a.v, b.v), next: b.next };
      }
      return { filter: null, next: skipTo() };
    }
    if (isKw(t, 'IN') && isP(w[j + 1], '(')) {
      const vals: string[] = [];
      let m = j + 2;
      for (;;) {
        const lit = literal(w, m);
        if (!lit) return { filter: null, next: skipTo() };
        vals.push(lit.v);
        m = lit.next;
        if (isP(w[m], ',')) m++;
        else break;
      }
      if (!isP(w[m], ')')) return { filter: null, next: skipTo() };
      return { filter: mk('in', vals.join(', ')), next: m + 1 };
    }
    if (isKw(t, 'LIKE')) {
      const lit = literal(w, j + 1);
      if (!lit) return { filter: null, next: skipTo() };
      let next = lit.next;
      let esc = '';
      if (isKw(w[next], 'ESCAPE') && w[next + 1]?.k === 'str') {
        esc = w[next + 1].v;
        next += 2;
      }
      // split the pattern into literal text and unescaped wildcards
      const chars: { ch: string; wild: boolean }[] = [];
      for (let m = 0; m < lit.v.length; m++) {
        const ch = lit.v[m];
        if (esc && ch === esc && m + 1 < lit.v.length) chars.push({ ch: lit.v[++m], wild: false });
        else chars.push({ ch, wild: ch === '%' || ch === '_' });
      }
      const starts = chars.length > 0 && chars[0].ch === '%' && chars[0].wild;
      const ends = chars.length > 1 && chars[chars.length - 1].ch === '%' && chars[chars.length - 1].wild;
      const core = chars.slice(starts ? 1 : 0, ends ? -1 : undefined);
      if ((!starts && !ends) || core.some((x) => x.wild)) return { filter: null, next };
      const val = core.map((x) => x.ch).join('');
      return { filter: starts && ends ? mk('contains', val) : ends ? mk('startsWith', val) : mk('endsWith', val), next };
    }
    return { filter: null, next: skipTo() };
  }

  // ---- GROUP BY / HAVING
  const gsec = section('GROUP');
  if (gsec) {
    const plain = fields.filter((f) => f.agg === '');
    const gcount = toks.slice(gsec[0], gsec[1]).filter((t) => isP(t, ',')).length + 1;
    if (!fields.some((f) => f.agg !== '')) notes.push({ level: 'dropped', text: 'GROUP BY without an aggregate (SUM, COUNT, …) is dropped; add an aggregate in the designer.' });
    else if (gcount !== plain.length) notes.push({ level: 'info', text: 'The designer groups by all non-aggregated fields; your GROUP BY differs.' });
  }
  let having: string | undefined;
  const hsec = section('HAVING');
  if (hsec) {
    const h = safeExpr(rewrite(toks.slice(hsec[0], hsec[1])));
    if (h && fields.some((f) => f.agg !== '')) having = h;
    else notes.push({ level: 'dropped', text: 'HAVING needs at least one aggregate field (SUM, COUNT, …) and no ; or comments.' });
  }

  // ---- ORDER BY
  const orders: QOrder[] = [];
  const orderRaw: string[] = [];
  const osec = section('ORDER');
  if (osec) {
    const o = toks.slice(osec[0], osec[1]);
    const parts: Tok[][] = [[]];
    let depth = 0;
    for (const t of o) {
      if (isP(t, '(')) depth++;
      if (isP(t, ')')) depth--;
      if (depth === 0 && isP(t, ',')) parts.push([]);
      else parts[parts.length - 1].push(t);
    }
    for (const p of parts) {
      let dir: 'ASC' | 'DESC' = 'ASC';
      let body = p;
      if (p.length > 1 && (isKw(p[p.length - 1], 'ASC') || isKw(p[p.length - 1], 'DESC'))) {
        dir = p[p.length - 1].v.toUpperCase() as 'ASC' | 'DESC';
        body = p.slice(0, -1);
      }
      const text = src.slice(p[0]?.s ?? 0, p[p.length - 1]?.e ?? 0);
      let f: QField | undefined;
      if (body.length === 1 && body[0].k === 'num') f = fields[Number(body[0].v) - 1];
      else if (body.length === 1 && (body[0].k === 'id' || body[0].k === 'qid')) f = fields.find((x) => x.alias.toLowerCase() === body[0].v.toLowerCase());
      if (!f && body.length > 0 && (body[0].k === 'id' || body[0].k === 'qid') && (body.length === 1 || isP(body[1], '.'))) {
        try {
          const c = colRefAt(body, 0);
          const r = resolve(c.table, c.col);
          f = fields.find((x) => x.agg === '' && x.table === r.table && x.column === r.column) ?? fields.find((x) => x.table === r.table && x.column === r.column && !x.alias);
        } catch (e) {
          if (!(e instanceof Fail)) throw e;
        }
      }
      if (f && orderRaw.length === 0) orders.push({ id: uid('o'), fieldId: f.id, dir });
      else {
        // once one term is free SQL, the terms after it stay free SQL too, so the sort order is kept
        const ex = safeExpr(rewrite(p));
        if (ex) orderRaw.push(ex);
        else notes.push({ level: 'dropped', text: `ORDER BY ${text}: sort by a field that is in the SELECT list to show it in the designer.` });
      }
    }
  }

  // ---- LIMIT / OFFSET
  let limit: number | null = null;
  let offset: number | null = null;
  const lsec = section('LIMIT');
  if (lsec) {
    const l = toks.slice(lsec[0], lsec[1]);
    const isInt = (t: Tok | undefined) => !!t && t.k === 'num' && /^\d+$/.test(t.v);
    if (l.length === 1 && isInt(l[0])) limit = Number(l[0].v);
    else if (l.length === 3 && isInt(l[0]) && isKw(l[1], 'OFFSET') && isInt(l[2])) {
      limit = Number(l[0].v);
      offset = Number(l[2].v);
    } else if (l.length === 3 && isInt(l[0]) && isP(l[1], ',') && isInt(l[2])) {
      // LIMIT offset, count
      offset = Number(l[0].v);
      limit = Number(l[2].v);
    } else if (l.length === 4 && l[0].k === 'op' && l[0].v === '-' && l[1].v === '1' && isKw(l[2], 'OFFSET') && isInt(l[3])) {
      offset = Number(l[3].v);
    } else notes.push({ level: 'dropped', text: 'This LIMIT form cannot be shown in the designer.' });
  }

  return { ok: true, query: { base: base.table.name, joins, fields, filters, orders, limit, distinct, having, orderRaw: orderRaw.length ? orderRaw.join(', ') : undefined, offset, union: unionText, with: ctes.length ? ctes : undefined }, notes };
}

/**
 * Re-reads the temporary tables of a query after one of them was edited: returns every table with fresh columns,
 * or the reason the edited SQL cannot be used. `edited` replaces the SQL of the table called `name`.
 */
export function recomputeCtes(ctes: QCte[], name: string, edited: string, tables: Table[]): { ok: true; ctes: QCte[] } | { ok: false; reason: string } {
  const list = ctes.map((c) => ({ name: c.name, sql: c.name === name ? edited.trim() : c.sql }));
  if (list.some((c) => c.sql === '')) return { ok: false, reason: 'The SQL is empty.' };
  const q = (n: string) => `"${n.replace(/"/g, '""')}"`;
  const sql = `WITH ${list.map((c) => `${q(c.name)} AS (${c.sql})`).join(', ')} SELECT * FROM ${q(list[list.length - 1].name)}`;
  const r = parseSqlToQuery(sql, tables);
  if (!r.ok) return { ok: false, reason: r.reason };
  return { ok: true, ctes: r.query.with ?? [] };
}
