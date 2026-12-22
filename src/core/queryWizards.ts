// Access-style query wizards: they only write SQL (which stays editable like any other query).
const qi = (n: string) => `"${n.replace(/"/g, '""')}"`;

/** "Find duplicates": every row whose values in `cols` also appear in another row, with how many times. */
export function duplicatesSql(table: string, cols: string[], showCols: string[] = []): string {
  const keys = cols.map(qi).join(', ');
  const extra = showCols.filter((c) => !cols.includes(c));
  const sel = [...cols, ...extra].map((c) => `t.${qi(c)}`).join(', ');
  const on = cols.map((c) => `t.${qi(c)} IS d.${qi(c)}`).join(' AND ');
  return `SELECT ${sel}, d."Copies"\nFROM ${qi(table)} AS t\nJOIN (SELECT ${keys}, COUNT(*) AS "Copies" FROM ${qi(table)} GROUP BY ${keys} HAVING COUNT(*) > 1) AS d ON ${on}\nORDER BY ${cols.map((c) => `t.${qi(c)}`).join(', ')}`;
}

/** "Find unmatched": rows of `table` with no row in `other` that has the same value (e.g. customers without orders). */
export function unmatchedSql(table: string, col: string, other: string, otherCol: string, showCols: string[] = []): string {
  const sel = (showCols.length ? showCols : ['*']).map((c) => (c === '*' ? 't.*' : `t.${qi(c)}`)).join(', ');
  return `SELECT ${sel}\nFROM ${qi(table)} AS t\nWHERE t.${qi(col)} IS NOT NULL AND NOT EXISTS (SELECT 1 FROM ${qi(other)} AS o WHERE o.${qi(otherCol)} = t.${qi(col)})`;
}
