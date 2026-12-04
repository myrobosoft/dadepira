import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildCsvDraft, buildCsvDraftAsync, draftToTable, draftToTableAsync, parseCsv, parseCsvAsync } from '../src/core/importers';

const csv = ['id,name,amt,when', ...Array.from({ length: 3000 }, (_, i) => `${i},"n ${i}, x",${i * 1.5},2024-01-0${1 + (i % 9)}`), '', 'x,"multi\nline",1,'].join('\n');

test('async parse and draft match the synchronous ones', async () => {
  assert.deepEqual(await parseCsvAsync(csv), parseCsv(csv));
  const a = await buildCsvDraftAsync('t.csv', csv);
  const b = buildCsvDraft('t.csv', csv);
  assert.deepEqual(a.types, b.types);
  assert.deepEqual(a.headers, b.headers);
  assert.deepEqual(a.raw, b.raw);
  const ta = await draftToTableAsync(a);
  assert.deepEqual(ta, draftToTable(b));
});

test('progress is reported and ends at 1', async () => {
  const big = 'a,b\n' + 'x,"y"\n'.repeat(200000);
  const seen: number[] = [];
  await buildCsvDraftAsync('b.csv', big, { delimiter: 'auto', hasHeader: true }, (p) => seen.push(p));
  assert.ok(seen.length > 3);
  assert.equal(seen[seen.length - 1], 1);
  assert.ok(seen.every((p, i) => i === 0 || p >= seen[i - 1] - 1e-9));
});
