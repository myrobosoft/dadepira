import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { buildAppHtml, buildConfig, emptyApp, estimateAppBytes, migrateApp, safeJson, tableToData } from '../src/core/appBuilder';
import { duplicateBlock, getBlock, insertBlock, locate, moveBlock, newBlock, removeBlock, updateBlock, usedSources } from '../src/core/appPage';
import type { AppDef, Table } from '../src/core/types';

const table: Table = {
  name: 'Sales',
  columns: [{ name: 'Name', type: 'text' }, { name: 'City', type: 'text' }, { name: 'Total', type: 'integer' }],
  rows: [['Ali <b>', 'Tehran', 10], ['Sara', 'Shiraz', 20], ['Omid', 'Tehran', 30]],
};
const data = { s1: tableToData('Sales', table) };
const mkApp = (mode: 'static' | 'live' = 'static'): AppDef => emptyApp('a1', 'Shop', 'en', mode, { id: 's1', name: 'Sales', kind: 'table', ref: 'Sales' });

describe('app page model', () => {
  test('a new app has header, body (search, stats, records) and footer', () => {
    const a = mkApp();
    assert.equal(a.page.header[0].type, 'heading');
    assert.deepEqual(a.page.body.map((b) => b.type), ['search', 'stats', 'records']);
    assert.ok(a.page.footer.length > 0);
    assert.ok(!mkApp().page.body.some((b) => b.type === 'form'));
    assert.ok(mkApp('live').page.body.some((b) => b.type === 'form'));
  });
  test('insert, move, duplicate and remove blocks, including inside columns', () => {
    let page = mkApp().page;
    const cols = newBlock('columns', 's1', 'en');
    page = insertBlock(page, cols, { region: 'body' }, 0);
    const stat = page.body.find((b) => b.type === 'stats')!;
    page = moveBlock(page, stat.id, { parent: cols.id, col: 1 });
    assert.equal(getBlock(page, cols.id)!.cols![1][0].id, stat.id);
    assert.ok(!page.body.some((b) => b.id === stat.id));
    // a block cannot be dropped into itself
    assert.equal(moveBlock(page, cols.id, { parent: cols.id, col: 0 }), page);
    const d = duplicateBlock(page, stat.id);
    assert.notEqual(d.id, stat.id);
    assert.equal(getBlock(d.page, cols.id)!.cols![1].length, 2);
    const removed = removeBlock(d.page, d.id);
    assert.equal(getBlock(removed, cols.id)!.cols![1].length, 1);
    assert.equal(locate(removed, stat.id)!.index, 0);
  });
  test('moving down inside one list lands where expected', () => {
    let page = mkApp().page;
    const [a, b, c] = page.body;
    page = moveBlock(page, a.id, { region: 'body' }, 2); // before c
    assert.deepEqual(page.body.map((x) => x.id), [b.id, a.id, c.id]);
  });
  test('changing the number of columns keeps nested blocks', () => {
    let page = mkApp().page;
    const cols = newBlock('columns', 's1', 'en');
    page = insertBlock(page, cols, { region: 'body' });
    const t = newBlock('text', 's1', 'en');
    page = insertBlock(page, t, { parent: cols.id, col: 1 });
    page = updateBlock(page, cols.id, { n: 1 });
    assert.equal(getBlock(page, cols.id)!.cols!.length, 1);
    assert.equal(getBlock(page, cols.id)!.cols![0][0].id, t.id);
    page = updateBlock(page, cols.id, { n: 3 });
    assert.equal(getBlock(page, cols.id)!.cols!.length, 3);
  });
  test('usedSources lists only sources that blocks refer to', () => {
    const a = mkApp();
    assert.deepEqual([...usedSources(a.page)], ['s1']);
    assert.equal(usedSources(emptyApp('x', 'X', 'en').page).size, 0);
  });
});

describe('app builder', () => {
  test('exported html is one complete, self-contained file with the data embedded once', () => {
    const html = buildAppHtml({ app: { ...mkApp(), name: 'My <app>' }, data });
    assert.ok(html.startsWith('<!doctype html>') && html.trim().endsWith('</html>'));
    assert.ok(html.includes('<title>My &lt;app&gt;</title>'));
    assert.equal((html.match(/id="dd-app-data"/g) ?? []).length, 1);
    assert.ok(!html.includes('Ali <b>'), 'data is escaped inside json');
    assert.ok(!/<script[^>]+src=/i.test(html) && !/<link[^>]+href=/i.test(html));
    const m = /<script id="dd-app-data" type="application\/json">([\s\S]*?)<\/script>/.exec(html)!;
    const cfg = JSON.parse(m[1]);
    assert.equal(cfg.sources.s1.rows.length, 3);
    assert.equal(cfg.live, false);
  });
  test('safeJson never closes the script element', () => {
    const j = safeJson({ a: '</script><!-- & \u2028' });
    assert.ok(!/<\/script|<!--|\u2028/i.test(j));
    assert.equal(JSON.parse(j).a, '</script><!-- & \u2028');
  });
  test('only used sources are embedded', () => {
    const a = mkApp();
    const cfg = buildConfig({ app: a, data: { ...data, s2: tableToData('Other', table) } });
    assert.deepEqual(Object.keys(cfg.sources), ['s1']);
    assert.ok(estimateAppBytes(a, data) > 0);
  });
  test('records can show each row through a form template', () => {
    const a = mkApp();
    const rec = a.page.body.find((b) => b.type === 'records')!;
    rec.p.detail = 'form';
    rec.p.formId = 'f1';
    const cfg = buildConfig({ app: a, data, forms: [{ id: 'f1', name: 'F', html: '<p>{{Name}} - {{City}}</p>', page: null, queryId: null }] as never, date: 'D' });
    assert.equal(cfg.det[rec.id].length, 3);
    assert.ok(cfg.det[rec.id][1].includes('Sara') && cfg.det[rec.id][1].includes('Shiraz'));
  });
  test('an old phone-book style app becomes a page with search, filters and a list', () => {
    const legacy = { id: 'o1', name: 'Old', lang: 'fa', title: 'دفترچه', subtitle: 'زیر', queryId: 'q1', titleCol: 'نام', subtitleCol: 'شهر', metaCols: ['تعداد'], searchCols: [], facetCols: ['شهر'], detailMode: 'form', formId: 'f9', detailCols: [], sortCol: 'نام', accent: '#123456', theme: 'dark' } as unknown as AppDef;
    const m = migrateApp(legacy, [{ id: 'q1', name: 'کارت مشتریان' } as never]);
    assert.equal(m.mode, 'static');
    assert.deepEqual(m.sources, [{ id: 's1', name: 'کارت مشتریان', kind: 'query', ref: 'q1' }]);
    assert.deepEqual(m.page.body.map((b) => b.type), ['search', 'filter', 'records']);
    const rec = m.page.body[2];
    assert.equal(rec.p.detail, 'form');
    assert.equal(rec.p.formId, 'f9');
    assert.equal(m.page.style.accent, '#123456');
    assert.equal(m.page.style.theme, 'dark');
    assert.equal(migrateApp(m), m, 'migrating twice changes nothing');
  });
});
