import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeLayout, buildCsvDraft } from '../src/core/importers';

test('plain CSV keeps the old behaviour', () => {
  const d = buildCsvDraft('a.csv', 'x,y\n1,2\n3,4\n5,6\n');
  assert.deepEqual(d.headers, ['x', 'y']);
  assert.equal(d.raw.length, 3);
  assert.equal(d.meta, undefined);
});
test('instrument export: metadata lines, then name + unit rows', () => {
  const txt = ['SAMPLE;DF', 'SAMPLE MASS /mg;3.99', 'SEPARATOR;SEMICOLON', 'Temperature;Time;Mass;DSC', '°C;min;mg;mW', '25.00;0.00;3.990;0.12', '25.50;0.50;3.989;0.13', '26.00;1.00;3.988;0.13', '26.50;1.50;3.987;0.14'].join('\n');
  const d = buildCsvDraft('sta.txt', txt);
  assert.deepEqual(d.headers, ['Temperature (°C)', 'Time (min)', 'Mass (mg)', 'DSC (mW)']);
  assert.equal(d.raw.length, 4);
  assert.equal(d.meta?.length, 3);
  assert.deepEqual(d.csv?.layout, { skip: 3, headerRows: 2 });
});
test('manual override', () => {
  const rows = [['a', 'b'], ['x', 'y'], ['1', '2'], ['3', '4'], ['5', '6']];
  assert.deepEqual(analyzeLayout(rows), { skip: 0, headerRows: 2 });
  const d = buildCsvDraft('m.csv', 'a,b\nx,y\n1,2\n3,4\n5,6\n', { delimiter: ',', hasHeader: true, skipLines: 0, headerRows: 1 });
  assert.equal(d.raw.length, 4);
});
import { fixDecimalComma } from '../src/core/importers';
test('decimal comma with semicolon delimiter', () => {
  const d = buildCsvDraft('e.csv', 'T;X\n25,5;0,0123\n26,0;0,0130\n26,5;0,0135\n');
  assert.deepEqual(d.raw.map((r) => r[0]), ['25.5', '26.0', '26.5']);
  assert.equal(d.types[0], 'real');
});
test('thousands grouping is not turned into decimals', () => {
  const raw: (string | null)[][] = [['1,250'], ['3,400'], ['12,000']];
  assert.equal(fixDecimalComma(raw, 1), 0);
  assert.equal(raw[0][0], '1,250');
});
test('space-aligned columns are detected', () => {
  const d = buildCsvDraft('x.dat', 'Temp   Signal\n  25.0    1.20\n  26.0    1.35\n  27.0    1.50\n  28.0    1.62\n');
  assert.deepEqual(d.headers, ['Temp', 'Signal']);
  assert.equal(d.raw.length, 4);
  assert.equal(d.csv?.detectedDelimiter, ' ');
});
test('repeated names across blocks keep the header rows as data (for the blocks tool)', () => {
  const csv = ',,,A,,\nTemp,H2O,Temp,H2O,Temp,H2O\nC,Ion,C,Ion,C,Ion\n,PdCaO,,CaO,,ZnO\n1,2,3,4,5,6\n1,2,3,4,5,6\n1,2,3,4,5,6\n';
  const d = buildCsvDraft('o.csv', csv);
  assert.deepEqual(d.csv?.layout, { skip: 1, headerRows: 0 });
  assert.equal(d.raw.length, 6);
});
import { draftToTable, draftToTableAsync, keptColumns } from '../src/core/importers';
test('skipped columns are left out of the table', async () => {
  const d = buildCsvDraft('s.csv', 'a,b,c\n1,2,3\n4,5,6\n');
  const d2 = { ...d, headers: ['a', 'B2', 'c'], skip: [false, false, true] };
  assert.deepEqual(keptColumns(d2), [0, 1]);
  const t = draftToTable(d2);
  assert.deepEqual(t.columns.map((c) => c.name), ['a', 'B2']);
  assert.deepEqual(t.rows[1], [4, 5]);
  assert.deepEqual((await draftToTableAsync(d2)).rows[0], [1, 2]);
});
import { looksBinary } from '../src/core/importers';
test('binary files are recognised, text and UTF-16 are not', () => {
  assert.equal(looksBinary(new Uint8Array([80, 75, 3, 4, 0, 0, 1, 2]).buffer), true);
  assert.equal(looksBinary(new TextEncoder().encode('a,b\n1,2\n').buffer), false);
  assert.equal(looksBinary(new Uint8Array([0xff, 0xfe, 0x61, 0, 0x2c, 0, 0x62, 0]).buffer), false);
});

test('missing values in early data rows do not turn data into metadata', async () => {
  const { analyzeLayout } = await import('../src/core/importers');
  const rows = [['id', 'x'], ['1', '10'], ['2', '11'], ['3', ''], ['4', '12'], ['5', '11']];
  assert.deepEqual(analyzeLayout(rows), { skip: 0, headerRows: 1 });
  const rows2 = [['id', 'x'], ['1', ''], ['2', ''], ['3', '9'], ['4', '12']];
  assert.deepEqual(analyzeLayout(rows2), { skip: 0, headerRows: 1 });
});
