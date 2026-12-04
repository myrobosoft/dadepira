import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crosses, routeAround, simplify } from '../src/core/diagramRoute';

test('straight when nothing is in the way', () => {
  const p = routeAround([0, 0], [100, 0], [])!;
  assert.deepEqual(p, [[0, 0], [100, 0]]);
});

test('goes around a box in the middle, at right angles', () => {
  const box = { x: 40, y: -20, w: 40, h: 40 };
  const p = routeAround([0, 0], [120, 0], [box], 10)!;
  assert.ok(p.length > 2);
  assert.equal(crosses(p, box), false);
  for (let i = 1; i < p.length; i++) assert.ok(p[i][0] === p[i - 1][0] || p[i][1] === p[i - 1][1]);
  assert.deepEqual(p[0], [0, 0]);
  assert.deepEqual(p[p.length - 1], [120, 0]);
});

test('prefers fewer bends', () => {
  const p = routeAround([0, 0], [100, 100], [], 10, 30)!;
  assert.equal(p.length, 3);
});

test('honours the leaving direction', () => {
  const p = routeAround([0, 0], [100, 100], [{ x: 200, y: -60, w: 10, h: 10 }], 10, 30, 3)!; // must leave upwards
  assert.ok(p[1][1] < 0 && p[1][0] === 0);
});

test('walls it in: no path → null; start inside → null', () => {
  const wall = [{ x: -50, y: -50, w: 100, h: 30 }, { x: -50, y: 20, w: 100, h: 30 }, { x: -50, y: -50, w: 30, h: 100 }, { x: 20, y: -50, w: 30, h: 100 }];
  assert.equal(routeAround([0, 0], [300, 0], wall, 5), null);
  assert.equal(routeAround([0, 0], [100, 0], [{ x: -5, y: -5, w: 10, h: 10 }], 5), null);
});

test('simplify merges collinear points', () => {
  assert.deepEqual(simplify([[0, 0], [5, 0], [10, 0], [10, 5]]), [[0, 0], [10, 0], [10, 5]]);
});

import { layoutDiagram, parseDiagram, serializeDiagram } from '../src/core/diagram';

test('diagram: step links avoid shapes in the way when "%% avoid" is set', () => {
  const code = 'flowchart LR\nA --> C\nB[Blocker]\nC\n%% pos A 0,100\n%% pos B 150,100\n%% pos C 400,100\ncurve step';
  const plain = layoutDiagram(parseDiagram(code));
  const avoid = layoutDiagram(parseDiagram(code + '\n%% avoid'));
  const B = avoid.nodes.find((n) => n.node.id === 'B')!;
  const rect = { x: B.x, y: B.y, w: B.w, h: B.h };
  assert.equal(crosses(plain.edges[0].pts, rect), true);
  assert.equal(crosses(avoid.edges[0].pts, rect), false);
  for (let i = 1; i < avoid.edges[0].pts.length; i++) { const p = avoid.edges[0].pts[i], q = avoid.edges[0].pts[i - 1]; assert.ok(p[0] === q[0] || p[1] === q[1]); }
  assert.match(serializeDiagram(parseDiagram(code + '\n%% avoid')), /%% avoid/);
});
