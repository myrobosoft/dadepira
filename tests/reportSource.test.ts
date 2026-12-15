import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sourceHtml, sourceText } from '../src/core/reportSource';
import { decisionReportHtml, reportWorkspaces } from '../src/core/wordConfig';

const info = { dashboard: 'Sales <2026>', tables: ['orders', 'cities'], filters: ['day: Last 30 days'], date: new Date(2026, 11, 14) };

test('source line: dashboard, tables, filters and date', () => {
  assert.equal(sourceText(info, 'en'), 'Source: Sales <2026> (orders, cities) — Filters: day: Last 30 days — Data as of: 2026-12-14');
  const fa = sourceText(info, 'fa');
  assert.ok(fa.startsWith('منبع: Sales <2026> (orders، cities)'));
  assert.ok(fa.includes('فیلتر: day: Last 30 days') && fa.includes('تاریخ داده:'));
});

test('without tables or filters those parts are left out; html is escaped', () => {
  const t = sourceText({ ...info, tables: [], filters: [] }, 'en');
  assert.equal(t, 'Source: Sales <2026> — Data as of: 2026-12-14');
  const h = sourceHtml(info, 'en');
  assert.ok(h.includes('Sales &lt;2026&gt;') && !h.includes('<2026>'));
});

test('decision report workspace: summary with the three questions, findings, recommendations; both languages', () => {
  for (const lang of ['en', 'fa'] as const) {
    const ws = reportWorkspaces(lang).find((w) => w.id === 'decision') as { template?: { html: string } } | undefined;
    assert.ok(ws?.template);
    const h = ws!.template!.html;
    assert.equal(h, decisionReportHtml(lang));
    assert.equal((h.match(/<h2>/g) ?? []).length, 5);
    assert.equal((h.match(/<strong>/g) ?? []).length, 3);
    assert.ok(lang === 'en' ? h.includes('Executive summary') && h.includes('What should be done') : h.includes('خلاصهٔ مدیریتی') && h.includes('چه کاری باید انجام شود'));
  }
});
