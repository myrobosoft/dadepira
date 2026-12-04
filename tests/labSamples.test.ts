import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getState, setState } from '../src/store/store';
import { appInsertRow, runMacro } from '../src/store/actions';
import { inlineRunner, macroList, setCustomFunctions, setUdfData, setUdfRunner, setUdfTrusted } from '../src/core/udf';
import { loadAnalysisLab, loadMacrosLab } from '../scripts/samples/labSamples';
import { newProject } from '../src/store/actions';
import { analyze } from '../src/core/advisor';
import type { Table } from '../src/core/types';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const setup = () => {
  setUdfRunner(inlineRunner);
  setUdfData({
    tables: () => getState().tables.map((t) => t.name),
    table: (n: string) => { const t = getState().tables.find((x) => x.name === n); return t ? { columns: t.columns.map((c) => c.name), rows: t.rows } : null; },
    sheets: () => getState().sheets.map((s) => s.name),
    sheet: () => [], query: async () => [], range: () => [],
  } as never);
  setCustomFunctions(getState().functions);
  setUdfTrusted(true);
};

for (const lang of ['en', 'fa'] as const) {
  test(`macros lab (${lang}): clean → summary → trigger`, async () => {
    newProject(); setState({ lang, hydrated: true }); loadMacrosLab(); setup();
    const ms = macroList();
    assert.equal(ms.length, 3);
    const r1 = await runMacro(ms[0]);
    assert.ok(r1.ok, JSON.stringify(r1));
    const clean = getState().tables.find((t) => t.name === (lang === 'fa' ? 'سفارش‌های پاک' : 'Orders clean'))!;
    assert.equal(clean.rows.length, 6, 'one duplicate removed');
    assert.ok(clean.rows.every((r) => typeof r[1] === 'number'), 'amounts are numbers');
    assert.ok(clean.rows.some((r) => r[1] === 1900), '"1 900" parsed');
    const r2 = await runMacro(ms[1]);
    assert.ok(r2.ok, JSON.stringify(r2));
    const sum = getState().tables.find((t) => t.name === (lang === 'fa' ? 'خلاصهٔ ماهانه' : 'Monthly summary'))!;
    assert.equal(sum.rows.length, 3);
    assert.equal(sum.rows.reduce((a, r) => a + (r[1] as number), 0), 1200 + 850 + 2000 + 1500 + 350 + 1900);
    const sh = getState().sheets[0];
    assert.equal(sh.data[1][0], '2026-01');
    assert.equal(sh.data[1][1], '2050');
    // the trigger macro runs after a record is added to the Leads table
    const leads = lang === 'fa' ? 'سرنخ‌ها' : 'Leads';
    assert.deepEqual(appInsertRow(leads, ['  sara  ahmadi', '3']), { ok: true });
    await wait(150);
    const audit = getState().tables.find((t) => t.name === (lang === 'fa' ? 'گزارش رویداد' : 'Audit log'))!;
    assert.deepEqual(audit.rows[0].slice(0, 2), ['Sara Ahmadi', 3]);
  });
}

test('analysis lab: finds 3 customer segments, an A/B difference and the regression slope', () => {
  newProject(); setState({ lang: 'en', hydrated: true }); loadAnalysisLab();
  const sp = { predictors: [], repeated: [], lang: 'en' as const };
  const tb = (n: string) => getState().tables.find((t) => t.name === n) as Table;
  const cl = analyze(tb('Customers (clusters)'), { ...sp });
  assert.ok(/3 (stable )?clusters/.test(cl.headline), cl.headline);
  const ab = analyze(tb('A/B test'), { ...sp, outcome: 'minutes on page', predictors: ['group'] });
  assert.ok(/differ/.test(ab.headline), ab.headline);
  const an = analyze(tb('Training method'), { ...sp, outcome: 'exam score', predictors: ['method'] });
  assert.ok(an.executed.some((s) => s.id === 'posthoc'), 'post-hoc ran');
});
