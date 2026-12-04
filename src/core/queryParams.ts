// Parameter queries: `:name` placeholders in SQL (like Access “[Enter region]”). They are filled in before the query runs:
// numbers as numbers, anything else as a quoted text, empty as NULL. Strings, comments and quoted names are left alone.
export function scanParams(sql: string): { name: string; at: number; end: number }[] {
  const out: { name: string; at: number; end: number }[] = [];
  const n = sql.length;
  let i = 0;
  while (i < n) {
    const c = sql[i];
    if (c === "'" || c === '"' || c === '`') {
      i++;
      while (i < n && !(sql[i] === c && sql[i + 1] !== c)) i += sql[i] === c ? 2 : 1;
      i++;
    } else if (c === '[') {
      while (i < n && sql[i] !== ']') i++;
      i++;
    } else if (c === '-' && sql[i + 1] === '-') {
      while (i < n && sql[i] !== '\n') i++;
    } else if (c === '/' && sql[i + 1] === '*') {
      i = sql.indexOf('*/', i + 2);
      i = i < 0 ? n : i + 2;
    } else if (c === ':' && sql[i + 1] !== ':' && sql[i - 1] !== ':' && /[\p{L}_]/u.test(sql[i + 1] ?? '')) {
      let j = i + 1;
      while (j < n && /[\p{L}\p{N}_]/u.test(sql[j])) j++;
      out.push({ name: sql.slice(i + 1, j), at: i, end: j });
      i = j;
    } else i++;
  }
  return out;
}

/** Parameter names in order of first use. */
export function paramNames(sql: string): string[] {
  return [...new Set(scanParams(sql).map((p) => p.name))];
}

const NUM = /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/;
export function paramLiteral(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : 'NULL';
  const t = v.trim();
  if (t === '') return 'NULL';
  if (NUM.test(t)) return t;
  return `'${v.replace(/'/g, "''")}'`;
}

/** Replaces every `:name` with its literal. Throws when a value is missing (undefined) for a name used in the SQL. */
export function bindParams(sql: string, values: Record<string, string | number | null | undefined>): string {
  const ps = scanParams(sql);
  if (!ps.length) return sql;
  let out = '';
  let last = 0;
  for (const p of ps) {
    if (!(p.name in values)) throw new Error(`Missing value for parameter :${p.name}`);
    out += sql.slice(last, p.at) + paramLiteral(values[p.name]);
    last = p.end;
  }
  return out + sql.slice(last);
}
