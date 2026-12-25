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

test('a template can open empty: example rows go, settings stay; only where that leaves it usable', () => {
  assert.deepEqual(STARTERS.filter((s) => s.blankKeeps).map((s) => s.id), ['project', 'okr']);
  for (const s of STARTERS.filter((x) => x.blankKeeps)) for (const lang of ['en', 'fa'] as const) {
    const full = parseProject(starterText(s.id, lang));
    const empty = parseProject(starterText(s.id, lang, true));
    assert.deepEqual(empty.tables.map((t) => t.name), full.tables.map((t) => t.name));
    empty.tables.forEach((t, i) => {
      const settings = t.columns.length === 2;
      assert.deepEqual(t.rows, settings ? full.tables[i].rows : [], `${s.id}/${t.name}`);
      assert.deepEqual(t.columns, full.tables[i].columns);
    });
    assert.ok(empty.tables.some((t) => t.rows.length === 1), 'the settings row is there');
  }
  assert.ok(parseProject(starterText('okr', 'en')).tables[0].rows.length > 0, 'the built-in example itself is not changed');
  assert.throws(() => starterText('sales', 'en', true));
});
