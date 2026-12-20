import { toNumber } from './chartData';
import type { Cell, QueryResult } from './types';

/** A calculated field: a new column worked out for every row from other columns, e.g. `[sales] - [cost]`. */
export interface CalcColumn {
  name: string;
  expr: string;
}

type Tok = { t: 'num'; v: number } | { t: 'col'; v: string } | { t: 'op'; v: string };
type Node = { k: 'num'; v: number } | { k: 'col'; v: string } | { k: 'neg'; a: Node } | { k: 'bin'; op: string; a: Node; b: Node };

function tokenize(src: string): Tok[] | null {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '[') {
      const j = src.indexOf(']', i + 1);
      if (j < 0) return null;
      out.push({ t: 'col', v: src.slice(i + 1, j).trim() });
      i = j + 1;
    } else if (/[0-9.]/.test(c)) {
      const m = /^\d*\.?\d+(?:e[+-]?\d+)?|^\d+\.?/i.exec(src.slice(i));
      if (!m) return null;
      out.push({ t: 'num', v: Number(m[0]) });
      i += m[0].length;
    } else if ('+-*/()'.includes(c)) {
      out.push({ t: 'op', v: c });
      i++;
    } else return null;
  }
  return out;
}

/** Parses `[a] + [b] * 2 / (1 - [c])`. Returns null when the text is not a valid formula. Only numbers, column names in brackets, + - * / and brackets are understood (nothing is ever executed as code). */
export function parseCalc(src: string): Node | null {
  const toks = tokenize(src);
  if (!toks || toks.length === 0) return null;
  let p = 0;
  const peek = () => toks[p];
  const expr = (): Node | null => {
    let a = term();
    while (a && peek()?.t === 'op' && (peek().v === '+' || peek().v === '-')) {
      const op = (toks[p++] as { v: string }).v;
      const b = term();
      if (!b) return null;
      a = { k: 'bin', op, a, b };
    }
    return a;
  };
  const term = (): Node | null => {
    let a = unary();
    while (a && peek()?.t === 'op' && (peek().v === '*' || peek().v === '/')) {
      const op = (toks[p++] as { v: string }).v;
      const b = unary();
      if (!b) return null;
      a = { k: 'bin', op, a, b };
    }
    return a;
  };
  const unary = (): Node | null => {
    const tk = peek();
    if (tk?.t === 'op' && tk.v === '-') { p++; const a = unary(); return a ? { k: 'neg', a } : null; }
    if (tk?.t === 'op' && tk.v === '+') { p++; return unary(); }
    return atom();
  };
  const atom = (): Node | null => {
    const tk = toks[p++];
    if (!tk) return null;
    if (tk.t === 'num') return { k: 'num', v: tk.v };
    if (tk.t === 'col') return { k: 'col', v: tk.v };
    if (tk.v === '(') {
      const a = expr();
      if (!a || toks[p]?.t !== 'op' || (toks[p] as { v: string }).v !== ')') return null;
      p++;
      return a;
    }
    return null;
  };
  const tree = expr();
  return tree && p === toks.length ? tree : null;
}

/** Column names a formula uses. */
export function calcColumns(n: Node | null): string[] {
  if (!n) return [];
  if (n.k === 'col') return [n.v];
  if (n.k === 'neg') return calcColumns(n.a);
  if (n.k === 'bin') return [...calcColumns(n.a), ...calcColumns(n.b)];
  return [];
}

function ev(n: Node, get: (c: string) => number | null): number | null {
  if (n.k === 'num') return n.v;
  if (n.k === 'col') return get(n.v);
  if (n.k === 'neg') { const a = ev(n.a, get); return a === null ? null : -a; }
  const a = ev(n.a, get);
  const b = ev(n.b, get);
  if (a === null || b === null) return null;
  if (n.op === '+') return a + b;
  if (n.op === '-') return a - b;
  if (n.op === '*') return a * b;
  return b === 0 ? null : a / b; // dividing by zero leaves the cell empty, like a missing value
}

/**
 * Adds the calculated column to the end of a result. Rows where a used column is empty / not a number, or where a division by zero
 * happens, get an empty value (so they are left out of sums and averages). Returns null when the formula is invalid or uses an unknown column.
 */
export function addCalcColumn(result: Pick<QueryResult, 'columns'>, rows: Cell[][], calc: CalcColumn): { columns: string[]; rows: Cell[][] } | null {
  const name = calc.name.trim();
  const tree = parseCalc(calc.expr);
  if (!name || !tree || result.columns.includes(name)) return null;
  const idx = new Map<string, number>();
  for (const c of calcColumns(tree)) {
    const i = result.columns.indexOf(c);
    if (i < 0) return null;
    idx.set(c, i);
  }
  return {
    columns: [...result.columns, name],
    rows: rows.map((r) => [...r, ev(tree, (c) => toNumber(r[idx.get(c)!]))]),
  };
}
