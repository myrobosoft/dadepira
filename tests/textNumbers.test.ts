import { test } from 'node:test';
import { parseTyped } from '../src/core/numfmt';
import assert from 'node:assert/strict';
import { evalFormula } from '../src/core/formula';
import type { Access } from '../src/core/formula';

const cells: Record<string, string | number | null> = { A1: '5', A2: 'abc', A3: ' 12 ', A4: '۱۲', A5: '1,234', A6: '٣٫٥', A7: '50%', A8: 5 };
const K = 'ABCDEFGH';
const acc = {
  getCell: (_s: string | null, r: number, c: number) => cells[K[c] + (r + 1)] ?? null,
  getRange: (_s: string | null, rc: { r1: number; c1: number; r2: number; c2: number }) => {
    const o: (string | number | null)[][] = [];
    for (let r = rc.r1; r <= rc.r2; r++) { const row: (string | number | null)[] = []; for (let c = rc.c1; c <= rc.c2; c++) row.push(cells[K[c] + (r + 1)] ?? null); o.push(row); }
    return o;
  },
  usedRows: () => 10, usedCols: () => 3, hasSheet: () => true, self: { r: 0, c: 5 },
} as unknown as Access;
const ev = (f: string) => evalFormula(f, acc);

test('numbers written as text behave as numbers in arithmetic, comparisons and ranges', () => {
  assert.equal(ev('=A1+1'), 6);
  assert.equal(ev('=A3+1'), 13);
  assert.equal(ev('=A4+1'), 13);
  assert.equal(ev('=A5+1'), 1235);
  assert.equal(ev('=A6+1'), 4.5);
  assert.equal(ev('=A7+1'), 1.5);
  assert.equal(ev('=IF(A1>3,"big","small")'), 'big');
  assert.equal(ev('=IF(A1=5,1,0)'), 1);
  assert.equal(ev('=IF(A8="5",1,0)'), 1);
  assert.equal(ev('=SUM(A1:A8)'), 5 + 12 + 12 + 1234 + 3.5 + 0.5 + 5);
  assert.equal(ev('=AVERAGE(A1:A4)'), (5 + 12 + 12) / 3);
});
test('real text still is text', () => {
  assert.equal((ev('=A2+1') as { code: string }).code, '#VALUE!');
  assert.equal(ev('=IF(A2="abc",1,0)'), 1);
});

import { coerce, detectType } from '../src/core/typeDetect';
test('data columns: grouped / Persian-formatted numbers are numbers, codes stay text', () => {
  assert.equal(detectType(['1,234', '12,345,678', '5']), 'integer');
  assert.equal(detectType(['1,234.5', '2', '3.25']), 'real');
  assert.equal(detectType(['۱٬۲۳۴', '۵']), 'integer');
  assert.equal(detectType(['۱،۲۳۴', '۵']), 'integer');
  assert.equal(detectType(['1,23', '4']), 'text');
  assert.equal(detectType(['0912345', '5']), 'text');
  assert.equal(coerce('1,234', 'integer'), 1234);
  assert.equal(coerce('۱،۲۳۴٫۵', 'real'), 1234.5);
  assert.equal(coerce('abc', 'integer'), undefined);
  assert.equal(parseTyped('۱،۲۳۴').raw, '1234');
});
