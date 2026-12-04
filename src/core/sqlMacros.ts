// Excel-style conditional functions for SQL. SQLite has CASE / IIF / COALESCE but not IF, IFS, SWITCH, SUMIF…:
// calls to these names are rewritten into plain SQL before the query runs (string literals / comments are untouched).
//
//   IF(cond, a [, b])            -> CASE WHEN cond THEN a ELSE b END
//   IFS(c1, r1, c2, r2 … [, d])  -> CASE WHEN c1 THEN r1 WHEN c2 THEN r2 … ELSE d END
//   SWITCH(x, v1, r1 … [, d])    -> CASE x WHEN v1 THEN r1 … ELSE d END
//   SUMIF(cond, expr)            -> SUM(CASE WHEN cond THEN expr END)      (also AVGIF / AVERAGEIF, MINIF, MAXIF)
//   COUNTIF(cond [, expr])       -> COUNT(CASE WHEN cond THEN <1 | expr> END)
//   ISBLANK(x)  ISNUMBER(x)  IFBLANK(x, d)

export const SQL_MACROS = ['IF', 'IFS', 'SWITCH', 'SUMIF', 'AVGIF', 'AVERAGEIF', 'MINIF', 'MAXIF', 'COUNTIF', 'ISBLANK', 'ISNUMBER', 'IFBLANK'] as const;
const AGG_IF: Record<string, string> = { SUMIF: 'SUM', AVGIF: 'AVG', AVERAGEIF: 'AVG', MINIF: 'MIN', MAXIF: 'MAX' };

/** Index of the ")" that closes the "(" at `open` (quotes respected), or -1. */
function closeOf(s: string, open: number): number {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    const c = s[i];
    if (c === "'" || c === '"' || c === '`') {
      i = skipQuoted(s, i);
      continue;
    }
    if (c === '(') depth++;
    else if (c === ')' && --depth === 0) return i;
  }
  return -1;
}

function skipQuoted(s: string, i: number): number {
  const q = s[i];
  let j = i + 1;
  while (j < s.length && (s[j] !== q || s[j + 1] === q)) j += s[j] === q ? 2 : 1;
  return j;
}

function splitArgs(body: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c === "'" || c === '"' || c === '`') {
      const e = skipQuoted(body, i);
      cur += body.slice(i, e + 1);
      i = e;
      continue;
    }
    if (c === '(') depth++;
    else if (c === ')') depth--;
    if (c === ',' && depth === 0) {
      out.push(cur.trim());
      cur = '';
    } else cur += c;
  }
  if (cur.trim() !== '' || out.length) out.push(cur.trim());
  return out;
}

const ID = '(?:"[^"]*"|`[^`]*`|\\[[^\\]]*\\]|[A-Za-z_]\\w*)(?:\\.(?:"[^"]*"|[A-Za-z_]\\w*))?';
const OP = '(<=|>=|<>|!=|==|=|<|>)';
const NUM = '[+-]?\\d+(?:\\.\\d+)?';
const CMP_A = new RegExp(`(?<![\\w.$"\`\\]])(${ID})(\\s*)${OP}(\\s*)(${NUM})(?![\\w.])`, 'g');
const CMP_B = new RegExp(`(?<![\\w.])(${NUM})(\\s*)${OP}(\\s*)(${ID})(?![\\w.(])`, 'g');
const KEYWORDS = new Set(['AND', 'OR', 'NOT', 'CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'IS', 'NULL', 'IN', 'LIKE', 'BETWEEN']);

/** In a macro condition, a column compared with a plain number ("price > 10") is read as a number even when the column holds text such as "12", "۱۲" or "1,234" (SQLite would compare them as text). */
function numericCompare(cond: string): string {
  let out = '';
  let i = 0;
  while (i < cond.length) {
    const c = cond[i];
    if (c === "'" || c === '"' || c === '`') {
      const e = skipQuoted(cond, i);
      // a double-quoted/backtick identifier belongs to the comparison text: keep it inside the segment we rewrite
      if (c === "'") { out += cond.slice(i, e + 1); i = e + 1; continue; }
    }
    let j = i;
    while (j < cond.length && cond[j] !== "'") { if (cond[j] === '"' || cond[j] === '`') j = skipQuoted(cond, j); j++; }
    const seg = cond.slice(i, j);
    out += seg
      .replace(CMP_A, (m, id: string, s1: string, op: string, s2: string, num: string) => (KEYWORDS.has(id.toUpperCase()) ? m : `DD_NUM(${id})${s1}${op}${s2}${num}`))
      .replace(CMP_B, (m, num: string, s1: string, op: string, s2: string, id: string) => (KEYWORDS.has(id.toUpperCase()) ? m : `${num}${s1}${op}${s2}DD_NUM(${id})`));
    i = j;
  }
  return out;
}

const plainColumn = (e: string): boolean => new RegExp(`^${ID}$`).test(e.trim()) && !KEYWORDS.has(e.trim().toUpperCase());
const numArg = (e: string): string => (plainColumn(e) ? `DD_NUM(${e.trim()})` : e);

function build(name: string, a0: string[]): string | null {
  const a = a0.slice();
  const n = a.length;
  if (name === 'IF' || name === 'COUNTIF' || name in AGG_IF) { if (n >= 1) a[0] = numericCompare(a[0]); }
  if (name === 'IFS') for (let k = 0; k + 1 < n; k += 2) a[k] = numericCompare(a[k]);
  if (name in AGG_IF && n === 2) a[1] = numArg(a[1]);
  switch (name) {
    case 'IF':
      return n >= 2 && n <= 3 ? `(CASE WHEN ${a[0]} THEN ${a[1]} ELSE ${n === 3 ? a[2] : 'NULL'} END)` : null;
    case 'IFS': {
      if (n < 2) return null;
      let out = '(CASE';
      for (let i = 0; i + 1 < n; i += 2) out += ` WHEN ${a[i]} THEN ${a[i + 1]}`;
      if (n % 2 === 1) out += ` ELSE ${a[n - 1]}`;
      return out + ' END)';
    }
    case 'SWITCH': {
      if (n < 3) return null;
      let out = `(CASE ${a[0]}`;
      for (let i = 1; i + 1 < n; i += 2) out += ` WHEN ${a[i]} THEN ${a[i + 1]}`;
      if (n % 2 === 0) out += ` ELSE ${a[n - 1]}`;
      return out + ' END)';
    }
    case 'COUNTIF':
      return n === 1 || n === 2 ? `COUNT(CASE WHEN ${a[0]} THEN ${n === 2 ? a[1] : '1'} END)` : null;
    case 'ISBLANK':
      return n === 1 ? `((${a[0]}) IS NULL OR (${a[0]}) = '')` : null;
    case 'ISNUMBER':
      return n === 1 ? `(typeof(${a[0]}) IN ('integer', 'real'))` : null;
    case 'IFBLANK':
      return n === 2 ? `COALESCE(NULLIF(${a[0]}, ''), ${a[1]})` : null;
    default: {
      const agg = AGG_IF[name];
      return agg && n === 2 ? `${agg}(CASE WHEN ${a[0]} THEN ${a[1]} END)` : null;
    }
  }
}

const NAMES = new Set<string>(SQL_MACROS);

/** Expands every conditional macro call (innermost first). Malformed calls are left as written so SQLite reports them. */
export function expandSqlMacros(sql: string): string {
  if (!/\b(IF|IFS|SWITCH|SUMIF|AVGIF|AVERAGEIF|MINIF|MAXIF|COUNTIF|ISBLANK|ISNUMBER|IFBLANK)\s*\(/i.test(sql)) return sql;
  let out = '';
  const n = sql.length;
  for (let i = 0; i < n; ) {
    const c = sql[i];
    if (c === "'" || c === '"' || c === '`') {
      const e = skipQuoted(sql, i);
      out += sql.slice(i, e + 1);
      i = e + 1;
    } else if (c === '-' && sql[i + 1] === '-') {
      let j = sql.indexOf('\n', i);
      if (j < 0) j = n;
      out += sql.slice(i, j);
      i = j;
    } else if (c === '/' && sql[i + 1] === '*') {
      let j = sql.indexOf('*/', i + 2);
      j = j < 0 ? n : j + 2;
      out += sql.slice(i, j);
      i = j;
    } else if (/[A-Za-z_]/.test(c)) {
      let j = i + 1;
      while (j < n && /[A-Za-z0-9_]/.test(sql[j])) j++;
      const word = sql.slice(i, j);
      let k = j;
      while (k < n && /\s/.test(sql[k])) k++;
      const up = word.toUpperCase();
      if (NAMES.has(up) && sql[k] === '(' && !out.trimEnd().endsWith('.')) {
        const close = closeOf(sql, k);
        if (close > 0) {
          const args = splitArgs(sql.slice(k + 1, close)).map(expandSqlMacros);
          const rep = build(up, args);
          if (rep) {
            out += rep;
            i = close + 1;
            continue;
          }
        }
      }
      out += word;
      i = j;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}
