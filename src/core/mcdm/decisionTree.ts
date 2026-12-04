// Decision trees under risk: decision nodes (you choose), chance nodes (probabilities), end nodes (payoff).
// Roll-back gives the expected monetary value (EMV) of every node and the best choice at every decision node; an
// optional exponential risk tolerance R turns the roll-back into certainty equivalents (risk-averse), which — because
// the exponential utility has the "delta property" — still adds up along edge costs. Also: risk profile of the
// optimal policy, a drawing, and a probability sweep that finds where the best choice changes.

export interface TreeEdge { id: string; label: string; /** probability, chance nodes only */ p?: number | null; /** cash flow of taking this branch (cost negative for goal "max") */ value?: number; to: TreeNode }
export interface TreeNode { id: string; kind: 'decision' | 'chance' | 'end'; label: string; /** end nodes: payoff at the end of the path */ payoff?: number; edges: TreeEdge[] }
export interface TreeDef {
  root: TreeNode;
  /** max = payoffs are profits; min = payoffs are costs */
  goal: 'max' | 'min';
  /** exponential risk tolerance R (same unit as payoffs); null / missing = risk neutral (EMV) */
  risk?: number | null;
  unit?: string;
}

export const newTreeId = (): string => 't_' + Math.random().toString(36).slice(2, 9);

export interface TreeIssue { level: 'error' | 'warning'; node: string; msg: string }
export interface Outcome { path: string[]; payoff: number; prob: number }
export interface TreeSolution {
  /** rolled-back value of every node (EMV, or certainty equivalent when risk is set) */
  value: Map<string, number>;
  /** risk-neutral expected value of every node when the optimal policy is followed */
  mean: Map<string, number>;
  /** decision node → all best edge ids (ties) */
  best: Map<string, string[]>;
  /** edges of the optimal policy (first best at each decision node, all branches at chance nodes) */
  policy: Set<string>;
  /** probabilities actually used (normalised) */
  prob: Map<string, number>;
  issues: TreeIssue[];
  outcomes: Outcome[];
  truncated: boolean;
  stats: { mean: number; sd: number; min: number; max: number; pBad: number } | null;
}

const EPS = 1e-9;
const same = (a: number, b: number) => Math.abs(a - b) <= EPS * Math.max(1, Math.abs(a), Math.abs(b));

export function solveTree(t: TreeDef): TreeSolution {
  const s = t.goal === 'min' ? -1 : 1;
  const R = t.risk && t.risk > 0 && Number.isFinite(t.risk) ? t.risk : null;
  const value = new Map<string, number>(), mean = new Map<string, number>();
  const best = new Map<string, string[]>(), prob = new Map<string, number>();
  const issues: TreeIssue[] = [];
  const policy = new Set<string>();
  const ev = (e: TreeEdge) => (typeof e.value === 'number' && Number.isFinite(e.value) ? e.value : 0);

  // work in "profit space": multiply payoffs and edge values by s, always maximise
  const roll = (n: TreeNode): number => {
    if (n.kind === 'end' || n.edges.length === 0) {
      if (n.kind !== 'end') issues.push({ level: 'error', node: n.id, msg: 'no-branches' });
      if (n.kind === 'end' && !(typeof n.payoff === 'number' && Number.isFinite(n.payoff))) issues.push({ level: 'warning', node: n.id, msg: 'no-payoff' });
      const v = s * (typeof n.payoff === 'number' && Number.isFinite(n.payoff) ? n.payoff : 0);
      value.set(n.id, s * v);
      return v;
    }
    const vals = n.edges.map((e) => s * ev(e) + roll(e.to));
    let v: number;
    if (n.kind === 'decision') {
      const m = Math.max(...vals);
      best.set(n.id, n.edges.filter((_, i) => same(vals[i], m)).map((e) => e.id));
      v = m;
    } else {
      const raw = n.edges.map((e) => (typeof e.p === 'number' && Number.isFinite(e.p) && e.p >= 0 ? e.p : NaN));
      if (raw.some(Number.isNaN)) issues.push({ level: 'error', node: n.id, msg: 'bad-probability' });
      const ok = raw.map((p) => (Number.isNaN(p) ? 0 : p));
      const sum = ok.reduce((a, b) => a + b, 0);
      if (sum <= 0) { issues.push({ level: 'error', node: n.id, msg: 'zero-probability' }); }
      else if (Math.abs(sum - 1) > 1e-6 && !raw.some(Number.isNaN)) issues.push({ level: 'warning', node: n.id, msg: `sum:${+sum.toFixed(6)}` });
      const p = ok.map((x) => (sum > 0 ? x / sum : 0));
      n.edges.forEach((e, i) => prob.set(e.id, p[i]));
      if (R === null) v = vals.reduce((a, x, i) => a + p[i] * x, 0);
      else {
        // certainty equivalent for exponential utility, computed stably around the maximum
        const m = Math.max(...vals);
        v = m - R * Math.log(vals.reduce((a, x, i) => a + p[i] * Math.exp(-(x - m) / R), 0));
      }
    }
    value.set(n.id, s * v);
    return v;
  };
  roll(t.root);

  // policy, risk-neutral means and the distribution of the total payoff
  const outcomes: Outcome[] = [];
  let truncated = false;
  const walk = (n: TreeNode, acc: number, p: number, path: string[]): number => {
    if (n.kind === 'end' || n.edges.length === 0) {
      const pay = acc + (typeof n.payoff === 'number' && Number.isFinite(n.payoff) ? n.payoff : 0);
      if (outcomes.length < 5000) outcomes.push({ path: [...path, n.label], payoff: pay, prob: p }); else truncated = true;
      const m = typeof n.payoff === 'number' && Number.isFinite(n.payoff) ? n.payoff : 0;
      mean.set(n.id, m);
      return m;
    }
    let m = 0;
    if (n.kind === 'decision') {
      const e = n.edges.find((x) => x.id === best.get(n.id)![0])!;
      policy.add(e.id);
      m = ev(e) + walk(e.to, acc + ev(e), p, [...path, e.label]);
    } else {
      for (const e of n.edges) {
        const q = prob.get(e.id) ?? 0;
        policy.add(e.id);
        m += q * (ev(e) + walk(e.to, acc + ev(e), p * q, [...path, e.label]));
      }
    }
    mean.set(n.id, m);
    return m;
  };
  walk(t.root, 0, 1, []);
  // nodes that are not on the policy still get a risk-neutral mean (their own best/expected value), for the drawing
  const fill = (n: TreeNode): number => {
    if (mean.has(n.id)) { n.edges.forEach((e) => fill(e.to)); return mean.get(n.id)!; }
    let m: number;
    if (n.kind === 'end' || n.edges.length === 0) m = typeof n.payoff === 'number' && Number.isFinite(n.payoff) ? n.payoff : 0;
    else if (n.kind === 'decision') { const vs = n.edges.map((e) => ev(e) + fill(e.to)); m = s > 0 ? Math.max(...vs) : Math.min(...vs); }
    else m = n.edges.reduce((a, e) => a + (prob.get(e.id) ?? 0) * (ev(e) + fill(e.to)), 0);
    mean.set(n.id, m);
    return m;
  };
  fill(t.root);

  let stats: TreeSolution['stats'] = null;
  const tp = outcomes.reduce((a, o) => a + o.prob, 0);
  if (outcomes.length && tp > 0) {
    const mu = outcomes.reduce((a, o) => a + o.prob * o.payoff, 0) / tp;
    const vr = outcomes.reduce((a, o) => a + o.prob * (o.payoff - mu) ** 2, 0) / tp;
    const bad = outcomes.filter((o) => (s > 0 ? o.payoff < 0 : o.payoff > 0)).reduce((a, o) => a + o.prob, 0) / tp;
    stats = { mean: mu, sd: Math.sqrt(vr), min: Math.min(...outcomes.map((o) => o.payoff)), max: Math.max(...outcomes.map((o) => o.payoff)), pBad: bad };
  }
  return { value, mean, best, policy, prob, issues, outcomes, truncated, stats };
}

/** Finds a node (and its parent edge) by id. */
export function findNode(root: TreeNode, id: string): TreeNode | null {
  if (root.id === id) return root;
  for (const e of root.edges) { const r = findNode(e.to, id); if (r) return r; }
  return null;
}
export function allNodes(root: TreeNode): TreeNode[] {
  return [root, ...root.edges.flatMap((e) => allNodes(e.to))];
}
export function cloneTree<T>(x: T): T { return JSON.parse(JSON.stringify(x)) as T; }

export interface SweepPoint { p: number; value: number; choice: string[] }
export interface TreeSweep { points: SweepPoint[]; /** values of p where the best choice at the root changes */ switches: number[] }
/** Sets the probability of one edge of a chance node to p (the other edges share 1 − p in their original proportions) and re-solves. */
export function withProbability(t: TreeDef, nodeId: string, edgeId: string, p: number): TreeDef {
  const c = cloneTree(t);
  const n = findNode(c.root, nodeId);
  if (!n || n.kind !== 'chance') return c;
  const others = n.edges.filter((e) => e.id !== edgeId);
  const base = others.reduce((a, e) => a + (typeof e.p === 'number' && e.p > 0 ? e.p : 0), 0);
  for (const e of n.edges) {
    if (e.id === edgeId) e.p = p;
    else e.p = base > 0 ? ((typeof e.p === 'number' && e.p > 0 ? e.p : 0) / base) * (1 - p) : (1 - p) / others.length;
  }
  return c;
}
/** Sweeps one probability from 0 to 1 and reports the root value and best root choice(s); switch points are found by bisection. */
export function sweepProbability(t: TreeDef, nodeId: string, edgeId: string, steps = 20): TreeSweep {
  const at = (p: number): SweepPoint => {
    const sol = solveTree(withProbability(t, nodeId, edgeId, p));
    return { p, value: sol.value.get(t.root.id) ?? 0, choice: sol.best.get(t.root.id) ?? [] };
  };
  const key = (c: string[]) => c.join('|');
  const points = Array.from({ length: steps + 1 }, (_, i) => at(i / steps));
  const switches: number[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    if (key(points[i].choice) === key(points[i + 1].choice)) continue;
    let lo = points[i].p, hi = points[i + 1].p;
    const kLo = key(points[i].choice);
    for (let k = 0; k < 40; k++) { const mid = (lo + hi) / 2; if (key(at(mid).choice) === kLo) lo = mid; else hi = mid; }
    switches.push((lo + hi) / 2);
  }
  // a tie exactly on a grid point shows up as two changes at the same place
  const merged = switches.filter((x, i) => i === 0 || Math.abs(x - switches[i - 1]) > 1e-6);
  return { points, switches: merged };
}

// ---------------------------------------------------------------------------------------------- drawing

const esc = (x: string) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmt = (x: number) => (Number.isInteger(x) ? String(x) : String(+x.toFixed(2)));

/** The tree as an SVG string (left to right); the optimal policy is drawn thick. */
export function treeSvg(t: TreeDef, sol: TreeSolution, o: { dark?: boolean } = {}): string {
  const GX = 190, GY = 56, PAD = 24;
  const pos = new Map<string, { x: number; y: number }>();
  let leaf = 0, maxD = 0;
  const lay = (n: TreeNode, d: number): number => {
    maxD = Math.max(maxD, d);
    let y: number;
    if (n.edges.length === 0) y = leaf++;
    else { const ys = n.edges.map((e) => lay(e.to, d + 1)); y = (Math.min(...ys) + Math.max(...ys)) / 2; }
    pos.set(n.id, { x: d, y });
    return y;
  };
  lay(t.root, 0);
  const W = PAD * 2 + maxD * GX + 150, H = PAD * 2 + Math.max(0, leaf - 1) * GY + 24;
  const ink = o.dark ? '#e6e6e6' : '#222', mute = o.dark ? '#9aa' : '#667', hi = o.dark ? '#5fb3ff' : '#0b6bcb';
  const X = (n: TreeNode) => PAD + pos.get(n.id)!.x * GX;
  const Y = (n: TreeNode) => PAD + 12 + pos.get(n.id)!.y * GY;
  const parts: string[] = [];
  const draw = (n: TreeNode) => {
    for (const e of n.edges) {
      const on = sol.policy.has(e.id);
      const x1 = X(n) + 12, y1 = Y(n), x2 = X(e.to) - 12, y2 = Y(e.to), mx = (x1 + x2) / 2;
      parts.push(`<path d="M${x1} ${y1} C${mx} ${y1} ${mx} ${y2} ${x2} ${y2}" fill="none" stroke="${on ? hi : mute}" stroke-width="${on ? 2.6 : 1.2}"${on ? '' : ' stroke-dasharray="4 3"'}/>`);
      const lab = [e.label, n.kind === 'chance' ? `p=${fmt(sol.prob.get(e.id) ?? 0)}` : '', typeof e.value === 'number' && e.value !== 0 ? `(${e.value > 0 ? '+' : ''}${fmt(e.value)})` : ''].filter(Boolean).join(' ');
      parts.push(`<text x="${mx}" y="${(y1 + y2) / 2 - 5}" text-anchor="middle" font-size="11" fill="${ink}">${esc(lab)}</text>`);
      draw(e.to);
    }
    const x = X(n), y = Y(n);
    const v = sol.value.get(n.id);
    const shape = n.kind === 'decision' ? `<rect x="${x - 11}" y="${y - 11}" width="22" height="22" fill="${o.dark ? '#223' : '#fff'}" stroke="${ink}" stroke-width="1.6"/>`
      : n.kind === 'chance' ? `<circle cx="${x}" cy="${y}" r="11" fill="${o.dark ? '#223' : '#fff'}" stroke="${ink}" stroke-width="1.6"/>`
      : `<path d="M${x - 10} ${y} L${x + 4} ${y - 9} L${x + 4} ${y + 9} Z" fill="${ink}"/>`;
    parts.push(shape);
    const txt = n.kind === 'end' ? `${esc(n.label)}: ${fmt(n.payoff ?? 0)}` : `${esc(n.label)}${v === undefined ? '' : ` = ${fmt(v)}`}`;
    parts.push(`<text x="${n.kind === 'end' ? x + 10 : x}" y="${n.kind === 'end' ? y + 4 : y - 16}" text-anchor="${n.kind === 'end' ? 'start' : 'middle'}" font-size="12" font-weight="600" fill="${ink}">${txt}</text>`);
  };
  draw(t.root);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" font-family="sans-serif">${parts.join('')}</svg>`;
}

/** A classic starting point: build a large or small plant, or survey first. */
export function sampleTree(fa: boolean): TreeDef {
  const L = (en: string, f: string) => (fa ? f : en);
  const end = (label: string, payoff: number): TreeNode => ({ id: newTreeId(), kind: 'end', label, payoff, edges: [] });
  const edge = (label: string, to: TreeNode, extra: Partial<TreeEdge> = {}): TreeEdge => ({ id: newTreeId(), label, to, ...extra });
  const market = (hi: number, lo: number, ph: number): TreeNode => ({ id: newTreeId(), kind: 'chance', label: L('Market', 'بازار'), edges: [edge(L('High demand', 'تقاضای زیاد'), end(L('Profit', 'سود'), hi), { p: ph }), edge(L('Low demand', 'تقاضای کم'), end(L('Profit', 'سود'), lo), { p: 1 - ph })] });
  return {
    goal: 'max', risk: null, unit: L('million', 'میلیون'),
    root: {
      id: newTreeId(), kind: 'decision', label: L('Plant size', 'اندازهٔ کارخانه'),
      edges: [
        edge(L('Large plant', 'کارخانهٔ بزرگ'), market(200, -80, 0.55)),
        edge(L('Small plant', 'کارخانهٔ کوچک'), market(90, 20, 0.55)),
        edge(L('Do nothing', 'هیچ‌کاری نکن'), end(L('No change', 'بدون تغییر'), 0)),
      ],
    },
  };
}

// ------------------------------------------------------------------------------ value of perfect information

export interface Evpi { perfect: number; emv: number; evpi: number; events: number }
/**
 * Expected value of perfect information: how much the best policy would be worth if every uncertain event were known
 * before deciding, minus the value of the best policy now (risk neutral). Chance nodes with the same name, the same
 * branch names and the same probabilities are ONE event (e.g. “Market” under two different options); other chance
 * nodes are independent events. Returns null when there are problems in the tree or too many combinations (> 50 000).
 */
export function treeEvpi(t: TreeDef): Evpi | null {
  const sol = solveTree({ ...t, risk: null });
  if (sol.issues.some((i) => i.level === 'error')) return null;
  const chances = allNodes(t.root).filter((n) => n.kind === 'chance' && n.edges.length > 0);
  const groups = new Map<string, TreeNode[]>();
  for (const n of chances) {
    const key = n.label + '|' + n.edges.map((e) => `${e.label}@${(sol.prob.get(e.id) ?? 0).toFixed(6)}`).join(';');
    (groups.get(key) ?? groups.set(key, []).get(key)!).push(n);
  }
  const vars = [...groups.values()];
  let combos = 1;
  for (const g of vars) { combos *= g[0].edges.length; if (combos > 50_000) return null; }
  const groupOf = new Map<string, number>();
  vars.forEach((g, i) => g.forEach((n) => groupOf.set(n.id, i)));
  const s = t.goal === 'min' ? -1 : 1;
  const ev = (e: TreeEdge) => (typeof e.value === 'number' && Number.isFinite(e.value) ? e.value : 0);
  const pay = (n: TreeNode) => (typeof n.payoff === 'number' && Number.isFinite(n.payoff) ? n.payoff : 0);
  const val = (n: TreeNode, pick: number[]): number => {
    if (n.kind === 'end' || n.edges.length === 0) return pay(n);
    if (n.kind === 'chance') { const e = n.edges[pick[groupOf.get(n.id)!]]; return ev(e) + val(e.to, pick); }
    const vs = n.edges.map((e) => ev(e) + val(e.to, pick));
    return s > 0 ? Math.max(...vs) : Math.min(...vs);
  };
  const pick = vars.map(() => 0);
  let perfect = 0;
  for (let k = 0; k < combos; k++) {
    let rem = k, w = 1;
    for (let i = vars.length - 1; i >= 0; i--) {
      const m = vars[i][0].edges.length;
      pick[i] = rem % m; rem = Math.floor(rem / m);
      w *= sol.prob.get(vars[i][0].edges[pick[i]].id) ?? 0;
    }
    if (w > 0) perfect += w * val(t.root, pick);
  }
  const emv = sol.value.get(t.root.id) ?? 0;
  return { perfect, emv, evpi: s * (perfect - emv), events: vars.length };
}

// ------------------------------------------------------------------------------------------------ outputs

const eh = (x: string) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const r3 = (x: number) => String(+x.toFixed(3));

/** Report section: result sentence, the drawing, risk profile and the outcomes table. */
export function treeReportHtml(name: string, t: TreeDef, sol: TreeSolution, fa: boolean): string {
  const L = (en: string, f: string) => (fa ? f : en);
  const root = t.root.id;
  const best = (sol.best.get(root) ?? []).map((id) => { for (const n of allNodes(t.root)) for (const e of n.edges) if (e.id === id) return e.label; return id; });
  const unit = t.unit ? ` ${eh(t.unit)}` : '';
  const risky = !!t.risk && t.risk > 0;
  const ep = treeEvpi(t);
  const rows = sol.outcomes.slice(0, 60).map((o) => `<tr><td>${eh(o.path.join(' → '))}</td><td>${r3(o.prob)}</td><td>${r3(o.payoff)}</td></tr>`).join('');
  return [
    `<h2>${eh(name)}</h2>`,
    `<p>${L('Best first choice', 'بهترین انتخاب اول')}: <b>${best.length ? eh(best.join(L(' or ', ' یا '))) : '–'}</b> — ${risky ? L('certainty equivalent', 'معادل قطعی') : L('expected value (EMV)', 'امید ریاضی (EMV)')} <b>${r3(sol.value.get(root) ?? 0)}</b>${unit}.</p>`,
    sol.stats ? `<p>${L('Risk profile of the best policy: mean', 'نیمرخ ریسک بهترین راهبرد: میانگین')} ${r3(sol.stats.mean)}, ${L('std. dev.', 'انحراف معیار')} ${r3(sol.stats.sd)}, ${L('worst', 'بدترین')} ${r3(t.goal === 'max' ? sol.stats.min : sol.stats.max)}, ${L('best', 'بهترین')} ${r3(t.goal === 'max' ? sol.stats.max : sol.stats.min)}, ${L('probability of a bad result', 'احتمال نتیجهٔ بد')} ${r3(sol.stats.pBad * 100)}%.</p>` : '',
    ep ? `<p>${L('Expected value of perfect information (EVPI)', 'ارزش اطلاعات کامل (EVPI)')}: <b>${r3(ep.evpi)}</b>${unit}.</p>` : '',
    treeSvg(t, sol),
    rows ? `<table border="1" cellpadding="4" style="border-collapse:collapse"><thead><tr><th>${L('Path', 'مسیر')}</th><th>${L('Probability', 'احتمال')}</th><th>${L('Payoff', 'سود/هزینه')}</th></tr></thead><tbody>${rows}</tbody></table>` : '',
  ].join('\n');
}

/** Outcomes of the best policy as a data table (path, probability, payoff). */
export function treeOutcomesTable(name: string, sol: TreeSolution, fa: boolean): { name: string; columns: { name: string; type: 'text' | 'real' }[]; rows: (string | number)[][] } {
  return {
    name,
    columns: [{ name: fa ? 'مسیر' : 'Path', type: 'text' }, { name: fa ? 'احتمال' : 'Probability', type: 'real' }, { name: fa ? 'سود/هزینه' : 'Payoff', type: 'real' }],
    rows: sol.outcomes.map((o) => [o.path.join(' → '), o.prob, o.payoff]),
  };
}

// ---------------------------------------------------------------------------- functions for sheets and SQL

/** Expected value Σ p·v (probabilities are scaled to add up to 1). */
export function emvOf(values: number[], probs: number[]): number {
  if (values.length === 0 || values.length !== probs.length || probs.some((p) => !(p >= 0))) throw new Error('EMV: values and probabilities must have the same count, probabilities ≥ 0');
  const sum = probs.reduce((a, b) => a + b, 0);
  if (!(sum > 0)) throw new Error('EMV: the probabilities add up to 0');
  return values.reduce((a, v, i) => a + v * (probs[i] / sum), 0);
}
/** Certainty equivalent for exponential utility with risk tolerance R (max goal: below the mean; min goal: above it). */
export function certaintyEquivalent(values: number[], probs: number[], R: number, goal: 'max' | 'min' = 'max'): number {
  if (!(R > 0) || !Number.isFinite(R)) throw new Error('CE: the risk tolerance R must be > 0');
  emvOf(values, probs); // validates
  const sum = probs.reduce((a, b) => a + b, 0);
  const sg = goal === 'min' ? -1 : 1;
  const xs = values.map((v) => sg * v);
  const m = Math.max(...xs);
  return sg * (m - R * Math.log(xs.reduce((a, x, i) => a + (probs[i] / sum) * Math.exp(-(x - m) / R), 0)));
}
/** Single-stage EVPI: actions in rows, states in columns, one probability per state. */
export function matrixEvpi(X: number[][], probs: number[], goal: 'max' | 'min' = 'max'): number {
  if (!X.length || X.some((r) => r.length !== probs.length)) throw new Error('EVPI: every action row needs one value per state probability');
  const sg = goal === 'min' ? -1 : 1;
  const sum = probs.reduce((a, b) => a + b, 0);
  if (!(sum > 0) || probs.some((p) => !(p >= 0))) throw new Error('EVPI: bad probabilities');
  const p = probs.map((x) => x / sum);
  const perfect = p.reduce((a, pj, j) => a + pj * Math.max(...X.map((r) => sg * r[j])), 0);
  const now = Math.max(...X.map((r) => r.reduce((a, v, j) => a + p[j] * sg * v, 0)));
  return perfect - now;
}

interface TreeEntry { id: string; name: string; tree: TreeDef }
let registry: TreeEntry[] = [];
/** The saved decision trees the TREE_* functions may refer to (kept up to date by the store). */
export const setTreeRegistry = (list: { id: string; name: string; tree?: TreeDef }[]): void => { registry = list.filter((x): x is TreeEntry => !!x.tree); };

const cache = new WeakMap<TreeDef, { sol: TreeSolution; evpi: Evpi | null }>();
function solved(t: TreeDef) {
  let c = cache.get(t);
  if (!c) { c = { sol: solveTree(t), evpi: null }; c.evpi = treeEvpi(t); cache.set(t, c); }
  return c;
}
const labelOfEdge = (t: TreeDef, id: string): string => { for (const n of allNodes(t.root)) for (const e of n.edges) if (e.id === id) return e.label; return id; };

/** TREE_EMV / TREE_BEST / TREE_EVPI / TREE_STAT / TREE_NODE for a saved tree, by decision name or id. Throws readable errors. */
export function treeFunction(name: string, what: 'emv' | 'best' | 'evpi' | 'stat' | 'node', arg?: string): number | string {
  const key = name.trim().toLowerCase();
  const e = registry.find((x) => x.name.trim().toLowerCase() === key || x.id === name.trim());
  if (!e) throw new Error(`TREE: no decision tree named "${name}"`);
  const { sol, evpi } = solved(e.tree);
  const err = sol.issues.find((i) => i.level === 'error');
  if (err) throw new Error(`TREE: "${e.name}" has problems (${err.msg})`);
  const root = e.tree.root.id;
  if (what === 'emv') return sol.value.get(root) ?? 0;
  if (what === 'best') return (sol.best.get(root) ?? []).map((id) => labelOfEdge(e.tree, id)).join(' / ');
  if (what === 'evpi') { if (!evpi) throw new Error(`TREE: EVPI of "${e.name}" is not available`); return evpi.evpi; }
  if (what === 'node') {
    const n = allNodes(e.tree.root).find((x) => x.label.trim().toLowerCase() === (arg ?? '').trim().toLowerCase());
    if (!n) throw new Error(`TREE: no node named "${arg ?? ''}" in "${e.name}"`);
    return sol.value.get(n.id) ?? 0;
  }
  const st = sol.stats;
  if (!st) throw new Error(`TREE: "${e.name}" has no outcomes`);
  const k = (arg ?? '').trim().toLowerCase();
  const map: Record<string, number> = { mean: st.mean, sd: st.sd, min: st.min, max: st.max, worst: e.tree.goal === 'max' ? st.min : st.max, best: e.tree.goal === 'max' ? st.max : st.min, loss: st.pBad, pbad: st.pBad };
  if (!(k in map)) throw new Error('TREE_STAT: use mean, sd, min, max, worst, best or loss');
  return map[k];
}
