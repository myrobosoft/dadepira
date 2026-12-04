import test from 'node:test';
import assert from 'node:assert/strict';
import { cellSerial, dateColumn, dateDiffColumn, insertColumn } from '../src/core/dateTools';
import type { Table } from '../src/core/types';

const G: Table = { name: 't', columns: [{ name: 'd', type: 'date' }, { name: 'j', type: 'jdate' }], rows: [['2026-11-19', '1405/08/28'], ['2024-03-20', '1403/01/01'], [null, null], ['2024-02-31', 'bad']] };
const v = (r: ReturnType<typeof dateColumn>) => ('values' in r ? r.values : r);

test('Gregorian ⇄ Jalali conversion (known pairs)', () => {
  assert.deepEqual(v(dateColumn(G, 0, 'toJalali')), ['1405/08/28', '1403/01/01', null, null]);
  assert.deepEqual(v(dateColumn(G, 1, 'toGregorian')), ['2026-11-19', '2024-03-20', null, null]);
  assert.deepEqual(dateColumn(G, 1, 'toJalali'), { error: 'bad_pair' });
});
test('parts and weekdays', () => {
  assert.deepEqual(v(dateColumn(G, 0, 'year')), [2026, 2024, null, null]);
  assert.deepEqual(v(dateColumn(G, 0, 'weekday')), [4, 3, null, null]); // Thu, Wed (ISO)
  assert.deepEqual(v(dateColumn(G, 0, 'jweekday')), [6, 5, null, null]); // Thursday = 6 in a Saturday-first week
  assert.deepEqual(v(dateColumn(G, 1, 'jmonth')), [8, 1, null, null]);
  assert.deepEqual(dateColumn({ ...G, columns: [{ name: 'x', type: 'text' }, G.columns[1]] }, 0, 'year'), { error: 'not_date' });
});
test('difference across calendars and column insertion', () => {
  const r = dateDiffColumn(G, 1, 0);
  assert.ok('values' in r);
  if ('values' in r) {
    assert.deepEqual(r.values, [0, 0, null, null]);
    const ins = insertColumn(G, 0, r);
    assert.ok('table' in ins);
    if ('table' in ins) assert.deepEqual(ins.table.columns.map((c) => c.name), ['d', 'd_minus_j', 'j']);
  }
  const t2: Table = { name: 't', columns: [{ name: 'a', type: 'date' }, { name: 'b', type: 'date' }], rows: [['2024-01-01', '2024-03-01']] };
  const d = dateDiffColumn(t2, 0, 1);
  if ('values' in d) assert.deepEqual(d.values, [60]); // leap year
  assert.equal(cellSerial('2024-02-31', 'date'), null);
});
