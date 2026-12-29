import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../src/core/advisor';
import { T } from '../src/vendor/analystCore';
import type { Table } from '../src/core/types';

function rng(seed: number) { let s = seed; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const mkN = (seed: number) => { const r = rng(seed); return () => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r()); };
const tbl = (cols: string[], rows: (number | null)[][]): Table => ({ name: 't', columns: cols.map((name) => ({ name, type: 'real' as const })), rows });
const sp = { predictors: [], repeated: [], lang: 'en' as const };
const ari = (a: number[], b: number[]): number => (T as unknown as { cluster: { ari(a: number[], b: number[]): number } }).cluster.ari(a, b);

test('clusters: five separated blobs are recovered exactly', () => {
  const N = mkN(7); const rows: number[][] = []; const truth: number[] = [];
  for (let g = 0; g < 5; g++) for (let i = 0; i < 60; i++) { rows.push([Math.cos(g * 1.26) * 7 + N(), Math.sin(g * 1.26) * 7 + N()]); truth.push(g); }
  const rep = analyze(tbl(['a', 'b'], rows), sp);
  assert.ok(/5 stable clusters/.test(rep.headline), rep.headline);
  assert.ok(ari(truth, rep.labels!.values) > 0.98);
});

test('clusters: columns on very different scales and a constant column do not break it', () => {
  const N = mkN(3); const rows: number[][] = []; const truth: number[] = [];
  for (let g = 0; g < 2; g++) for (let i = 0; i < 100; i++) { rows.push([g * 8 + N(), 1e6 * (g * 8 + N()), 5]); truth.push(g); }
  const rep = analyze(tbl(['a', 'b', 'c'], rows), sp);
  assert.ok(/2 stable clusters/.test(rep.headline), rep.headline);
  assert.ok(ari(truth, rep.labels!.values) > 0.98);
});

test('clusters: uniform noise is reported as having no structure', () => {
  const r = rng(5);
  const rep = analyze(tbl(['a', 'b', 'c'], Array.from({ length: 300 }, () => [r(), r(), r()])), sp);
  assert.ok(/No clear cluster structure/.test(rep.headline), rep.headline);
  assert.equal(rep.labels, undefined);
});

test('clusters: missing values are skipped, not crashing', () => {
  const N = mkN(11); const rows: (number | null)[][] = [];
  for (let g = 0; g < 2; g++) for (let i = 0; i < 80; i++) rows.push([g * 7 + N(), g * 7 + N(), i % 10 === 0 ? null : N()]);
  const rep = analyze(tbl(['a', 'b', 'c'], rows), sp);
  assert.ok(/2 stable clusters/.test(rep.headline), rep.headline);
});

test('clusters: a table of 6000 rows finishes in seconds (Ward is run on a sample)', () => {
  const N = mkN(9); const rows: number[][] = [];
  for (let g = 0; g < 3; g++) for (let i = 0; i < 2000; i++) rows.push([g * 9 + N(), g * -6 + N()]);
  const t0 = Date.now();
  const rep = analyze(tbl(['a', 'b'], rows), sp);
  assert.ok(Date.now() - t0 < 60000, 'took ' + (Date.now() - t0) + ' ms');
  assert.ok(/3 stable clusters/.test(rep.headline), rep.headline);
  assert.equal(rep.labels!.values.length, 6000);
});

test('clusters: one cloud of points is not split into groups', () => {
  for (const seed of [21, 22, 23]) {
    const N = mkN(seed);
    const rep = analyze(tbl(['a', 'b', 'c'], Array.from({ length: 300 }, () => [N(), N(), N()])), sp);
    assert.ok(/No clear cluster structure/.test(rep.headline), `${seed}: ${rep.headline}`);
    assert.equal(rep.labels, undefined);
  }
});

test('clusters: a long tail (income-like amounts) is not reported as groups', () => {
  const N = mkN(31);
  const rep = analyze(tbl(['a', 'b', 'c'], Array.from({ length: 300 }, () => [Math.exp(N()), Math.exp(N()), Math.exp(N())])), sp);
  assert.ok(/No clear cluster structure/.test(rep.headline), rep.headline);
  assert.equal(rep.labels, undefined);
});

test('clusters: two correlated columns without groups are not split', () => {
  const N = mkN(41);
  const rows = Array.from({ length: 300 }, () => { const x = N(); return [x, x + 0.3 * N()]; });
  const rep = analyze(tbl(['a', 'b'], rows), sp);
  assert.ok(/No clear cluster structure/.test(rep.headline), rep.headline);
});

test('clusters: when the search limit is reached the report says there may be more', () => {
  const N = mkN(51); const rows: number[][] = [];
  for (let g = 0; g < 10; g++) for (let i = 0; i < 40; i++) rows.push([10 * (g % 4) + 0.8 * N(), 10 * Math.floor(g / 4) + 0.8 * N()]);
  const rep = analyze(tbl(['a', 'b'], rows), sp);
  assert.ok(rep.bullets.some((b) => /at most 8/.test(b)), JSON.stringify([rep.headline, rep.bullets]));
});
