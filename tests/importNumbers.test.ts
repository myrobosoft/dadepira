import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDraft, draftToTable } from '../src/core/importers';
import { detectType } from '../src/core/typeDetect';

const load = (text: string) => { const d = buildDraft('a.csv', text); return { d, t: draftToTable(d) }; };
const col = (text: string) => { const { d, t } = load(text); return { type: t.columns[1].type, values: t.rows.map((r) => r[1]), notes: (d.notes ?? []).map((n) => n.en).join(' ') }; };

test('import: the minus sign “−” and invisible right-to-left marks do not turn a number column into text', () => {
  const a = col('n,v\nA,−۱۲\nB,۳\n');
  assert.equal(a.type, 'integer');
  assert.deepEqual(a.values, [-12, 3]);
  const b = col('n,v\nA,\u200f12\nB,13\u200e\n');
  assert.equal(b.type, 'integer');
  assert.deepEqual(b.values, [12, 13]);
});

test('import: a dash or N/A in a number column is read as an empty cell, and the user is told', () => {
  for (const blank of ['-', '—', 'N/A', 'ندارد']) {
    const a = col(`n,v\nA,12\nB,${blank}\nC,15\n`);
    assert.equal(a.type, 'integer', blank);
    assert.deepEqual(a.values, [12, null, 15], blank);
    assert.match(a.notes, /read as empty/, blank);
  }
});

test('import: dashes stay in text columns', () => {
  const a = col('n,v\nA,-\nB,علی\nC,N/A\n');
  assert.equal(a.type, 'text');
  assert.deepEqual(a.values, ['-', 'علی', 'N/A']);
  assert.equal(col('n,v\nA,-\nB,-\nC,7\n').type, 'text', 'mostly dashes: not clearly a number column');
});

test('numbers of 16 digits and more (bank cards) stay text, so no digit is lost in sums or in Excel', () => {
  assert.equal(detectType(['6037991234567893', '5892101234567890']), 'text');
  assert.equal(detectType(['123456789012345', '7']), 'integer');
  const { t } = load('name,card\nA,6037991234567893\nB,5892101234567890\n');
  assert.equal(t.columns[1].type, 'text');
  assert.equal(t.rows[0][1], '6037991234567893');
});
