import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MASK_JS, APP_JS } from '../src/core/appRuntime';
import { tableToData } from '../src/core/appBuilder';
import { formatMask, maskComplete, maskExample } from '../src/core/inputMask';
import type { Table } from '../src/core/types';

test('typing digits fills dashes and brackets by itself', () => {
  assert.equal(formatMask('(000) 000-0000', '1'), '(1');
  assert.equal(formatMask('(000) 000-0000', '123'), '(123');
  assert.equal(formatMask('(000) 000-0000', '1234'), '(123) 4');
  assert.equal(formatMask('(000) 000-0000', '1234567890'), '(123) 456-7890');
  assert.equal(formatMask('000-00-0000', '123456789'), '123-45-6789');
});

test('a trailing literal is not forced, so Backspace works', () => {
  assert.equal(formatMask('000-00-0000', '123'), '123');
  assert.equal(formatMask('000-00-0000', '123-'), '123');
  assert.equal(formatMask('000-00-0000', '123-4'), '123-4');
});

test('formatting its own output changes nothing; typed literals are accepted', () => {
  for (const [m, t] of [['(000) 000-0000', '(123) 456-7890'], ['000-00-0000', '123-45-6789'], ['LL-0000', 'ab-1234'], ['00/00/0000', '12/05/2026']] as const) {
    assert.equal(formatMask(m, t), t, `${m} / ${t}`);
    assert.equal(formatMask(m, formatMask(m, t)), t);
  }
});

test('wrong characters are dropped, extra ones are cut, Persian digits become Latin', () => {
  assert.equal(formatMask('000-00-0000', '12a3b45'), '123-45');
  assert.equal(formatMask('000-00', '123456789'), '123-45');
  assert.equal(formatMask('000-0000', '۱۲۳۴۵۶۷'), '123-4567');
  assert.equal(formatMask('LL-0000', 'ab34'), 'ab-34');
  assert.equal(formatMask('\\0 00', '12'), '0 12', 'backslash makes a literal');
});

test('complete means every required place filled; optional places may be left out', () => {
  assert.ok(maskComplete('000-00-0000', '123-45-6789'));
  assert.ok(!maskComplete('000-00-0000', '123-45-678'));
  assert.ok(!maskComplete('000-00-0000', '123456789'), 'must be in the masked form');
  assert.ok(maskComplete('000-999', '123-45'));
  assert.ok(maskComplete('000-999', '123'));
  assert.ok(!maskComplete('LL-0000', 'a1-1234'));
  assert.ok(!maskComplete('00', '123'), 'too long');
});

test('example shows the shape', () => {
  assert.equal(maskExample('(000) 000-0000'), '(123) 456-7890');
  assert.equal(maskExample('LL-0000'), 'AA-1234');
});

test('the formatter inside apps gives the same text as the one in the table (many masks and inputs)', () => {
  const ddMask = new Function(`${MASK_JS}; return ddMask;`)() as (m: string, t: string) => string;
  const masks = ['(000) 000-0000', '000-00-0000', 'LL-0000', '00/00/0000', '\\0 00', '000-999', 'AA 00 a', '&&-00', '0000 0000 0000'];
  const inputs = ['', '1', '123', '1234567890', '(123) 456-7890', '123-45-6789', '12a3b45', 'ab34', 'ab-1234', '۱۲۳۴۵۶۷', '١٢٣٤', '12/05/2026', 'x 12 y', 'علی-12', '  12 34', '12-', '1 2 3 4 5 6 7 8 9 0 1 2', 'ab12cd34ef56'];
  for (const m of masks) for (const i of inputs) assert.equal(ddMask(m, i), formatMask(m, i), `${m} / ${i}`);
});

test('apps: the entry form gets the masks of the table design (text columns only) and the runtime formats while typing', () => {
  const t = { name: 'P', columns: [{ name: 'Phone', type: 'text', spec: { mask: '(000) 000-0000' } }, { name: 'Qty', type: 'integer', spec: { mask: '00' } }, { name: 'Name', type: 'text' }], rows: [] } as unknown as Table;
  const d = tableToData('P', t);
  assert.deepEqual(d.masks, { Phone: { m: '(000) 000-0000', e: '(123) 456-7890' } });
  assert.equal(tableToData('P', { ...t, columns: [t.columns[2]] } as unknown as Table).masks, undefined);
  assert.ok(APP_JS.includes('function ddMask(') && APP_JS.includes('s.masks[c]'));
  assert.ok(!APP_JS.includes('${'), 'the placeholder was replaced');
});
