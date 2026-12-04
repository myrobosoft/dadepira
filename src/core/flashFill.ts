// Flash Fill (Ctrl+E): learns a text transformation from the examples typed in a column and applies it to the rest.
// A program is a concatenation of "atoms" (an extraction from one source column: whole value, n-th piece after
// splitting on a delimiter, first / last n characters, digits, letters … in a chosen case) and literal characters.
type CaseMode = 'as' | 'up' | 'low' | 'proper';
interface Atom { key: string; cost: number; get: (src: string[]) => string }

const DELIMS: [string, RegExp][] = [
  ['ws', /\s+/], [',', /,/], [';', /;/], ['-', /-/], ['_', /_/], ['/', /\//], ['.', /\./], ['@', /@/], [':', /:/], ['|', /\|/],
];
const proper = (s: string) => s.toLowerCase().replace(/(^|[\s\-'’.])(\p{L})/gu, (_m, a: string, b: string) => a + b.toUpperCase());
const casing = (s: string, m: CaseMode) => (m === 'up' ? s.toUpperCase() : m === 'low' ? s.toLowerCase() : m === 'proper' ? proper(s) : s);
const CASES: CaseMode[] = ['as', 'up', 'low', 'proper'];

const pieces = (s: string, re: RegExp): string[] => s.split(re).filter((x) => x !== '');

function atomsFor(col: number): Atom[] {
  const out: Atom[] = [];
  const add = (key: string, cost: number, f: (s: string) => string | undefined) =>
    out.push({ key: `${col}:${key}`, cost, get: (src) => f(src[col] ?? '') ?? '' });
  for (const m of CASES) add(`w:${m}`, 1 + (m === 'as' ? 0 : 0.02), (s) => casing(s, m));
  for (const [dn, re] of DELIMS) {
    for (let i = 0; i < 5; i++) for (const m of CASES) add(`sp:${dn}:${i}:${m}`, 1.05 + (m === 'as' ? 0 : 0.02), (s) => { const p = pieces(s, re); return p.length > 1 || i === 0 ? (p[i] === undefined ? undefined : casing(p[i], m)) : undefined; });
    for (let i = 1; i <= 3; i++) for (const m of CASES) add(`sp:${dn}:-${i}:${m}`, 1.06 + (m === 'as' ? 0 : 0.02), (s) => { const p = pieces(s, re); return p.length > 1 && p.length - i >= 0 ? casing(p[p.length - i], m) : undefined; });
    // everything before / after the first delimiter
    for (const m of CASES) {
      add(`bef:${dn}:${m}`, 1.08 + (m === 'as' ? 0 : 0.02), (s) => { const k = s.search(re); return k > 0 ? casing(s.slice(0, k), m) : undefined; });
      add(`aft:${dn}:${m}`, 1.08 + (m === 'as' ? 0 : 0.02), (s) => { const mm = re.exec(s); return mm ? casing(s.slice(mm.index + mm[0].length), m) : undefined; });
    }
    // initial letter of the i-th piece
    for (let i = 0; i < 5; i++) for (const m of ['as', 'up'] as CaseMode[]) add(`ini:${dn}:${i}:${m}`, 1.15, (s) => { const p = pieces(s, re); return p.length > 1 && p[i] ? casing([...p[i]][0], m) : undefined; });
  }
  for (let n = 1; n <= 8; n++) for (const m of ['as', 'up', 'low'] as CaseMode[]) {
    add(`first:${n}:${m}`, 1.3 + (m === 'as' ? 0 : 0.02), (s) => (s.length > n && /\S$/.test(s.slice(0, n)) && /^\S/.test(s) ? casing(s.slice(0, n), m) : undefined));
    add(`last:${n}:${m}`, 1.3 + (m === 'as' ? 0 : 0.02), (s) => (s.length > n && /^\S/.test(s.slice(-n)) && /\S$/.test(s) ? casing(s.slice(-n), m) : undefined));
  }
  add('digits', 1.12, (s) => s.replace(/\D+/g, '') || undefined);
  add('letters', 1.12, (s) => s.replace(/[^\p{L}]+/gu, '') || undefined);
  return out;
}

type Step = { atom: Atom } | { lit: string };
interface Prog { cost: number; steps: Step[] }

const TOP = 25;

function candidates(out: string, atoms: Atom[], row: string[]): Prog[] {
  const vals = atoms.map((a) => a.get(row));
  const best: Prog[][] = Array.from({ length: out.length + 1 }, () => []);
  best[0] = [{ cost: 0, steps: [] }];
  const push = (pos: number, p: Prog) => {
    const l = best[pos];
    l.push(p);
    l.sort((x, y) => x.cost - y.cost);
    if (l.length > TOP) l.length = TOP;
  };
  for (let pos = 0; pos < out.length; pos++) {
    if (!best[pos].length) continue;
    for (let k = 0; k < atoms.length; k++) {
      const v = vals[k];
      if (!v || !out.startsWith(v, pos)) continue;
      for (const p of best[pos]) push(pos + v.length, { cost: p.cost + atoms[k].cost, steps: [...p.steps, { atom: atoms[k] }] });
    }
    for (const p of best[pos]) {
      const ch = out[pos];
      const last = p.steps[p.steps.length - 1];
      if (last && 'lit' in last) push(pos + 1, { cost: p.cost + 1.4, steps: [...p.steps.slice(0, -1), { lit: last.lit + ch }] });
      else push(pos + 1, { cost: p.cost + 1.6, steps: [...p.steps, { lit: ch }] });
    }
  }
  return best[out.length];
}

const run = (p: Prog, row: string[]): string | null => {
  let s = '';
  for (const st of p.steps) {
    if ('lit' in st) s += st.lit;
    else { const v = st.atom.get(row); if (!v) return null; s += v; }
  }
  return s;
};

function learn(src: string[][], tgt: string[], ex: number[]): Prog | null {
  if (!ex.length) return null;
  const width = Math.max(1, ...src.map((r) => r.length));
  const atoms: Atom[] = [];
  for (let c = 0; c < width; c++) atoms.push(...atomsFor(c));
  const order = [...ex].sort((a, b) => tgt[b].length - tgt[a].length); // the longest example constrains the most
  for (const p of candidates(tgt[order[0]], atoms, src[order[0]])) {
    if (!p.steps.some((s) => 'atom' in s)) continue;
    if (ex.every((i) => run(p, src[i]) === tgt[i])) return p;
  }
  return null;
}

/**
 * src[i] = texts of the source columns of row i (nearest column first is NOT assumed: pass them left→right),
 * tgt[i] = current text of the target cell. Rows with a non-empty target are the examples.
 * Returns the new text for every empty target row (null where the pattern does not apply), or null if nothing was learned.
 */
export function flashFill(src: string[][], tgt: string[]): { values: (string | null)[]; examples: number[] } | null {
  let ex = tgt.map((t, i) => (t !== '' && src[i]?.some((x) => x !== '') ? i : -1)).filter((i) => i >= 0);
  let prog = learn(src, tgt, ex);
  if (!prog && ex[0] === 0 && ex.length > 1) { ex = ex.slice(1); prog = learn(src, tgt, ex); } // a header row is not an example
  if (!prog) return null;
  const values = tgt.map((t, i) => (t !== '' || !src[i]?.some((x) => x !== '') ? null : run(prog!, src[i])));
  return { values, examples: ex };
}
