import test from 'node:test';
import assert from 'node:assert/strict';
import { diagramFromProcess, parseDiagram } from '../src/core/diagram';

const rows = [
  ['1', 'Receive order', '2', '', '', 'Sales'],
  ['2', 'Stock available?', '3, 4', 'Yes; No', 'Decision', 'Warehouse'],
  ['3', 'Pack and ship', '5', '', '', 'Warehouse'],
  ['4', 'Back-order', '3', '', '', 'Warehouse'],
  ['5', 'Done', '', '', 'End', 'Sales'],
];
const cols = { id: 0, label: 1, next: 2, link: 3, shape: 4, lane: 5 };

test('process table → flowchart: shapes, labelled branches, swimlanes; parses back', () => {
  const { code, warnings } = diagramFromProcess(rows, cols, 'LR');
  assert.deepEqual(warnings, []);
  assert.match(code, /n2\{"Stock available\?"\}/);
  assert.match(code, /n1\(\["Receive order"\]\)/); // nothing leads into it → start
  assert.match(code, /n5\(\["Done"\]\)/);
  assert.match(code, /n2 -->\|Yes\| n3/);
  assert.match(code, /n2 -->\|No\| n4/);
  const d = parseDiagram(code);
  assert.equal(d.nodes.length, 5);
  assert.equal(d.edges.length, 5);
  assert.equal(d.groups?.length, 2);
  assert.ok(d.groups?.every((g) => g.lane));
});

test('without optional columns shapes are guessed; unknown and duplicate ids are reported, not fatal', () => {
  const r = diagramFromProcess([['a', 'Begin', 'b'], ['b', 'Check', 'c, d'], ['c', 'Yes path', ''], ['d', 'No path', 'x'], ['a', 'again', '']], { id: 0, label: 1, next: 2 });
  assert.match(r.code, /n2\{"Check"\}/);
  assert.equal(r.warnings.length, 2);
  assert.ok(r.warnings.some((w) => /not in the table/.test(w)));
  assert.ok(r.warnings.some((w) => /used twice/.test(w)));
  assert.equal(parseDiagram(r.code).nodes.length, 4);
});

test('Persian shape words and quotes in text', () => {
  const r = diagramFromProcess([['۱', 'شروع "کار"', '۲', '', 'شروع'], ['۲', 'تأیید؟', '', '', 'تصمیم']], { id: 0, label: 1, next: 2, shape: 4 });
  assert.match(r.code, /n1\(\["شروع کار"\]\)/);
  assert.match(r.code, /n2\{"تأیید؟"\}/);
});
