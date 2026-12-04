// SQL functions for multi-criteria decisions. A scalar SQL function cannot see the other rows, so the matrix is named by the table it
// lives in (or by the saved decision):
//   SELECT supplier, MCDM_RANK('topsis', 'Supplier offers', 'Supplier', 'Price,Defects,OnTime', 'cost,cost,benefit', 'ahp-free weights', supplier) …
//   SELECT name, DECISION_RANK('Supplier choice', name), DECISION_SCORE('Supplier choice', name) FROM …
import type { Table } from '../types';
import { criticWeights, entropyWeights, equalWeights, merecWeights } from './weights';
import { METHOD_IDS, runMethod, type MethodId } from './methods';
import { matrixFromTable, solveDecision, type DecisionDef } from './decision';
import { normalizeWeights, type Direction } from './types';
import { setTreeRegistry, treeFunction } from './decisionTree';

export interface SqlFn { name: string; arity: number; fn: (...a: unknown[]) => unknown }

const txt = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim());
const list = (v: unknown) => txt(v).split(/[,;،]/).map((x) => x.trim()).filter(Boolean);
const key = (v: unknown) => txt(v).toLowerCase();

function dirOf(s: string): Direction {
  const k = s.toLowerCase();
  if (['cost', 'min', '-', 'c', 'هزینه'].includes(k)) return 'cost';
  if (['benefit', 'max', '+', 'b', 'سود'].includes(k)) return 'benefit';
  throw new Error(`MCDM: unknown criterion type "${s}" (use benefit or cost)`);
}

/** alternative name → { score, rank } for one matrix and method (throws a readable message on bad input). */
export function rankFromTable(tables: Table[], method: string, tableName: string, altCol: string, critCols: string, types: string, weights: string): Map<string, { score: number; rank: number }> {
  const id = key(method) as MethodId;
  if (!METHOD_IDS.includes(id)) throw new Error(`MCDM: unknown method "${method}" (${METHOD_IDS.join(', ')})`);
  const t = tables.find((x) => x.name.toLowerCase() === tableName.toLowerCase());
  if (!t) throw new Error(`MCDM: table "${tableName}" not found`);
  const cols = list(critCols);
  if (cols.length < 2) throw new Error('MCDM: give at least two criteria columns, separated by commas');
  const names = t.columns.map((c) => c.name);
  const real = (c: string) => names.find((n) => n.toLowerCase() === c.toLowerCase()) ?? c;
  const m = matrixFromTable(names, t.rows, real(altCol), cols.map(real));
  if (m.alts.length < 2) throw new Error(`MCDM: table "${tableName}" needs at least two named rows and valid columns`);
  if (m.X.some((r) => r.some((v) => v === null))) throw new Error('MCDM: the matrix has empty or non-numeric cells');
  const X = m.X as number[][];
  const ts = list(types);
  const dirs: Direction[] = cols.map((_, j) => dirOf(ts.length === 1 ? ts[0] : ts[j] ?? 'benefit'));
  const wk = key(weights);
  let w: number[];
  if (wk === '' || wk === 'equal') w = equalWeights(cols.length);
  else if (wk === 'entropy') w = entropyWeights(X);
  else if (wk === 'critic') w = criticWeights(X, dirs);
  else if (wk === 'merec') w = merecWeights(X, dirs);
  else {
    const nums = list(weights).map(Number);
    if (nums.length !== cols.length || nums.some((v) => !Number.isFinite(v) || v < 0)) throw new Error('MCDM: weights must be "equal", "entropy", "critic", "merec" or one non-negative number per criterion');
    w = normalizeWeights(nums);
  }
  const r = runMethod(id, X, w, dirs, {});
  const out = new Map<string, { score: number; rank: number }>();
  m.alts.forEach((a, i) => { if (!out.has(a.toLowerCase())) out.set(a.toLowerCase(), { score: r.score[i], rank: r.rank[i] }); });
  return out;
}

export function mcdmSqlFunctions(tables: Table[], decisions: DecisionDef[]): SqlFn[] {
  const cacheT = new Map<string, Map<string, { score: number; rank: number }>>();
  const cacheD = new Map<string, Map<string, { score: number; rank: number }>>();
  const fromTable = (a: unknown[]) => {
    const k = a.slice(0, 6).map(txt).join('|');
    let m = cacheT.get(k);
    if (!m) { m = rankFromTable(tables, txt(a[0]), txt(a[1]), txt(a[2]), txt(a[3]), txt(a[4]), txt(a[5])); cacheT.set(k, m); }
    return m;
  };
  const fromDecision = (a: unknown[]) => {
    const k = key(a[0]);
    let m = cacheD.get(k);
    if (!m) {
      const d = decisions.find((x) => x.name.toLowerCase() === k || x.id === txt(a[0]));
      if (!d) throw new Error(`DECISION: no decision named "${txt(a[0])}"`);
      const r = solveDecision(d);
      if (!r.ok) throw new Error(`DECISION: "${d.name}" has problems: ${r.issues.filter((i) => i.level === 'error').map((i) => i.msg).join('; ')}`);
      m = new Map(r.rows.map((x) => [x.name.toLowerCase(), { score: x.score, rank: x.rank }]));
      cacheD.set(k, m);
    }
    return m;
  };
  const pick = (m: Map<string, { score: number; rank: number }>, alt: unknown, f: 'score' | 'rank') => (alt === null || alt === undefined ? null : m.get(txt(alt).toLowerCase())?.[f] ?? null);
  return [
    { name: 'MCDM_SCORE', arity: 7, fn: (...a) => pick(fromTable(a), a[6], 'score') },
    { name: 'MCDM_RANK', arity: 7, fn: (...a) => pick(fromTable(a), a[6], 'rank') },
    { name: 'DECISION_SCORE', arity: 2, fn: (...a) => pick(fromDecision(a), a[1], 'score') },
    { name: 'DECISION_RANK', arity: 2, fn: (...a) => pick(fromDecision(a), a[1], 'rank') },
    { name: 'TREE_EMV', arity: 1, fn: (...a) => treeFunction(txt(a[0]), 'emv') },
    { name: 'TREE_BEST', arity: 1, fn: (...a) => treeFunction(txt(a[0]), 'best') },
    { name: 'TREE_EVPI', arity: 1, fn: (...a) => treeFunction(txt(a[0]), 'evpi') },
    { name: 'TREE_STAT', arity: 2, fn: (...a) => treeFunction(txt(a[0]), 'stat', txt(a[1])) },
    { name: 'TREE_NODE', arity: 2, fn: (...a) => treeFunction(txt(a[0]), 'node', txt(a[1])) },
  ];
}

let current: DecisionDef[] = [];
/** The saved decisions the SQL functions may refer to (kept up to date by the store). */
export const setSqlDecisions = (d: DecisionDef[]): void => { current = d; setTreeRegistry(d); };
export const sqlDecisions = (): DecisionDef[] => current;
