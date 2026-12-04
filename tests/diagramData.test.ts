import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDiagram, serializeDiagram, diagramSvg, layoutDiagram } from '../src/core/diagram';
import { applyBindings, bindLevel, bindValue } from '../src/core/diagramData';
import type { Table } from '../src/core/types';

const T: Table = { name: 'Sales', columns: [{ name: 'Region', type: 'text' }, { name: 'Amount', type: 'number' }] as Table['columns'], rows: [['N', 10], ['N', 30], ['S', 5], ['S', null]] };

test('aggregates with and without a filter', () => {
  assert.equal(bindValue({ table: 'Sales', agg: 'count' }, [T]), 4);
  assert.equal(bindValue({ table: 'Sales', col: 'Amount', agg: 'sum' }, [T]), 45);
  assert.equal(bindValue({ table: 'Sales', col: 'Amount', agg: 'avg', whereCol: 'Region', whereVal: 'N' }, [T]), 20);
  assert.equal(bindValue({ table: 'Sales', col: 'Amount', agg: 'count' }, [T]), 3);
  assert.equal(bindValue({ table: 'Sales', col: 'Region', agg: 'distinct' }, [T]), 2);
  assert.equal(bindValue({ table: 'Nope', agg: 'count' }, [T]), null);
  assert.equal(bindValue({ table: 'Sales', col: 'Zzz', agg: 'sum' }, [T]), null);
});

test('thresholds, both directions', () => {
  const b = { table: 'Sales', agg: 'sum' as const, good: 100, bad: 20 };
  assert.equal(bindLevel(b, 120), 'good');
  assert.equal(bindLevel(b, 50), 'warn');
  assert.equal(bindLevel(b, 10), 'bad');
  const low = { table: 'Sales', agg: 'sum' as const, good: 5, bad: 20 };
  assert.equal(bindLevel(low, 3), 'good');
  assert.equal(bindLevel(low, 25), 'bad');
  assert.equal(bindLevel({ table: 'x', agg: 'sum' }, 3), null);
});

test('round-trips through the text format and shows the number', () => {
  const code = 'flowchart TD\nA[Sales é] --> B[Other]\n%% data A table=Sales|col=Amount|agg=sum|pre=' + encodeURIComponent('Total: ') + '|good=40|bad=10';
  const d = parseDiagram(code);
  assert.equal(d.nodes[0].data?.agg, 'sum');
  assert.equal(d.nodes[0].data?.prefix, 'Total: ');
  const again = parseDiagram(serializeDiagram(d));
  assert.deepEqual(again.nodes[0].data, d.nodes[0].data);
  const b = applyBindings(d, [T]);
  assert.match(b.nodes[0].label, /Total: 45$/);
  assert.equal(b.nodes[0].style?.stroke, '#16a34a');
  assert.equal(d.nodes[0].label, 'Sales é');
  const svg = diagramSvg(code, { node: '#fff', stroke: '#000', text: '#000', line: '#000', accent: '#00f', bg: '#fff' }, 'x', [T]).svg;
  assert.match(svg, /Total: 45/);
  assert.equal(layoutDiagram(b).nodes.length, 2);
  assert.ok(layoutDiagram(b).nodes[0].lines.length >= 2);
});

test('a missing table is flagged, not hidden', () => {
  const d = parseDiagram('flowchart TD\nA[x]\n%% data A table=Gone|agg=count');
  assert.match(applyBindings(d, []).nodes[0].label, /⚠/);
});
