import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sampleTree, solveTree, sweepProbability, treeSvg, withProbability, allNodes, type TreeDef, type TreeNode, type TreeEdge } from '../src/core/mcdm/decisionTree';

let n = 0;
const id = () => 'x' + n++;
const end = (label: string, payoff: number): TreeNode => ({ id: id(), kind: 'end', label, payoff, edges: [] });
const edge = (label: string, to: TreeNode, extra: Partial<TreeEdge> = {}): TreeEdge => ({ id: id(), label, to, ...extra });
const chance = (label: string, edges: TreeEdge[]): TreeNode => ({ id: id(), kind: 'chance', label, edges });
const decision = (label: string, edges: TreeEdge[]): TreeNode => ({ id: id(), kind: 'decision', label, edges });
const near = (a: number, b: number, e = 1e-9) => assert.ok(Math.abs(a - b) <= e, `${a} vs ${b}`);

test('EMV roll-back: textbook plant-size example by hand', () => {
  const t = sampleTree(false);
  const s = solveTree(t);
  // large: .55*200 + .45*(-80) = 74 ; small: .55*90 + .45*20 = 58.5 ; nothing: 0
  near(s.value.get(t.root.edges[0].to.id)!, 74);
  near(s.value.get(t.root.edges[1].to.id)!, 58.5);
  near(s.value.get(t.root.id)!, 74);
  assert.deepEqual(s.best.get(t.root.id), [t.root.edges[0].id]);
  assert.equal(s.issues.length, 0);
  // risk profile of the optimal policy: 200 w.p. .55, -80 w.p. .45
  assert.equal(s.outcomes.length, 2);
  near(s.stats!.mean, 74); near(s.stats!.min, -80); near(s.stats!.max, 200); near(s.stats!.pBad, 0.45);
  near(s.stats!.sd, Math.sqrt(0.55 * (200 - 74) ** 2 + 0.45 * (-80 - 74) ** 2), 1e-9);
});

test('edge costs, two stages and minimisation', () => {
  // survey costs 10 and says "good" (.6) or "bad" (.4); then decide. Without survey: gamble .5 of 100 / -40.
  const gamble = (a: number) => chance('g', [edge('win', end('w', 100), { p: a }), edge('lose', end('l', -40), { p: 1 - a })]);
  const t: TreeDef = { goal: 'max', root: decision('d', [
    edge('no survey', gamble(0.5)),
    edge('survey', chance('s', [
      edge('good', decision('after good', [edge('go', gamble(0.9)), edge('stop', end('s0', 0))]), { p: 0.6 }),
      edge('bad', decision('after bad', [edge('go', gamble(0.1)), edge('stop', end('s0', 0))]), { p: 0.4 }),
    ]), { value: -10 }),
  ]) };
  const s = solveTree(t);
  // no survey: 30 ; survey: -10 + .6*(.9*100-.1*40=86) + .4*max(.1*100-.9*40=-26, 0) = -10 + 51.6 = 41.6
  near(s.value.get(t.root.edges[0].to.id)!, 30);
  near(s.value.get(t.root.id)!, 41.6);
  assert.equal(s.best.get(t.root.id)![0], t.root.edges[1].id);
  near(s.mean.get(t.root.id)!, 41.6);
  // minimising costs flips the choice: the same numbers read as costs prefer "no survey"? cost view of payoffs
  const c = solveTree({ ...t, goal: 'min' });
  assert.ok(c.value.get(t.root.id)! <= 30 + 1e-9);
});

test('risk tolerance gives the exponential certainty equivalent', () => {
  const t: TreeDef = { goal: 'max', risk: 100, root: chance('lottery', [edge('hi', end('a', 100), { p: 0.5 }), edge('lo', end('b', 0), { p: 0.5 })]) };
  const s = solveTree(t);
  near(s.value.get(t.root.id)!, -100 * Math.log(0.5 * Math.exp(-1) + 0.5), 1e-9);
  assert.ok(s.value.get(t.root.id)! < 50);
  // the same lottery for costs: certainty equivalent above the mean
  const c = solveTree({ ...t, goal: 'min' });
  near(c.value.get(t.root.id)!, 100 * Math.log(0.5 * Math.exp(1) + 0.5), 1e-9);
  assert.ok(c.value.get(t.root.id)! > 50);
  // a safe 40 beats the gamble for the risk-averse person, not for the neutral one
  const d = (risk: number | null): TreeDef => ({ goal: 'max', risk, root: decision('d', [edge('safe', end('s', 40)), edge('gamble', chance('c', [edge('hi', end('a', 100), { p: 0.5 }), edge('lo', end('b', 0), { p: 0.5 })]))]) });
  const A = d(100), B = d(null);
  assert.equal(solveTree(A).best.get(A.root.id)![0], A.root.edges[0].id);
  assert.equal(solveTree(B).best.get(B.root.id)![0], B.root.edges[1].id);
});

test('probabilities: checked, normalised, ties and empty nodes reported', () => {
  const t = decision('d', [edge('a', chance('c', [edge('x', end('x', 10), { p: 2 }), edge('y', end('y', 0), { p: 2 })])), edge('b', end('b', 5))]);
  const s = solveTree({ goal: 'max', root: t });
  assert.ok(s.issues.some((i) => i.msg.startsWith('sum:4')));
  near(s.value.get(t.id)!, 5); // normalised: EMV 5, ties with b
  assert.equal(s.best.get(t.id)!.length, 2);
  const bad = solveTree({ goal: 'max', root: chance('c', [edge('x', end('x', 1)), edge('y', end('y', 2), { p: 1 })]) });
  assert.ok(bad.issues.some((i) => i.msg === 'bad-probability'));
  const empty = solveTree({ goal: 'max', root: decision('d', []) });
  assert.ok(empty.issues.some((i) => i.msg === 'no-branches'));
});

test('probability sweep finds the break-even', () => {
  const t = decision('d', [edge('safe', end('s', 40)), edge('gamble', chance('c', [edge('hi', end('a', 100), { p: 0.5 }), edge('lo', end('b', 0), { p: 0.5 })]))]);
  const tree: TreeDef = { goal: 'max', root: t };
  const hi = t.edges[1].to.edges[0];
  const sw = sweepProbability(tree, t.edges[1].to.id, hi.id, 20);
  assert.equal(sw.points.length, 21);
  assert.equal(sw.switches.length, 1);
  near(sw.switches[0], 0.4, 1e-6); // 100p = 40
  const w = withProbability(tree, t.edges[1].to.id, hi.id, 0.7);
  near(w.root.edges[1].to.edges[1].p!, 0.3);
  assert.equal(tree.root.edges[1].to.edges[0].p, 0.5, 'input is not modified');
});

test('drawing: valid svg, escapes text, one thick line per policy edge', () => {
  const t = sampleTree(false);
  t.root.label = 'A <b> & "c"';
  const s = solveTree(t);
  const svg = treeSvg(t, s);
  assert.match(svg, /^<svg /);
  assert.ok(!svg.includes('<b>'));
  assert.ok(svg.includes('A &lt;b&gt; &amp; &quot;c&quot;'));
  assert.equal((svg.match(/stroke-width="2.6"/g) ?? []).length, s.policy.size);
  assert.equal(allNodes(t.root).length, 1 + 3 + 2 + 2); // decision, 3 options (2 leaves + a market chance node twice), end nodes
});

import { treeEvpi, treeOutcomesTable, treeReportHtml } from '../src/core/mcdm/decisionTree';

test('EVPI: a single gamble, the shared market event, independent events, minimisation', () => {
  const g: TreeDef = { goal: 'max', root: decision('d', [edge('safe', end('s', 40)), edge('gamble', chance('c', [edge('hi', end('a', 100), { p: 0.5 }), edge('lo', end('b', 0), { p: 0.5 })]))]) };
  const e = treeEvpi(g)!;
  near(e.emv, 50); near(e.perfect, 70); near(e.evpi, 20); assert.equal(e.events, 1);
  // the sample has "Market" under both plants: one event, so with perfect information: .55*200 + .45*max(-80,20,0)=119
  const sm = sampleTree(false);
  const es = treeEvpi(sm)!;
  assert.equal(es.events, 1);
  near(es.perfect, 0.55 * 200 + 0.45 * 20); near(es.emv, 74); near(es.evpi, 0.55 * 200 + 0.45 * 20 - 74);
  // independent events (different names) are enumerated separately
  const two: TreeDef = { goal: 'max', root: decision('d', [
    edge('a', chance('X', [edge('1', end('x', 10), { p: 0.5 }), edge('0', end('x0', 0), { p: 0.5 })])),
    edge('b', chance('Y', [edge('1', end('y', 10), { p: 0.5 }), edge('0', end('y0', 0), { p: 0.5 })])),
  ]) };
  const e2 = treeEvpi(two)!;
  assert.equal(e2.events, 2); near(e2.emv, 5); near(e2.perfect, 7.5); near(e2.evpi, 2.5);
  // costs: perfect information lowers the expected cost, EVPI stays non-negative
  const c: TreeDef = { goal: 'min', root: g.root };
  assert.ok(treeEvpi(c)!.evpi >= -1e-9);
  assert.equal(treeEvpi({ goal: 'max', root: chance('c', [edge('x', end('x', 1))]) }), null); // missing probability
  assert.equal(treeEvpi({ goal: 'max', root: decision('d', []) }), null);
});

test('report section and outcomes table', () => {
  const t = sampleTree(false);
  const s = solveTree(t);
  const html = treeReportHtml('Plant <size>', t, s, false);
  assert.ok(html.includes('Plant &lt;size&gt;'));
  assert.match(html, /<svg /);
  assert.match(html, /EVPI/);
  const tb = treeOutcomesTable('Outcomes', s, false);
  assert.equal(tb.rows.length, 2);
  near(tb.rows.reduce((a, r) => a + (r[1] as number), 0), 1);
});

import { Workbook, newSheet, setCells } from '../src/core/sheet';
import { Engine } from '../src/core/engine';
import { setSqlDecisions, mcdmSqlFunctions } from '../src/core/mcdm/sqlFuncs';
import { blankDecision } from '../src/core/mcdm/decision';
import { emvOf, certaintyEquivalent, matrixEvpi, treeFunction } from '../src/core/mcdm/decisionTree';
import { createNodeDriver } from './nodeDriver';

const cell = (f: string, cells: [number, number, string][] = []) => {
  const sh = setCells(newSheet('s', 'S'), ([...cells, [0, 8, f]] as [number, number, string][]).map(([r, c, raw]) => ({ r, c, raw })));
  const v = new Workbook([sh]).get(0, 0, 8);
  return v && typeof v === 'object' && 'code' in (v as object) ? (v as { code: string }).code : v;
};

test('EMV, CERTAINTY_EQ and EVPI on ranges; bad input gives #VALUE!', () => {
  const data: [number, number, string][] = [[0, 0, '100'], [1, 0, '0'], [0, 1, '1'], [1, 1, '1'], [0, 2, '40'], [1, 2, '40'], [0, 3, '0'], [1, 3, '100']];
  near(cell('=EMV(A1:A2,B1:B2)', data) as number, 50);
  near(cell('=CERTAINTY_EQ(A1:A2,B1:B2,100)', data) as number, -100 * Math.log(0.5 * Math.exp(-1) + 0.5), 1e-9);
  assert.ok((cell('=CERTAINTY_EQ(A1:A2,B1:B2,100,"min")', data) as number) > 50);
  // rows = actions (safe 40/40, gamble 100/0), columns = states: here the two states are columns A and B? use a 2x2 block
  const m: [number, number, string][] = [[0, 0, '40'], [0, 1, '40'], [1, 0, '100'], [1, 1, '0'], [5, 0, '0.5'], [5, 1, '0.5']];
  near(cell('=EVPI(A1:B2,A6:B6)', m) as number, 20);
  assert.equal(cell('=EMV(A1:A2,B1:B1)', data), '#VALUE!');
  assert.equal(cell('=CERTAINTY_EQ(A1:A2,B1:B2,0)', data), '#VALUE!');
  near(emvOf([1, 2, 3], [1, 1, 2]), 2.25);
  near(certaintyEquivalent([100, 0], [0.5, 0.5], 1e9), 50, 1e-3);
  near(matrixEvpi([[40, 40], [100, 0]], [0.5, 0.5], 'max'), 20);
});

test('TREE_* functions in sheets and SQL read the saved decision tree', async () => {
  const d = { ...blankDecision('Plant size'), tree: sampleTree(false) };
  setSqlDecisions([d]);
  near(treeFunction('plant size', 'emv') as number, 74);
  assert.equal(treeFunction('Plant size', 'best'), 'Large plant');
  near(treeFunction('Plant size', 'evpi') as number, 0.55 * 200 + 0.45 * 20 - 74);
  near(treeFunction('Plant size', 'stat', 'loss') as number, 0.45);
  near(treeFunction('Plant size', 'node', 'Market') as number, 74); // first node with that name
  assert.throws(() => treeFunction('Plant size', 'node', 'Large plant'), /no node named/);
  assert.throws(() => treeFunction('nope', 'emv'), /no decision tree/);
  assert.equal(cell('=TREE_BEST("Plant size")'), 'Large plant');
  near(cell('=TREE_EMV("plant size")') as number, 74);
  assert.equal(cell('=TREE_EMV("nope")'), '#VALUE!');
  const e = new Engine(createNodeDriver);
  const r = await e.run("SELECT TREE_EMV('Plant size'), TREE_BEST('Plant size'), TREE_STAT('Plant size','loss')", [], 1);
  near(r.rows[0][0] as number, 74); assert.equal(r.rows[0][1], 'Large plant'); near(r.rows[0][2] as number, 0.45);
  assert.ok(mcdmSqlFunctions([], [d]).some((f) => f.name === 'TREE_EVPI'));
  setSqlDecisions([]);
});
