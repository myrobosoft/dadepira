import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jumpPaths } from '../src/core/diagramJumps';
import { diagramSvg, parseDiagram, serializeDiagram } from '../src/core/diagram';

test('a later horizontal line hops over an earlier vertical one', () => {
  const v: [number, number][] = [[50, 0], [50, 100]];
  const h: [number, number][] = [[0, 40], [100, 40]];
  const [pv, ph] = jumpPaths([v, h]);
  assert.equal(pv, 'M50 0L50 100');
  assert.match(ph, /^M0 40L45 40A5 5 0 0 1 55 40L100 40$/);
});

test('right-to-left keeps the arch on top; the vertical line never hops', () => {
  const [, ph] = jumpPaths([[[50, 0], [50, 100]], [[100, 40], [0, 40]]]);
  assert.match(ph, /A5 5 0 0 0 45 40/);
  const [pv] = jumpPaths([[[0, 40], [100, 40]], [[50, 0], [50, 100]]]);
  assert.equal(pv, 'M0 40L100 40'); // first line has nothing earlier
});

test('touching ends and corners are not crossings', () => {
  const [, ph] = jumpPaths([[[50, 40], [50, 100]], [[0, 40], [100, 40]]]);
  assert.doesNotMatch(ph, /A/);
  const [, p2] = jumpPaths([[[3, 0], [3, 100]], [[0, 40], [100, 40]]]);
  assert.doesNotMatch(p2, /A/);
});

test('two crossings, in travel order', () => {
  const ph = jumpPaths([[[30, 0], [30, 100]], [[70, 0], [70, 100]], [[0, 50], [100, 50]]])[2];
  assert.ok(ph.indexOf('25 50') < ph.indexOf('65 50'));
  assert.equal((ph.match(/A/g) ?? []).length, 2);
});

test('diagram: %% jumps draws arches where step links cross', () => {
  const code = 'flowchart TD\nA --> D\nB --> C\n%% pos A 0,0\n%% pos D 0,200\n%% pos B -100,100\n%% pos C 100,100\ncurve step';
  const c = { node: '#fff', stroke: '#000', text: '#000', line: '#111', accent: '#00f', bg: '#fff' };
  assert.doesNotMatch(diagramSvg(code, c).svg, / A\d/);
  const d = parseDiagram(code + '\n%% jumps');
  assert.equal(d.jumps, true);
  assert.match(serializeDiagram(d), /%% jumps/);
});

test('jumps are drawn in the svg', () => {
  const c = { node: '#fff', stroke: '#000', text: '#000', line: '#111', accent: '#00f', bg: '#fff' };
  const code = 'flowchart TD\nA --> D\nB --> C\n%% pos A 0,0\n%% pos D 0,200\n%% pos B -100,100\n%% pos C 100,100\ncurve step';
  assert.match(diagramSvg(code + '\n%% jumps', c).svg, /A5 5 0 0 1/);
});

test('corner badges: glyph and picture round-trip and render', () => {
  const c = { node: '#fff', stroke: '#000', text: '#000', line: '#111', accent: '#00f', bg: '#fff' };
  const code = 'flowchart TD\nA[Plant] --> B[Store]\n%% icon A 🏭\n%% image B png iVBORw0KGgo=';
  const d = parseDiagram(code);
  assert.equal(d.nodes[0].icon?.glyph, '🏭');
  assert.equal(d.nodes[1].icon?.img?.mime, 'png');
  const again = parseDiagram(serializeDiagram(d));
  assert.deepEqual(again.nodes.map((n) => n.icon), d.nodes.map((n) => n.icon));
  const svg = diagramSvg(code, c).svg;
  assert.match(svg, /🏭/);
  assert.match(svg, /href="data:image\/png;base64,iVBORw0KGgo="/);
  assert.equal(parseDiagram('flowchart TD\nA\n%% image A png bad!payload').nodes[0].icon, undefined);
});
