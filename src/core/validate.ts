// Validation rules for a column. Violations are listed, never fixed silently.
import type { Cell, Table } from './types';

export type Rule =
  | { k: 'required'; col: string }
  | { k: 'range'; col: string; min?: number; max?: number }
  | { k: 'unique'; col: string }
  | { k: 'oneOf'; col: string; values: string[] }
  | { k: 'pattern'; col: string; regex: string };

export interface Violation { row: number; col: number; rule: Rule; value: Cell; why: string }
export interface ValidateResult { violations: Violation[]; skipped: Rule[] }

const empty = (v: Cell) => v === null || v === undefined || v === '';
const find = (t: Table, n: string) => { const e = t.columns.findIndex((c) => c.name === n); return e >= 0 ? e : t.columns.findIndex((c) => c.name.trim().toLowerCase() === n.trim().toLowerCase()); };

export function validateTable(table: Table, rules: Rule[]): ValidateResult {
  const violations: Violation[] = [], skipped: Rule[] = [];
  for (const rule of rules) {
    const c = find(table, rule.col);
    if (c < 0) { skipped.push(rule); continue; }
    const add = (row: number, why: string) => violations.push({ row, col: c, rule, value: table.rows[row][c], why });
    switch (rule.k) {
      case 'required': table.rows.forEach((r, i) => { if (empty(r[c])) add(i, 'empty'); }); break;
      case 'range': table.rows.forEach((r, i) => {
        const v = r[c]; if (empty(v)) return;
        if (typeof v !== 'number') { add(i, 'not a number'); return; }
        if (rule.min !== undefined && v < rule.min) add(i, `below ${rule.min}`);
        else if (rule.max !== undefined && v > rule.max) add(i, `above ${rule.max}`);
      }); break;
      case 'unique': {
        const seen = new Map<string, number>();
        table.rows.forEach((r, i) => { if (empty(r[c])) return; const k = String(r[c]); if (seen.has(k)) add(i, `duplicate of row ${seen.get(k)! + 1}`); else seen.set(k, i); });
        break;
      }
      case 'oneOf': { const ok = new Set(rule.values.map((x) => x.trim().toLowerCase())); table.rows.forEach((r, i) => { if (!empty(r[c]) && !ok.has(String(r[c]).trim().toLowerCase())) add(i, 'not in the allowed list'); }); break; }
      case 'pattern': {
        let re: RegExp;
        try { re = new RegExp(rule.regex); } catch { skipped.push(rule); break; }
        table.rows.forEach((r, i) => { if (!empty(r[c]) && !re.test(String(r[c]))) add(i, 'does not match the pattern'); });
        break;
      }
    }
  }
  violations.sort((a, b) => a.row - b.row || a.col - b.col);
  return { violations, skipped };
}

const KEY = 'dadepira.rules.';
export function loadRules(table: string): Rule[] { try { const v = JSON.parse(localStorage.getItem(KEY + table) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; } }
export function saveRules(table: string, rules: Rule[]): void { try { localStorage.setItem(KEY + table, JSON.stringify(rules)); } catch { /* blocked */ } }
