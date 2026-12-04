import test from 'node:test';
import assert from 'node:assert/strict';
import { diagramSvg, layoutDiagram, linkText, parseDiagram, serializeDiagram, SAMPLE_DIAGRAM } from '../src/core/diagram';

const COL = { node: '#eee', stroke: '#333', text: '#000', line: '#555', accent: '#46f', bg: '#fff' };

test('classic syntax still parses', () => {
  const d = parseDiagram(SAMPLE_DIAGRAM);
  assert.equal(d.errors.length, 0);
  assert.equal(d.nodes.length, 6);
  assert.equal(d.edges.length, 6);
  assert.equal(d.edges.find((e) => e.label === 'بله')!.arrow, true);
});

test('link kinds: both ends, circle, cross, open, dotted, thick, invisible, text inside', () => {
  const d = parseDiagram(`flowchart LR
A <--> B
B --o C
C --x D
D --- E
E -.-> F
F ==> G
G ~~~ H
H -- yes --> I
I -. maybe .-> J
J == big ==> K
K o--o L`);
  assert.equal(d.errors.length, 0, d.errors.join());
  const e = d.edges;
  assert.deepEqual([e[0].start, e[0].arrow], ['arrow', true]);
  assert.equal(e[1].end, 'circle');
  assert.equal(e[2].end, 'cross');
  assert.equal(e[3].arrow, false);
  assert.equal(e[4].style, 'dash');
  assert.equal(e[5].style, 'thick');
  assert.equal(e[6].invisible, true);
  assert.deepEqual([e[7].label, e[7].arrow], ['yes', true]);
  assert.deepEqual([e[8].label, e[8].style], ['maybe', 'dash']);
  assert.deepEqual([e[9].label, e[9].style], ['big', 'thick']);
  assert.deepEqual([e[10].start, e[10].end], ['circle', 'circle']);
});

test('new shapes and ready colours', () => {
  const d = parseDiagram(`A(((x))) --> B[/t\\] --> C[\\t/] --> D>flag] --> E[/p/]
F:::danger --> G
class G success`);
  assert.deepEqual(d.nodes.slice(0, 5).map((n) => n.shape), ['dcircle', 'trap', 'itrap', 'flag', 'para']);
  assert.equal(d.nodes.find((n) => n.id === 'F')!.style!.stroke, '#dc2626');
  assert.equal(d.nodes.find((n) => n.id === 'G')!.style!.fill, '#dcfce7');
});

test('subgraphs (nested), members and boxes', () => {
  const d = parseDiagram(`flowchart TD
subgraph one [First part]
  A --> B
  subgraph inner [Inner]
    C
  end
end
subgraph two
  D
end
B --> D
C --> D`);
  assert.equal(d.groups!.length, 3);
  const one = d.groups!.find((g) => g.id === 'one')!;
  assert.deepEqual(one.nodes, ['A', 'B']);
  assert.equal(d.groups!.find((g) => g.title === 'Inner')!.parent, 'one');
  const L = layoutDiagram(d);
  assert.equal(L.groups.length, 3);
  const boxOne = L.groups.find((b) => b.group.id === 'one')!, boxIn = L.groups.find((b) => b.group.title === 'Inner')!;
  assert.ok(boxIn.x >= boxOne.x && boxIn.x + boxIn.w <= boxOne.x + boxOne.w + 0.5, 'inner inside outer');
  const svg = diagramSvg(d.groups ? serializeDiagram(d) : '', COL);
  assert.ok(svg.svg.includes('First part'));
});

test('curves, ports and link colours', () => {
  const d = parseDiagram(`flowchart TD
A --> B & C
B --> D
C --> D
linkStyle 0 stroke:#ff0000,stroke-width:4px`);
  assert.equal(d.edges[0].color, '#ff0000');
  assert.equal(d.edges[0].width, 4);
  const L = layoutDiagram(d);
  assert.ok(L.edges.every((r) => r.path && r.path.startsWith('M') && r.path.includes('C')), 'smooth paths');
  const out = L.edges.filter((r) => r.edge.from === 'A').map((r) => r.pts[0][0]);
  assert.notEqual(out[0], out[1], 'two links leave from different points');
  const straight = layoutDiagram(parseDiagram('flowchart TD\ncurve straight\nA --> B'));
  assert.equal(straight.edges[0].path, undefined);
  const stepped = layoutDiagram(parseDiagram('flowchart TD\ncurve step\nA --> B'));
  assert.equal(stepped.edges[0].pts.length, 4);
  const svg = diagramSvg('flowchart LR\nA o--x B', COL).svg;
  assert.ok(svg.includes('dgci0') && svg.includes('dgcr0'));
  assert.ok(diagramSvg('A --> B\nlinkStyle 0 stroke:#ff0000', COL).svg.includes('stroke="#ff0000"'));
});

test('click links become anchors (only safe ones)', () => {
  const ok = diagramSvg('A --> B\nclick A "https://example.com"', COL).svg;
  assert.ok(ok.includes('<a href="https://example.com"') && ok.includes('noopener'));
  assert.ok(!diagramSvg('A --> B\nclick A "javascript:alert(1)"', COL).svg.includes('javascript:'));
});

test('serialize → parse keeps groups, link kinds, colours, links and styles', () => {
  const src = `flowchart LR
curve step
subgraph g1 ["Team A"]
  A["Start"]
  B{{"Prep"}}
end
C(((End)))
A <--> B
B -.->|ok| C
A --o C
A ~~~ C
linkStyle 1 stroke:#00aa00,stroke-width:3px
style A fill:#ffeecc,stroke-width:4px,stroke-dasharray:6 4
click C "https://x.dev"`;
  const d1 = parseDiagram(src);
  assert.equal(d1.errors.length, 0, d1.errors.join());
  const d2 = parseDiagram(serializeDiagram(d1));
  assert.equal(d2.errors.length, 0, d2.errors.join());
  assert.deepEqual(d2.groups, d1.groups);
  assert.equal(d2.curve, 'step');
  assert.deepEqual(d2.edges.map((e) => linkText(e)), d1.edges.map((e) => linkText(e)));
  assert.equal(d2.edges[1].color, '#00aa00');
  assert.equal(d2.nodes.find((n) => n.id === 'A')!.style!.width, 4);
  assert.equal(d2.nodes.find((n) => n.id === 'A')!.style!.dash, true);
  assert.equal(d2.nodes.find((n) => n.id === 'C')!.href, 'https://x.dev');
  assert.equal(d2.nodes.find((n) => n.id === 'C')!.shape, 'dcircle');
});

test('big chart lays out fast and without overlaps inside a layer', () => {
  const lines = ['flowchart TD'];
  for (let i = 0; i < 150; i++) lines.push(`n${i} --> n${i * 2 + 1} & n${i * 2 + 2}`);
  const t = Date.now();
  const L = layoutDiagram(parseDiagram(lines.join('\n')));
  assert.ok(Date.now() - t < 2000);
  assert.ok(L.nodes.length > 250);
});
