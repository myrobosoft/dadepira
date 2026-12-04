import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HR_SURVEYS, buildHrSurvey } from '../scripts/samples/hrSurveys';
import { respondentWeights, summaryTable, toNum, validateResponses } from '../src/core/survey';
import type { Survey } from '../src/core/survey';

const kinds = Object.keys(HR_SURVEYS) as (keyof typeof HR_SURVEYS)[];
const head = { question: 'Q', type: 'T', option: 'O', n: 'N', pct: '%', mean: 'M', sd: 'SD' };

for (const lang of ['en', 'fa'] as const) {
  for (const kind of kinds) {
    const b = buildHrSurvey(kind, lang);
    const sv: Survey = { id: 's', name: kind, table: b.table.name, questions: b.questions, checks: b.checks, weights: b.weights };

    test(`HR survey ${kind} (${lang}): structure and answer ranges`, () => {
      assert.equal(b.table.columns.length, b.questions.length);
      assert.ok(b.table.rows.length >= 70);
      assert.ok(new Set(b.questions.map((q) => q.type)).size >= 6, 'at least six question types');
      assert.ok(b.questions.some((q) => q.reverse), 'has a reverse-worded item');
      assert.ok(b.checks.length >= 3);
      b.questions.forEach((q, ci) => {
        const cells = b.table.rows.map((r) => r[ci]);
        if (q.type === 'likert') cells.forEach((c) => c === null || assert.ok((toNum(c) as number) >= (q.min ?? 1) && (toNum(c) as number) <= (q.max ?? 5), q.col));
        if (q.type === 'nps') cells.forEach((c) => assert.ok(typeof c === 'number' && c >= 0 && c <= 10, q.col));
        if (q.type === 'single' || q.type === 'ordinal') cells.forEach((c) => c === null || assert.ok((q.options ?? []).includes(String(c)), `${q.col}: ${c}`));
        if (q.type === 'multi') cells.forEach((c) => c === null || String(c).split(';').forEach((o) => assert.ok((q.options ?? []).includes(o), `${q.col}: ${o}`)));
        if (q.type === 'ordinal') assert.deepEqual(Object.keys(q.scores ?? {}), q.options);
      });
    });

    test(`HR survey ${kind} (${lang}): checks catch careless answers but not the design`, () => {
      const v = validateResponses(b.table, sv);
      const n = b.table.rows.length;
      for (const r of v.results) {
        if (r.check.kind === 'logic') assert.equal(r.failed.length, 0, 'skip patterns hold by design');
        if (r.check.kind === 'attention') assert.ok(r.failed.length > 0 && r.failed.length < n * 0.15);
        if (r.check.kind === 'consistency') assert.ok(r.failed.length < n * 0.3, `consistency fails ${r.failed.length}/${n}`);
        if (r.check.kind === 'straight') assert.ok(r.failed.length < n * 0.2, `straight-lining ${r.failed.length}/${n}`);
      }
      assert.ok(v.failed.length < n * 0.4);
    });

    test(`HR survey ${kind} (${lang}): deterministic and summary runs`, () => {
      assert.deepEqual(buildHrSurvey(kind, lang).table.rows, b.table.rows);
      const s = summaryTable(sv, b.table, head);
      assert.ok(s.rows.length > 10);
    });
  }

  test(`HR engagement (${lang}): weights bring the departments back to headcount`, () => {
    const b = buildHrSurvey('engagement', lang);
    const sv: Survey = { id: 's', name: 'e', table: b.table.name, questions: b.questions, checks: b.checks, weights: b.weights };
    const info = respondentWeights(b.table, sv)!;
    assert.ok(info && info.ne < b.table.rows.length && info.deff > 1.05);
    assert.ok(info.max / Math.max(info.min, 1e-9) < 60);
    const dci = b.table.columns.findIndex((c) => c.name === b.weights!.margins![0].col);
    const targets = b.weights!.margins![0].targets;
    const tot = info.w.reduce((a, x) => a + x, 0);
    const share: Record<string, number> = {};
    info.w.forEach((w, k) => { const d = String(b.table.rows[k][dci]); share[d] = (share[d] ?? 0) + (100 * w) / tot; });
    for (const [d, t] of Object.entries(targets)) assert.ok(Math.abs((share[d] ?? 0) - t) < 2.5, `${d}: ${share[d]} vs ${t}`);
  });

  test(`HR 360 (${lang}): rater weights come from the table; self rates higher`, () => {
    const b = buildHrSurvey('feedback360', lang);
    const sv: Survey = { id: 's', name: 'f', table: b.table.name, questions: b.questions, weights: b.weights };
    const info = respondentWeights(b.table, sv)!;
    assert.ok(info && info.w.length === b.table.rows.length);
    const wi = b.table.columns.findIndex((c) => c.name === b.weights!.col);
    assert.deepEqual([...new Set(b.table.rows.map((r) => r[wi]))].sort(), [0.5, 1, 1.2, 1.5]);
    const ri = b.table.columns.findIndex((c) => b.questions.find((q) => q.col === c.name && q.type === 'single' && q.options!.length === 4 && q.options!.includes(lang === 'fa' ? 'خود' : 'Self')));
    const c0 = b.table.columns.findIndex((c) => c.name === b.questions.find((q) => q.type === 'likert')!.col);
    const avg = (f: (r: unknown[]) => boolean) => { const x = b.table.rows.filter(f).map((r) => r[c0]).filter((v): v is number => typeof v === 'number'); return x.reduce((a, y) => a + y, 0) / x.length; };
    const self = lang === 'fa' ? 'خود' : 'Self';
    assert.ok(avg((r) => r[ri] === self) > avg((r) => r[ri] !== self));
  });
}

test('HR onboarding: buddy and equipment follow-ups are empty by design', () => {
  const b = buildHrSurvey('onboarding', 'en');
  const q = (name: string) => b.table.columns.findIndex((c) => c.name === name);
  const bud = q('Did you have a buddy?'), budh = q('If yes: my buddy was helpful'), eq = q('Was your equipment ready on day one?'), dl = q('If no: days until you had access');
  assert.ok(b.table.rows.some((r) => r[bud] === 'No') && b.table.rows.some((r) => r[bud] === 'Yes'));
  for (const r of b.table.rows) {
    if (r[bud] === 'No') assert.equal(r[budh], null);
    if (r[eq] === 'Yes') assert.equal(r[dl], null);
    if (r[eq] === 'No') assert.ok(typeof r[dl] === 'number');
  }
});
