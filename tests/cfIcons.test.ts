import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Workbook, newSheet, setCells } from '../src/core/sheet';
import { ICON_SETS, defaultIconThresholds, describeCf, iconSetOf, makeCf } from '../src/core/sheetRules';
import type { CfRule } from '../src/core/sheetRules';

function setup(vals: (string | number)[]) {
  let sh = newSheet('s', 'Data');
  sh = setCells(sh, vals.map((v, r) => ({ r, c: 0, raw: String(v) })));
  const wb = new Workbook([sh]);
  return { get: (r: number, c: number) => wb.get(0, r, c), evalAt: (f: string, r: number, c: number) => wb.evalAt(0, f, r, c) };
}
const rect = (n: number) => ({ r1: 0, c1: 0, r2: n - 1, c2: 0 });
const icons = (vals: (string | number)[], rule: Partial<CfRule>) => {
  const f = makeCf([{ id: 'i', rect: rect(vals.length), kind: 'icons', ...rule }], setup(vals), vals.length, 1)!;
  return vals.map((_, r) => f(r, 0)?.icon?.glyph ?? null);
};

test('every icon set is complete: glyphs and colours for each icon, default thresholds are equal parts', () => {
  for (const s of ICON_SETS) { assert.equal(s.glyphs.length, s.n); assert.equal(s.colors.length, s.n); assert.ok(s.excel); assert.equal(iconSetOf(s.id), s); }
  assert.deepEqual(defaultIconThresholds(3), [33, 67]);
  assert.deepEqual(defaultIconThresholds(5), [20, 40, 60, 80]);
  assert.equal(iconSetOf('nope').id, 'arrows3');
});
test('percent of the range: 0…100 with the default 33 / 67 split', () => {
  assert.deepEqual(icons([0, 20, 33, 50, 67, 90, 100], { iset: 'arrows3' }), ['▼', '▼', '▶', '▶', '▲', '▲', '▲']);
});
test('numbers as thresholds, with a custom pair', () => {
  assert.deepEqual(icons([1, 5, 10, 11, 49, 50], { iset: 'traffic3', imode: 'number', ith: [10, 50] }).map((g, i) => [1, 5, 10, 11, 49, 50][i] + (g ?? '')), ['1●', '5●', '10●', '11●', '49●', '50●']);
  const f = makeCf([{ id: 'i', rect: rect(6), kind: 'icons', iset: 'traffic3', imode: 'number', ith: [10, 50] }], setup([1, 5, 10, 11, 49, 50]), 6, 1)!;
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((r) => f(r, 0)!.icon!.color), ['#d6453d', '#d6453d', '#e0a400', '#e0a400', '#e0a400', '#2e9e5b']);
});
test('percentile thresholds follow the data, not the range (one huge outlier does not flatten the rest)', () => {
  const v = [1, 2, 3, 4, 5, 6, 7, 8, 9, 1000];
  const byPercent = icons(v, { iset: 'arrows3' }).filter((g) => g === '▼').length;
  const byPercentile = icons(v, { iset: 'arrows3', imode: 'percentile' });
  assert.equal(byPercent, 9);
  assert.deepEqual([byPercentile.filter((g) => g === '▼').length, byPercentile.filter((g) => g === '▶').length, byPercentile.filter((g) => g === '▲').length], [3, 4, 3]);
});
test('reverse flips the order; icon-only is carried; text and blanks get no icon', () => {
  assert.deepEqual(icons([0, 50, 100], { iset: 'arrows3', irev: true }), ['▲', '▶', '▼']);
  const f = makeCf([{ id: 'i', rect: rect(3), kind: 'icons', iset: 'symbols3', ionly: true }], setup([0, 'abc', 100]), 3, 1)!;
  assert.equal(f(0, 0)!.icon!.only, true);
  assert.equal(f(1, 0), undefined);
  assert.equal(f(2, 0)!.icon!.glyph, '✔');
});
test('constant column: everyone gets the same icon, no crash; a wrong number of thresholds falls back to defaults', () => {
  assert.equal(new Set(icons([5, 5, 5], { iset: 'arrows5' })).size, 1);
  assert.deepEqual(icons([0, 100], { iset: 'arrows3', ith: [10] }), ['▼', '▲']);
});
test('five-icon set spreads 0…100 over all five', () => {
  assert.deepEqual(icons([0, 25, 45, 65, 85], { iset: 'rating5' }), ['○○○○', '●○○○', '●●○○', '●●●○', '●●●●']);
});
test('a colour rule on the same cell still applies together with the icon', () => {
  const host = setup([10, 90]);
  const f = makeCf([{ id: 'a', rect: rect(2), kind: 'cell', op: 'gt', a: '50', bg: '#ff0' }, { id: 'b', rect: rect(2), kind: 'icons', iset: 'arrows3' }], host, 2, 1)!;
  assert.deepEqual([f(0, 0)!.bg, f(1, 0)!.bg, f(0, 0)!.icon!.glyph, f(1, 0)!.icon!.glyph], [undefined, '#ff0', '▼', '▲']);
});
test('described in both languages', () => {
  assert.match(describeCf({ id: 'x', rect: rect(1), kind: 'icons', iset: 'stars3', irev: true }, false), /3 stars.*reversed/);
  assert.match(describeCf({ id: 'x', rect: rect(1), kind: 'icons', iset: 'stars3' }, true), /ستاره/);
});

import { unzip, workbookToXlsx } from '../src/core/xlsx';
test('xlsx export: an icon set becomes an Excel iconSet rule with the right name, thresholds, reverse and icon-only', async () => {
  let sh = newSheet('s', 'Data');
  sh = setCells(sh, [{ r: 0, c: 0, raw: '5' }]);
  sh = { ...sh, cf: [
    { id: 'a', rect: { r1: 0, c1: 0, r2: 9, c2: 0 }, kind: 'icons', iset: 'arrows3' },
    { id: 'b', rect: { r1: 0, c1: 1, r2: 9, c2: 1 }, kind: 'icons', iset: 'traffic3', imode: 'number', ith: [10, 50], irev: true, ionly: true },
  ] };
  const b = workbookToXlsx([sh]);
  const f = await unzip(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
  const xml = new TextDecoder().decode(f.get('xl/worksheets/sheet1.xml')!);
  assert.match(xml, /<iconSet iconSet="3Arrows"><cfvo type="percent" val="0"\/><cfvo type="percent" val="33"\/><cfvo type="percent" val="67"\/><\/iconSet>/);
  assert.match(xml, /<iconSet iconSet="3TrafficLights1" reverse="1" showValue="0"><cfvo type="percent" val="0"\/><cfvo type="num" val="10"\/><cfvo type="num" val="50"\/>/);
});
