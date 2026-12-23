// Conditional formatting and data validation for the sheet.
import { cellName, isErr, parseRangeText } from './a1';
import type { Rect } from './a1';
import { shiftFormula } from './formula';
import type { Val } from './formula';
import { parseTyped } from './numfmt';

/** Anything with a range, so one helper can shift both kinds of rule when rows/columns are inserted or deleted. */
interface Ranged {
  rect: Rect;
}

/** Moves (or shrinks / drops) the range of every rule after rows or columns were inserted (count>0) or deleted (count<0). */
export function shiftRectList<T extends Ranged>(list: T[], axis: 'row' | 'col', index: number, count: number): T[] {
  const out: T[] = [];
  for (const it of list) {
    const k1 = axis === 'row' ? 'r1' : 'c1';
    const k2 = axis === 'row' ? 'r2' : 'c2';
    let a = it.rect[k1];
    let b = it.rect[k2];
    if (count > 0) {
      if (a >= index) a += count;
      if (b >= index) b += count;
    } else {
      const n = -count;
      const end = index + n - 1; // last deleted index
      if (a >= index && b <= end) continue; // wholly inside the deleted block
      const map = (x: number, isEnd: boolean) => (x < index ? x : x > end ? x - n : isEnd ? index - 1 : index);
      a = map(a, false);
      b = map(b, true);
    }
    out.push({ ...it, rect: { ...it.rect, [k1]: a, [k2]: b } });
  }
  return out;
}

// ------------------------------------------------------------------ conditional formatting

export type CfOp = 'gt' | 'lt' | 'ge' | 'le' | 'eq' | 'ne' | 'between' | 'text' | 'begins' | 'ends' | 'empty' | 'notempty' | 'dup' | 'uniq' | 'top' | 'bottom' | 'above' | 'below' | 'formula';
export const CF_OPS: CfOp[] = ['gt', 'lt', 'ge', 'le', 'eq', 'ne', 'between', 'text', 'begins', 'ends', 'empty', 'notempty', 'dup', 'uniq', 'top', 'bottom', 'above', 'below', 'formula'];

/** One test on a value (the same tests as a simple rule). */
export interface CfLeaf { op: CfOp; a?: string; b?: string; n?: number }
/** A condition tree: leaves combined with AND (all), OR (any) and NOT, nested as deep as needed. An empty group never matches. */
export type CfCond = CfLeaf | { all: CfCond[] } | { any: CfCond[] } | { not: CfCond };
export interface CfStyleSpec { bg?: string; fg?: string; bold?: boolean }
/** One branch of a switch rule: the first branch whose condition holds decides the format. */
export interface CfCase extends CfStyleSpec { when: CfCond }

export interface CfRule {
  id: string;
  rect: Rect;
  /** cell = one test; cond = a nested condition tree; switch = ordered branches (first match wins) with an optional default */
  kind: 'cell' | 'scale' | 'bar' | 'cond' | 'switch' | 'icons';
  /** kind 'cond' */
  cond?: CfCond;
  /** kind 'switch' */
  cases?: CfCase[];
  dflt?: CfStyleSpec;
  /** kind 'switch': a formula (relative to the first cell, e.g. =$C2) whose value is tested instead of the cell's own value */
  on?: string;
  op?: CfOp;
  /** value / text / formula and the upper bound of "between" */
  a?: string;
  b?: string;
  /** N for top / bottom */
  n?: number;
  bg?: string;
  fg?: string;
  bold?: boolean;
  /** scale: 2 or 3 colours (low, [mid], high); bar: [colour] */
  colors?: string[];
  /** icons: the set, how the thresholds are read, the thresholds (one fewer than icons, ascending; default = equal parts), reversed order, icon without the value */
  iset?: IconSetId;
  imode?: 'percent' | 'number' | 'percentile';
  ith?: number[];
  irev?: boolean;
  ionly?: boolean;
}

export type IconSetId = 'arrows3' | 'arrows5' | 'traffic3' | 'symbols3' | 'stars3' | 'flags3' | 'rating5' | 'bars4';
export interface IconSet { id: IconSetId; n: number; glyphs: string[]; colors: string[]; excel: string; en: string; fa: string }
const RYG3 = ['#d6453d', '#e0a400', '#2e9e5b'];
const RYG5 = ['#d6453d', '#e8833a', '#e0a400', '#7cb342', '#2e9e5b'];
const GRAY = '#5b7fa6';
/** icons are listed from the lowest value to the highest; every glyph is plain Unicode (no image files) */
export const ICON_SETS: IconSet[] = [
  { id: 'arrows3', n: 3, glyphs: ['▼', '▶', '▲'], colors: RYG3, excel: '3Arrows', en: '3 arrows', fa: '۳ فلش' },
  { id: 'arrows5', n: 5, glyphs: ['▼', '↘', '→', '↗', '▲'], colors: RYG5, excel: '5Arrows', en: '5 arrows', fa: '۵ فلش' },
  { id: 'traffic3', n: 3, glyphs: ['●', '●', '●'], colors: RYG3, excel: '3TrafficLights1', en: 'Traffic lights', fa: 'چراغ راهنما' },
  { id: 'symbols3', n: 3, glyphs: ['✖', '!', '✔'], colors: RYG3, excel: '3Symbols', en: 'Check / ! / cross', fa: 'تیک / ! / ضربدر' },
  { id: 'stars3', n: 3, glyphs: ['★☆☆', '★★☆', '★★★'], colors: ['#c99a00', '#c99a00', '#c99a00'], excel: '3Stars', en: '3 stars', fa: '۳ ستاره' },
  { id: 'flags3', n: 3, glyphs: ['⚑', '⚑', '⚑'], colors: RYG3, excel: '3Flags', en: 'Flags', fa: 'پرچم' },
  { id: 'rating5', n: 5, glyphs: ['○○○○', '●○○○', '●●○○', '●●●○', '●●●●'], colors: [GRAY, GRAY, GRAY, GRAY, GRAY], excel: '5Quarters', en: 'Rating dots', fa: 'نقطه‌های امتیاز' },
  { id: 'bars4', n: 4, glyphs: ['▁', '▃', '▅', '█'], colors: [GRAY, GRAY, GRAY, GRAY], excel: '4Rating', en: 'Signal bars', fa: 'میله‌های سیگنال' },
];
export const iconSetOf = (id: string | undefined): IconSet => ICON_SETS.find((x) => x.id === id) ?? ICON_SETS[0];
/** default thresholds: equal parts, e.g. 33 and 67 (percent) for three icons */
export const defaultIconThresholds = (n: number): number[] => Array.from({ length: n - 1 }, (_, i) => Math.round(((i + 1) / n) * 100));

export interface CfStyle {
  bg?: string;
  fg?: string;
  b?: boolean;
  bar?: { pct: number; color: string };
  icon?: { glyph: string; color: string; only?: boolean };
}

const num = (v: Val): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const textOf = (v: Val): string => (v === null ? '' : isErr(v) ? v.code : String(v));

function hexRgb(h: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(h.trim());
  const n = m ? parseInt(m[1], 16) : 0xffffff;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function mixColors(a: string, b: string, t: number): string {
  const x = hexRgb(a);
  const y = hexRgb(b);
  const k = Math.max(0, Math.min(1, t));
  return '#' + [0, 1, 2].map((i) => Math.round(x[i] + (y[i] - x[i]) * k).toString(16).padStart(2, '0')).join('');
}

/** Compares a cell value with a typed bound: numerically when both are numbers, otherwise as text (case-insensitive). */
function cmp(v: Val, bound: string): number | null {
  if (v === null) return null;
  const bn = parseTyped(bound.trim());
  const bnum = Number(bn.raw);
  if (typeof v === 'number' && bn.raw !== '' && Number.isFinite(bnum)) return v === bnum ? 0 : v < bnum ? -1 : 1;
  const a = textOf(v).toLowerCase();
  const b = bound.trim().toLowerCase();
  return a === b ? 0 : a < b ? -1 : 1;
}

export interface CfHost {
  get(r: number, c: number): Val;
  evalAt(formula: string, r: number, c: number): Val;
}

interface Prepared {
  rule: CfRule;
  min: number;
  max: number;
  avg: number;
  top: number;
  bottom: number;
  dups: Map<string, number>;
  sorted: number[];
}

/** Prepares the rules of a sheet (statistics over each range are computed once) and returns the style lookup for a cell. */
export function makeCf(rules: CfRule[] | undefined, host: CfHost, usedRows: number, usedCols: number): ((r: number, c: number) => CfStyle | undefined) | null {
  if (!rules || rules.length === 0) return null;
  const prepareOne = (rule: CfRule): Prepared => {
    const p: Prepared = { rule, min: 0, max: 0, avg: 0, top: Infinity, bottom: -Infinity, dups: new Map(), sorted: [] };
    const needs = rule.kind === 'scale' || rule.kind === 'bar' || rule.kind === 'icons' || (rule.kind === 'cell' && ['dup', 'uniq', 'top', 'bottom', 'above', 'below'].includes(rule.op ?? ''));
    if (!needs) return p;
    const nums: number[] = [];
    const rc = rule.rect;
    for (let r = rc.r1; r <= Math.min(rc.r2, usedRows - 1); r++) {
      for (let c = rc.c1; c <= Math.min(rc.c2, usedCols - 1); c++) {
        const v = host.get(r, c);
        if (v === null) continue;
        const n = num(v);
        if (n !== null) nums.push(n);
        if (rule.op === 'dup' || rule.op === 'uniq') {
          const k = textOf(v).toLowerCase();
          p.dups.set(k, (p.dups.get(k) ?? 0) + 1);
        }
      }
    }
    if (nums.length) {
      p.min = Math.min(...nums);
      p.max = Math.max(...nums);
      p.avg = nums.reduce((a, b) => a + b, 0) / nums.length;
      if (rule.kind === 'icons') p.sorted = nums.slice().sort((a, b) => a - b);
      const sorted = nums.slice().sort((a, b) => b - a);
      const n = Math.max(1, Math.min(sorted.length, Math.floor(rule.n ?? 10)));
      p.top = sorted[n - 1];
      p.bottom = sorted[sorted.length - n];
    }
    return p;
  };
  const prep: Prepared[] = rules.map(prepareOne);

  const matches = (p: Prepared, v: Val, r: number, c: number): boolean => {
    const rule = p.rule;
    const op = rule.op ?? 'gt';
    const a = rule.a ?? '';
    switch (op) {
      case 'gt': { const k = cmp(v, a); return k !== null && k > 0; }
      case 'lt': { const k = cmp(v, a); return k !== null && k < 0; }
      case 'ge': { const k = cmp(v, a); return k !== null && k >= 0; }
      case 'le': { const k = cmp(v, a); return k !== null && k <= 0; }
      case 'eq': { const k = cmp(v, a); return k !== null && k === 0; }
      case 'ne': { const k = cmp(v, a); return k !== null && k !== 0; }
      case 'between': {
        const k1 = cmp(v, a);
        const k2 = cmp(v, rule.b ?? '');
        return k1 !== null && k2 !== null && k1 >= 0 && k2 <= 0;
      }
      case 'text': return a !== '' && textOf(v).toLowerCase().includes(a.toLowerCase());
      case 'begins': return a !== '' && textOf(v).toLowerCase().startsWith(a.toLowerCase());
      case 'ends': return a !== '' && textOf(v).toLowerCase().endsWith(a.toLowerCase());
      case 'empty': return v === null || v === '';
      case 'notempty': return v !== null && v !== '';
      case 'dup': return v !== null && (p.dups.get(textOf(v).toLowerCase()) ?? 0) > 1;
      case 'uniq': return v !== null && (p.dups.get(textOf(v).toLowerCase()) ?? 0) === 1;
      case 'top': { const n = num(v); return n !== null && n >= p.top; }
      case 'bottom': { const n = num(v); return n !== null && n <= p.bottom; }
      case 'above': { const n = num(v); return n !== null && n > p.avg; }
      case 'below': { const n = num(v); return n !== null && n < p.avg; }
      case 'formula': {
        if (!a.trim()) return false;
        const f = a.trim().startsWith('=') ? a.trim() : '=' + a.trim();
        const x = host.evalAt(shiftFormula(f, r - rule.rect.r1, c - rule.rect.c1), r, c);
        return x === true || (typeof x === 'number' && x !== 0);
      }
    }
  };

  // condition trees (kinds cond / switch): leaves are prepared like simple rules, over the rule's own range
  type PNode = { leaf: Prepared } | { mode: 'all' | 'any' | 'none'; items: PNode[] };
  const build = (c: CfCond, rect: Rect): PNode => {
    if ('all' in c) return { mode: 'all', items: c.all.map((x) => build(x, rect)) };
    if ('any' in c) return { mode: 'any', items: c.any.map((x) => build(x, rect)) };
    if ('not' in c) return { mode: 'none', items: [build(c.not, rect)] };
    return { leaf: prepareOne({ id: '', rect, kind: 'cell', op: c.op, a: c.a, b: c.b, n: c.n }) };
  };
  const test = (nd: PNode, v: Val, r: number, c: number): boolean => {
    if ('leaf' in nd) return matches(nd.leaf, v, r, c);
    if (nd.items.length === 0) return false;
    if (nd.mode === 'all') return nd.items.every((x) => test(x, v, r, c));
    if (nd.mode === 'any') return nd.items.some((x) => test(x, v, r, c));
    return !nd.items.some((x) => test(x, v, r, c));
  };
  const trees = new Map<CfRule, { cond?: PNode; cases?: { node: PNode; spec: CfStyleSpec }[] }>();
  for (const rule of rules) {
    if (rule.kind === 'cond' && rule.cond) trees.set(rule, { cond: build(rule.cond, rule.rect) });
    else if (rule.kind === 'switch') trees.set(rule, { cases: (rule.cases ?? []).map((k) => ({ node: build(k.when, rule.rect), spec: k })) });
  }

  return (r, c) => {
    let out: CfStyle | undefined;
    for (const p of prep) {
      const rc = p.rule.rect;
      if (r < rc.r1 || r > rc.r2 || c < rc.c1 || c > rc.c2) continue;
      const v = host.get(r, c);
      const set = (st: CfStyle) => {
        // earlier rules win, property by property
        const o: CfStyle = out ?? {};
        if (o.bg === undefined && st.bg !== undefined) o.bg = st.bg;
        if (o.fg === undefined && st.fg !== undefined) o.fg = st.fg;
        if (o.b === undefined && st.b !== undefined) o.b = st.b;
        if (o.bar === undefined && st.bar !== undefined) o.bar = st.bar;
        if (o.icon === undefined && st.icon !== undefined) o.icon = st.icon;
        out = o;
      };
      if (p.rule.kind === 'cell') {
        if (matches(p, v, r, c)) set({ bg: p.rule.bg, fg: p.rule.fg, b: p.rule.bold || undefined });
      } else if (p.rule.kind === 'cond') {
        const t = trees.get(p.rule);
        if (t?.cond && test(t.cond, v, r, c)) set({ bg: p.rule.bg, fg: p.rule.fg, b: p.rule.bold || undefined });
      } else if (p.rule.kind === 'switch') {
        const t = trees.get(p.rule);
        let sv = v;
        if (p.rule.on?.trim()) { const f = p.rule.on.trim().startsWith('=') ? p.rule.on.trim() : '=' + p.rule.on.trim(); sv = host.evalAt(shiftFormula(f, r - p.rule.rect.r1, c - p.rule.rect.c1), r, c); }
        const hit = t?.cases?.find((k) => test(k.node, sv, r, c));
        const spec = hit ? hit.spec : p.rule.dflt;
        if (spec && (spec.bg !== undefined || spec.fg !== undefined || spec.bold)) set({ bg: spec.bg, fg: spec.fg, b: spec.bold || undefined });
      } else if (p.rule.kind === 'icons') {
        const n = num(v);
        if (n === null) continue;
        const ic = iconSetOf(p.rule.iset);
        const k = iconIndex(n, p, ic.n);
        const idx = p.rule.irev ? ic.n - 1 - k : k;
        set({ icon: { glyph: ic.glyphs[idx], color: ic.colors[idx], only: p.rule.ionly || undefined } });
      } else {
        const n = num(v);
        if (n === null) continue;
        const span = p.max - p.min;
        if (p.rule.kind === 'scale') {
          const cols = p.rule.colors && p.rule.colors.length >= 2 ? p.rule.colors : ['#f8696b', '#63be7b'];
          const t = span === 0 ? 0.5 : (n - p.min) / span;
          const bg = cols.length >= 3 ? (t < 0.5 ? mixColors(cols[0], cols[1], t * 2) : mixColors(cols[1], cols[2], (t - 0.5) * 2)) : mixColors(cols[0], cols[1], t);
          set({ bg });
        } else {
          const base = Math.min(0, p.min);
          const range = p.max - base;
          set({ bar: { pct: range === 0 ? 100 : Math.max(0, Math.min(100, ((n - base) / range) * 100)), color: p.rule.colors?.[0] ?? '#638ec6' } });
        }
      }
    }
    return out;
  };
}

/** Which icon (0 = lowest) a number gets: it is at or above the first k thresholds. */
function iconIndex(n: number, p: Prepared, count: number): number {
  const th = p.rule.ith && p.rule.ith.length === count - 1 ? p.rule.ith : defaultIconThresholds(count);
  const mode = p.rule.imode ?? 'percent';
  let k = 0;
  for (const t of th) {
    let bound: number;
    if (mode === 'number') bound = t;
    else if (mode === 'percentile') {
      const xs = p.sorted;
      if (!xs.length) bound = 0;
      else { const pos = (xs.length - 1) * Math.max(0, Math.min(100, t)) / 100, lo = Math.floor(pos), hi = Math.ceil(pos); bound = xs[lo] + (xs[hi] - xs[lo]) * (pos - lo); }
    } else bound = p.min + (p.max - p.min) * t / 100;
    if (n >= bound) k++; else break;
  }
  return k;
}

/** A readable one-line form of a condition tree, e.g. (> 10 AND NOT (= 15)) OR is empty. */
export function describeCond(c: CfCond, fa: boolean): string {
  const j = (items: CfCond[], w: string) => (items.length === 0 ? '()' : '(' + items.map((x) => describeCond(x, fa)).join(` ${w} `) + ')');
  if ('all' in c) return j(c.all, fa ? 'و' : 'AND');
  if ('any' in c) return j(c.any, fa ? 'یا' : 'OR');
  if ('not' in c) return `${fa ? 'نه' : 'NOT'} ${describeCond(c.not, fa)}`;
  return describeCf({ id: '', rect: { r1: 0, c1: 0, r2: 0, c2: 0 }, kind: 'cell', ...c }, fa);
}

/** Short description of a rule for the list in the dialog. */
export function describeCf(rule: CfRule, fa: boolean): string {
  const L = (en: string, f: string) => (fa ? f : en);
  if (rule.kind === 'scale') return L('Color scale', 'طیف رنگی');
  if (rule.kind === 'bar') return L('Data bars', 'نوار داده');
  if (rule.kind === 'icons') { const ic = iconSetOf(rule.iset); return L(`Icons: ${ic.en}${rule.irev ? ' (reversed)' : ''}`, `آیکون: ${ic.fa}${rule.irev ? ' (معکوس)' : ''}`); }
  if (rule.kind === 'cond') return rule.cond ? describeCond(rule.cond, fa) : '';
  if (rule.kind === 'switch') {
    const n = rule.cases?.length ?? 0;
    return L(`Switch${rule.on ? ' on ' + rule.on : ''}: ${n} case${n === 1 ? '' : 's'}${rule.dflt ? ' + default' : ''}`, `سوئیچ${rule.on ? ' روی ' + rule.on : ''}: ${n} حالت${rule.dflt ? ' + پیش‌فرض' : ''}`);
  }
  const a = rule.a ?? '';
  switch (rule.op) {
    case 'gt': return L(`> ${a}`, `بزرگ‌تر از ${a}`);
    case 'lt': return L(`< ${a}`, `کوچک‌تر از ${a}`);
    case 'ge': return L(`≥ ${a}`, `بزرگ‌تر یا مساوی ${a}`);
    case 'le': return L(`≤ ${a}`, `کوچک‌تر یا مساوی ${a}`);
    case 'eq': return L(`= ${a}`, `برابر ${a}`);
    case 'ne': return L(`≠ ${a}`, `مخالف ${a}`);
    case 'between': return L(`between ${a} and ${rule.b ?? ''}`, `بین ${a} و ${rule.b ?? ''}`);
    case 'text': return L(`contains “${a}”`, `شامل «${a}»`);
    case 'begins': return L(`begins with “${a}”`, `شروع با «${a}»`);
    case 'ends': return L(`ends with “${a}”`, `پایان با «${a}»`);
    case 'empty': return L('is empty', 'خالی');
    case 'notempty': return L('is not empty', 'غیرخالی');
    case 'dup': return L('duplicate values', 'مقدارهای تکراری');
    case 'uniq': return L('unique values', 'مقدارهای یکتا');
    case 'top': return L(`top ${rule.n ?? 10}`, `${rule.n ?? 10} مقدار بالا`);
    case 'bottom': return L(`bottom ${rule.n ?? 10}`, `${rule.n ?? 10} مقدار پایین`);
    case 'above': return L('above average', 'بالاتر از میانگین');
    case 'below': return L('below average', 'پایین‌تر از میانگین');
    case 'formula': return L(`formula ${a}`, `فرمول ${a}`);
    default: return '';
  }
}

// ------------------------------------------------------------------ data validation

export type DvKind = 'list' | 'whole' | 'decimal' | 'date' | 'length' | 'custom';
export const DV_KINDS: DvKind[] = ['list', 'whole', 'decimal', 'date', 'length', 'custom'];
export type DvOp = 'between' | 'notBetween' | 'eq' | 'ne' | 'gt' | 'lt' | 'ge' | 'le';
export const DV_OPS: DvOp[] = ['between', 'notBetween', 'eq', 'ne', 'gt', 'lt', 'ge', 'le'];

export interface DvRule {
  id: string;
  rect: Rect;
  kind: DvKind;
  op: DvOp;
  a: string;
  b: string;
  /** list: items separated by commas / new lines, or a range such as =A1:A9 or =Sheet2!A1:A9 */
  list: string;
  /** empty cells are allowed */
  blank: boolean;
  /** stop = reject, warn = accept after a warning */
  alert: 'stop' | 'warn';
  msg: string;
}

export interface DvHost {
  /** values of a range on any sheet (for list sources) */
  range(sheetName: string | null, rc: Rect): Val[];
  evalAt(formula: string, r: number, c: number): Val;
}

/** The allowed items of a list rule (a range source is read live). */
export function dvItems(rule: DvRule, host: DvHost): string[] {
  const src = rule.list.trim();
  if (src.startsWith('=')) {
    const m = /^=\s*(?:'([^']+)'|([^'!]+))?!?(.*)$/.exec(src);
    let sheet: string | null = null;
    let ref = src.slice(1).trim();
    const bang = ref.lastIndexOf('!');
    if (bang >= 0) {
      sheet = ref.slice(0, bang).replace(/^'|'$/g, '');
      ref = ref.slice(bang + 1);
    }
    void m;
    const rc = parseRangeText(ref.replace(/\$/g, ''));
    if (!rc) return [];
    const out: string[] = [];
    for (const v of host.range(sheet, rc)) {
      const t = textOf(v);
      if (t !== '' && !out.includes(t)) out.push(t);
    }
    return out;
  }
  return src.split(/[\n,;،]/).map((x) => x.trim()).filter((x, i, a) => x !== '' && a.indexOf(x) === i);
}

const dvNum = (s: string): number | null => {
  const p = parseTyped(s.trim());
  const n = Number(p.raw);
  return p.raw !== '' && Number.isFinite(n) ? n : null;
};

/** Returns an error text when `raw` (what the user typed, normalised) is not allowed in the cell, otherwise null. */
export function validateInput(rule: DvRule, raw: string, host: DvHost, r: number, c: number): string | null {
  const fail = rule.msg || '';
  if (raw === '') return rule.blank ? null : fail || 'Value required';
  if (raw[0] === '=') return null; // formulas are not checked
  switch (rule.kind) {
    case 'list': {
      const items = dvItems(rule, host);
      return items.some((i) => i.toLowerCase() === raw.toLowerCase()) ? null : fail || 'Not in the list';
    }
    case 'custom': {
      if (!rule.a.trim()) return null;
      const x = host.evalAt(shiftFormula(rule.a.trim().startsWith('=') ? rule.a.trim() : '=' + rule.a.trim(), r - rule.rect.r1, c - rule.rect.c1), r, c);
      return x === true || (typeof x === 'number' && x !== 0) ? null : fail || 'Not allowed';
    }
    default: {
      let v: number | null;
      if (rule.kind === 'length') v = [...raw].length;
      else v = dvNum(raw);
      if (v === null) return fail || 'Not a valid value';
      if (rule.kind === 'whole' && !Number.isInteger(v)) return fail || 'Whole number needed';
      const a = dvNum(rule.a);
      const b = dvNum(rule.b);
      if (a === null) return null;
      const ok =
        rule.op === 'between' ? b !== null && v >= Math.min(a, b) && v <= Math.max(a, b)
        : rule.op === 'notBetween' ? b !== null && (v < Math.min(a, b) || v > Math.max(a, b))
        : rule.op === 'eq' ? v === a
        : rule.op === 'ne' ? v !== a
        : rule.op === 'gt' ? v > a
        : rule.op === 'lt' ? v < a
        : rule.op === 'ge' ? v >= a
        : v <= a;
      return ok ? null : fail || 'Out of the allowed range';
    }
  }
}

/** The validation rule that covers a cell (the last one added wins). */
export function dvAt(rules: DvRule[] | undefined, r: number, c: number): DvRule | undefined {
  if (!rules) return undefined;
  for (let i = rules.length - 1; i >= 0; i--) {
    const rc = rules[i].rect;
    if (r >= rc.r1 && r <= rc.r2 && c >= rc.c1 && c <= rc.c2) return rules[i];
  }
  return undefined;
}

export const rectLabel = (rc: Rect): string => (rc.r1 === rc.r2 && rc.c1 === rc.c2 ? cellName(rc.r1, rc.c1) : `${cellName(rc.r1, rc.c1)}:${cellName(rc.r2, rc.c2)}`);


// ------------------------------------------------------------------ condition trees → Excel expressions

const xq = (t: string) => `"${t.replace(/"/g, '""')}"`;
const xlit = (t: string) => { const v = t.trim(); return v !== '' && Number.isFinite(Number(v)) ? v : xq(v); };

/** Excel formula (no leading "=") that is true when `cell` (a reference or expression) satisfies the condition. `range` is the absolute range of the rule. */
export function condToExcel(c: CfCond, cell: string, range: string): string {
  if ('all' in c) return c.all.length ? `AND(${c.all.map((x) => condToExcel(x, cell, range)).join(',')})` : 'FALSE';
  if ('any' in c) return c.any.length ? `OR(${c.any.map((x) => condToExcel(x, cell, range)).join(',')})` : 'FALSE';
  if ('not' in c) return `NOT(${condToExcel(c.not, cell, range)})`;
  const a = c.a ?? '', b = c.b ?? '';
  const sym: Record<string, string> = { gt: '>', lt: '<', ge: '>=', le: '<=', eq: '=', ne: '<>' };
  switch (c.op) {
    case 'gt': case 'lt': case 'ge': case 'le': case 'eq': case 'ne': return `${cell}${sym[c.op]}${xlit(a)}`;
    case 'between': return `AND(${cell}>=${xlit(a)},${cell}<=${xlit(b)})`;
    case 'text': return `NOT(ISERROR(SEARCH(${xq(a)},${cell})))`;
    case 'begins': return `LEFT(${cell},LEN(${xq(a)}))=${xq(a)}`;
    case 'ends': return `RIGHT(${cell},LEN(${xq(a)}))=${xq(a)}`;
    case 'empty': return `LEN(TRIM(${cell}))=0`;
    case 'notempty': return `LEN(TRIM(${cell}))>0`;
    case 'dup': return `COUNTIF(${range},${cell})>1`;
    case 'uniq': return `COUNTIF(${range},${cell})=1`;
    case 'top': return `AND(ISNUMBER(${cell}),${cell}>=LARGE(${range},MIN(${Math.max(1, Math.floor(c.n ?? 10))},COUNT(${range}))))`;
    case 'bottom': return `AND(ISNUMBER(${cell}),${cell}<=SMALL(${range},MIN(${Math.max(1, Math.floor(c.n ?? 10))},COUNT(${range}))))`;
    case 'above': return `AND(ISNUMBER(${cell}),${cell}>AVERAGE(${range}))`;
    case 'below': return `AND(ISNUMBER(${cell}),${cell}<AVERAGE(${range}))`;
    case 'formula': return a.trim() ? `(${a.trim().replace(/^=/, '')})` : 'FALSE';
  }
}
