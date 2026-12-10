// AI functions: AI(prompt, context…), COPILOT(prompt, context…) (same), AI_LIST(prompt, context…) → one item per row.
import type { Res } from './formula';
import type { H } from './formulaExtra';
import { aiResult } from './ai';

type Reg = Record<string, [number, number, (a: Res[], env: never) => Res]>;
const MAX_DATA = 20000;

export function installExtra6(F: Reg, h: H): void {
  const { E, toStr, scalar, matrix, isArr } = h;
  const context = (a: Res[]): string => {
    const parts: string[] = [];
    for (const x of a.slice(1)) {
      if (isArr(x)) parts.push(matrix(x).map((r) => r.map((v) => (v === null ? '' : toStr(v))).join('\t')).join('\n'));
      else { const v = scalar(x); if (v !== null && v !== '') parts.push(toStr(v)); }
    }
    const t = parts.join('\n\n');
    if (t.length > MAX_DATA) throw E.value();
    return t;
  };
  const run = (list: boolean) => (a: Res[]): Res => {
    const prompt = toStr(scalar(a[0])).trim();
    if (!prompt) throw E.value();
    const ans = aiResult(prompt, context(a), list);
    if (!list) return ans;
    const items = ans.split(/\r?\n/).map((x) => x.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim()).filter(Boolean);
    return items.map((x) => [isFinite(+x) && x !== '' ? +x : x]);
  };
  F.AI = [1, 30, run(false) as never]; F.COPILOT = [1, 30, run(false) as never]; F.AI_LIST = [1, 30, run(true) as never];
}
