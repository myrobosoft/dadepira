// Conditional formatting: rules that colour a table cell, a number card or a gauge by its value. The first matching rule wins.
import type { Cell } from './types';

export type CondTone = 'good' | 'warn' | 'bad' | 'info';
export type CondOp = 'gt' | 'ge' | 'lt' | 'le' | 'eq' | 'ne' | 'between' | 'contains' | 'empty';
export const COND_TONES: CondTone[] = ['good', 'warn', 'bad', 'info'];
export const COND_OPS: CondOp[] = ['gt', 'ge', 'lt', 'le', 'eq', 'ne', 'between', 'contains', 'empty'];

export interface CondRule {
  /** Column the rule looks at. For a number card or gauge it is ignored (the card's own value is used). */
  col: string;
  op: CondOp;
  /** What to compare with, as typed (a number or text). */
  v: string;
  /** Upper end for "between". */
  v2?: string;
  tone: CondTone;
}

const toNum = (s: string | undefined): number | null => {
  if (s === undefined) return null;
  const t = s.trim().replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0)).replace(/٫/g, '.').replace(/٬|,/g, '');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};

/** Does one rule match this value? Numbers compare as numbers, everything else as text (ignoring case). */
export function matches(rule: CondRule, value: Cell): boolean {
  if (rule.op === 'empty') return value === null || value === '';
  if (value === null) return false;
  const a = typeof value === 'number' ? value : toNum(String(value));
  const b = toNum(rule.v), c = toNum(rule.v2);
  switch (rule.op) {
    case 'gt': return a !== null && b !== null && a > b;
    case 'ge': return a !== null && b !== null && a >= b;
    case 'lt': return a !== null && b !== null && a < b;
    case 'le': return a !== null && b !== null && a <= b;
    case 'between': {
      if (a === null || b === null || c === null) return false;
      return a >= Math.min(b, c) && a <= Math.max(b, c);
    }
    case 'eq': return a !== null && b !== null ? a === b : String(value).trim().toLowerCase() === rule.v.trim().toLowerCase();
    case 'ne': return a !== null && b !== null ? a !== b : String(value).trim().toLowerCase() !== rule.v.trim().toLowerCase();
    case 'contains': return rule.v !== '' && String(value).toLowerCase().includes(rule.v.toLowerCase());
    default: return false;
  }
}

/** Tone for a cell of column `col`: the first rule for that column that matches. `col === undefined` means a single value (card/gauge): rules of any column count. */
export function toneFor(rules: CondRule[] | undefined, col: string | undefined, value: Cell): CondTone | null {
  if (!rules?.length) return null;
  for (const r of rules) if ((col === undefined || r.col === col) && matches(r, value)) return r.tone;
  return null;
}

/** A rule is usable when it has what its operator needs. */
export function ruleComplete(r: CondRule): boolean {
  if (r.op === 'empty') return true;
  if (r.op === 'between') return toNum(r.v) !== null && toNum(r.v2) !== null;
  if (r.op === 'contains') return r.v !== '';
  if (r.op === 'eq' || r.op === 'ne') return r.v.trim() !== '';
  return toNum(r.v) !== null;
}

// ---- Data page: rules + colour scales stored per table (browser storage, like the validation rules) ----
export type ScaleKind = 'gr' | 'rg' | 'blue';
export const SCALE_KINDS: ScaleKind[] = ['gr', 'rg', 'blue'];
export interface ColorScale { col: string; kind: ScaleKind }
export interface DataCf { rules: CondRule[]; scales: ColorScale[] }

/** Background colour for `value` on a scale between `min` and `max` (null when it cannot be placed). Alpha keeps text readable in both themes. */
export function scaleColor(kind: ScaleKind, value: Cell, min: number, max: number): string | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || !Number.isFinite(min) || !Number.isFinite(max)) return null;
  const t = max === min ? 0.5 : Math.min(1, Math.max(0, (value - min) / (max - min)));
  if (kind === 'blue') return `hsla(215, 80%, 55%, ${(0.08 + 0.42 * t).toFixed(3)})`;
  const hue = Math.round((kind === 'gr' ? t : 1 - t) * 130); // 0 = red, 130 = green
  return `hsla(${hue}, 70%, 48%, 0.28)`;
}

const CF_KEY = 'dadepira.cf.';
export function loadCf(table: string): DataCf {
  try {
    const v = JSON.parse(localStorage.getItem(CF_KEY + table) ?? 'null');
    return { rules: Array.isArray(v?.rules) ? v.rules : [], scales: Array.isArray(v?.scales) ? v.scales : [] };
  } catch { return { rules: [], scales: [] }; }
}
export function saveCf(table: string, cf: DataCf): void {
  try { if (!cf.rules.length && !cf.scales.length) localStorage.removeItem(CF_KEY + table); else localStorage.setItem(CF_KEY + table, JSON.stringify(cf)); } catch { /* blocked */ }
}

/** Min and max of every scaled numeric column of a table. */
export function scaleRanges(cf: DataCf, columns: string[], rows: Cell[][]): Map<string, { kind: ScaleKind; min: number; max: number }> {
  const out = new Map<string, { kind: ScaleKind; min: number; max: number }>();
  for (const s of cf.scales) {
    const ci = columns.indexOf(s.col);
    if (ci < 0) continue;
    let min = Infinity, max = -Infinity;
    for (const r of rows) { const v = r[ci]; if (typeof v === 'number' && Number.isFinite(v)) { if (v < min) min = v; if (v > max) max = v; } }
    if (min <= max) out.set(s.col, { kind: s.kind, min, max });
  }
  return out;
}
