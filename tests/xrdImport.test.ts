import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDraft, draftToTable } from '../src/core/importers';

const f = (x: number) => x.toExponential(7).toUpperCase().replace(/E([+-])(\d)$/, 'E$10$2');

test('XRD .chi: title lines are metadata, names come from lines 2–3, two numeric columns', () => {
  const rows = Array.from({ length: 50 }, (_, i) => ` ${f(0.0039 + i * 0.0078)}  ${f(100 + i * 3.5)}`);
  const text = ['/data/Sample_1.tif: 2-theta Scan', '2-Theta Angle (Degrees)', 'Intensity', '       50', ...rows].join('\n');
  const t = draftToTable(buildDraft('Sample_1.chi', text));
  assert.deepEqual(t.columns.map((c) => c.name), ['2-Theta Angle (Degrees)', 'Intensity']);
  assert.equal(t.rows.length, 50);
  assert.ok(Math.abs((t.rows[49][1] as number) - (100 + 49 * 3.5)) < 1e-6);
});

test('XRD .jas: six numeric columns and no header; the first line is data', () => {
  const rows = Array.from({ length: 40 }, (_, i) => [3.301724 + i * 0.007852, 5.09 + i * 0.012, 20.1 - i * 0.1, 16259.15 - i * 10, 45940.96 - i * 9, 29681.8].map((v) => v.toFixed(6)).join(' '));
  const t = draftToTable(buildDraft('a.jas', rows.join('\n')));
  assert.equal(t.columns.length, 6);
  assert.equal(t.rows.length, 40);
  assert.equal(t.rows[0][0], 3.301724);
});

test('a header of whole numbers is still a header; unknown extension with numbers is read; other binary-ish names still refused', () => {
  const t = draftToTable(buildDraft('y.csv', '2020,2021,2022\n1,2,3\n4,5,6\n7,8,9'));
  assert.deepEqual(t.columns.map((c) => c.name), ['2020', '2021', '2022']);
  const rows = Array.from({ length: 12 }, (_, i) => `${i}.5 ${i * 2}.25`).join('\n');
  assert.equal(draftToTable(buildDraft('scan.xyz', rows)).rows.length, 12);
  assert.throws(() => buildDraft('photo.png', 'hello world, not numbers'), /unsupported/);
});
