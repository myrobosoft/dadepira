// Validation rules written as expressions (like Access's "Validation Rule"): they can look at the other columns of the same row,
// e.g. [End] >= [Start], AND([Age] >= 0, [Age] <= 120) or [Qty]*[Price] <= [Limit].
// They are ordinary sheet formulas in which [Column name] means "this row's value of that column".
// A rule that starts with an operator (>=0, <>"x") is about the column itself, like in Access.
import { evalFormula, validateFormula } from './formula';
import type { Access, Val } from './formula';
import { cellName, isErr } from './a1';
import type { Cell, Table } from './types';

const OPS = /^\s*(<=|>=|<>|=|<|>)/;

/** The sheet formula for a rule of column `col`, with [Name] turned into cell references (column i of the row = column i of row 1). */
export function ruleFormula(t: Table, col: number, rule: string): { formula: string } | { error: string } {
  let src = rule.trim();
  if (!src) return { error: 'empty' };
  if (src.startsWith('=')) src = src.slice(1).trim();
  if (OPS.test(src)) {
    if (col < 0) return { error: 'write a [Column] name before the operator' };
    src = `[${t.columns[col].name}]${src}`;
  }
  let bad: string | null = null;
  const body = src.replace(/\[([^\]]+)\]/g, (_m, name: string) => {
    const i = t.columns.findIndex((c) => c.name.toLowerCase() === name.trim().toLowerCase());
    if (i < 0) { bad = name.trim(); return 'A1'; }
    return cellName(0, i);
  });
  if (bad !== null) return { error: `unknown column [${bad}]` };
  const formula = '=' + body;
  const e = validateFormula(formula);
  return e ? { error: e } : { formula };
}

/** Design-time check of a rule: null when it is usable. */
export const ruleProblem = (t: Table, col: number, rule: string): string | null => {
  const r = ruleFormula(t, col, rule);
  return 'error' in r ? r.error : null;
};

const toVal = (v: Cell | undefined): Val => (v === undefined ? null : v);

/** true when the row satisfies the rule. An empty cell is not judged here (use "required"). A broken rule never blocks data. */
export function ruleHolds(t: Table, col: number, rule: string, cells: Cell[]): boolean {
  const f = ruleFormula(t, col, rule);
  if ('error' in f) return true;
  const acc: Access = {
    getCell: (_s, r, c) => (r === 0 ? toVal(cells[c]) : null),
    getRange: (_s, rc) => { const out: Val[][] = []; for (let r = rc.r1; r <= rc.r2; r++) { const row: Val[] = []; for (let c = rc.c1; c <= rc.c2; c++) row.push(r === 0 ? toVal(cells[c]) : null); out.push(row); } return out; },
    usedRows: () => 1,
    usedCols: () => t.columns.length,
    hasSheet: () => false,
    self: { r: 0, c: Math.max(0, col) },
  };
  let v: Val;
  try { v = evalFormula(f.formula, acc); } catch { return true; }
  if (isErr(v)) return false;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  if (typeof v === 'string') return v.toLowerCase() === 'true';
  return v !== null;
}

/** The columns a rule mentions with [Name] (indexes; unknown names are skipped). */
export function ruleColumns(t: Table, rule: string): number[] {
  const out = new Set<number>();
  for (const m of rule.matchAll(/\[([^\]]+)\]/g)) {
    const i = t.columns.findIndex((c) => c.name.toLowerCase() === m[1].trim().toLowerCase());
    if (i >= 0) out.add(i);
  }
  return [...out];
}

/** A row rule of the table (not tied to a column). A row that is not filled in yet (an empty cell the rule reads) is not judged. */
export function tableRuleHolds(t: Table, rule: string, cells: Cell[]): boolean {
  if (ruleColumns(t, rule).some((i) => cells[i] === null || cells[i] === undefined || cells[i] === '')) return true;
  return ruleHolds(t, -1, rule, cells);
}
