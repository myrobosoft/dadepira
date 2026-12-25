import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STARTERS, starterText } from '../src/core/starters';
import { parseProject } from '../src/core/storage';

test('every ready template is a valid project with data, in English and Persian', () => {
  assert.equal(new Set(STARTERS.map((s) => s.id)).size, STARTERS.length);
  for (const s of STARTERS) {
    const en = parseProject(starterText(s.id, 'en'));
    const fa = parseProject(starterText(s.id, 'fa'));
    for (const p of [en, fa]) {
      assert.ok(p.tables.length > 0 && p.tables.every((t) => t.rows.length > 0), s.id);
      assert.ok(p.dashboards.length > 0, `${s.id} has a dashboard`);
    }
    assert.match(fa.name, /[\u0600-\u06FF]/);
    assert.notEqual(en.name, fa.name);
  }
});
