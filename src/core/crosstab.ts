// Crosstab queries in the Access dialect:
//   TRANSFORM Sum(amount) SELECT region FROM sales GROUP BY region PIVOT year [IN (2023, 2024)]
// is rewritten to a plain grouped SELECT (region, year, Sum(amount)) and the result is turned into one column per pivot value.
import type { Cell } from './types';

interface Tok { kw: string; at: number; end: number }
/** Top-level (depth 0, outside strings) keyword positions in the text. */
function topKeywords(sql: string, words: string[]): Tok[] {
  const out: Tok[] = [];
  const n = sql.length;
  let depth = 0;
  let i = 0;
  while (i < n) {
    const c = sql[i];
    if (c === "'" || c === '"' || c === '`') { i++; while (i < n && !(sql[i] === c && sql[i + 1] !== c)) i += sql[i] === c ? 2 : 1; i++; }
    else if (c === '[') { while (i < n && sql[i] !== ']') i++; i++; }
    else if (c === '-' && sql[i + 1] === '-') { while (i < n && sql[i] !== '\n') i++; }
    else if (c === '/' && sql[i + 1] === '*') { i = sql.indexOf('*/', i + 2); i = i < 0 ? n : i + 2; }
    else if (c === '(') { depth++; i++; }
    else if (c === ')') { depth--; i++; }
    else if (/[\p{L}_]/u.test(c) && !/[\p{L}\p{N}_]/u.test(sql[i - 1] ?? ' ')) {
      let j = i;
      while (j < n && /[\p{L}\p{N}_]/u.test(sql[j])) j++;
      const w = sql.slice(i, j).toUpperCase();
      if (depth === 0) {
        if (words.includes(w)) {
          // two-word keywords
          if (w === 'GROUP' || w === 'ORDER') { const m = /^\s+BY\b/i.exec(sql.slice(j)); if (m) { out.push({ kw: w + ' BY', at: i, end: j + m[0].length }); i = j + m[0].length; continue; } }
          out.push({ kw: w, at: i, end: j });
        }
      }
      i = j;
    } else i++;
  }
  return out;
}

export const isTransform = (sql: string): boolean => /^(?:\s+|--[^\n]*\n|\/\*[\s\S]*?\*\/)*transform\b/i.test(sql);

export interface CrosstabPlan { inner: string; keys: number; order: Cell[] | null; /** grouped by the headings only: the row total of the aggregate (PIVOT … WITH TOTAL) */ total: string | null; /** WITH TOTALS: the bottom row — the aggregate per pivot value, and the grand total */ colTotal: string | null; grand: string | null;
  /** WITH SUBTOTALS: for each prefix of the row headings (1 … keys−1) the aggregate per pivot value, and its row total when WITH TOTAL(S) */ subs: { level: number; sql: string; total: string | null }[] }

/** Splits a TRANSFORM statement; throws a readable Error when it is not well formed. */
export function parseTransform(sql: string): CrosstabPlan {
  const text = sql.replace(/;\s*$/, '');
  const head = /^(?:\s+|--[^\n]*\n|\/\*[\s\S]*?\*\/)*transform\b/i.exec(text)!;
  const body = text.slice(head[0].length);
  const kws = topKeywords(body, ['SELECT', 'FROM', 'GROUP', 'HAVING', 'ORDER', 'LIMIT', 'PIVOT', 'IN']);
  const sel = kws.find((k) => k.kw === 'SELECT');
  const piv = kws.find((k) => k.kw === 'PIVOT');
  if (!sel) throw new Error('TRANSFORM needs: TRANSFORM <aggregate> SELECT … GROUP BY … PIVOT <column>');
  if (!piv) throw new Error('Missing PIVOT <column> at the end of the TRANSFORM query.');
  const agg = body.slice(0, sel.at).trim();
  if (!agg) throw new Error('Missing the aggregate after TRANSFORM, e.g. TRANSFORM Sum(amount).');
  const from = kws.find((k) => k.kw === 'FROM' && k.at > sel.end);
  if (!from) throw new Error('The SELECT part of a TRANSFORM query needs a FROM.');
  const group = kws.find((k) => k.kw === 'GROUP BY' && k.at > from.end && k.at < piv.at);
  const list = body.slice(sel.end, from.at).trim();
  if (!list) throw new Error('Select at least one row heading before FROM.');
  let afterPivot = body.slice(piv.end);
  const wm = /\bwith\s+((?:sub)?totals?(?:\s*(?:,|and)?\s*(?:sub)?totals?)*)/i.exec(afterPivot);
  const words = wm ? (wm[1].match(/(?:sub)?totals?/gi) ?? []) : [];
  const withSubs = words.some((x) => /^sub/i.test(x));
  const plain = words.filter((x) => !/^sub/i.test(x));
  const withTotal = plain.length > 0;
  const withBottom = plain.some((x) => /s$/i.test(x));
  if (wm) afterPivot = afterPivot.replace(wm[0], ' ');
  const inKw = topKeywords(afterPivot, ['IN']).find((k) => k.kw === 'IN');
  const pivotExpr = (inKw ? afterPivot.slice(0, inKw.at) : afterPivot).trim();
  if (!pivotExpr) throw new Error('Missing the column after PIVOT.');
  let order: Cell[] | null = null;
  if (inKw) {
    const m = /^\s*\(([\s\S]*)\)\s*$/.exec(afterPivot.slice(inKw.end));
    if (!m) throw new Error('PIVOT … IN needs a list in parentheses.');
    order = splitLiterals(m[1]);
  }
  // the clauses before PIVOT: FROM … [GROUP BY …] [HAVING …] [ORDER BY …]
  let mid = body.slice(from.at, piv.at).trim();
  if (!group) throw new Error('A TRANSFORM query needs GROUP BY (the row headings).');
  const tail = kws.find((k) => (k.kw === 'HAVING' || k.kw === 'ORDER BY' || k.kw === 'ORDER' || k.kw === 'LIMIT') && k.at > group.end && k.at < piv.at);
  const cut = tail ? tail.at - from.at : mid.length;
  const plainMid = mid;
  mid = mid.slice(0, cut).trimEnd() + `, (${pivotExpr}) ` + (tail ? mid.slice(cut) : '');
  const keys = splitTop(list).length;
  // ORDER BY of the original stays (it refers to the row headings); the pivot value is the extra grouping
  const inner = `SELECT ${list}, (${pivotExpr}) AS "__pivot", ${agg} AS "__value" ${mid}`;
  const total = withTotal ? `SELECT ${list}, ${agg} AS "__value" ${plainMid}` : null;
  const grStart = group.at - from.at;
  const grEnd = group.end - from.at;
  const colTotal = withBottom ? `SELECT (${pivotExpr}) AS "__pivot", ${agg} AS "__value" ${plainMid.slice(0, cut).slice(0, grEnd).trimEnd()} (${pivotExpr})` : null;
  const grand = withBottom ? `SELECT ${agg} AS "__value" ${plainMid.slice(0, grStart).trimEnd()}` : null;
  const subs: CrosstabPlan['subs'] = [];
  if (withSubs && keys > 1) {
    const groupExprs = splitTop(plainMid.slice(grEnd, cut));
    const heads = splitTop(list);
    if (groupExprs.length !== keys) throw new Error('WITH SUBTOTALS needs the GROUP BY list to match the row headings one to one.');
    const from0 = plainMid.slice(0, grStart).trimEnd();
    for (let k = 1; k < keys; k++) {
      const hs = heads.slice(0, k).join(', '), gs = groupExprs.slice(0, k).join(', ');
      subs.push({ level: k, sql: `SELECT ${hs}, (${pivotExpr}) AS "__pivot", ${agg} AS "__value" ${from0} GROUP BY ${gs}, (${pivotExpr})`, total: withTotal ? `SELECT ${hs}, ${agg} AS "__value" ${from0} GROUP BY ${gs}` : null });
    }
  }
  return { inner, keys, order, total, colTotal, grand, subs };
}

function splitTop(s: string): string[] {
  const out: string[] = [];
  let depth = 0; let cur = ''; let q = '';
  for (const c of s) {
    if (q) { cur += c; if (c === q) q = ''; continue; }
    if (c === "'" || c === '"' || c === '`') { q = c; cur += c; continue; }
    if (c === '(') depth++; else if (c === ')') depth--;
    if (c === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
function splitLiterals(s: string): Cell[] {
  return splitTop(s).map((x) => {
    const m = /^'(.*)'$/s.exec(x) ?? /^"(.*)"$/s.exec(x);
    if (m) return m[1].replace(/''/g, "'");
    const n = Number(x);
    return x !== '' && Number.isFinite(n) ? n : x;
  });
}

const cmp = (a: Cell, b: Cell): number => (typeof a === 'number' && typeof b === 'number' ? a - b : a === null ? 1 : b === null ? -1 : String(a).localeCompare(String(b), undefined, { numeric: true }));

/** Turns rows (heading…, pivot, value) into heading columns + one column per pivot value. */
export function pivotRows(columns: string[], rows: Cell[][], keys: number, order: Cell[] | null, totals: Cell[][] | null = null, totalLabel = 'Total', bottom: { cols: Cell[][]; grand: Cell } | null = null, subs: { level: number; rows: Cell[][]; totals: Cell[][] | null }[] = [], subLabel: (v: Cell) => string = (v) => `${String(v ?? '')} Total`): { columns: string[]; rows: Cell[][] } {
  const heads = columns.slice(0, keys);
  const seen = new Map<string, Cell>();
  for (const r of rows) { const v = r[keys]; const k = v === null ? '' : String(v); if (!seen.has(k)) seen.set(k, v); }
  const vals = order ?? [...seen.values()].sort(cmp);
  const colIndex = new Map(vals.map((v, i) => [v === null ? '' : String(v), i]));
  const outRows = new Map<string, Cell[]>();
  for (const r of rows) {
    const rk = JSON.stringify(r.slice(0, keys));
    let line = outRows.get(rk);
    if (!line) { line = [...r.slice(0, keys), ...vals.map(() => null as Cell)]; outRows.set(rk, line); }
    const ci = colIndex.get(r[keys] === null ? '' : String(r[keys]));
    if (ci !== undefined) line[keys + ci] = r[keys + 1];
  }
  const cols = [...heads, ...vals.map((v) => (v === null ? '(empty)' : String(v)))];
  let out = [...outRows.values()];
  if (totals) {
    const tot = new Map(totals.map((r) => [JSON.stringify(r.slice(0, keys)), r[keys]]));
    out = out.map((r) => [...r, tot.get(JSON.stringify(r.slice(0, keys))) ?? null]);
    cols.push(totalLabel);
  }
  if (subs.length) {
    const body: Cell[][] = [];
    const lineFor = (sb: (typeof subs)[number], first: Cell[]): Cell[] => {
      const key = JSON.stringify(first.slice(0, sb.level));
      const m = new Map<string, Cell>();
      for (const r of sb.rows) if (JSON.stringify(r.slice(0, sb.level)) === key) m.set(r[sb.level] === null ? '' : String(r[sb.level]), r[sb.level + 1]);
      const head: Cell[] = Array.from({ length: keys }, (_, c) => (c < sb.level - 1 ? first[c] : c === sb.level - 1 ? subLabel(first[c]) : null));
      const line: Cell[] = [...head, ...vals.map((v) => m.get(v === null ? '' : String(v)) ?? null)];
      if (totals) { const t = sb.totals?.find((r) => JSON.stringify(r.slice(0, sb.level)) === key); line.push(t ? t[sb.level] : null); }
      return line;
    };
    const lv = [...subs].sort((a, b) => b.level - a.level); // deepest first, so inner subtotals come before outer ones
    out.forEach((r, i) => {
      body.push(r);
      const next = out[i + 1];
      for (const sb of lv) if (!next || JSON.stringify(next.slice(0, sb.level)) !== JSON.stringify(r.slice(0, sb.level))) body.push(lineFor(sb, r));
    });
    out = body;
  }
  if (bottom) {
    const m = new Map(bottom.cols.map((r) => [r[0] === null ? '' : String(r[0]), r[1]]));
    const line: Cell[] = [totalLabel, ...heads.slice(1).map(() => null as Cell), ...vals.map((v) => m.get(v === null ? '' : String(v)) ?? null)];
    if (totals) line.push(bottom.grand);
    out.push(line);
  }
  return { columns: cols, rows: out };
}
