import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDiagram, serializeDiagram, diagramSvg } from '../src/core/diagram';
import { chartPoints } from '../src/core/diagramData';
import type { Table } from '../src/core/types';

const T = { name: 'sales', columns: [{ name: 'city' }, { name: 'amt' }], rows: [['A', 10], ['B', 30], ['A', 5], ['C', 20], ['D', null]] } as unknown as Table;
const code = `flowchart TD\n  c1[x]\n%% chart c1 table=sales|cat=city|val=amt|agg=sum|kind=column|top=3|title=Sales`;

test('chart line parses and serializes', () => {
  const d = parseDiagram(code);
  assert.equal(d.nodes[0].chart?.kind, 'column');
  assert.equal(d.nodes[0].chart?.top, 3);
  assert.match(serializeDiagram(d), /%% chart c1 .*kind=column/);
});
test('chartPoints groups, sums and keeps top N', () => {
  const pts = chartPoints(parseDiagram(code).nodes[0].chart!, [T])!;
  assert.deepEqual(pts, [{ label: 'B', value: 30 }, { label: 'C', value: 20 }, { label: 'A', value: 15 }]);
  assert.equal(chartPoints({ table: 'nope', agg: 'sum', kind: 'pie', top: 5 }, [T]), null);
});
test('every kind draws svg inside the shape', () => {
  for (const kind of ['column', 'bar', 'line', 'pie']) {
    const { svg } = diagramSvg(code.replace('kind=column', `kind=${kind}`), { bg: '#fff', fg: '#000', accent: '#00f', border: '#999', muted: '#666' } as never, 'sans-serif', [T]);
    assert.match(svg, kind === 'pie' ? /<path d="M/ : /<rect|<polyline/);
    assert.match(svg, /Sales/);
  }
  const miss = diagramSvg(code.replace('table=sales', 'table=zzz'), { bg: '#fff', fg: '#000', accent: '#00f', border: '#999', muted: '#666' } as never, 'sans-serif', [T]);
  assert.match(miss.svg, /⚠/);
});
