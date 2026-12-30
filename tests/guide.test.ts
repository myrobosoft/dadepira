import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GUIDE } from '../src/core/guide';
import type { Tx } from '../src/core/guide';

const texts = (): { id: string; t: Tx }[] => {
  const out: { id: string; t: Tx }[] = [];
  for (const s of GUIDE) {
    out.push({ id: s.id, t: s.title });
    for (const b of s.blocks) {
      if ('h' in b) out.push({ id: s.id, t: b.h });
      else if ('p' in b) out.push({ id: s.id, t: b.p });
      else for (const t of 'ul' in b ? b.ul : b.ol) out.push({ id: s.id, t });
    }
  }
  return out;
};

test('every guide text has an English and a Persian version', () => {
  for (const { id, t } of texts()) {
    assert.ok(t[0].trim().length > 3, `${id}: empty English text`);
    assert.ok(t[1].trim().length > 3, `${id}: empty Persian text`);
    assert.ok(/[؀-ۿ]/.test(t[1]), `${id}: the Persian text has no Persian letters: ${t[1].slice(0, 40)}`);
  }
});

test('section ids are unique and the sections for the newer features exist', () => {
  const ids = GUIDE.map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ['data', 'dash', 'presentations', 'apps', 'reports']) assert.ok(ids.includes(id), id);
});

test('the guide mentions the newer features in both languages', () => {
  const all = texts().map((x) => x.t.join(' ')).join('\n');
  for (const word of ['Project check', 'بررسی پروژه', 'Refresh data', 'به‌روزرسانی داده', 'Slide check', 'Outline view', 'Fields per step', 'only warn', 'فقط هشدار', 'Light copy', 'نسخهٔ سبک', 'Persian alphabet', 'الفبای فارسی', 'Chance findings']) {
    assert.ok(all.includes(word), `missing: ${word}`);
  }
});
