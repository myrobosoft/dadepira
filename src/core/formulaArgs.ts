import { FUNCS } from './formula';
import type { FnDoc } from './formulaDocs';
import { docOf, paramHelp } from './formulaDocs';

export interface ParamInfo {
  name: string;
  optional: boolean;
  /** the last parameter may be repeated (number2, number3, …) */
  variadic: boolean;
  /** what the parameter means (English / Persian) */
  en?: string;
  fa?: string;
}

/** Split `a, f(b, c), "x,y"` at the top level (commas or semicolons). */
export function splitArgs(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let q = '';
  let cur = '';
  for (const ch of s) {
    if (q) {
      cur += ch;
      if (ch === q) q = '';
      continue;
    }
    if (ch === '"' || ch === "'") { q = ch; cur += ch; continue; }
    if (ch === '(' || ch === '{') depth++;
    if (ch === ')' || ch === '}') depth--;
    if ((ch === ',' || ch === ';' || ch === '؛' || ch === '،') && depth === 0) { out.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim() !== '' || out.length) out.push(cur.trim());
  return out;
}

/** `=NAME(args…)` that is one single call covering the whole text, else null. */
export function parseCall(text: string): { name: string; args: string[] } | null {
  const m = /^=\s*([A-Za-z_][A-Za-z0-9_.]*)\s*\(/.exec(text.trim());
  if (!m) return null;
  const t = text.trim();
  const open = m[0].length - 1;
  let depth = 0;
  let q = '';
  let close = -1;
  for (let i = open; i < t.length; i++) {
    const ch = t[i];
    if (q) { if (ch === q) q = ''; continue; }
    if (ch === '"' || ch === "'") { q = ch; continue; }
    if (ch === '(') depth++;
    if (ch === ')') { depth--; if (depth === 0) { close = i; break; } }
  }
  if (close < 0) {
    // unfinished while typing: =SUM(A1:A3
    if (depth > 0) return { name: m[1].toUpperCase(), args: splitArgs(t.slice(open + 1)) };
    return null;
  }
  if (t.slice(close + 1).trim() !== '') return null;
  return { name: m[1].toUpperCase(), args: splitArgs(t.slice(open + 1, close)) };
}

/** Parameter list of a function: from its documentation, else from the old hint, else generic from the min/max argument count. */
export function paramsOf(name: string, doc?: FnDoc): ParamInfo[] {
  const d = doc ?? docOf(name);
  if (d && d.params.length) {
    return d.params.map((p) => {
      const h = paramHelp(p);
      return { name: p.name, optional: !!p.optional, variadic: !!p.variadic, en: h?.[0], fa: h?.[1] };
    });
  }
  const f = FUNCS[name];
  if (!f) return [{ name: 'value1', optional: false, variadic: true }];
  const [min, max] = f;
  const n = max < 0 ? Math.max(min, 1) : max;
  return Array.from({ length: n }, (_, i) => ({ name: `value${n > 1 || max < 0 ? i + 1 : ''}`, optional: i >= min, variadic: max < 0 && i === n - 1 }));
}

export function buildCall(name: string, args: string[]): string {
  const a = [...args];
  while (a.length && a[a.length - 1].trim() === '') a.pop();
  return `=${name}(${a.join(', ')})`;
}

/** The innermost call that is still open at the end of the text, and which argument you are typing: `=IF(A1>1, SUM(B1,` → SUM, 1. */
export function openCall(text: string): { name: string; arg: number } | null {
  const stack: { name: string; arg: number }[] = [];
  let q = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === q) q = ''; continue; }
    if (ch === '"' || ch === "'") { q = ch; continue; }
    if (ch === '(') {
      const m = /([A-Za-z_][A-Za-z0-9_.]*)$/.exec(text.slice(0, i));
      stack.push({ name: m ? m[1].toUpperCase() : '', arg: 0 });
    } else if (ch === ')') stack.pop();
    else if ((ch === ',' || ch === ';') && stack.length) stack[stack.length - 1].arg++;
  }
  for (let i = stack.length - 1; i >= 0; i--) if (stack[i].name) return stack[i];
  return null;
}
