// Spreadsheet formula engine: tokenizer, parser, evaluator and function library (Excel-compatible subset).
import { colIndex, colName, cellName, isErr, MAX_COLS, MAX_ROWS, XlError } from './a1';
import type { CellRef, Rect } from './a1';
import { hasUdf, udfCall } from './udf';
import { ahpWeights, bwmWeights, criticWeights, dematelWeights, entropyWeights, merecWeights, rankWeights, swaraWeights, normalizeWeights, runMethod, type Direction, type MethodId } from './mcdm';
import { installExtra } from './formulaExtra';
import { installExtra2 } from './formulaExtra2';
import { installExtra3 } from './formulaExtra3';
import { installExtra4 } from './formulaExtra4';
import { installExtra5 } from './formulaExtra5';
import { installExtra6 } from './formulaExtra6';
import { installExtra7 } from './formulaExtra7';
import { pivotBlock, pivotLookup } from './pivotLookup';
import { certaintyEquivalent, emvOf, matrixEvpi, treeFunction } from './mcdm/decisionTree';
import { formatDate, fixedNumber, generalNumber, jalaliToSerial, jalaliMonthLength, nowSerial, serialFromUtc, serialToJalali, serialToParts, todaySerial, toLatinDigits } from './numfmt';

export type Val = number | string | boolean | null | XlError;
export type Arr = Val[][];
export type Res = Val | Arr;

/** What the evaluator needs from the workbook. */
export interface Access {
  getCell(sheet: string | null, r: number, c: number): Val;
  getRange(sheet: string | null, rc: Rect): Arr;
  usedRows(sheet: string | null): number;
  usedCols(sheet: string | null): number;
  hasSheet(name: string): boolean;
  /** The cell being calculated, for ROW() / COLUMN() without arguments. */
  self: { r: number; c: number };
  /** Raw text of a cell ("=…" for formulas), for ISFORMULA / FORMULATEXT. */
  getRaw?(sheet: string | null, r: number, c: number): string;
  /** Sheet names in order and the index of the sheet being calculated (SHEET / SHEETS). */
  sheetNames?(): string[];
  selfSheet?: number;
  /** right-to-left (Persian) sheet: labels such as "Total" are written in Persian */
  rtl?: boolean;
  /** Resolves a defined name to its "=…" definition. */
  getName?(name: string): string | undefined;
  /** SUBTOTAL: true when the cell must be left out (nested SUBTOTAL, filtered row, or – with hideManual – a hidden row). */
  skip?(sheet: string | null, r: number, c: number, hideManual: boolean): boolean;
  /** Receives the data of a SPARKLINE() call for the cell being calculated. */
  spark?(info: { type: string; vals: number[]; color?: string }): void;
}

const E = {
  div0: () => new XlError('#DIV/0!'),
  value: () => new XlError('#VALUE!'),
  ref: () => new XlError('#REF!'),
  name: () => new XlError('#NAME?'),
  na: () => new XlError('#N/A'),
  num: () => new XlError('#NUM!'),
  syntax: () => new XlError('#ERROR!'),
};

// ----------------------------------------------------------------- tokenizer

export type TokKind = 'num' | 'str' | 'id' | 'ref' | 'colrange' | 'rowrange' | 'op' | 'lp' | 'rp' | 'sep' | 'lb' | 'rb';

export interface Token {
  k: TokKind;
  text: string;
  i: number;
  j: number;
  /** for ref tokens: the cell reference (without sheet) */
  ref?: CellRef;
  /** colrange / rowrange ends */
  a?: { n: number; abs: boolean };
  b?: { n: number; abs: boolean };
  sheet?: string | null;
  /** length of the "Sheet!" prefix inside text */
  prefix?: number;
  num?: number;
}

export class FormulaSyntaxError extends Error {}

const CELL_AT = /^(\$?)([A-Za-z]{1,3})(\$?)(\d{1,7})(?![A-Za-z0-9_.(؀-ۿ])/;
const COLRANGE_AT = /^(\$?)([A-Za-z]{1,3}):(\$?)([A-Za-z]{1,3})(?![A-Za-z0-9_.(؀-ۿ])/;
const ROWRANGE_AT = /^(\$?)(\d{1,7}):(\$?)(\d{1,7})(?![\d.A-Za-z])/;
const NUM_AT = /^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/;
const ID_AT = /^[A-Za-z_؀-ۿ][A-Za-z0-9_.؀-ۿ]*/;

const NON_DIGIT_LETTER = /[A-Za-z_\u0600-\u065F\u066A-\u06EF\u06FA-\u06FF]/;
/** Persian/Arabic digits and punctuation typed on a Persian keyboard → what the parser knows (same length, so positions stay valid). Text inside "…" / '…' is untouched. */
export function normalizeFormulaSource(src: string): string {
  if (!/[\u0660-\u0669\u06F0-\u06F9\u066B\u061B\u060C]/.test(src)) return src;
  let out = '';
  let q = '';
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (q) {
      out += ch;
      if (ch === q) q = '';
      continue;
    }
    if (ch === '"' || ch === "'") { q = ch; out += ch; continue; }
    if (/[\u0660-\u0669\u06F0-\u06F9]/.test(ch)) {
      let j = i;
      while (j < src.length && /[\u0660-\u0669\u06F0-\u06F9]|\u066B/.test(src[j])) j++;
      const run = src.slice(i, j);
      if (i > 0 && NON_DIGIT_LETTER.test(src[i - 1])) out += run; // part of a name such as نام۱
      else out += toLatinDigits(run).replace(/\u066B/g, '.');
      i = j - 1;
      continue;
    }
    out += ch === '\u061B' ? ';' : ch === '\u060C' ? ',' : ch;
  }
  return out;
}

export function tokenize(rawSrc: string): Token[] {
  const src = normalizeFormulaSource(rawSrc);
  const out: Token[] = [];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const ch = src[i];
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === ' ') {
      i++;
      continue;
    }
    const rest = src.slice(i);
    // optional sheet prefix
    let prefix = 0;
    let sheet: string | null = null;
    if (ch === "'") {
      let j = i + 1;
      let name = '';
      while (j < n) {
        if (src[j] === "'") {
          if (src[j + 1] === "'") {
            name += "'";
            j += 2;
            continue;
          }
          break;
        }
        name += src[j++];
      }
      if (j < n && src[j + 1] === '!') {
        prefix = j + 2 - i;
        sheet = name;
      } else throw new FormulaSyntaxError('quote');
    } else {
      // `Sheet!` or a 3-D span `First:Last!` (all sheets from First to Last, in tab order)
      const m = /^([A-Za-z_؀-ۿ][A-Za-z0-9_.؀-ۿ]*)(?::([A-Za-z_؀-ۿ][A-Za-z0-9_.؀-ۿ]*))?!/.exec(rest);
      if (m) {
        prefix = m[0].length;
        sheet = m[2] ? `${m[1]}:${m[2]}` : m[1];
      }
    }
    const body = prefix ? rest.slice(prefix) : rest;
    const start = i;
    if (prefix || /[A-Za-z$\d]/.test(ch)) {
      let m = COLRANGE_AT.exec(body);
      if (m && colIndex(m[2]) >= 0 && colIndex(m[4]) >= 0) {
        out.push({ k: 'colrange', text: src.slice(start, start + prefix + m[0].length), i: start, j: start + prefix + m[0].length, a: { n: colIndex(m[2]), abs: m[1] === '$' }, b: { n: colIndex(m[4]), abs: m[3] === '$' }, sheet, prefix });
        i = start + prefix + m[0].length;
        continue;
      }
      m = ROWRANGE_AT.exec(body);
      if (m && /^[\d$]/.test(body)) {
        out.push({ k: 'rowrange', text: src.slice(start, start + prefix + m[0].length), i: start, j: start + prefix + m[0].length, a: { n: parseInt(m[2], 10) - 1, abs: m[1] === '$' }, b: { n: parseInt(m[4], 10) - 1, abs: m[3] === '$' }, sheet, prefix });
        i = start + prefix + m[0].length;
        continue;
      }
      m = CELL_AT.exec(body);
      if (m && colIndex(m[2]) >= 0) {
        const r = parseInt(m[4], 10) - 1;
        if (r >= 0) {
          out.push({ k: 'ref', text: src.slice(start, start + prefix + m[0].length), i: start, j: start + prefix + m[0].length, ref: { r, c: colIndex(m[2]), absR: m[3] === '$', absC: m[1] === '$' }, sheet, prefix });
          i = start + prefix + m[0].length;
          continue;
        }
      }
    }
    if (prefix) throw new FormulaSyntaxError('sheet prefix');
    if (ch === '"') {
      let j = i + 1;
      let s = '';
      for (;;) {
        if (j >= n) throw new FormulaSyntaxError('unterminated string');
        if (src[j] === '"') {
          if (src[j + 1] === '"') {
            s += '"';
            j += 2;
            continue;
          }
          break;
        }
        s += src[j++];
      }
      out.push({ k: 'str', text: s, i, j: j + 1 });
      i = j + 1;
      continue;
    }
    const nm = NUM_AT.exec(rest);
    if (nm && /[\d.]/.test(ch)) {
      out.push({ k: 'num', text: nm[0], i, j: i + nm[0].length, num: Number(nm[0]) });
      i += nm[0].length;
      continue;
    }
    const idm = ID_AT.exec(rest);
    if (idm) {
      out.push({ k: 'id', text: idm[0], i, j: i + idm[0].length });
      i += idm[0].length;
      continue;
    }
    if (ch === '#') {
      const em = /^#(DIV\/0!|VALUE!|REF!|NAME\?|N\/A|NUM!|NULL!|ERROR!|CIRC!)/i.exec(rest);
      if (em) {
        out.push({ k: 'id', text: em[0].toUpperCase(), i, j: i + em[0].length });
        i += em[0].length;
        continue;
      }
    }
    const two = rest.slice(0, 2);
    if (two === '<>' || two === '<=' || two === '>=') {
      out.push({ k: 'op', text: two, i, j: i + 2 });
      i += 2;
      continue;
    }
    if ('+-*/^&=<>%:'.includes(ch)) {
      out.push({ k: 'op', text: ch, i, j: i + 1 });
      i++;
      continue;
    }
    if (ch === '(') out.push({ k: 'lp', text: ch, i, j: i + 1 });
    else if (ch === ')') out.push({ k: 'rp', text: ch, i, j: i + 1 });
    else if (ch === '{') out.push({ k: 'lb', text: ch, i, j: i + 1 });
    else if (ch === '}') out.push({ k: 'rb', text: ch, i, j: i + 1 });
    else if (ch === ',' || ch === ';' || ch === '،' || ch === '؛') out.push({ k: 'sep', text: ch === ';' || ch === '؛' ? ';' : ',', i, j: i + 1 });
    else throw new FormulaSyntaxError(`unexpected ${ch}`);
    i++;
  }
  return out;
}

// -------------------------------------------------------------------- parser

export type Node =
  | { t: 'num'; v: number }
  | { t: 'str'; v: string }
  | { t: 'bool'; v: boolean }
  | { t: 'err'; v: string }
  | { t: 'ref'; sheet: string | null; r: number; c: number }
  | { t: 'range'; sheet: string | null; r1: number; c1: number; r2: number; c2: number }
  | { t: 'un'; op: '-' | '+'; x: Node }
  | { t: 'pct'; x: Node }
  | { t: 'bin'; op: string; l: Node; r: Node }
  | { t: 'arr'; rows: Node[][] }
  | { t: 'call'; name: string; args: (Node | null)[] };

const PREC: Record<string, number> = { '=': 1, '<>': 1, '<': 1, '>': 1, '<=': 1, '>=': 1, '&': 2, '+': 3, '-': 3, '*': 4, '/': 4, '^': 5 };

export function parseTokens(toks: Token[]): Node {
  let p = 0;
  const peek = () => toks[p];
  const next = () => toks[p++];

  const refNode = (t: Token): Node => ({ t: 'ref', sheet: t.sheet ?? null, r: t.ref!.r, c: t.ref!.c });

  function primary(): Node {
    const t = next();
    if (!t) throw new FormulaSyntaxError('unexpected end');
    switch (t.k) {
      case 'num':
        return { t: 'num', v: t.num! };
      case 'str':
        return { t: 'str', v: t.text };
      case 'colrange':
        return { t: 'range', sheet: t.sheet ?? null, r1: 0, c1: Math.min(t.a!.n, t.b!.n), r2: MAX_ROWS - 1, c2: Math.max(t.a!.n, t.b!.n) };
      case 'rowrange':
        return { t: 'range', sheet: t.sheet ?? null, r1: Math.min(t.a!.n, t.b!.n), c1: 0, r2: Math.max(t.a!.n, t.b!.n), c2: MAX_COLS - 1 };
      case 'ref': {
        const nx = peek();
        if (nx && nx.k === 'op' && nx.text === ':') {
          const t2 = toks[p + 1];
          if (t2 && t2.k === 'ref') {
            p += 2;
            return { t: 'range', sheet: t.sheet ?? null, r1: Math.min(t.ref!.r, t2.ref!.r), c1: Math.min(t.ref!.c, t2.ref!.c), r2: Math.max(t.ref!.r, t2.ref!.r), c2: Math.max(t.ref!.c, t2.ref!.c) };
          }
          throw new FormulaSyntaxError('bad range');
        }
        return refNode(t);
      }
      case 'id': {
        const up = t.text.toUpperCase();
        if (up.startsWith('#')) return { t: 'err', v: up };
        const nx = peek();
        if (nx && nx.k === 'lp') {
          next();
          const args: (Node | null)[] = [];
          const readArgs = (): (Node | null)[] => {
            const out: (Node | null)[] = [];
            if (peek() && peek().k === 'rp') { next(); return out; }
            for (;;) {
              const c = peek();
              if (c && (c.k === 'sep' || c.k === 'rp')) out.push(null);
              else out.push(expr(0));
              const d = next();
              if (!d) throw new FormulaSyntaxError('missing )');
              if (d.k === 'rp') break;
              if (d.k !== 'sep') throw new FormulaSyntaxError('expected , or )');
            }
            return out;
          };
          Object.assign(args, readArgs());
          let node: Node = { t: 'call', name: up, args };
          // f(...)(...) — a call applied to the result of a call, e.g. LAMBDA(x, x+1)(3)
          while (peek() && peek().k === 'lp') { next(); node = { t: 'call', name: '#APPLY', args: [node, ...readArgs()] }; }
          return node;
        }
        if (up === 'TRUE') return { t: 'bool', v: true };
        if (up === 'FALSE') return { t: 'bool', v: false };
        return { t: 'call', name: '#NAME', args: [{ t: 'str', v: t.text }] };
      }
      case 'lb': {
        const rows: Node[][] = [[]];
        for (;;) {
          rows[rows.length - 1].push(expr(0));
          const d = next();
          if (!d) throw new FormulaSyntaxError('missing }');
          if (d.k === 'rb') break;
          if (d.k !== 'sep') throw new FormulaSyntaxError('expected , ; or }');
          if (d.text === ';') rows.push([]);
        }
        return { t: 'arr', rows };
      }
      case 'lp': {
        const e = expr(0);
        const c = next();
        if (!c || c.k !== 'rp') throw new FormulaSyntaxError('missing )');
        return e;
      }
      case 'op':
        if (t.text === '-' || t.text === '+') {
          // unary binds tighter than ^ (Excel: -2^2 = 4)
          return { t: 'un', op: t.text, x: postfix(primary()) };
        }
        throw new FormulaSyntaxError(`unexpected ${t.text}`);
      default:
        throw new FormulaSyntaxError(`unexpected ${t.text}`);
    }
  }

  function postfix(n: Node): Node {
    while (peek() && peek().k === 'op' && peek().text === '%') {
      next();
      n = { t: 'pct', x: n };
    }
    return n;
  }

  function expr(minPrec: number): Node {
    let left = postfix(primary());
    for (;;) {
      const t = peek();
      if (!t || t.k !== 'op' || !(t.text in PREC)) break;
      const pr = PREC[t.text];
      if (pr < minPrec) break;
      next();
      const right = expr(t.text === '^' ? pr : pr + 1);
      left = { t: 'bin', op: t.text, l: left, r: right };
    }
    return left;
  }

  const n = expr(0);
  if (p < toks.length) throw new FormulaSyntaxError(`unexpected ${toks[p].text}`);
  return n;
}

const parseCache = new Map<string, Node | FormulaSyntaxError>();

/** Parses "=…" (leading "=" optional). Cached. */
export function parseFormula(src: string): Node {
  const body = src.startsWith('=') ? src.slice(1) : src;
  let hit = parseCache.get(body);
  if (hit === undefined) {
    try {
      hit = parseTokens(tokenize(body));
    } catch (e) {
      hit = e instanceof FormulaSyntaxError ? e : new FormulaSyntaxError(String(e));
    }
    if (parseCache.size > 20000) parseCache.clear();
    parseCache.set(body, hit);
  }
  if (hit instanceof FormulaSyntaxError) throw hit;
  return hit;
}

/** null when the formula text is valid, otherwise a short reason. */
export function validateFormula(src: string): string | null {
  try {
    parseFormula(src);
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : 'error';
  }
}

// ---------------------------------------------------------- reference editing

const refText = (r: number, c: number, absR: boolean, absC: boolean) => `${absC ? '$' : ''}${colName(c)}${absR ? '$' : ''}${r + 1}`;

/** Moves relative references by (dr, dc), as when a formula is copied. */
export function shiftFormula(src: string, dr: number, dc: number): string {
  if (!src.startsWith('=') || (dr === 0 && dc === 0)) return src;
  let toks: Token[];
  try {
    toks = tokenize(src.slice(1));
  } catch {
    return src;
  }
  let out = '';
  let last = 0;
  const body = src.slice(1);
  for (const t of toks) {
    let rep: string | null = null;
    const pre = t.prefix ? t.text.slice(0, t.prefix) : '';
    if (t.k === 'ref' && t.ref) {
      const r = t.ref.absR ? t.ref.r : t.ref.r + dr;
      const c = t.ref.absC ? t.ref.c : t.ref.c + dc;
      rep = r < 0 || c < 0 || r >= MAX_ROWS || c >= MAX_COLS ? '#REF!' : pre + refText(r, c, t.ref.absR, t.ref.absC);
    } else if (t.k === 'colrange') {
      const a = t.a!.abs ? t.a!.n : t.a!.n + dc;
      const b = t.b!.abs ? t.b!.n : t.b!.n + dc;
      rep = a < 0 || b < 0 ? '#REF!' : `${pre}${t.a!.abs ? '$' : ''}${colName(a)}:${t.b!.abs ? '$' : ''}${colName(b)}`;
    } else if (t.k === 'rowrange') {
      const a = t.a!.abs ? t.a!.n : t.a!.n + dr;
      const b = t.b!.abs ? t.b!.n : t.b!.n + dr;
      rep = a < 0 || b < 0 ? '#REF!' : `${pre}${t.a!.abs ? '$' : ''}${a + 1}:${t.b!.abs ? '$' : ''}${b + 1}`;
    }
    if (rep !== null) {
      out += body.slice(last, t.i) + rep;
      last = t.j;
    }
  }
  return '=' + out + body.slice(last);
}

/**
 * Rewrites references after rows/columns were inserted (count > 0) or deleted (count < 0) at `index`
 * on the sheet named `target`. `selfSheet` is the sheet that holds the formula.
 */
export function adjustFormula(src: string, selfSheet: string, target: string, axis: 'row' | 'col', index: number, count: number): string {
  if (!src.startsWith('=')) return src;
  let toks: Token[];
  try {
    toks = tokenize(src.slice(1));
  } catch {
    return src;
  }
  const body = src.slice(1);
  const k = count < 0 ? -count : 0;
  const pt = (v: number): number | null => (count > 0 ? (v >= index ? v + count : v) : v < index ? v : v >= index + k ? v - k : null);
  const pairStart = (v: number) => (count > 0 ? (v >= index ? v + count : v) : v < index ? v : v >= index + k ? v - k : index);
  const pairEnd = (v: number) => (count > 0 ? (v >= index ? v + count : v) : v < index ? v : v >= index + k ? v - k : index - 1);
  const applies = (t: Token) => ((t.sheet ?? selfSheet).toLowerCase() === target.toLowerCase());
  let out = '';
  let last = 0;
  const put = (from: number, to: number, rep: string) => {
    out += body.slice(last, from) + rep;
    last = to;
  };
  for (let x = 0; x < toks.length; x++) {
    const t = toks[x];
    const pre = t.prefix ? t.text.slice(0, t.prefix) : '';
    if (t.k === 'ref' && t.ref) {
      const nx = toks[x + 1];
      const t2 = toks[x + 2];
      if (nx && nx.k === 'op' && nx.text === ':' && t2 && t2.k === 'ref' && t2.ref) {
        if (applies(t)) {
          const a = t.ref;
          const b = t2.ref;
          const lo = axis === 'row' ? Math.min(a.r, b.r) : Math.min(a.c, b.c);
          const hi = axis === 'row' ? Math.max(a.r, b.r) : Math.max(a.c, b.c);
          const ns = pairStart(lo);
          const ne = pairEnd(hi);
          if (ns > ne) put(t.i, t2.j, '#REF!');
          else {
            const sa = { ...a };
            const sb = { ...b };
            if (axis === 'row') {
              if (a.r <= b.r) { sa.r = ns; sb.r = ne; } else { sb.r = ns; sa.r = ne; }
            } else if (a.c <= b.c) { sa.c = ns; sb.c = ne; } else { sb.c = ns; sa.c = ne; }
            put(t.i, t2.j, pre + refText(sa.r, sa.c, sa.absR, sa.absC) + ':' + refText(sb.r, sb.c, sb.absR, sb.absC));
          }
        }
        x += 2;
        continue;
      }
      if (applies(t)) {
        const v = axis === 'row' ? t.ref.r : t.ref.c;
        const nv = pt(v);
        if (nv === null) put(t.i, t.j, '#REF!');
        else if (nv !== v) put(t.i, t.j, pre + refText(axis === 'row' ? nv : t.ref.r, axis === 'col' ? nv : t.ref.c, t.ref.absR, t.ref.absC));
      }
    } else if (t.k === 'colrange' && axis === 'col' && applies(t)) {
      const ns = pairStart(Math.min(t.a!.n, t.b!.n));
      const ne = pairEnd(Math.max(t.a!.n, t.b!.n));
      put(t.i, t.j, ns > ne ? '#REF!' : `${pre}${t.a!.abs ? '$' : ''}${colName(ns)}:${t.b!.abs ? '$' : ''}${colName(ne)}`);
    } else if (t.k === 'rowrange' && axis === 'row' && applies(t)) {
      const ns = pairStart(Math.min(t.a!.n, t.b!.n));
      const ne = pairEnd(Math.max(t.a!.n, t.b!.n));
      put(t.i, t.j, ns > ne ? '#REF!' : `${pre}${t.a!.abs ? '$' : ''}${ns + 1}:${t.b!.abs ? '$' : ''}${ne + 1}`);
    }
  }
  return '=' + out + body.slice(last);
}

/**
 * References to cells inside `rc` (on the sheet named `target`) follow the cells when they are moved by (dr, dc), like Excel's cut and paste
 * or dragging a selection by its border. A range follows only when all of it moves; a range that is only partly inside stays as it is.
 * Absolute references follow too: they point at the same cells, which now live somewhere else.
 */
export function moveRefsInFormula(src: string, selfSheet: string, target: string, rc: { r1: number; c1: number; r2: number; c2: number }, dr: number, dc: number): string {
  if (!src.startsWith('=') || (dr === 0 && dc === 0)) return src;
  let toks: Token[];
  try {
    toks = tokenize(src.slice(1));
  } catch {
    return src;
  }
  const body = src.slice(1);
  const applies = (t: Token) => (t.sheet ?? selfSheet).toLowerCase() === target.toLowerCase();
  const inside = (r: number, c: number) => r >= rc.r1 && r <= rc.r2 && c >= rc.c1 && c <= rc.c2;
  let out = '';
  let last = 0;
  const put = (from: number, to: number, rep: string) => {
    out += body.slice(last, from) + rep;
    last = to;
  };
  for (let x = 0; x < toks.length; x++) {
    const t = toks[x];
    if (t.k !== 'ref' || !t.ref) continue;
    const pre = t.prefix ? t.text.slice(0, t.prefix) : '';
    const nx = toks[x + 1];
    const t2 = toks[x + 2];
    if (nx && nx.k === 'op' && nx.text === ':' && t2 && t2.k === 'ref' && t2.ref) {
      const a = t.ref;
      const b = t2.ref;
      if (applies(t) && inside(a.r, a.c) && inside(b.r, b.c)) {
        put(t.i, t2.j, pre + refText(a.r + dr, a.c + dc, a.absR, a.absC) + ':' + refText(b.r + dr, b.c + dc, b.absR, b.absC));
      }
      x += 2;
      continue;
    }
    if (applies(t) && inside(t.ref.r, t.ref.c)) put(t.i, t.j, pre + refText(t.ref.r + dr, t.ref.c + dc, t.ref.absR, t.ref.absC));
  }
  return '=' + out + body.slice(last);
}

/** Renames a sheet inside formulas. */
export function renameSheetInFormula(src: string, from: string, to: string): string {
  if (!src.startsWith('=')) return src;
  let toks: Token[];
  try {
    toks = tokenize(src.slice(1));
  } catch {
    return src;
  }
  const body = src.slice(1);
  const q = /^[A-Za-z_؀-ۿ][A-Za-z0-9_؀-ۿ]*$/.test(to) && !/^[A-Za-z]{1,3}\d+$/.test(to) ? to : `'${to.replace(/'/g, "''")}'`;
  let out = '';
  let last = 0;
  for (const t of toks) {
    if (!t.prefix || !t.sheet) continue;
    if (t.sheet.toLowerCase() === from.toLowerCase()) {
      out += body.slice(last, t.i) + q + '!' + t.text.slice(t.prefix);
      last = t.j;
    } else if (t.sheet.includes(':')) {
      // a 3-D span: either end may be the renamed sheet
      const [a, b] = t.sheet.split(':');
      if (a.toLowerCase() === from.toLowerCase() || b.toLowerCase() === from.toLowerCase()) {
        const na = a.toLowerCase() === from.toLowerCase() ? to : a;
        const nb = b.toLowerCase() === from.toLowerCase() ? to : b;
        const both = /^[A-Za-z_؀-ۿ][A-Za-z0-9_؀-ۿ]*$/.test(na) && /^[A-Za-z_؀-ۿ][A-Za-z0-9_؀-ۿ]*$/.test(nb) ? `${na}:${nb}` : `'${na.replace(/'/g, "''")}:${nb.replace(/'/g, "''")}'`;
        out += body.slice(last, t.i) + both + '!' + t.text.slice(t.prefix);
        last = t.j;
      }
    }
  }
  return '=' + out + body.slice(last);
}

// ----------------------------------------------------------------- coercion

const isArr = (x: Res): x is Arr => Array.isArray(x);

function toNum(v: Val): number {
  if (isErr(v)) throw v;
  if (v === null) return 0;
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  const s = toLatinDigits(v).replace(/\u066B/g, '.').replace(/\u066C/g, ',').trim();
  if (s === '') throw E.value();
  const pm = /^([+-]?[\d.,]+(?:e[+-]?\d+)?)\s*%$/i.exec(s);
  if (pm) {
    const n = Number(pm[1].replace(/,/g, ''));
    if (!isNaN(n)) return n / 100;
  }
  const n = Number(s.replace(/,/g, ''));
  if (isNaN(n)) throw E.value();
  return n;
}

/** Text that is really a number ("12", " ۱۲ ", "1,234", "50%", "٣٫٥") → the number; anything else → null. */
function textNum(v: string): number | null {
  if (v.trim() === '') return null;
  try { return toNum(v); } catch { return null; }
}

function toStr(v: Val): string {
  if (isErr(v)) throw v;
  if (v === null) return '';
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (typeof v === 'number') return generalNumber(v);
  return v;
}

function toBool(v: Val): boolean {
  if (isErr(v)) throw v;
  if (v === null) return false;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  const u = v.trim().toUpperCase();
  if (u === 'TRUE') return true;
  if (u === 'FALSE') return false;
  throw E.value();
}


// ---- decision making (MCDM) helpers
const MCDM_ALIAS: Record<string, MethodId> = { saw: 'saw', wsm: 'saw', waspas: 'waspas', topsis: 'topsis', vikor: 'vikor', promethee: 'promethee', promethee2: 'promethee', promethee1: 'promethee1', electre: 'electre', electre1: 'electre', electre3: 'electre3', moora: 'moora', copras: 'copras', edas: 'edas', mabac: 'mabac', codas: 'codas', aras: 'aras' };

/** Numeric matrix from a range (text that looks like a number counts; anything else is #VALUE!). */
function mcdmMatrix(x: Res): number[][] {
  return matrix(x).map((row) => row.map((v) => {
    if (isErr(v)) throw v;
    const n = typeof v === 'number' ? v : typeof v === 'string' ? textNum(v) : null;
    if (n === null || !Number.isFinite(n)) throw E.value();
    return n;
  }));
}

/** "benefit"/"max"/"+"/1 or "cost"/"min"/"-"/0 per criterion (one value = all criteria). */
function mcdmTypes(t: Res | undefined, n: number): Direction[] {
  if (t === undefined || t === null) return new Array<Direction>(n).fill('benefit');
  const v = flat(t).filter((x) => x !== null);
  const one = (x: Val): Direction => {
    if (isErr(x)) throw x;
    const k = String(x).trim().toLowerCase();
    if (/^(c|cost|min|-|-1|0|هزینه|کمینه)/.test(k)) return 'cost';
    if (/^(b|benefit|max|\+|1|سود|بیشینه)/.test(k)) return 'benefit';
    throw E.value();
  };
  if (v.length === 1) return new Array<Direction>(n).fill(one(v[0]));
  if (v.length !== n) throw E.value();
  return v.map(one);
}

function mcdmWeights(w: Res | undefined, n: number): number[] {
  if (w === undefined || w === null) return new Array<number>(n).fill(1 / n);
  const v = numbers([w]);
  if (v.length !== n || v.some((x) => x < 0)) throw E.value();
  return normalizeWeights(v);
}

const mcdmColumn = (v: number[]): Arr => v.map((x) => [x]);
function treeCall(a: Res[], what: 'emv' | 'best' | 'evpi' | 'stat' | 'node'): Val {
  try { return treeFunction(String(scalar(a[0]) ?? ''), what, a[1] === undefined ? undefined : String(scalar(a[1]) ?? '')); } catch { return E.value(); }
}

function mcdmRun(a: Res[], rank: boolean): Arr {
  const id = MCDM_ALIAS[String(scalar(a[0])).trim().toLowerCase()];
  if (!id) throw E.value();
  const X = mcdmMatrix(a[1]);
  if (X.length < 2 || X[0].length < 2) throw E.value();
  const n = X[0].length;
  const res = runMethod(id, X, mcdmWeights(a[2], n), mcdmTypes(a[3], n));
  return mcdmColumn(rank ? res.rank : res.score);
}

/** Reads a judgement vector (one row or column of 1–9 values). */
function mcdmVector(x: Res): number[] {
  return mcdmMatrix(x).flat();
}

const scalar = (x: Res): Val => (isArr(x) ? (x.length && x[0].length ? x[0][0] : null) : x);

function flat(x: Res): Val[] {
  if (!isArr(x)) return [x];
  const out: Val[] = [];
  for (const row of x) for (const v of row) out.push(v);
  return out;
}

/** Numbers found in the arguments. Text/booleans/blanks inside ranges are skipped; direct scalars are coerced. */
function numbers(args: Res[], opts: { direct?: boolean } = {}): number[] {
  const out: number[] = [];
  for (const a of args) {
    if (isArr(a)) {
      for (const row of a)
        for (const v of row) {
          if (isErr(v)) throw v;
          if (typeof v === 'number') out.push(v);
          else if (typeof v === 'string') { const n = textNum(v); if (n !== null) out.push(n); } // numbers typed/imported as text still count
        }
    } else {
      if (isErr(a)) throw a;
      if (a === null && !opts.direct) continue;
      out.push(toNum(a));
    }
  }
  return out;
}

export function compareVals(a: Val, b: Val): number {
  const rank = (v: Val) => (v === null ? 0 : typeof v === 'number' ? 1 : typeof v === 'string' ? 2 : 3);
  const ra = rank(a);
  const rb = rank(b);
  if (a === null && typeof b === 'string') a = '';
  if (b === null && typeof a === 'string') b = '';
  if (a === null && typeof b === 'number') a = 0;
  if (b === null && typeof a === 'number') b = 0;
  if (a === null && typeof b === 'boolean') a = false;
  if (b === null && typeof a === 'boolean') b = false;
  if (a === null && b === null) return 0;
  // a number against text that is really a number ("5" vs 5): compare as numbers
  if (typeof a === 'number' && typeof b === 'string') { const n = textNum(b); if (n !== null) b = n; }
  else if (typeof b === 'number' && typeof a === 'string') { const n = textNum(a); if (n !== null) a = n; }
  const ka = rank(a);
  const kb = rank(b);
  if (ka !== kb) return ka < kb ? -1 : 1;
  void ra;
  void rb;
  if (typeof a === 'string' && typeof b === 'string') {
    const x = a.toLowerCase();
    const y = b.toLowerCase();
    return x < y ? -1 : x > y ? 1 : 0;
  }
  const x = a as number | boolean;
  const y = b as number | boolean;
  return x < y ? -1 : x > y ? 1 : 0;
}

// --------------------------------------------------------------- criteria

function wildcardRe(p: string): RegExp {
  let re = '';
  for (let i = 0; i < p.length; i++) {
    const ch = p[i];
    if (ch === '~' && i + 1 < p.length) re += p[++i].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    else if (ch === '*') re += '.*';
    else if (ch === '?') re += '.';
    else re += ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp('^' + re + '$', 'i');
}

export function makeCriterion(crit: Val): (v: Val) => boolean {
  if (isErr(crit)) throw crit;
  let op = '=';
  let operand: Val = crit;
  if (typeof crit === 'string') {
    const m = /^(<=|>=|<>|<|>|=)(.*)$/s.exec(crit);
    if (m) {
      op = m[1];
      operand = m[2];
    }
    if (typeof operand === 'string') {
      const t = toLatinDigits(operand).trim();
      if (t !== '' && !isNaN(Number(t))) operand = Number(t);
      else if (/^(true|false)$/i.test(t)) operand = t.toUpperCase() === 'TRUE';
    }
  }
  if (typeof operand === 'string') {
    const hasWild = /[*?~]/.test(operand);
    const re = hasWild ? wildcardRe(operand) : null;
    const low = operand.toLowerCase();
    return (v) => {
      const isText = typeof v === 'string';
      if (op === '=') return operand === '' ? v === null || v === '' : isText && (re ? re.test(v as string) : (v as string).toLowerCase() === low);
      if (op === '<>') return operand === '' ? !(v === null || v === '') : !(isText && (re ? re.test(v as string) : (v as string).toLowerCase() === low));
      if (!isText) return false;
      const c = compareVals(v, operand);
      return op === '<' ? c < 0 : op === '>' ? c > 0 : op === '<=' ? c <= 0 : c >= 0;
    };
  }
  return (v) => {
    if (typeof v !== typeof operand && !(v === null && op === '<>')) {
      if (op === '<>') return true;
      return false;
    }
    if (v === null) return op === '<>';
    const c = compareVals(v, operand);
    switch (op) {
      case '=': return c === 0;
      case '<>': return c !== 0;
      case '<': return c < 0;
      case '>': return c > 0;
      case '<=': return c <= 0;
      default: return c >= 0;
    }
  };
}

// ------------------------------------------------------------------ evaluator

type Fn = (a: Res[], env: Env) => Res;
interface Env {
  acc: Access;
  /** evaluates a node lazily (for IF and friends) */
  ev: (n: Node | null) => Res;
  depth: number;
  /** LET / LAMBDA variables (upper-case names) */
  vars?: Map<string, unknown>;
}

function matrix(x: Res): Arr {
  return isArr(x) ? x : [[x]];
}

function broadcast(a: Res, b: Res, f: (x: Val, y: Val) => Val): Res {
  if (!isArr(a) && !isArr(b)) return f(a, b);
  const A = matrix(a);
  const B = matrix(b);
  const rows = Math.max(A.length, B.length);
  const cols = Math.max(A[0]?.length ?? 1, B[0]?.length ?? 1);
  const out: Arr = [];
  for (let i = 0; i < rows; i++) {
    const row: Val[] = [];
    for (let j = 0; j < cols; j++) {
      const x = A.length === 1 && !isArr(a) ? A[0][0] : A[A.length === 1 ? 0 : i]?.[A[0].length === 1 ? 0 : j];
      const y = B.length === 1 && !isArr(b) ? B[0][0] : B[B.length === 1 ? 0 : i]?.[B[0].length === 1 ? 0 : j];
      row.push(x === undefined || y === undefined ? E.na() : f(x, y));
    }
    out.push(row);
  }
  return out;
}

function binop(op: string, x: Val, y: Val): Val {
  try {
    if (isErr(x)) return x;
    if (isErr(y)) return y;
    switch (op) {
      case '+': return toNum(x) + toNum(y);
      case '-': return toNum(x) - toNum(y);
      case '*': return toNum(x) * toNum(y);
      case '/': {
        const d = toNum(y);
        if (d === 0) return E.div0();
        return toNum(x) / d;
      }
      case '^': {
        const r = Math.pow(toNum(x), toNum(y));
        return isNaN(r) || !isFinite(r) ? E.num() : r;
      }
      case '&': return toStr(x) + toStr(y);
      default: {
        const c = compareVals(x, y);
        switch (op) {
          case '=': return c === 0;
          case '<>': return c !== 0;
          case '<': return c < 0;
          case '>': return c > 0;
          case '<=': return c <= 0;
          default: return c >= 0;
        }
      }
    }
  } catch (e) {
    if (e instanceof XlError) return e;
    throw e;
  }
}

const LAZY = new Set(['IF', 'IFS', 'IFERROR', 'IFNA', 'CHOOSE', 'SWITCH', 'AND_', 'ROW', 'COLUMN', 'ISREF', 'AREAS', 'CELL']);
const RAW_ERR = new Set(['IFERROR', 'IFNA', 'ISERROR', 'ISERR', 'ISNA', 'ISNUMBER', 'ISTEXT', 'ISBLANK', 'ISLOGICAL', 'ISEVEN', 'ISODD', 'COUNT', 'COUNTA', 'COUNTBLANK', 'ERROR.TYPE']);

function evalNode(n: Node, env: Env): Res {
  switch (n.t) {
    case 'num': return n.v;
    case 'str': return n.v;
    case 'bool': return n.v;
    case 'err': return new XlError(n.v);
    case 'ref': {
      const span = sheetSpan(n.sheet, env);
      if (span === 'bad') return E.ref();
      if (span) return span.map((s) => [env.acc.getCell(s, n.r, n.c)]);
      return env.acc.getCell(n.sheet, n.r, n.c);
    }
    case 'range': {
      const span = sheetSpan(n.sheet, env);
      if (span === 'bad') return E.ref();
      if (span) {
        // a 3-D range: the same block of every sheet of the span, stacked one under the other (for SUM, AVERAGE, COUNT, MAX, MIN…)
        const rows: Arr = [];
        for (const s of span) {
          const maxR = n.r2 >= MAX_ROWS - 1 ? Math.max(env.acc.usedRows(s) - 1, n.r1) : n.r2;
          const maxC = n.c2 >= MAX_COLS - 1 ? Math.max(env.acc.usedCols(s) - 1, n.c1) : n.c2;
          rows.push(...env.acc.getRange(s, { r1: n.r1, c1: n.c1, r2: maxR, c2: maxC }));
        }
        return rows;
      }
      if (n.sheet !== null && !env.acc.hasSheet(n.sheet)) return E.ref();
      const maxR = n.r2 >= MAX_ROWS - 1 ? Math.max(env.acc.usedRows(n.sheet) - 1, n.r1) : n.r2;
      const maxC = n.c2 >= MAX_COLS - 1 ? Math.max(env.acc.usedCols(n.sheet) - 1, n.c1) : n.c2;
      return env.acc.getRange(n.sheet, { r1: n.r1, c1: n.c1, r2: maxR, c2: maxC });
    }
    case 'un': {
      const v = evalNode(n.x, env);
      return broadcast(v, 0, (x) => (n.op === '-' ? (isErr(x) ? x : numOrErr(x, (q) => -q)) : x));
    }
    case 'pct': {
      const v = evalNode(n.x, env);
      return broadcast(v, 0, (x) => (isErr(x) ? x : numOrErr(x, (q) => q / 100)));
    }
    case 'bin': {
      const l = evalNode(n.l, env);
      const r = evalNode(n.r, env);
      return broadcast(l, r, (x, y) => binop(n.op, x, y));
    }
    case 'call': return callFn(n, env);
    case 'arr': return n.rows.map((row) => row.map((x) => scalar(evalNode(x, env))));
  }
}

function numOrErr(x: Val, f: (q: number) => number): Val {
  try {
    return f(toNum(x));
  } catch (e) {
    if (e instanceof XlError) return e;
    throw e;
  }
}

function callFn(n: Extract<Node, { t: 'call' }>, env: Env): Res {
  if (n.name === '#NAME') {
    const nm = n.args[0] && (n.args[0] as { t: string; v?: string }).t === 'str' ? String((n.args[0] as { v: string }).v) : '';
    const local = env.vars?.get(nm.toUpperCase());
    if (local !== undefined) return local as Res;
    const def = env.acc.getName?.(nm);
    if (def === undefined || env.depth > 20) return E.name();
    let ast: Node;
    try {
      ast = parseFormula(def);
    } catch {
      return E.name();
    }
    env.depth++;
    try {
      return evalNode(ast, env);
    } finally {
      env.depth--;
    }
  }
  if (n.name === '#APPLY') {
    const f = n.args[0] ? scalar(evalNode(n.args[0], env)) : null;
    if (!(f instanceof Lambda)) return E.value();
    return applyLambda(f, n.args.slice(1).map((a) => (a === null ? null : evalNode(a, env))), env);
  }
  const lam = env.vars?.get(n.name);
  if (lam instanceof Lambda) {
    const largs = n.args.map((a) => (a === null ? null : evalNode(a, env)));
    return applyLambda(lam, largs, env);
  }
  const spec = FUNCS[n.name];
  if (!spec) {
    if (!hasUdf(n.name)) return E.name();
    const uargs: Res[] = [];
    for (const a of n.args) {
      const v = a === null ? null : evalNode(a, env);
      if (v !== null && !isArr(v) && isErr(v)) return v;
      uargs.push(v);
    }
    return udfCall(n.name, uargs);
  }
  const [min, max, fn] = spec;
  if (n.args.length < min || (max >= 0 && n.args.length > max)) return E.value();
  if (LAZY.has(n.name)) {
    try {
      return fn(n.args as unknown as Res[], env);
    } catch (e) {
      if (e instanceof XlError) return e;
      throw e;
    }
  }
  const vals: Res[] = [];
  let subCode = 0;
  for (const a of n.args) {
    let v = a === null ? null : evalNode(a, env);
    if (n.name === 'SUBTOTAL') {
      if (!vals.length && v !== null && !isArr(v) && !isErr(v)) subCode = Math.trunc(Number(v)) || 0;
      else if (a && a.t === 'range' && isArr(v) && env.acc.skip) {
        const hide = subCode >= 100;
        const base = a;
        v = (v as Arr).map((row, i) => row.map((x, j) => (env.acc.skip!(base.sheet, base.r1 + i, base.c1 + j, hide) ? null : x)));
      }
    }
    if (!RAW_ERR.has(n.name) && v !== null && !isArr(v) && isErr(v)) return v;
    vals.push(v);
  }
  try {
    return fn(vals, env);
  } catch (e) {
    if (e instanceof XlError) return e;
    throw e;
  }
}

/** Evaluates a parsed formula to a displayable value (arrays collapse to their first cell). */
/**
 * `First:Last` (a 3-D reference) → the names of the sheets from First to Last in tab order; null for an ordinary reference
 * (a real sheet may not contain ":" in its name, so a name with one is always a span); 'bad' when an end sheet does not exist.
 */
function sheetSpan(sheet: string | null, env: Env): string[] | 'bad' | null {
  if (!sheet || !sheet.includes(':') || env.acc.hasSheet(sheet)) return null;
  const [a, b] = sheet.split(':');
  const names = env.acc.sheetNames?.() ?? [];
  const lower = names.map((x) => x.toLowerCase());
  const i = lower.indexOf(a.trim().toLowerCase());
  const j = lower.indexOf(b.trim().toLowerCase());
  if (i < 0 || j < 0) return 'bad';
  return names.slice(Math.min(i, j), Math.max(i, j) + 1);
}

export function evalFormula(src: string, acc: Access): Val {
  let ast: Node;
  try {
    ast = parseFormula(src);
  } catch {
    return E.syntax();
  }
  const env: Env = { acc, ev: () => null, depth: 0 };
  env.ev = (n) => (n === null ? null : evalNode(n, env));
  try {
    const r = evalNode(ast, env);
    if (r instanceof Lambda) return new XlError('#CALC!');
    const v = scalar(r);
    return v === undefined ? null : v;
  } catch (e) {
    if (e instanceof XlError) return e;
    throw e;
  }
}

/** Like evalFormula, but keeps array results (used for spilling). */
export function evalFormulaArr(src: string, acc: Access): Res {
  let ast: Node;
  try {
    ast = parseFormula(src);
  } catch {
    return E.syntax();
  }
  const env: Env = { acc, ev: () => null, depth: 0 };
  env.ev = (n) => (n === null ? null : evalNode(n, env));
  try {
    const r = evalNode(ast, env);
    return r === undefined ? null : r;
  } catch (e) {
    if (e instanceof XlError) return e;
    throw e;
  }
}

// ------------------------------------------------------------- function library

const lazyEval = (env: Env, a: Res): Res => env.ev(a as unknown as Node | null);
const need = (n: number): number => {
  if (isNaN(n)) throw E.num();
  return n;
};
const rd = (x: number, d: number): number => {
  const k = Math.pow(10, d);
  const v = Math.round(Math.abs(x) * k * (1 + 1e-15)) / k;
  return x < 0 ? -v : v;
};
const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
const variance = (a: number[], sample: boolean) => {
  if (a.length < (sample ? 2 : 1)) throw E.div0();
  const m = mean(a);
  return a.reduce((s, x) => s + (x - m) * (x - m), 0) / (a.length - (sample ? 1 : 0));
};
const sortedNums = (a: number[]) => a.slice().sort((x, y) => x - y);
const quantile = (a: number[], q: number) => {
  const s = sortedNums(a);
  if (!s.length) throw E.num();
  const h = (s.length - 1) * q;
  const i = Math.floor(h);
  return i + 1 < s.length ? s[i] + (h - i) * (s[i + 1] - s[i]) : s[i];
};
const fact = (n: number): number => {
  if (n < 0 || n > 170) throw E.num();
  let r = 1;
  for (let i = 2; i <= Math.floor(n); i++) r *= i;
  return r;
};
const gcd = (a: number, b: number): number => (b === 0 ? Math.abs(a) : gcd(b, a % b));

function pairs(ys: Res, xs: Res): [number, number][] {
  const Y = flat(ys);
  const X = flat(xs);
  if (Y.length !== X.length) throw E.na();
  const out: [number, number][] = [];
  for (let i = 0; i < Y.length; i++) if (typeof Y[i] === 'number' && typeof X[i] === 'number') out.push([X[i] as number, Y[i] as number]);
  return out;
}
function linreg(ys: Res, xs: Res): { slope: number; icpt: number; r: number } {
  const p = pairs(ys, xs);
  if (p.length < 2) throw E.div0();
  const mx = mean(p.map((q) => q[0]));
  const my = mean(p.map((q) => q[1]));
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (const [x, y] of p) {
    sxy += (x - mx) * (y - my);
    sxx += (x - mx) ** 2;
    syy += (y - my) ** 2;
  }
  if (sxx === 0) throw E.div0();
  return { slope: sxy / sxx, icpt: my - (sxy / sxx) * mx, r: syy === 0 ? 0 : sxy / Math.sqrt(sxx * syy) };
}

/** Rows (or cells) of `range` where every (range, criterion) pair matches. */
function matchingIndexes(pairsArgs: Res[]): { rows: number; cols: number; hit: boolean[] } {
  let dims: [number, number] | null = null;
  let hit: boolean[] = [];
  for (let k = 0; k + 1 < pairsArgs.length; k += 2) {
    const rg = matrix(pairsArgs[k]);
    const crit = makeCriterion(scalar(pairsArgs[k + 1]));
    const r = rg.length;
    const c = rg[0]?.length ?? 0;
    if (dims === null) {
      dims = [r, c];
      hit = new Array(r * c).fill(true);
    } else if (dims[0] !== r || dims[1] !== c) throw E.value();
    for (let i = 0; i < r; i++) for (let j = 0; j < c; j++) if (hit[i * c + j] && !crit(rg[i][j])) hit[i * c + j] = false;
  }
  return { rows: dims?.[0] ?? 0, cols: dims?.[1] ?? 0, hit };
}
const pickNums = (range: Res, hit: boolean[]): number[] => {
  const v = flat(range);
  const out: number[] = [];
  v.forEach((x, i) => {
    if (hit[i]) {
      if (isErr(x)) throw x;
      if (typeof x === 'number') out.push(x);
    }
  });
  return out;
};

function lookupIndex(needle: Val, hay: Val[], approx: number): number {
  if (approx === 0) {
    if (typeof needle === 'string' && /[*?~]/.test(needle)) {
      const re = wildcardRe(needle);
      return hay.findIndex((h) => typeof h === 'string' && re.test(h));
    }
    return hay.findIndex((h) => h !== null && typeof h === typeof needle && compareVals(h, needle) === 0);
  }
  let best = -1;
  if (approx > 0) {
    for (let i = 0; i < hay.length; i++) if (hay[i] !== null && typeof hay[i] === typeof needle && compareVals(hay[i], needle) <= 0) best = i;
  } else {
    for (let i = 0; i < hay.length; i++) if (hay[i] !== null && typeof hay[i] === typeof needle && compareVals(hay[i], needle) >= 0) best = i;
  }
  return best;
}

function textFormat(v: Val, fmt: string): string {
  if (isErr(v)) throw v;
  if (typeof v === 'string' || typeof v === 'boolean' || v === null) return toStr(v);
  const f = fmt;
  if (/[ymdhs]/i.test(f.replace(/"[^"]*"/g, '')) && !/^[#0.,%\s]+$/.test(f)) {
    const p = serialToParts(v);
    const j = /^\[\$-?jalali\]/i.test(f) ? serialToJalali(v) : null;
    const base = f.replace(/^\[\$-?jalali\]/i, '');
    const Y = j ? j.y : p.y;
    const M = j ? j.m : p.m;
    const D = j ? j.d : p.d;
    const hasH = /h/i.test(base);
    return base.replace(/yyyy|yy|mmmm|mmm|mm|m|dd|d|hh|h|ss|s|AM\/PM/gi, (tok, off: number) => {
      const t = tok.toLowerCase();
      if (t === 'yyyy') return String(Y);
      if (t === 'yy') return String(Y).slice(-2);
      if (t === 'dd') return String(D).padStart(2, '0');
      if (t === 'd') return String(D);
      if (t === 'hh') return String(p.hh).padStart(2, '0');
      if (t === 'h') return String(p.hh);
      if (t === 'ss') return String(p.ss).padStart(2, '0');
      if (t === 's') return String(p.ss);
      if (t === 'am/pm') return p.hh < 12 ? 'AM' : 'PM';
      if (t === 'mmmm' || t === 'mmm') {
        const names = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
        return t === 'mmmm' ? names[M - 1] : names[M - 1].slice(0, 3);
      }
      const prevH = hasH && /h+[:\s]*$/i.test(base.slice(0, off));
      const mm = prevH ? p.mm : M;
      return t === 'mm' ? String(mm).padStart(2, '0') : String(mm);
    });
  }
  const pct = f.includes('%');
  const dec = (/\.(0+|#+)/.exec(f)?.[1].length) ?? 0;
  const minInt = (/^[^.]*?(0+)/.exec(f.replace(/[#,]/g, ''))?.[1].length) ?? 0;
  const sep = f.includes(',');
  let s = fixedNumber(pct ? v * 100 : v, dec, sep);
  if (minInt > 1) {
    const neg = s.startsWith('-');
    const [i, d] = s.replace('-', '').split('.');
    s = (neg ? '-' : '') + i.padStart(minInt, '0') + (d ? '.' + d : '');
  }
  const lit = f.replace(/[#0.,%]/g, '').replace(/"/g, '');
  const pre = /^([^#0.,%]*)/.exec(f)?.[1].replace(/"/g, '') ?? '';
  return pre + s + (pct ? '%' : '') + lit.slice(pre.length);
}

function dateArg(v: Val): number {
  if (typeof v === 'string') {
    const t = toLatinDigits(v.trim());
    const m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(t);
    if (m) {
      const y = +m[1];
      if (y >= 1300 && y <= 1500) return jalaliToSerial(y, +m[2], +m[3]);
      return serialFromUtc(y, +m[2], +m[3]);
    }
  }
  return toNum(v);
}

function pmt(rate: number, nper: number, pv: number, fv: number, type: number): number {
  if (rate === 0) return -(pv + fv) / nper;
  const f = Math.pow(1 + rate, nper);
  return -(rate * (pv * f + fv)) / ((1 + rate * type) * (f - 1));
}

function addMonths(serial: number, k: number): number {
  const p = serialToParts(serial);
  const t = p.m - 1 + k;
  const y = p.y + Math.floor(t / 12);
  const m = ((t % 12) + 12) % 12;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return serialFromUtc(y, m + 1, Math.min(p.d, last));
}

const n1 = (a: Res[], i: number) => toNum(scalar(a[i]));
const s1 = (a: Res[], i: number) => toStr(scalar(a[i]));

export const FUNCS: Record<string, [number, number, Fn]> = {
  // ---- math
  SUM: [1, -1, (a) => numbers(a).reduce((s, x) => s + x, 0)],
  SUBTOTAL: [2, -1, (a) => {
    const code = Math.trunc(n1(a, 0)) % 100;
    const rest = a.slice(1);
    const f = ['', 'AVERAGE', 'COUNT', 'COUNTA', 'MAX', 'MIN', 'PRODUCT', 'STDEV', 'STDEVP', 'SUM', 'VAR', 'VARP'][code];
    if (!f) throw E.value();
    return (FUNCS as Record<string, [number, number, (a: Res[], ...x: never[]) => Res]>)[f][2](rest);
  }],
  PRODUCT: [1, -1, (a) => numbers(a).reduce((s, x) => s * x, 1)],
  AVERAGE: [1, -1, (a) => { const n = numbers(a); if (!n.length) throw E.div0(); return mean(n); }],
  MIN: [1, -1, (a) => { const n = numbers(a); return n.length ? Math.min(...n) : 0; }],
  MAX: [1, -1, (a) => { const n = numbers(a); return n.length ? Math.max(...n) : 0; }],
  COUNT: [1, -1, (a) => { let c = 0; for (const x of a) for (const v of flat(x)) if (typeof v === 'number') c++; return c; }],
  COUNTA: [1, -1, (a) => { let c = 0; for (const x of a) for (const v of flat(x)) if (v !== null && v !== '') c++; return c; }],
  COUNTBLANK: [1, 1, (a) => flat(a[0]).filter((v) => v === null || v === '').length],
  ABS: [1, 1, (a) => Math.abs(n1(a, 0))],
  SIGN: [1, 1, (a) => Math.sign(n1(a, 0))],
  ROUND: [2, 2, (a) => rd(n1(a, 0), Math.trunc(n1(a, 1)))],
  ROUNDUP: [2, 2, (a) => { const d = Math.trunc(n1(a, 1)); const k = 10 ** d; const x = n1(a, 0); return (x < 0 ? -1 : 1) * Math.ceil(Math.abs(x) * k - 1e-9) / k; }],
  ROUNDDOWN: [2, 2, (a) => { const d = Math.trunc(n1(a, 1)); const k = 10 ** d; const x = n1(a, 0); return (x < 0 ? -1 : 1) * Math.floor(Math.abs(x) * k + 1e-9) / k; }],
  TRUNC: [1, 2, (a) => { const d = a.length > 1 ? Math.trunc(n1(a, 1)) : 0; const k = 10 ** d; return Math.trunc(n1(a, 0) * k) / k; }],
  INT: [1, 1, (a) => Math.floor(n1(a, 0))],
  CEILING: [1, 2, (a) => { const s = a.length > 1 ? n1(a, 1) : 1; if (s === 0) return 0; return Math.ceil(n1(a, 0) / s) * s; }],
  FLOOR: [1, 2, (a) => { const s = a.length > 1 ? n1(a, 1) : 1; if (s === 0) throw E.div0(); return Math.floor(n1(a, 0) / s) * s; }],
  MROUND: [2, 2, (a) => { const m = n1(a, 1); if (m === 0) return 0; return Math.round(n1(a, 0) / m) * m; }],
  MOD: [2, 2, (a) => { const d = n1(a, 1); if (d === 0) throw E.div0(); const x = n1(a, 0); return x - d * Math.floor(x / d); }],
  QUOTIENT: [2, 2, (a) => { const d = n1(a, 1); if (d === 0) throw E.div0(); return Math.trunc(n1(a, 0) / d); }],
  POWER: [2, 2, (a) => need(Math.pow(n1(a, 0), n1(a, 1)))],
  SQRT: [1, 1, (a) => { const x = n1(a, 0); if (x < 0) throw E.num(); return Math.sqrt(x); }],
  EXP: [1, 1, (a) => Math.exp(n1(a, 0))],
  LN: [1, 1, (a) => { const x = n1(a, 0); if (x <= 0) throw E.num(); return Math.log(x); }],
  LOG: [1, 2, (a) => { const x = n1(a, 0); const b = a.length > 1 ? n1(a, 1) : 10; if (x <= 0 || b <= 0 || b === 1) throw E.num(); return Math.log(x) / Math.log(b); }],
  LOG10: [1, 1, (a) => { const x = n1(a, 0); if (x <= 0) throw E.num(); return Math.log10(x); }],
  PI: [0, 0, () => Math.PI],
  RAND: [0, 0, () => Math.random()],
  RANDBETWEEN: [2, 2, (a) => { const lo = Math.ceil(n1(a, 0)); const hi = Math.floor(n1(a, 1)); if (hi < lo) throw E.num(); return lo + Math.floor(Math.random() * (hi - lo + 1)); }],
  FACT: [1, 1, (a) => fact(n1(a, 0))],
  GCD: [1, -1, (a) => numbers(a, { direct: true }).reduce((g, x) => gcd(g, Math.trunc(x)), 0)],
  LCM: [1, -1, (a) => numbers(a, { direct: true }).reduce((l, x) => { const y = Math.trunc(x); return l === 0 || y === 0 ? 0 : Math.abs(l * y) / gcd(l, y); }, 1)],
  EVEN: [1, 1, (a) => { const x = n1(a, 0); const r = Math.ceil(Math.abs(x) / 2) * 2; return x < 0 ? -r : r; }],
  ODD: [1, 1, (a) => { const x = n1(a, 0); let r = Math.ceil(Math.abs(x)); if (r % 2 === 0) r += 1; return x < 0 ? -r : r; }],
  SIN: [1, 1, (a) => Math.sin(n1(a, 0))],
  COS: [1, 1, (a) => Math.cos(n1(a, 0))],
  TAN: [1, 1, (a) => Math.tan(n1(a, 0))],
  ASIN: [1, 1, (a) => need(Math.asin(n1(a, 0)))],
  ACOS: [1, 1, (a) => need(Math.acos(n1(a, 0)))],
  ATAN: [1, 1, (a) => Math.atan(n1(a, 0))],
  ATAN2: [2, 2, (a) => Math.atan2(n1(a, 1), n1(a, 0))],
  DEGREES: [1, 1, (a) => (n1(a, 0) * 180) / Math.PI],
  RADIANS: [1, 1, (a) => (n1(a, 0) * Math.PI) / 180],
  SUMSQ: [1, -1, (a) => numbers(a).reduce((s, x) => s + x * x, 0)],
  SUMPRODUCT: [1, -1, (a) => {
    const arrs = a.map((x) => flat(x));
    const len = arrs[0].length;
    if (arrs.some((x) => x.length !== len)) throw E.value();
    let s = 0;
    for (let i = 0; i < len; i++) {
      let p = 1;
      for (const x of arrs) {
        const v = x[i];
        if (isErr(v)) throw v;
        p *= typeof v === 'number' ? v : 0;
      }
      s += p;
    }
    return s;
  }],
  // ---- statistics
  MEDIAN: [1, -1, (a) => { const n = numbers(a); if (!n.length) throw E.num(); return quantile(n, 0.5); }],
  MODE: [1, -1, (a) => { const n = numbers(a); const c = new Map<number, number>(); for (const x of n) c.set(x, (c.get(x) ?? 0) + 1); let best: number | null = null; let bc = 1; for (const [k, v] of c) if (v > bc) { best = k; bc = v; } if (best === null) throw E.na(); return best; }],
  STDEV: [1, -1, (a) => Math.sqrt(variance(numbers(a), true))],
  'STDEV.S': [1, -1, (a) => Math.sqrt(variance(numbers(a), true))],
  STDEVP: [1, -1, (a) => Math.sqrt(variance(numbers(a), false))],
  'STDEV.P': [1, -1, (a) => Math.sqrt(variance(numbers(a), false))],
  VAR: [1, -1, (a) => variance(numbers(a), true)],
  'VAR.S': [1, -1, (a) => variance(numbers(a), true)],
  VARP: [1, -1, (a) => variance(numbers(a), false)],
  'VAR.P': [1, -1, (a) => variance(numbers(a), false)],
  LARGE: [2, 2, (a) => { const n = sortedNums(numbers([a[0]])); const k = Math.trunc(n1(a, 1)); if (k < 1 || k > n.length) throw E.num(); return n[n.length - k]; }],
  SMALL: [2, 2, (a) => { const n = sortedNums(numbers([a[0]])); const k = Math.trunc(n1(a, 1)); if (k < 1 || k > n.length) throw E.num(); return n[k - 1]; }],
  RANK: [2, 3, (a) => { const x = n1(a, 0); const n = numbers([a[1]]); if (!n.includes(x)) throw E.na(); const asc = a.length > 2 && toNum(scalar(a[2])) !== 0; return 1 + n.filter((v) => (asc ? v < x : v > x)).length; }],
  PERCENTILE: [2, 2, (a) => { const k = n1(a, 1); if (k < 0 || k > 1) throw E.num(); return quantile(numbers([a[0]]), k); }],
  QUARTILE: [2, 2, (a) => { const q = Math.trunc(n1(a, 1)); if (q < 0 || q > 4) throw E.num(); return quantile(numbers([a[0]]), q / 4); }],
  CORREL: [2, 2, (a) => linreg(a[0], a[1]).r],
  SLOPE: [2, 2, (a) => linreg(a[0], a[1]).slope],
  INTERCEPT: [2, 2, (a) => linreg(a[0], a[1]).icpt],
  FORECAST: [3, 3, (a) => { const l = linreg(a[1], a[2]); return l.icpt + l.slope * n1(a, 0); }],
  RSQ: [2, 2, (a) => linreg(a[0], a[1]).r ** 2],
  COUNTIF: [2, 2, (a) => { const c = makeCriterion(scalar(a[1])); return flat(a[0]).filter((v) => c(v)).length; }],
  COUNTIFS: [2, -1, (a) => matchingIndexes(a).hit.filter(Boolean).length],
  SUMIF: [2, 3, (a) => { const rg = matrix(a[0]); const c = makeCriterion(scalar(a[1])); const sum = a.length > 2 ? flat(a[2]) : flat(a[0]); const f = flat(rg); let s = 0; f.forEach((v, i) => { if (c(v)) { const x = sum[i]; if (isErr(x)) throw x; if (typeof x === 'number') s += x; } }); return s; }],
  SUMIFS: [3, -1, (a) => pickNums(a[0], matchingIndexes(a.slice(1)).hit).reduce((s, x) => s + x, 0)],
  AVERAGEIF: [2, 3, (a) => { const f = flat(a[0]); const c = makeCriterion(scalar(a[1])); const avg = a.length > 2 ? flat(a[2]) : f; const n: number[] = []; f.forEach((v, i) => { if (c(v) && typeof avg[i] === 'number') n.push(avg[i] as number); }); if (!n.length) throw E.div0(); return mean(n); }],
  AVERAGEIFS: [3, -1, (a) => { const n = pickNums(a[0], matchingIndexes(a.slice(1)).hit); if (!n.length) throw E.div0(); return mean(n); }],
  MAXIFS: [3, -1, (a) => { const n = pickNums(a[0], matchingIndexes(a.slice(1)).hit); return n.length ? Math.max(...n) : 0; }],
  MINIFS: [3, -1, (a) => { const n = pickNums(a[0], matchingIndexes(a.slice(1)).hit); return n.length ? Math.min(...n) : 0; }],
  // ---- logic
  IF: [2, 3, (a, env) => {
    const c = lazyEval(env, a[0]);
    if (isArr(c)) {
      const t = lazyEval(env, a[1]);
      const f = a.length > 2 ? lazyEval(env, a[2]) : false;
      return c.map((row, i) => row.map((v, j) => { const pick = toBool(v) ? t : f; return isArr(pick) ? (pick[i]?.[j] ?? pick[0][0]) : pick; }));
    }
    if (isErr(c)) return c;
    if (toBool(c)) return lazyEval(env, a[1]) ?? 0;
    return a.length > 2 ? (lazyEval(env, a[2]) ?? 0) : false;
  }],
  IFS: [2, -1, (a, env) => {
    for (let i = 0; i + 1 < a.length; i += 2) {
      const c = scalar(lazyEval(env, a[i]));
      if (isErr(c)) return c;
      if (toBool(c)) return lazyEval(env, a[i + 1]);
    }
    throw E.na();
  }],
  IFERROR: [2, 2, (a, env) => {
    try {
      const v = lazyEval(env, a[0]);
      if (!isArr(v) && isErr(v)) return lazyEval(env, a[1]);
      return v;
    } catch (e) {
      if (e instanceof XlError) return lazyEval(env, a[1]);
      throw e;
    }
  }],
  IFNA: [2, 2, (a, env) => { const v = lazyEval(env, a[0]); return !isArr(v) && isErr(v) && v.code === '#N/A' ? lazyEval(env, a[1]) : v; }],
  CHOOSE: [2, -1, (a, env) => { const i = Math.trunc(toNum(scalar(lazyEval(env, a[0])))); if (i < 1 || i >= a.length) throw E.value(); return lazyEval(env, a[i]); }],
  SWITCH: [3, -1, (a, env) => {
    const v = scalar(lazyEval(env, a[0]));
    let i = 1;
    for (; i + 1 < a.length; i += 2) if (compareVals(v, scalar(lazyEval(env, a[i]))) === 0) return lazyEval(env, a[i + 1]);
    if (i < a.length) return lazyEval(env, a[i]);
    throw E.na();
  }],
  AND: [1, -1, (a) => { let r = true; let any = false; for (const x of a) for (const v of flat(x)) { if (isErr(v)) throw v; if (v === null || typeof v === 'string' && isArr(x)) continue; any = true; if (!toBool(v)) r = false; } if (!any) throw E.value(); return r; }],
  OR: [1, -1, (a) => { let r = false; let any = false; for (const x of a) for (const v of flat(x)) { if (isErr(v)) throw v; if (v === null || typeof v === 'string' && isArr(x)) continue; any = true; if (toBool(v)) r = true; } if (!any) throw E.value(); return r; }],
  XOR: [1, -1, (a) => { let c = 0; for (const x of a) for (const v of flat(x)) if (v !== null && toBool(v)) c++; return c % 2 === 1; }],
  NOT: [1, 1, (a) => !toBool(scalar(a[0]))],
  TRUE: [0, 0, () => true],
  FALSE: [0, 0, () => false],
  ISBLANK: [1, 1, (a) => scalar(a[0]) === null],
  ISNUMBER: [1, 1, (a) => typeof scalar(a[0]) === 'number'],
  ISTEXT: [1, 1, (a) => typeof scalar(a[0]) === 'string'],
  ISLOGICAL: [1, 1, (a) => typeof scalar(a[0]) === 'boolean'],
  ISERROR: [1, 1, (a) => isErr(scalar(a[0]))],
  ISERR: [1, 1, (a) => { const v = scalar(a[0]); return isErr(v) && v.code !== '#N/A'; }],
  ISNA: [1, 1, (a) => { const v = scalar(a[0]); return isErr(v) && v.code === '#N/A'; }],
  ISEVEN: [1, 1, (a) => Math.trunc(n1(a, 0)) % 2 === 0],
  ISODD: [1, 1, (a) => Math.abs(Math.trunc(n1(a, 0))) % 2 === 1],
  NA: [0, 0, () => { throw E.na(); }],
  // ---- text
  LEN: [1, 1, (a) => s1(a, 0).length],
  LEFT: [1, 2, (a) => s1(a, 0).slice(0, a.length > 1 ? Math.max(0, Math.trunc(n1(a, 1))) : 1)],
  RIGHT: [1, 2, (a) => { const s = s1(a, 0); const k = a.length > 1 ? Math.max(0, Math.trunc(n1(a, 1))) : 1; return k === 0 ? '' : s.slice(-k); }],
  MID: [3, 3, (a) => { const st = Math.trunc(n1(a, 1)); const k = Math.trunc(n1(a, 2)); if (st < 1 || k < 0) throw E.value(); return s1(a, 0).substr(st - 1, k); }],
  UPPER: [1, 1, (a) => s1(a, 0).toUpperCase()],
  HYPERLINK: [1, 2, (a) => (a.length > 1 ? s1(a, 1) : s1(a, 0))],
  LOWER: [1, 1, (a) => s1(a, 0).toLowerCase()],
  PROPER: [1, 1, (a) => s1(a, 0).toLowerCase().replace(/(^|[^\p{L}])(\p{L})/gu, (_m, p, c: string) => p + c.toUpperCase())],
  TRIM: [1, 1, (a) => s1(a, 0).trim().replace(/\s+/g, ' ')],
  CLEAN: [1, 1, (a) => s1(a, 0).replace(/[\u0000-\u001f]/g, '')],
  CONCAT: [1, -1, (a) => a.map((x) => flat(x).map(toStr).join('')).join('')],
  CONCATENATE: [1, -1, (a) => a.map((x) => toStr(scalar(x))).join('')],
  TEXTJOIN: [3, -1, (a) => { const d = s1(a, 0); const skip = toBool(scalar(a[1])); const parts: string[] = []; for (const x of a.slice(2)) for (const v of flat(x)) { const s = toStr(v); if (skip && s === '') continue; parts.push(s); } return parts.join(d); }],
  SUBSTITUTE: [3, 4, (a) => { const s = s1(a, 0); const from = s1(a, 1); const to = s1(a, 2); if (from === '') return s; if (a.length > 3) { const k = Math.trunc(n1(a, 3)); let idx = -1; let pos = 0; for (let i = 0; i < k; i++) { idx = s.indexOf(from, pos); if (idx < 0) return s; pos = idx + from.length; } return s.slice(0, idx) + to + s.slice(idx + from.length); } return s.split(from).join(to); }],
  REPLACE: [4, 4, (a) => { const s = s1(a, 0); const st = Math.trunc(n1(a, 1)) - 1; const k = Math.trunc(n1(a, 2)); return s.slice(0, Math.max(0, st)) + s1(a, 3) + s.slice(Math.max(0, st) + k); }],
  FIND: [2, 3, (a) => { const i = s1(a, 1).indexOf(s1(a, 0), a.length > 2 ? Math.trunc(n1(a, 2)) - 1 : 0); if (i < 0) throw E.value(); return i + 1; }],
  SEARCH: [2, 3, (a) => { const hay = s1(a, 1).toLowerCase(); const nd = s1(a, 0).toLowerCase(); const from = a.length > 2 ? Math.trunc(n1(a, 2)) - 1 : 0; if (/[*?]/.test(nd)) { const m = new RegExp(wildcardRe(nd).source.slice(1, -1), 'i').exec(hay.slice(from)); if (!m) throw E.value(); return m.index + from + 1; } const i = hay.indexOf(nd, from); if (i < 0) throw E.value(); return i + 1; }],
  REPT: [2, 2, (a) => { const k = Math.trunc(n1(a, 1)); if (k < 0 || k > 10000) throw E.value(); return s1(a, 0).repeat(k); }],
  EXACT: [2, 2, (a) => s1(a, 0) === s1(a, 1)],
  CHAR: [1, 1, (a) => String.fromCharCode(Math.trunc(n1(a, 0)))],
  CODE: [1, 1, (a) => { const s = s1(a, 0); if (!s) throw E.value(); return s.charCodeAt(0); }],
  T: [1, 1, (a) => { const v = scalar(a[0]); return typeof v === 'string' ? v : ''; }],
  N: [1, 1, (a) => { const v = scalar(a[0]); return typeof v === 'number' ? v : typeof v === 'boolean' ? (v ? 1 : 0) : 0; }],
  VALUE: [1, 1, (a) => { const v = scalar(a[0]); if (typeof v === 'number') return v; const s = toLatinDigits(toStr(v)).trim(); const d = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(s); if (d) return dateArg(s); return toNum(s); }],
  TEXT: [2, 2, (a) => textFormat(scalar(a[0]), s1(a, 1))],
  FIXED: [1, 3, (a) => fixedNumber(n1(a, 0), a.length > 1 ? Math.trunc(n1(a, 1)) : 2, !(a.length > 2 && toBool(scalar(a[2]))))],
  // ---- dates
  TODAY: [0, 0, () => todaySerial()],
  NOW: [0, 0, () => nowSerial()],
  DATE: [3, 3, (a) => { const y = Math.trunc(n1(a, 0)); const m = Math.trunc(n1(a, 1)); const d = Math.trunc(n1(a, 2)); return Math.round((Date.UTC(y < 1900 ? y + 1900 : y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000); }],
  TIME: [3, 3, (a) => (n1(a, 0) * 3600 + n1(a, 1) * 60 + n1(a, 2)) / 86400],
  YEAR: [1, 1, (a) => serialToParts(dateArg(scalar(a[0]))).y],
  MONTH: [1, 1, (a) => serialToParts(dateArg(scalar(a[0]))).m],
  DAY: [1, 1, (a) => serialToParts(dateArg(scalar(a[0]))).d],
  HOUR: [1, 1, (a) => serialToParts(n1(a, 0)).hh],
  MINUTE: [1, 1, (a) => serialToParts(n1(a, 0)).mm],
  SECOND: [1, 1, (a) => serialToParts(n1(a, 0)).ss],
  WEEKDAY: [1, 2, (a) => { const w = new Date(Date.UTC(1899, 11, 30) + Math.floor(dateArg(scalar(a[0]))) * 86400000).getUTCDay(); const t = a.length > 1 ? Math.trunc(n1(a, 1)) : 1; return t === 2 ? ((w + 6) % 7) + 1 : t === 3 ? (w + 6) % 7 : w + 1; }],
  DATEVALUE: [1, 1, (a) => dateArg(scalar(a[0]))],
  DAYS: [2, 2, (a) => Math.floor(dateArg(scalar(a[0]))) - Math.floor(dateArg(scalar(a[1])))],
  EDATE: [2, 2, (a) => addMonths(Math.floor(dateArg(scalar(a[0]))), Math.trunc(n1(a, 1)))],
  EOMONTH: [2, 2, (a) => { const s = addMonths(Math.floor(dateArg(scalar(a[0]))), Math.trunc(n1(a, 1))); const p = serialToParts(s); return serialFromUtc(p.y, p.m + 1, 0); }],
  DATEDIF: [3, 3, (a) => {
    const s = Math.floor(dateArg(scalar(a[0])));
    const e = Math.floor(dateArg(scalar(a[1])));
    if (e < s) throw E.num();
    const u = s1(a, 2).toUpperCase();
    const ps = serialToParts(s);
    const pe = serialToParts(e);
    let months = (pe.y - ps.y) * 12 + pe.m - ps.m - (pe.d < ps.d ? 1 : 0);
    if (u === 'D') return e - s;
    if (u === 'M') return months;
    if (u === 'Y') return Math.floor(months / 12);
    if (u === 'YM') return months % 12;
    if (u === 'MD') { const m0 = addMonths(s, months); return e - m0; }
    if (u === 'YD') { months = months % 12; return e - addMonths(s, Math.floor(((pe.y - ps.y) * 12 + pe.m - ps.m - (pe.d < ps.d ? 1 : 0)) / 12) * 12); }
    throw E.num();
  }],
  // Jalali helpers
  JYEAR: [1, 1, (a) => serialToJalali(dateArg(scalar(a[0]))).y],
  JMONTH: [1, 1, (a) => serialToJalali(dateArg(scalar(a[0]))).m],
  JDAY: [1, 1, (a) => serialToJalali(dateArg(scalar(a[0]))).d],
  JDATE: [3, 3, (a) => { const y = Math.trunc(n1(a, 0)); let m = Math.trunc(n1(a, 1)); let d = Math.trunc(n1(a, 2)); let yy = y; yy += Math.floor((m - 1) / 12); m = (((m - 1) % 12) + 12) % 12 + 1; const len = jalaliMonthLength(yy, m); if (d > len) { return jalaliToSerial(yy, m, 1) + d - 1; } if (d < 1) return jalaliToSerial(yy, m, 1) + d - 1; return jalaliToSerial(yy, m, d); }],
  JTEXT: [1, 1, (a) => formatDate(n1(a, 0), true)],
  // ---- lookup
  VLOOKUP: [3, 4, (a) => {
    const tbl = matrix(a[1]);
    const col = Math.trunc(n1(a, 2));
    if (col < 1 || col > (tbl[0]?.length ?? 0)) throw E.ref();
    const approx = a.length > 3 ? (toBool(scalar(a[3])) ? 1 : 0) : 1;
    const i = lookupIndex(scalar(a[0]), tbl.map((r) => r[0]), approx);
    if (i < 0) throw E.na();
    return tbl[i][col - 1];
  }],
  HLOOKUP: [3, 4, (a) => {
    const tbl = matrix(a[1]);
    const row = Math.trunc(n1(a, 2));
    if (row < 1 || row > tbl.length) throw E.ref();
    const approx = a.length > 3 ? (toBool(scalar(a[3])) ? 1 : 0) : 1;
    const i = lookupIndex(scalar(a[0]), tbl[0], approx);
    if (i < 0) throw E.na();
    return tbl[row - 1][i];
  }],
  XLOOKUP: [3, 6, (a) => {
    const look = flat(a[1]);
    const ret = matrix(a[2]);
    const mode = a.length > 4 && a[4] !== null ? Math.trunc(n1(a, 4)) : 0;
    const i = lookupIndex(scalar(a[0]), look, mode);
    if (i < 0) {
      if (a.length > 3 && a[3] !== null) return scalar(a[3]);
      throw E.na();
    }
    const horizontal = ret.length === 1 && ret[0].length > 1;
    return horizontal ? ret[0][i] : ret[i]?.[0] ?? null;
  }],
  MATCH: [2, 3, (a) => { const t = a.length > 2 ? Math.trunc(n1(a, 2)) : 1; const i = lookupIndex(scalar(a[0]), flat(a[1]), t); if (i < 0) throw E.na(); return i + 1; }],
  INDEX: [2, 3, (a) => {
    const m = matrix(a[0]);
    let r = Math.trunc(n1(a, 1));
    let c = a.length > 2 && a[2] !== null ? Math.trunc(n1(a, 2)) : 0;
    if (m.length === 1 && a.length === 2) { c = r; r = 1; }
    if (r === 0 && c > 0 && c <= m[0].length) return m.map((row) => [row[c - 1]]);
    if (c === 0 && r > 0 && r <= m.length) return [m[r - 1]];
    if (r < 1 || r > m.length || c < 1 || c > (m[0]?.length ?? 0)) throw E.ref();
    return m[r - 1][c - 1];
  }],
  LOOKUP: [2, 3, (a) => { const hay = flat(a[1]); const i = lookupIndex(scalar(a[0]), hay, 1); if (i < 0) throw E.na(); const res = a.length > 2 ? flat(a[2]) : hay; return res[i] ?? null; }],
  ROWS: [1, 1, (a) => matrix(a[0]).length],
  COLUMNS: [1, 1, (a) => matrix(a[0])[0]?.length ?? 0],
  ISREF: [1, 1, (a) => { const n = a[0] as unknown as Node | null; return !!n && (n.t === 'ref' || n.t === 'range'); }],
  AREAS: [1, 1, (a) => { const n = a[0] as unknown as Node | null; if (!n || (n.t !== 'ref' && n.t !== 'range')) throw E.value(); return 1; }],
  CELL: [1, 2, (a, env) => {
    const kind = toStr(scalar(env.ev(a[0] as unknown as Node | null))).toLowerCase();
    const n = a[1] as unknown as Node | null;
    const at = n ? (n.t === 'ref' ? { r: n.r, c: n.c } : n.t === 'range' ? { r: n.r1, c: n.c1 } : (() => { throw E.value(); })()) : { r: env.acc.self.r, c: env.acc.self.c };
    const val = n ? scalar(env.ev(n)) : null;
    switch (kind) {
      case 'address': return `$${colName(at.c)}$${at.r + 1}`;
      case 'row': return at.r + 1;
      case 'col': return at.c + 1;
      case 'contents': return val;
      case 'type': return val === null ? 'b' : typeof val === 'string' ? 'l' : 'v';
      default: throw E.value();
    }
  }],
  ROW: [0, 1, (a, env) => { const n = a[0] as unknown as Node | null; return n ? (n.t === 'ref' ? n.r + 1 : n.t === 'range' ? n.r1 + 1 : (() => { throw E.value(); })()) : env.acc.self.r + 1; }],
  COLUMN: [0, 1, (a, env) => { const n = a[0] as unknown as Node | null; return n ? (n.t === 'ref' ? n.c + 1 : n.t === 'range' ? n.c1 + 1 : (() => { throw E.value(); })()) : env.acc.self.c + 1; }],
  SEQUENCE: [1, 4, (a) => {
    const rows = Math.trunc(toNum(scalar(a[0]))); const cols = a[1] == null ? 1 : Math.trunc(toNum(scalar(a[1])));
    const start = a[2] == null ? 1 : toNum(scalar(a[2])); const step = a[3] == null ? 1 : toNum(scalar(a[3]));
    if (rows < 1 || cols < 1 || rows * cols > 100000) throw E.value();
    return Array.from({ length: rows }, (_, i) => Array.from({ length: cols }, (_, j) => start + (i * cols + j) * step));
  }],
  UNIQUE: [1, 1, (a) => {
    const m = matrix(a[0]); const seen = new Set<string>(); const out: Arr = [];
    for (const row of m) { const k = JSON.stringify(row.map((v) => (isErr(v) ? v.code : typeof v === 'string' ? v.toLowerCase() : v))); if (!seen.has(k)) { seen.add(k); out.push(row); } }
    return out;
  }],
  FILTER: [2, 3, (a) => {
    const m = matrix(a[0]); const inc = matrix(a[1]);
    const byRow = inc[0].length === 1 && inc.length === m.length;
    const keep = byRow ? inc.map((r) => toBool(r[0])) : inc[0].map((v) => toBool(v));
    if (!byRow && inc.length !== 1) throw E.value();
    if (!byRow && keep.length !== m[0].length) throw E.value();
    const out = byRow ? m.filter((_, i) => keep[i]) : m.map((row) => row.filter((_, j) => keep[j]));
    if (!out.length || !out[0].length) { if (a[2] !== undefined && a[2] !== null) return a[2]; throw new XlError('#CALC!'); }
    return out;
  }],
  SORT: [1, 4, (a) => {
    const m = matrix(a[0]);
    const idx = a[1] == null ? 1 : Math.trunc(toNum(scalar(a[1])));
    const dir = a[2] == null ? 1 : toNum(scalar(a[2])) < 0 ? -1 : 1;
    const byCol = a[3] != null && toBool(scalar(a[3]));
    if (byCol) {
      const cols = m[0].map((_, j) => m.map((row) => row[j]));
      if (idx < 1 || idx > m.length) throw E.value();
      cols.sort((x, y) => dir * compareVals(x[idx - 1], y[idx - 1]));
      return m.map((_, i) => cols.map((c) => c[i]));
    }
    if (idx < 1 || idx > m[0].length) throw E.value();
    return m.slice().sort((x, y) => dir * compareVals(x[idx - 1], y[idx - 1]));
  }],
  SORTBY: [2, 3, (a) => {
    const m = matrix(a[0]); const k = matrix(a[1]).map((r) => r[0]); const dir = a[2] == null ? 1 : toNum(scalar(a[2])) < 0 ? -1 : 1;
    if (k.length !== m.length) throw E.value();
    return m.map((row, i) => ({ row, k: k[i] })).sort((x, y) => dir * compareVals(x.k, y.k)).map((x) => x.row);
  }],
  SPARKLINE: [1, 3, (a, env) => {
    const vals = flat(a[0]).filter((v): v is number => typeof v === 'number');
    const type = a[1] == null ? 'line' : String(scalar(a[1])).toLowerCase();
    env.acc.spark?.({ type, vals, color: a[2] == null ? undefined : String(scalar(a[2])) });
    if (!vals.length) return '';
    const lo = Math.min(...vals); const hi = Math.max(...vals);
    return vals.map((v) => '▁▂▃▄▅▆▇█'[hi === lo ? 3 : Math.round(((v - lo) / (hi - lo)) * 7)]).join('');
  }],
  TRANSPOSE: [1, 1, (a) => { const m = matrix(a[0]); return m[0].map((_, j) => m.map((row) => row[j])); }],
  MCDM: [2, 4, (a) => mcdmRun(a, false)],
  MCDM_RANK: [2, 4, (a) => mcdmRun(a, true)],
  ENTROPY_W: [1, 1, (a) => mcdmColumn(entropyWeights(mcdmMatrix(a[0])))],
  EMV: [2, 2, (a) => { try { return emvOf(numbers([a[0]]), numbers([a[1]])); } catch { throw E.value(); } }],
  CERTAINTY_EQ: [3, 4, (a) => { try { return certaintyEquivalent(numbers([a[0]]), numbers([a[1]]), Number(scalar(a[2])), /min|cost|-/i.test(String(scalar(a[3] ?? 'max'))) ? 'min' : 'max'); } catch { throw E.value(); } }],
  EVPI: [2, 3, (a) => { try { return matrixEvpi(mcdmMatrix(a[0]), numbers([a[1]]), /min|cost|-/i.test(String(scalar(a[2] ?? 'max'))) ? 'min' : 'max'); } catch { throw E.value(); } }],
  TREE_EMV: [1, 1, (a) => treeCall(a, 'emv')],
  TREE_BEST: [1, 1, (a) => treeCall(a, 'best')],
  TREE_EVPI: [1, 1, (a) => treeCall(a, 'evpi')],
  TREE_STAT: [2, 2, (a) => treeCall(a, 'stat')],
  TREE_NODE: [2, 2, (a) => treeCall(a, 'node')],
  MEREC_W: [1, 2, (a) => { const X = mcdmMatrix(a[0]); if (X.length < 2) throw E.value(); return mcdmColumn(merecWeights(X, mcdmTypes(a[1], X[0].length))); }],
  ROC_W: [1, 2, (a) => {
    const rk = flat(a[0]).map((v) => { if (isErr(v)) throw v; const n = typeof v === 'number' ? v : typeof v === 'string' ? textNum(v) : null; if (n === null || !Number.isFinite(n)) throw E.value(); return n; });
    const kind = a[1] === undefined ? 'roc' : String(scalar(a[1])).toLowerCase();
    if (kind !== 'roc' && kind !== 'rs' && kind !== 'rr') throw E.value();
    return mcdmColumn(rankWeights(rk, kind));
  }],
  SWARA_W: [1, 1, (a) => {
    // s values of the criteria written from the most to the least important (the first is ignored)
    const sv = flat(a[0]).map((v) => { if (isErr(v)) throw v; const n = typeof v === 'number' ? v : v === null ? 0 : typeof v === 'string' ? textNum(v) : null; if (n === null || !Number.isFinite(n) || n < 0 || n > 1) throw E.value(); return n; });
    return mcdmColumn(swaraWeights(sv.map((_, i) => i), sv));
  }],
  DEMATEL_W: [1, 1, (a) => { const r = dematelWeights(mcdmMatrix(a[0])); if ('error' in r) throw E.value(); return mcdmColumn(r.w); }],
  CRITIC_W: [1, 2, (a) => { const X = mcdmMatrix(a[0]); if (X.length < 2) throw E.value(); return mcdmColumn(criticWeights(X, mcdmTypes(a[1], X[0].length))); }],
  AHP_W: [1, 1, (a) => {
    const A = mcdmMatrix(a[0]);
    if (A.length < 2 || A.some((r) => r.length !== A.length) || A.some((r) => r.some((v) => !(v > 0)))) throw E.value();
    return mcdmColumn(ahpWeights(A).w);
  }],
  AHP_CR: [1, 1, (a) => {
    const A = mcdmMatrix(a[0]);
    if (A.length < 2 || A.some((r) => r.length !== A.length) || A.some((r) => r.some((v) => !(v > 0)))) throw E.value();
    return ahpWeights(A).cr;
  }],
  BWM_W: [2, 2, (a) => {
    const bo = mcdmVector(a[0]), ow = mcdmVector(a[1]);
    if (bo.length !== ow.length || bo.length < 3) throw E.value();
    const best = ow.indexOf(Math.max(...ow)), worst = bo.indexOf(Math.max(...bo)); // "best" has the largest value in others-to-worst; "worst" the largest in best-to-others
    const r = bwmWeights(bo.length, best, worst, bo, ow);
    if ('error' in r) throw E.value();
    return mcdmColumn(r.w);
  }],
  INDIRECT: [1, 2, (a, env) => {
    const txt = s1(a, 0).trim();
    const m = /^(?:(?:'([^']+)'|([^'!]+))!)?(\$?[A-Za-z]{1,3}\$?\d+)(?::(\$?[A-Za-z]{1,3}\$?\d+))?$/.exec(txt);
    if (!m) throw E.ref();
    const sheet = m[1] ?? m[2] ?? null;
    if (sheet && !env.acc.hasSheet(sheet)) throw E.ref();
    const parse = (s: string) => { const t = tokenize(s)[0]; if (!t.ref) throw E.ref(); return t.ref; };
    const p = parse(m[3]);
    if (!m[4]) return env.acc.getCell(sheet, p.r, p.c);
    const q = parse(m[4]);
    return env.acc.getRange(sheet, { r1: Math.min(p.r, q.r), c1: Math.min(p.c, q.c), r2: Math.max(p.r, q.r), c2: Math.max(p.c, q.c) });
  }],
  ADDRESS: [2, 4, (a) => cellName(Math.trunc(n1(a, 0)) - 1, Math.trunc(n1(a, 1)) - 1, true, true)],
  // ---- finance
  PMT: [3, 5, (a) => pmt(n1(a, 0), n1(a, 1), n1(a, 2), a.length > 3 && a[3] !== null ? n1(a, 3) : 0, a.length > 4 && a[4] !== null ? n1(a, 4) : 0)],
  FV: [3, 5, (a) => { const r = n1(a, 0); const n = n1(a, 1); const p = n1(a, 2); const pv = a.length > 3 && a[3] !== null ? n1(a, 3) : 0; const t = a.length > 4 && a[4] !== null ? n1(a, 4) : 0; if (r === 0) return -(pv + p * n); const f = Math.pow(1 + r, n); return -(pv * f + p * (1 + r * t) * (f - 1) / r); }],
  PV: [3, 5, (a) => { const r = n1(a, 0); const n = n1(a, 1); const p = n1(a, 2); const fv = a.length > 3 && a[3] !== null ? n1(a, 3) : 0; const t = a.length > 4 && a[4] !== null ? n1(a, 4) : 0; if (r === 0) return -(fv + p * n); const f = Math.pow(1 + r, n); return -(fv + p * (1 + r * t) * (f - 1) / r) / f; }],
  NPV: [2, -1, (a) => { const r = n1(a, 0); const v = numbers(a.slice(1)); return v.reduce((s, x, i) => s + x / Math.pow(1 + r, i + 1), 0); }],
  IRR: [1, 2, (a) => {
    const v = numbers([a[0]]);
    if (!v.some((x) => x > 0) || !v.some((x) => x < 0)) throw E.num();
    const f = (r: number) => v.reduce((s, x, i) => s + x / Math.pow(1 + r, i), 0);
    let lo = -0.9999;
    let hi = 10;
    if (f(lo) * f(hi) > 0) throw E.num();
    for (let i = 0; i < 200; i++) {
      const mid = (lo + hi) / 2;
      if (f(lo) * f(mid) <= 0) hi = mid;
      else lo = mid;
    }
    return (lo + hi) / 2;
  }],
};

installExtra(FUNCS, { E, isArr, toNum, toStr, toBool, scalar, flat, numbers, matrix, dateArg, addMonths, serialToParts, serialFromUtc, quantile, variance, mean, wildcardRe, compareVals, FUNCS: FUNCS as never });
installExtra2(FUNCS, { E, isArr, toNum, toStr, toBool, scalar, flat, numbers, matrix, dateArg, addMonths, serialToParts, serialFromUtc, quantile, variance, mean, wildcardRe, compareVals, FUNCS: FUNCS as never, makeCriterion });
installExtra3(FUNCS, { E, isArr, toNum, toStr, toBool, scalar, flat, numbers, matrix, dateArg, addMonths, serialToParts, serialFromUtc, quantile, variance, mean, wildcardRe, compareVals, FUNCS: FUNCS as never });
installExtra4(FUNCS, { E, isArr, toNum, toStr, toBool, scalar, flat, numbers, matrix, dateArg, addMonths, serialToParts, serialFromUtc, quantile, variance, mean, wildcardRe, compareVals, FUNCS: FUNCS as never });
installExtra5(FUNCS, { E, isArr, toNum, toStr, toBool, scalar, flat, numbers, matrix, dateArg, addMonths, serialToParts, serialFromUtc, quantile, variance, mean, wildcardRe, compareVals, FUNCS: FUNCS as never });
installExtra6(FUNCS, { E, isArr, toNum, toStr, toBool, scalar, flat, numbers, matrix, dateArg, addMonths, serialToParts, serialFromUtc, quantile, variance, mean, wildcardRe, compareVals, FUNCS: FUNCS as never });
installExtra7(FUNCS, { E, isArr, toNum, toStr, toBool, scalar, flat, numbers, matrix, dateArg, addMonths, serialToParts, serialFromUtc, quantile, variance, mean, wildcardRe, compareVals, FUNCS: FUNCS as never });
// AGGREGATE may receive error values as arguments (options 2/3/6/7 skip them)
RAW_ERR.add('AGGREGATE');

// ----------------------------------------------------- LET / LAMBDA and friends

/** A LAMBDA value: parameter names, body and the variables visible where it was made. */
class Lambda {
  constructor(public params: string[], public body: Node, public vars: Map<string, unknown>) {}
}

let lamDepth = 0;
const MAX_LAMBDA_DEPTH = 300;
function applyLambda(l: Lambda, args: Res[], env: Env): Res {
  if (args.length > l.params.length) throw E.value();
  if (lamDepth >= MAX_LAMBDA_DEPTH) throw new XlError('#NUM!'); // runaway recursion
  const vars = new Map(l.vars);
  l.params.forEach((p, i) => { vars.set(p, i < args.length ? args[i] : null); if (i >= args.length) vars.set('\0OMITTED:' + p, true); });
  const env2: Env = { ...env, vars, ev: () => null };
  env2.ev = (n) => (n === null ? null : evalNode(n, env2));
  lamDepth++;
  try { return evalNode(l.body, env2); } finally { lamDepth--; }
}

const nameOf = (n: Node | null): string => {
  if (n && n.t === 'call' && n.name === '#NAME' && n.args[0] && n.args[0].t === 'str') return n.args[0].v.toUpperCase();
  throw E.name();
};
const asLambda = (x: unknown): Lambda => {
  if (x instanceof Lambda) return x;
  throw E.value();
};
const cellOf = (x: Res): Val => { const v = scalar(x); if (v instanceof Lambda) throw E.value(); return v === undefined ? null : v; };

FUNCS.LET = [3, -1, (a, env) => {
  const nodes = a as unknown as (Node | null)[];
  if (nodes.length % 2 === 0) throw E.value();
  const vars = new Map(env.vars ?? []);
  const env2: Env = { ...env, vars, ev: () => null };
  env2.ev = (n) => (n === null ? null : evalNode(n, env2));
  for (let i = 0; i + 1 < nodes.length; i += 2) {
    const nm = nameOf(nodes[i]);
    const val = nodes[i + 1] === null ? null : evalNode(nodes[i + 1]!, env2);
    // a LAMBDA bound by LET can call itself by that name (recursion)
    if (val instanceof Lambda) val.vars.set(nm, val);
    vars.set(nm, val);
  }
  return evalNode(nodes[nodes.length - 1]!, env2);
}];
FUNCS.LAMBDA = [1, -1, (a, env) => {
  const nodes = a as unknown as (Node | null)[];
  const params = nodes.slice(0, -1).map(nameOf);
  if (new Set(params).size !== params.length) throw E.value();
  return new Lambda(params, nodes[nodes.length - 1]!, new Map(env.vars ?? [])) as unknown as Res;
}];
FUNCS.ISOMITTED = [1, 1, (a, env) => {
  const nodes = a as unknown as (Node | null)[];
  return env.vars?.get('\0OMITTED:' + nameOf(nodes[0])) === true;
}];
LAZY.add('ISOMITTED');
LAZY.add('LET');
LAZY.add('LAMBDA');

FUNCS.MAP = [2, -1, (a, env) => {
  const fn = asLambda(a[a.length - 1]);
  const arrs = a.slice(0, -1).map(matrix);
  const R = Math.max(...arrs.map((x) => x.length));
  const C = Math.max(...arrs.map((x) => x[0]?.length ?? 0));
  const out: Arr = [];
  for (let i = 0; i < R; i++) {
    const row: Val[] = [];
    for (let j = 0; j < C; j++) row.push(cellOf(applyLambda(fn, arrs.map((x) => (i < x.length && j < x[0].length ? x[i][j] : E.na())), env)));
    out.push(row);
  }
  return out;
}];
const foldArgs = (a: Res[]): { init: Res | undefined; arr: Val[]; fn: Lambda } => {
  const fn = asLambda(a[a.length - 1]);
  if (a.length === 2) { const arr = flat(a[0]) as Val[]; return { init: undefined, arr, fn }; }
  return { init: a[0], arr: flat(a[1]) as Val[], fn };
};
FUNCS.REDUCE = [2, 3, (a, env) => {
  const { init, arr, fn } = foldArgs(a);
  let acc: Res = init === undefined ? (arr.length ? arr[0] : null) : init;
  for (let i = init === undefined ? 1 : 0; i < arr.length; i++) acc = applyLambda(fn, [acc, arr[i]], env);
  return acc;
}];
FUNCS.SCAN = [2, 3, (a, env) => {
  const src = matrix(a.length === 2 ? a[0] : a[1]);
  const { init, fn } = foldArgs(a);
  const items = src.flat();
  let acc: Res = init === undefined ? (items.length ? items[0] : null) : init;
  const out: Val[] = [];
  items.forEach((v, i) => {
    if (init !== undefined || i > 0) acc = applyLambda(fn, [acc, v], env);
    out.push(cellOf(acc));
  });
  const C = src[0]?.length ?? 1;
  const res: Arr = [];
  for (let i = 0; i < out.length; i += C) res.push(out.slice(i, i + C));
  return res;
}];
FUNCS.BYROW = [2, 2, (a, env) => {
  const fn = asLambda(a[1]);
  return matrix(a[0]).map((row) => [cellOf(applyLambda(fn, [[row]], env))]);
}];
FUNCS.BYCOL = [2, 2, (a, env) => {
  const fn = asLambda(a[1]);
  const m = matrix(a[0]);
  const out: Val[] = [];
  for (let j = 0; j < (m[0]?.length ?? 0); j++) out.push(cellOf(applyLambda(fn, [m.map((row) => [row[j]])], env)));
  return [out];
}];
FUNCS.MAKEARRAY = [3, 3, (a, env) => {
  const R = Math.trunc(toNum(scalar(a[0])));
  const C = Math.trunc(toNum(scalar(a[1])));
  if (R < 1 || C < 1 || R * C > 1_000_000) throw E.value();
  const fn = asLambda(a[2]);
  const out: Arr = [];
  for (let i = 1; i <= R; i++) {
    const row: Val[] = [];
    for (let j = 1; j <= C; j++) row.push(cellOf(applyLambda(fn, [i, j], env)));
    out.push(row);
  }
  return out;
}];

// ------------------------------------- OFFSET, ISFORMULA, FORMULATEXT, SHEET

const refNodeOf = (x: unknown): Extract<Node, { t: 'ref' | 'range' }> => {
  const n = x as Node | null;
  if (n && (n.t === 'ref' || n.t === 'range')) return n;
  throw E.value();
};
const evalArg = (env: Env, x: unknown): Res => env.ev(x as Node | null);

FUNCS.OFFSET = [3, 5, (a, env) => {
  const src = refNodeOf(a[0]);
  const dr = Math.trunc(toNum(scalar(evalArg(env, a[1]))));
  const dc = Math.trunc(toNum(scalar(evalArg(env, a[2]))));
  const r1 = src.t === 'ref' ? src.r : src.r1;
  const c1 = src.t === 'ref' ? src.c : src.c1;
  const h0 = src.t === 'ref' ? 1 : src.r2 - src.r1 + 1;
  const w0 = src.t === 'ref' ? 1 : src.c2 - src.c1 + 1;
  const h = a[3] == null ? h0 : Math.trunc(toNum(scalar(evalArg(env, a[3]))));
  const w = a[4] == null ? w0 : Math.trunc(toNum(scalar(evalArg(env, a[4]))));
  if (h < 1 || w < 1) throw E.ref();
  const nr = r1 + dr;
  const nc = c1 + dc;
  if (nr < 0 || nc < 0 || nr + h > MAX_ROWS || nc + w > MAX_COLS) throw E.ref();
  if (h === 1 && w === 1) return evalNode({ t: 'ref', sheet: src.sheet, r: nr, c: nc }, env);
  return evalNode({ t: 'range', sheet: src.sheet, r1: nr, c1: nc, r2: nr + h - 1, c2: nc + w - 1 }, env);
}];
const rawOf = (env: Env, a: unknown): string => {
  const n = refNodeOf(a);
  if (!env.acc.getRaw) throw E.value();
  return env.acc.getRaw(n.sheet, n.t === 'ref' ? n.r : n.r1, n.t === 'ref' ? n.c : n.c1);
};
FUNCS.ISFORMULA = [1, 1, (a, env) => { const r = rawOf(env, a[0]); return r.length > 1 && r[0] === '='; }];
FUNCS.FORMULATEXT = [1, 1, (a, env) => { const r = rawOf(env, a[0]); if (r.length > 1 && r[0] === '=') return r; throw E.na(); }];
FUNCS.SHEET = [0, 1, (a, env) => {
  const names = env.acc.sheetNames?.() ?? [];
  const self = env.acc.selfSheet ?? 0;
  if (a.length === 0 || a[0] == null) return self + 1;
  const node = a[0] as unknown as Node;
  if (node.t === 'ref' || node.t === 'range') {
    if (node.sheet === null) return self + 1;
    const i = names.findIndex((x) => x.toLowerCase() === node.sheet!.toLowerCase());
    if (i < 0) throw E.ref();
    return i + 1;
  }
  const v = scalar(evalArg(env, a[0]));
  const i = names.findIndex((x) => x.toLowerCase() === String(v).toLowerCase());
  if (i < 0) throw E.na();
  return i + 1;
}];
FUNCS.SHEETS = [0, 1, (_a, env) => (env.acc.sheetNames?.() ?? []).length || 1];
// GETPIVOTDATA(data_field, pivot_table, [field1, item1, …]): the pivot's cell for those items (or its grand total)
FUNCS.GETPIVOTDATA = [2, 40, (a, env) => {
  if ((a.length - 2) % 2 !== 0) throw E.ref();
  const src = refNodeOf(a[1]);
  const r1 = src.t === 'ref' ? src.r : src.r1, c1 = src.t === 'ref' ? src.c : src.c1;
  const get = (r: number, c: number): Val => { const v = env.acc.getCell(src.sheet, r, c); return isErr(v) ? null : v; };
  const grid = pivotBlock(get, r1, c1);
  const pairs: [Val, Val][] = [];
  for (let i = 2; i < a.length; i += 2) pairs.push([scalar(evalArg(env, a[i])), scalar(evalArg(env, a[i + 1]))]);
  void evalArg(env, a[0]);
  const v = pivotLookup(grid, pairs);
  if (v === undefined) throw E.ref();
  return v;
}];
for (const nm of ['OFFSET', 'ISFORMULA', 'FORMULATEXT', 'SHEET', 'GROUPBY', 'PIVOTBY', 'GETPIVOTDATA']) LAZY.add(nm);

// ------------------------------------------------------ GROUPBY / PIVOTBY

type Agg = (vals: Val[]) => Val;
/** The aggregating function: a LAMBDA, a LET variable, or a bare function name such as SUM. */
function aggregator(env: Env, node: unknown): Agg {
  const n = node as Node | null;
  if (n === null) throw E.value();
  let lam: unknown;
  if (n.t === 'call' && n.name === '#NAME' && n.args[0] && n.args[0].t === 'str') {
    const nm = n.args[0].v.toUpperCase();
    lam = env.vars?.get(nm);
    if (lam === undefined) {
      const spec = FUNCS[nm];
      if (!spec || LAZY.has(nm)) throw E.name();
      return (vals) => cellOf(spec[2]([vals.map((v) => [v])], env));
    }
  } else lam = evalNode(n, env);
  const fn = asLambda(lam);
  return (vals) => cellOf(applyLambda(fn, [vals.map((v) => [v])], env));
}
/** One aggregator, or several when the argument is HSTACK(SUM, COUNT, …); `names` label the extra columns. */
function aggregators(env: Env, node: unknown): { aggs: Agg[]; names: string[] } {
  const n = node as Node | null;
  if (n && n.t === 'call' && String(n.name).toUpperCase() === 'HSTACK' && n.args.length > 1) {
    const names = n.args.map((x, i) => { const y = x as Node; return y.t === 'call' && y.name === '#NAME' && y.args[0] && y.args[0].t === 'str' ? String(y.args[0].v).toUpperCase() : `f${i + 1}`; });
    return { aggs: n.args.map((x) => aggregator(env, x)), names };
  }
  const y = n as Node | null;
  return { aggs: [aggregator(env, node)], names: [y && y.t === 'call' && y.name === '#NAME' && y.args[0] && y.args[0].t === 'str' ? String(y.args[0].v).toUpperCase() : 'f1'] };
}
const keyOf = (row: Val[]): string => JSON.stringify(row.map((v) => (v instanceof XlError ? v.code : typeof v === 'string' ? v.toLowerCase() : v)));
const optNum = (env: Env, x: unknown, dflt: number): number => (x == null ? dflt : Math.trunc(toNum(scalar(evalArg(env, x)))));
const isNumLike = (v: Val) => typeof v === 'number';

/** True when the first row looks like headers: all text above a row that has a number. */
function looksLikeHeader(m: Arr): boolean {
  if (m.length < 2) return false;
  return m[0].every((v) => typeof v === 'string') && m[1].some(isNumLike);
}

function cmpRows(x: Val[], y: Val[], cols: number[]): number {
  for (const [c, dir] of cols.map((k) => [Math.abs(k) - 1, Math.sign(k)] as const)) {
    const d = compareVals(x[c] ?? null, y[c] ?? null);
    if (d !== 0) return d * dir;
  }
  return 0;
}

FUNCS.GROUPBY = [3, 8, (a, env) => {
  const rowF = matrix(evalArg(env, a[0]));
  const vals = matrix(evalArg(env, a[1]));
  const { aggs, names: aggNames } = aggregators(env, a[2]);
  if (rowF.length !== vals.length) throw E.value();
  const fhRaw = a[3] == null ? null : Math.trunc(toNum(scalar(evalArg(env, a[3]))));
  const hasHdr = fhRaw === null ? looksLikeHeader(vals) : fhRaw === 1 || fhRaw === 3;
  const showHdr = fhRaw === null ? hasHdr : fhRaw === 3;
  if (fhRaw === 2) throw E.value();
  const total = optNum(env, a[4], 1);
  const kF = rowF[0]?.length ?? 0;
  const kV = vals[0]?.length ?? 0;
  const fa = !!env.acc.rtl;
  const T = fa ? 'جمع کل' : 'Total';
  const subLabel = (key: Val): string => (fa ? `جمع ${String(key ?? '')}` : `${String(key ?? '')} Total`);
  const order = a[5] == null ? [1] : flat(evalArg(env, a[5])).map((x) => Math.trunc(toNum(x as Val)));
  const filt = a[6] == null ? null : flat(evalArg(env, a[6])).map((x) => toBool(x as Val));
  const start = hasHdr ? 1 : 0;
  const groups = new Map<string, { key: Val[]; rows: number[] }>();
  const all: number[] = [];
  for (let i = start; i < rowF.length; i++) {
    if (filt && !filt[i]) continue;
    all.push(i);
    const k = keyOf(rowF[i]);
    const g = groups.get(k);
    if (g) g.rows.push(i); else groups.set(k, { key: rowF[i], rows: [i] });
  }
  // value-major: for every value column, one column per function
  const agg1 = (rows: number[]): Val[] => Array.from({ length: kV }, (_, j) => aggs.map((f) => f(rows.map((i) => vals[i][j])))).flat();
  // total depth: 0 none, 1 grand total, d>1 also subtotals for the first 1..d-1 row fields; negative = totals above
  const depth = Math.abs(total);
  const levels = Math.max(0, Math.min(depth - 1, kF - 1)); // subtotal levels (prefix lengths 1..levels)
  const items = Array.from(groups.values());
  // blocks must be contiguous: sort by the leading fields first (direction of the first sort key), then by the requested order
  const lead = Array.from({ length: levels }, (_, j) => (order[0] !== undefined && Math.abs(order[0]) === 1 && order[0] < 0 ? -(j + 1) : j + 1));
  const sorter = [...lead, ...order];
  if (sorter.length) {
    const lines = new Map<(typeof items)[number], Val[]>(items.map((g) => [g, [...g.key, ...agg1(g.rows)]]));
    items.sort((x, y) => cmpRows(lines.get(x)!, lines.get(y)!, sorter));
  }
  const prefixKey = (g: { key: Val[] }, j: number) => keyOf(g.key.slice(0, j));
  const endAt: Val[][][] = items.map(() => []);
  const startAt: Val[][][] = items.map(() => []);
  for (let j = levels; j >= 1; j--) {
    let from = 0;
    for (let i = 0; i < items.length; i++) {
      if (i === items.length - 1 || prefixKey(items[i + 1], j) !== prefixKey(items[i], j)) {
        const rows = items.slice(from, i + 1).flatMap((g) => g.rows);
        const key: Val[] = Array.from({ length: kF }, (_, c) => (c < j - 1 ? items[from].key[c] : c === j - 1 ? subLabel(items[from].key[j - 1]) : ''));
        const line = [...key, ...agg1(rows)];
        if (total > 0) endAt[i].push(line);
        else startAt[from].unshift(line);
        from = i + 1;
      }
    }
  }
  const out: Arr = [];
  if (showHdr) out.push([...rowF[0], ...(aggs.length > 1 ? vals[0].flatMap((h) => aggNames.map((nm) => `${String(h ?? '')} (${nm})`)) : vals[0])]);
  const grand = total === 0 ? null : [...Array.from({ length: kF }, (_, j) => (j === 0 ? T : '')) as Val[], ...agg1(all)];
  if (grand && total < 0) out.push(grand);
  items.forEach((g, i) => {
    out.push(...startAt[i]);
    out.push([...g.key, ...agg1(g.rows)]);
    out.push(...endAt[i]);
  });
  if (grand && total > 0) out.push(grand);
  return out;
}];

FUNCS.PIVOTBY = [4, 10, (a, env) => {
  const rowF = matrix(evalArg(env, a[0]));
  const colF = matrix(evalArg(env, a[1]));
  const vals = matrix(evalArg(env, a[2]));
  const { aggs, names: aggNames } = aggregators(env, a[3]);
  const mF = aggs.length;
  if (rowF.length !== vals.length || colF.length !== vals.length) throw E.value();
  const fhRaw = a[4] == null ? null : Math.trunc(toNum(scalar(evalArg(env, a[4]))));
  const hasHdr = fhRaw === null ? looksLikeHeader(vals) : fhRaw === 1 || fhRaw === 3;
  const showHdr = fhRaw === null ? hasHdr : fhRaw === 3;
  if (fhRaw === 2) throw E.value();
  const rowTot = optNum(env, a[5], 1);
  const colTot = optNum(env, a[7], 1);
  if (![0, 1, -1].includes(rowTot) || ![0, 1, -1].includes(colTot)) throw E.value();
  const rowOrder = a[6] == null ? [1] : flat(evalArg(env, a[6])).map((x) => Math.trunc(toNum(x as Val)));
  const colOrder = a[8] == null ? 1 : Math.trunc(toNum(scalar(evalArg(env, a[8]))));
  const filt = a[9] == null ? null : flat(evalArg(env, a[9])).map((x) => toBool(x as Val));
  const start = hasHdr ? 1 : 0;
  const kF = rowF[0]?.length ?? 0;
  const rowsMap = new Map<string, { key: Val[]; idx: number[] }>();
  const colsMap = new Map<string, { key: Val[]; idx: number[] }>();
  const used: number[] = [];
  for (let i = start; i < vals.length; i++) {
    if (filt && !filt[i]) continue;
    used.push(i);
    const rk = keyOf(rowF[i]);
    const ck = keyOf(colF[i]);
    (rowsMap.get(rk) ?? (rowsMap.set(rk, { key: rowF[i], idx: [] }), rowsMap.get(rk)!)).idx.push(i);
    (colsMap.get(ck) ?? (colsMap.set(ck, { key: colF[i], idx: [] }), colsMap.get(ck)!)).idx.push(i);
  }
  const rowsL = Array.from(rowsMap.entries()).sort((x, y) => cmpRows(x[1].key, y[1].key, rowOrder.map((k) => k)));
  const colsL = Array.from(colsMap.entries()).sort((x, y) => compareVals(x[1].key[0] ?? null, y[1].key[0] ?? null) * (colOrder < 0 ? -1 : 1));
  const cells = (rows: number[]): Val[] => aggs.map((f) => f(rows.map((i) => vals[i][0])));
  const colLabel = (key: Val[]): Val => (key.length === 1 ? key[0] : key.map((v) => String(v ?? '')).join(' '));
  const TOT = env.acc.rtl ? 'جمع کل' : 'Total';
  const header: Val[] = [...Array.from({ length: kF }, (_, j) => (showHdr && j === 0 ? rowF[0][0] : showHdr ? rowF[0][j] : '')), ...colsL.flatMap(([, c]) => (mF > 1 ? aggNames.map((nm) => `${String(colLabel(c.key) ?? '')} (${nm})`) : [colLabel(c.key)]))];
  if (colTot !== 0) header.push(...(mF > 1 ? aggNames.map((nm) => `${TOT} (${nm})`) : [TOT]));
  const out: Arr = [header];
  const mk = (key: Val[], idx: number[]): Val[] => {
    const set = new Set(idx);
    const r: Val[] = [...key];
    for (const [, c] of colsL) r.push(...cells(c.idx.filter((i) => set.has(i))));
    if (colTot !== 0) r.push(...cells(idx));
    return r;
  };
  // empty intersections are blank, not the aggregate of nothing
  const fix = (r: Val[], idx: number[]): Val[] => {
    const set = new Set(idx);
    colsL.forEach(([, c], j) => { if (!c.idx.some((i) => set.has(i))) for (let f = 0; f < mF; f++) r[kF + j * mF + f] = null; });
    return r;
  };
  const totalRow = rowTot === 0 ? null : fix(mk(Array.from({ length: kF }, (_, j) => (j === 0 ? TOT : '')) as Val[], used), used);
  if (totalRow && rowTot === -1) out.push(totalRow);
  for (const [, g] of rowsL) out.push(fix(mk(g.key, g.idx), g.idx));
  if (totalRow && rowTot === 1) out.push(totalRow);
  return out;
}];

/** Names for the function picker, grouped. */
export const FUNCTION_GROUPS: { id: string; names: string[] }[] = [
  { id: 'math', names: ['COMBIN', 'COMBINA', 'PERMUT', 'PERMUTATIONA', 'MULTINOMIAL', 'FACTDOUBLE', 'SQRTPI', 'CEILING.MATH', 'FLOOR.MATH', 'CEILING.PRECISE', 'FLOOR.PRECISE', 'ISO.CEILING', 'DELTA', 'GESTEP', 'SINH', 'COSH', 'TANH', 'ASINH', 'ACOSH', 'ATANH', 'SEC', 'CSC', 'COT', 'ACOT', 'ACOTH', 'SECH', 'CSCH', 'COTH', 'ERF', 'ERF.PRECISE', 'ERFC', 'GAMMALN', 'GAMMA', 'MDETERM', 'SUM', 'PRODUCT', 'ROUND', 'ROUNDUP', 'ROUNDDOWN', 'INT', 'ABS', 'MOD', 'POWER', 'SQRT', 'EXP', 'LN', 'LOG10', 'PI', 'RAND', 'RANDBETWEEN', 'CEILING', 'FLOOR', 'FACT', 'GCD', 'LCM', 'SUMPRODUCT', 'SUMSQ', 'SIN', 'COS', 'TAN', 'MMULT', 'MDETERMINANT', 'MINVERSE', 'MUNIT', 'BASE', 'DECIMAL', 'ROMAN', 'ARABIC', 'BITAND', 'BITOR', 'BITXOR', 'DEC2BIN', 'DEC2HEX', 'HEX2DEC', 'CONVERT', 'AGGREGATE', 'BESSELI', 'BESSELJ', 'BESSELK', 'BESSELY', 'BIN2OCT', 'OCT2BIN', 'OCT2HEX', 'HEX2OCT', 'BIN2HEX', 'HEX2BIN', 'PERCENTOF', 'PCTCHANGE'] },
  { id: 'stat', names: ['GAUSS', 'PHI', 'FISHER', 'FISHERINV', 'STANDARDIZE', 'GEOMEAN', 'HARMEAN', 'AVEDEV', 'DEVSQ', 'KURT', 'SKEW', 'SKEW.P', 'TRIMMEAN', 'PEARSON', 'SUMX2MY2', 'SUMX2PY2', 'SUMXMY2', 'SERIESSUM', 'FORECAST.LINEAR', 'MODE.SNGL', 'MODE.MULT', 'COVAR', 'PERCENTRANK.INC', 'PERCENTRANK.EXC', 'PERCENTRANK', 'RANK.AVG', 'PROB', 'MAXA', 'MINA', 'AVERAGEA', 'STDEVA', 'STDEVPA', 'VARA', 'VARPA', 'BINOM.DIST', 'BINOMDIST', 'BINOM.DIST.RANGE', 'BINOM.INV', 'CRITBINOM', 'POISSON.DIST', 'POISSON', 'NEGBINOM.DIST', 'NEGBINOMDIST', 'HYPGEOM.DIST', 'HYPGEOMDIST', 'EXPON.DIST', 'EXPONDIST', 'WEIBULL.DIST', 'WEIBULL', 'GAMMA.DIST', 'GAMMADIST', 'GAMMA.INV', 'GAMMAINV', 'BETA.DIST', 'BETA.INV', 'BETAINV', 'CHISQ.DIST', 'CHISQ.DIST.RT', 'CHISQ.INV', 'CHISQ.INV.RT', 'CHIDIST', 'CHIINV', 'CHISQ.TEST', 'CHITEST', 'F.DIST', 'F.DIST.RT', 'F.INV', 'F.INV.RT', 'FDIST', 'FINV', 'F.TEST', 'FTEST', 'LOGNORM.DIST', 'LOGNORM.INV', 'LOGNORMDIST', 'LOGINV', 'NORMDIST', 'NORMINV', 'NORMSDIST', 'NORMSINV', 'Z.TEST', 'ZTEST', 'CONFIDENCE.T', 'CONFIDENCE', 'TTEST', 'TDIST', 'TINV', 'AVERAGE', 'MEDIAN', 'MODE', 'MIN', 'MAX', 'COUNT', 'COUNTA', 'COUNTBLANK', 'COUNTIF', 'COUNTIFS', 'SUMIF', 'SUMIFS', 'AVERAGEIF', 'AVERAGEIFS', 'MAXIFS', 'MINIFS', 'STDEV.S', 'STDEV.P', 'VAR.S', 'VAR.P', 'LARGE', 'SMALL', 'RANK', 'PERCENTILE', 'QUARTILE', 'CORREL', 'SLOPE', 'INTERCEPT', 'FORECAST', 'RSQ', 'PERCENTILE.INC', 'PERCENTILE.EXC', 'QUARTILE.INC', 'QUARTILE.EXC', 'RANK.EQ', 'COVARIANCE.S', 'COVARIANCE.P', 'STEYX', 'NORM.DIST', 'NORM.S.DIST', 'NORM.INV', 'NORM.S.INV', 'CONFIDENCE.NORM', 'T.DIST', 'T.DIST.RT', 'T.DIST.2T', 'T.INV', 'T.INV.2T', 'T.TEST', 'FREQUENCY', 'LINEST', 'TREND', 'GROWTH', 'BETADIST', 'LOGEST'] },
  { id: 'logic', names: ['LET', 'LAMBDA', 'ISOMITTED', 'MAP', 'REDUCE', 'SCAN', 'BYROW', 'BYCOL', 'MAKEARRAY', 'IF', 'IFS', 'IFERROR', 'IFNA', 'AND', 'OR', 'NOT', 'XOR', 'SWITCH', 'ISBLANK', 'ISNUMBER', 'ISTEXT', 'ISERROR', 'ISREF'] },
  { id: 'text', names: ['LEN', 'LEFT', 'RIGHT', 'MID', 'UPPER', 'LOWER', 'PROPER', 'TRIM', 'CONCAT', 'CONCATENATE', 'TEXTJOIN', 'SUBSTITUTE', 'REPLACE', 'FIND', 'SEARCH', 'REPT', 'VALUE', 'TEXT', 'EXACT', 'TEXTSPLIT', 'TEXTBEFORE', 'TEXTAFTER', 'ARRAYTOTEXT', 'VALUETOTEXT', 'REGEXTEST', 'REGEXEXTRACT', 'REGEXREPLACE', 'NUMBERVALUE', 'DOLLAR', 'UNICODE', 'UNICHAR', 'LEFTB', 'RIGHTB', 'MIDB', 'LENB', 'FINDB', 'SEARCHB', 'REPLACEB', 'PHONETIC', 'ENCODEURL', 'ASC', 'DBCS', 'JIS', 'FORMATNUMBER', 'WEBSERVICE', 'IMAGE', 'FILTERXML', 'TRANSLATE', 'DETECTLANGUAGE', 'BAHTTEXT', 'AI', 'COPILOT', 'AI_LIST'] },
  { id: 'date', names: ['DAYS360', 'TIMEVALUE', 'TODAY', 'NOW', 'DATE', 'YEAR', 'MONTH', 'DAY', 'WEEKDAY', 'DATEDIF', 'EDATE', 'EOMONTH', 'DAYS', 'JDATE', 'JYEAR', 'JMONTH', 'JDAY', 'JTEXT', 'NETWORKDAYS', 'NETWORKDAYS.INTL', 'WORKDAY', 'WORKDAY.INTL', 'ISOWEEKNUM', 'WEEKNUM', 'YEARFRAC'] },
  { id: 'lookup', names: ['GETPIVOTDATA', 'DSUM', 'DAVERAGE', 'DCOUNT', 'DCOUNTA', 'DMAX', 'DMIN', 'DGET', 'DPRODUCT', 'DSTDEV', 'DSTDEVP', 'DVAR', 'DVARP', 'ISNONTEXT', 'TYPE', 'ERROR.TYPE', 'COMPLEX', 'IMREAL', 'IMAGINARY', 'IMABS', 'IMARGUMENT', 'IMCONJUGATE', 'IMSUM', 'IMSUB', 'IMPRODUCT', 'IMDIV', 'IMSQRT', 'IMEXP', 'IMLN', 'IMPOWER', 'OFFSET', 'GROUPBY', 'PIVOTBY', 'ISFORMULA', 'FORMULATEXT', 'SHEET', 'SHEETS', 'VLOOKUP', 'HLOOKUP', 'XLOOKUP', 'MATCH', 'INDEX', 'CHOOSE', 'ROW', 'COLUMN', 'ROWS', 'COLUMNS', 'TRANSPOSE', 'INDIRECT', 'SEQUENCE', 'UNIQUE', 'FILTER', 'SORT', 'SORTBY', 'SPARKLINE', 'XMATCH', 'TAKE', 'DROP', 'VSTACK', 'HSTACK', 'CHOOSECOLS', 'CHOOSEROWS', 'TOCOL', 'TOROW', 'WRAPROWS', 'WRAPCOLS', 'EXPAND', 'RANDARRAY', 'SUDOKU', 'SUDOKU_SOLVE', 'AREAS', 'CELL', 'TRIMRANGE', 'IMSIN', 'IMCOS', 'IMTAN', 'IMCOT', 'IMSEC', 'IMCSC', 'IMSINH', 'IMCOSH', 'IMSECH', 'IMCSCH', 'IMLOG10', 'IMLOG2', 'INFO'] },
  { id: 'fin', names: ['COUPPCD', 'COUPNCD', 'COUPNUM', 'COUPDAYS', 'COUPDAYBS', 'COUPDAYSNC', 'PRICE', 'YIELD', 'DURATION', 'MDURATION', 'ACCRINT', 'ACCRINTM', 'PRICEDISC', 'YIELDDISC', 'PRICEMAT', 'YIELDMAT', 'PDURATION', 'RRI', 'FVSCHEDULE', 'ISPMT', 'DOLLARDE', 'DOLLARFR', 'CUMIPMT', 'CUMPRINC', 'DISC', 'INTRATE', 'RECEIVED', 'TBILLPRICE', 'TBILLYIELD', 'TBILLEQ', 'PMT', 'FV', 'PV', 'NPV', 'IRR', 'XNPV', 'XIRR', 'MIRR', 'IPMT', 'PPMT', 'NPER', 'RATE', 'SLN', 'SYD', 'DDB', 'DB', 'EFFECT', 'NOMINAL', 'AMORLINC', 'AMORDEGRC', 'VDB', 'EUROCONVERT', 'STOCKHISTORY', 'ODDFPRICE', 'ODDFYIELD', 'ODDLPRICE', 'ODDLYIELD'] },
  { id: 'mcdm', names: ['EMV', 'CERTAINTY_EQ', 'EVPI', 'TREE_EMV', 'TREE_BEST', 'TREE_EVPI', 'TREE_STAT', 'TREE_NODE', 'MCDM', 'MCDM_RANK', 'ENTROPY_W', 'CRITIC_W', 'MEREC_W', 'ROC_W', 'SWARA_W', 'DEMATEL_W', 'AHP_W', 'AHP_CR', 'BWM_W'] },
];

/** Signature hints shown in the function dialog. */
export const FUNCTION_HINTS: Record<string, string> = {
  SUM: 'SUM(number1, [number2], …)', AVERAGE: 'AVERAGE(number1, …)', IF: 'IF(test, if_true, [if_false])', IFERROR: 'IFERROR(value, if_error)',
  VLOOKUP: 'VLOOKUP(value, table, col_index, [exact: FALSE])', XLOOKUP: 'XLOOKUP(value, lookup_range, return_range, [if_not_found])', COUNTIF: 'COUNTIF(range, criteria)',
  SUMIF: 'SUMIF(range, criteria, [sum_range])', SUMIFS: 'SUMIFS(sum_range, range1, criteria1, …)', ROUND: 'ROUND(number, digits)', TEXT: 'TEXT(value, "0.00" | "yyyy-mm-dd")',
  DATE: 'DATE(year, month, day)', JDATE: 'JDATE(jalali_year, month, day) → date', INDEX: 'INDEX(range, row, [col])', MATCH: 'MATCH(value, range, [0 exact])', PMT: 'PMT(rate, nper, pv)',
  MCDM: 'MCDM(method, matrix, [weights], [types])', MCDM_RANK: 'MCDM_RANK(method, matrix, [weights], [types])', AHP_W: 'AHP_W(pairwise_matrix)', BWM_W: 'BWM_W(best_to_others, others_to_worst)',
  CONCAT: 'CONCAT(text1, …)', TEXTJOIN: 'TEXTJOIN(delimiter, skip_empty, text1, …)', DATEDIF: 'DATEDIF(start, end, "Y"|"M"|"D")', LEFT: 'LEFT(text, [n])', MID: 'MID(text, start, n)',
};
