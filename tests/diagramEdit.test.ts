import assert from 'node:assert/strict';
import { test } from 'node:test';
import { alignBoxes, distributeBoxes, snapTo, boxesInRect, copyNodes, pasteNodes, removeNodes } from '../src/core/diagramEdit';
import { parseDiagram, serializeDiagram, layoutDiagram } from '../src/core/diagram';

const B = [{ id: 'a', x: 10, y: 10, w: 40, h: 20 }, { id: 'b', x: 100, y: 50, w: 60, h: 30 }, { id: 'c', x: 300, y: 5, w: 20, h: 20 }];

test('align and distribute', () => {
  assert.deepEqual([...alignBoxes(B, 'left').values()], [[10, 10], [10, 50], [10, 5]]);
  assert.deepEqual(alignBoxes(B, 'right').get('a'), [280, 10]);
  assert.deepEqual(alignBoxes(B, 'centerX').get('c'), [155, 5]);
  assert.deepEqual(alignBoxes(B, 'bottom').get('a'), [10, 60]);
  const d = distributeBoxes(B, 'x');
  // total 10..320 = 310, widths 120 → gap 95
  assert.deepEqual(d.get('b'), [145, 50]); assert.deepEqual(d.get('c'), [300, 5]); assert.deepEqual(d.get('a'), [10, 10]);
  assert.equal(distributeBoxes(B.slice(0, 2), 'x').size, 0);
});

test('snap and marquee', () => {
  assert.equal(snapTo(14, 10), 10); assert.equal(snapTo(15, 10), 20); assert.equal(snapTo(14, 0), 14);
  assert.deepEqual(boxesInRect(B, { x: 0, y: 0, w: 120, h: 60 }).sort(), ['a', 'b']);
  assert.deepEqual(boxesInRect(B, { x: 200, y: 0, w: 50, h: 50 }), []);
});

test('copy / paste keeps inner links, new ids; remove cleans links and groups', () => {
  const d = parseDiagram('flowchart TD\nA[One] --> B[Two]\nB --> C[Three]\nsubgraph G ["Grp"]\nA\nB\nend');
  const clip = copyNodes(d, ['A', 'B']);
  assert.equal(clip.nodes.length, 2); assert.equal(clip.edges.length, 1); assert.equal(clip.groups.length, 1);
  const ids = pasteNodes(d, clip, 20, 20, () => [0, 0]);
  assert.equal(ids.length, 2); assert.equal(d.nodes.length, 5);
  assert.ok(d.edges.some((e) => e.from === ids[0] && e.to === ids[1]));
  assert.equal(d.groups!.length, 2);
  removeNodes(d, ids);
  assert.equal(d.nodes.length, 3); assert.equal(d.edges.length, 2); assert.equal(d.groups!.length, 1);
});

test('manual size round-trips and is used by the layout', () => {
  const d = parseDiagram('flowchart TD\nA[One] --> B[Two]\n%% pos A 10,10\n%% pos B 10,200\n%% size A 200x80');
  assert.equal(d.nodes[0].w, 200);
  const p = layoutDiagram(d).nodes.find((q) => q.node.id === 'A')!;
  assert.equal(p.w, 200); assert.equal(p.h, 80);
  assert.match(serializeDiagram(d), /%% size A 200x80/);
  assert.ok(!/size B/.test(serializeDiagram(d)));
});

import { sidePoint, nearestSide, orthogonalize } from '../src/core/diagram';
test('glued sides, bend points and right-angle routing round-trip', () => {
  const d = parseDiagram('flowchart TD\nA[One] --> B[Two]\nB --> C[Three]\n%% pos A 40,40\n%% pos B 300,40\n%% pos C 300,260\n%% edge 0 fp=B tp=T via=120,200_150,230\n%% edge 1 fp=L');
  assert.equal(d.edges[0].fp, 'B'); assert.equal(d.edges[0].tp, 'T'); assert.deepEqual(d.edges[0].via, [[120, 200], [150, 230]]); assert.equal(d.edges[1].fp, 'L');
  const L = layoutDiagram(d);
  for (const r of L.edges) for (let i = 1; i < r.pts.length; i++) assert.ok(r.pts[i][0] === r.pts[i - 1][0] || r.pts[i][1] === r.pts[i - 1][1], `axis-aligned ${JSON.stringify(r.pts)}`);
  const a = L.nodes.find((n) => n.node.id === 'A')!;
  assert.deepEqual(L.edges[0].pts[0], sidePoint(a, 'B'));
  const code = serializeDiagram(d);
  assert.match(code, /%% edge 0 fp=B tp=T via=120,200_150,230/); assert.match(code, /%% edge 1 fp=L/);
  const d2 = parseDiagram(code); assert.deepEqual(d2.edges[0].via, [[120, 200], [150, 230]]);
});

test('side helpers and orthogonalize', () => {
  const r = { x: 0, y: 0, w: 100, h: 50 };
  assert.deepEqual(sidePoint(r, 'R'), [100, 25]); assert.equal(nearestSide(r, [98, 30]), 'R'); assert.equal(nearestSide(r, [50, 3]), 'T');
  assert.deepEqual(orthogonalize([[0, 0], [10, 20]], true), [[0, 0], [10, 0], [10, 20]]);
  assert.deepEqual(orthogonalize([[0, 0], [10, 20]], false), [[0, 0], [0, 20], [10, 20]]);
});

import { diagramSvg, EXT_SHAPES } from '../src/core/diagram';
const COL = { node: '#eee', stroke: '#333', text: '#000', line: '#444', accent: '#46f', bg: '#fff' };
test('library shapes round-trip as rectangles + %% shape and all render', () => {
  const lines = ['flowchart TD', ...EXT_SHAPES.map((k, i) => `s${i}["${k}\\nline"]`), ...EXT_SHAPES.map((k, i) => `%% shape s${i} ${k}`), 's0 --> s1'];
  const d = parseDiagram(lines.join('\n'));
  EXT_SHAPES.forEach((k, i) => assert.equal(d.nodes[i].shape, k));
  const code = serializeDiagram(d);
  assert.match(code, /s3\["cloud/); assert.match(code, /%% shape s3 cloud/);
  const r = diagramSvg(code, COL);
  assert.equal(r.errors.length, 0); assert.ok(r.svg.includes('<svg'));
  assert.ok(r.svg.length > 4000);
  assert.equal(parseDiagram(code).nodes[9].shape, 'actor');
  // bogus kind ignored
  assert.equal(parseDiagram('flowchart TD\nA[x]\n%% shape A nonsense').nodes[0].shape, 'rect');
});
test('swimlanes: same length, header strip, saved as %% lane', () => {
  const d = parseDiagram('flowchart LR\nsubgraph L1 ["Sales"]\nA[a]\nend\nsubgraph L2 ["Ops"]\nB[b] --> C[c] --> D[d]\nend\nA --> B\n%% lane L1\n%% lane L2');
  assert.ok(d.groups!.every((g) => g.lane));
  const L = layoutDiagram(d);
  const [g1, g2] = L.groups;
  assert.equal(g1.x, g2.x); assert.equal(g1.w, g2.w); assert.ok(g1.lane);
  assert.match(serializeDiagram(d), /%% lane L1/);
  assert.ok(diagramSvg(serializeDiagram(d), COL).svg.includes('font-weight="700"'));
});
