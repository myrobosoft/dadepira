import { test } from 'node:test';
import assert from 'node:assert/strict';
import { joinPages, splitPages, firstPage, hasPages } from '../src/core/diagramPages';
import { parseDiagram } from '../src/core/diagram';
import { diagramPrintHtml, pageSvgs } from '../src/core/diagramExport';

const A = 'flowchart TD\nA[Start] --> B[End]';
const B = 'flowchart LR\nX --> Y --> Z';

test('single page stays plain text', () => {
  assert.equal(joinPages([{ name: '', code: A }]), A);
  assert.deepEqual(splitPages(A), [{ name: '', code: A }]);
  assert.equal(hasPages(A), false);
});

test('pages round-trip', () => {
  const t = joinPages([{ name: 'Main', code: A }, { name: 'Detail; x', code: B }]);
  assert.match(t, /%%% page Main/);
  const p = splitPages(t);
  assert.equal(p.length, 2);
  assert.equal(p[0].name, 'Main');
  assert.equal(p[1].name, 'Detail x');
  assert.equal(p[1].code, B);
  assert.equal(joinPages(p), t);
});

test('text before the first marker is page 1', () => {
  const p = splitPages(A + '\n%%% page Two\n' + B);
  assert.equal(p.length, 2);
  assert.equal(p[0].code, A);
  assert.equal(p[1].name, 'Two');
});

test('plain readers only see page 1', () => {
  const t = joinPages([{ name: 'a', code: A }, { name: 'b', code: B }]);
  assert.equal(firstPage(t), A);
  assert.equal(parseDiagram(t).nodes.length, 2);
  assert.equal(parseDiagram(t).nodes[0].id, 'A');
});

test('print html has one section per page', () => {
  const t = joinPages([{ name: 'a', code: A }, { name: 'b', code: B }]);
  assert.equal(pageSvgs(t).length, 2);
  const h = diagramPrintHtml(t, { title: 'T<' });
  assert.equal((h.match(/<section/g) ?? []).length, 2);
  assert.match(h, /<title>T&lt;<\/title>/);
});

import { sidePoint } from '../src/core/diagram';
test('slanted shapes connect on their outline', () => {
  const box = { x: 0, y: 0, w: 100, h: 40 };
  assert.deepEqual(sidePoint({ ...box, node: { shape: 'para' } }, 'L'), [9, 20]);
  assert.deepEqual(sidePoint({ ...box, node: { shape: 'trap' } }, 'R'), [91, 20]);
  assert.deepEqual(sidePoint({ ...box, node: { shape: 'rect' } }, 'L'), [0, 20]);
  assert.deepEqual(sidePoint(box, 'T'), [50, 0]);
});
