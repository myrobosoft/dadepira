import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { buildAppHtml, emptyApp, tableToData } from '../src/core/appBuilder';
import type { AppData } from '../src/core/appBuilder';
import { eachBlock, usedSources } from '../src/core/appPage';
import { SECTIONS, TEMPLATES, analyze, sectionBlocks, templatePage } from '../src/core/appTemplates';
import type { TemplateKind } from '../src/core/appTemplates';
import type { AppSource, Relation, Table } from '../src/core/types';

const orders: Table = {
  name: 'orders',
  columns: [
    { name: 'order_id', type: 'integer' }, { name: 'customer_id', type: 'integer' }, { name: 'product', type: 'text' },
    { name: 'status', type: 'text' }, { name: 'amount', type: 'real' }, { name: 'day', type: 'date' },
  ],
  rows: Array.from({ length: 30 }, (_, i) => [i + 1, (i % 3) + 1, 'P' + i, ['new', 'paid', 'sent'][i % 3], 10 + i, '2026-01-' + String((i % 28) + 1).padStart(2, '0')]),
} as Table;
const customers: Table = {
  name: 'customers',
  columns: [{ name: 'customer_id', type: 'integer' }, { name: 'name', type: 'text' }, { name: 'city', type: 'text' }],
  rows: [[1, 'Ali', 'Tehran'], [2, 'Sara', 'Shiraz'], [3, 'Reza', 'Tehran']],
} as Table;
const rels: Relation[] = [{ id: 'r', fromTable: 'orders', fromColumn: 'customer_id', toTable: 'customers', toColumn: 'customer_id' }];

describe('templates', () => {
  test('analyze finds title, numbers, categories, date and id', () => {
    const d = tableToData('orders', orders, { tables: [orders, customers], relations: rels });
    const sh = analyze(d);
    assert.equal(sh.idCol, 'order_id');
    assert.ok(sh.nums.includes('amount'));
    assert.ok(!sh.nums.includes('order_id'));
    assert.ok(!sh.nums.includes('customer_id'), 'foreign keys are not summed');
    assert.equal(sh.date, 'day');
    assert.equal(sh.status, 'status');
    assert.ok(sh.cats.includes('customer_id'), 'FK shown by label is a category');
  });

  test('every template makes a page whose blocks point at existing sources', () => {
    const sources: AppSource[] = [{ id: 's1', name: 'customers', kind: 'table', ref: 'customers' }, { id: 's2', name: 'orders', kind: 'table', ref: 'orders' }];
    const data: Record<string, AppData> = {
      s1: tableToData('customers', customers, { tables: [orders, customers], relations: rels }),
      s2: tableToData('orders', orders, { tables: [orders, customers], relations: rels }),
    };
    const links = [{ childId: 's2', childCol: 'customer_id', masterId: 's1', masterCol: 'customer_id' }];
    for (const t of TEMPLATES) {
      for (const lang of ['en', 'fa'] as const) {
        const page = templatePage({ kind: t.kind, lang, title: 'T', mode: t.live ? 'live' : 'static', sources, data, links });
        eachBlock(page, (b) => {
          const src = b.p.source as string | undefined;
          if (src) assert.ok(sources.some((x) => x.id === src), `${t.kind}: unknown source ${src}`);
        });
        const app = { ...emptyApp('a', 'A', lang, t.live ? 'live' : 'static', sources[0]), sources, page };
        const html = buildAppHtml({ app, data });
        assert.ok(html.includes('dd-app-data'), t.kind);
      }
    }
  });

  test('master-detail links the child table through the relation', () => {
    const sources: AppSource[] = [{ id: 's1', name: 'customers', kind: 'table', ref: 'customers' }, { id: 's2', name: 'orders', kind: 'table', ref: 'orders' }];
    const data = { s1: tableToData('customers', customers), s2: tableToData('orders', orders) };
    const page = templatePage({ kind: 'master', lang: 'en', title: 'T', mode: 'static', sources, data, links: [{ childId: 's2', childCol: 'customer_id', masterId: 's1', masterCol: 'customer_id' }] });
    let linked = 0;
    eachBlock(page, (b) => { if (b.p.linkSource === 's1' && b.p.linkCol === 'customer_id' && b.p.linkMaster === 'customer_id') linked++; });
    assert.ok(linked >= 2);
    assert.ok(usedSources(page).has('s2'));
  });

  test('landing page needs no data; kanban uses the status column', () => {
    const l = templatePage({ kind: 'landing', lang: 'en', title: 'Hi', mode: 'static', sources: [], data: {} });
    assert.ok(l.body.length >= 4);
    const sources: AppSource[] = [{ id: 's1', name: 'orders', kind: 'table', ref: 'orders' }];
    const k = templatePage({ kind: 'kanban', lang: 'en', title: 'K', mode: 'live', sources, data: { s1: tableToData('orders', orders) } });
    let col = '';
    eachBlock(k, (b) => { if (b.type === 'kanban') col = String(b.p.groupCol); });
    assert.equal(col, 'status');
  });

  test('sections produce blocks', () => {
    const d = tableToData('orders', orders);
    for (const s of SECTIONS) assert.ok(sectionBlocks(s.kind, 's1', d, 'en').length >= 1, s.kind);
    const kinds: TemplateKind[] = TEMPLATES.map((x) => x.kind);
    assert.equal(kinds.length, 7);
  });
});

import { styleFromDeckTheme, defaultStyle as dflt } from '../src/core/appPage';
import { BUILTIN_THEMES } from '../src/core/deckThemes';

test('app style follows a presentation theme', () => {
  const ion = BUILTIN_THEMES.find((t) => t.id === 'ion')!;
  const on = styleFromDeckTheme(dflt(), ion, true);
  assert.equal(on.accent, ion.accent);
  assert.equal(on.theme, 'dark');
  assert.equal(on.colors?.bg, 'transparent');
  assert.match(on.colors!.border!, /^#[0-9a-f]{6}$/i);
  const plain = styleFromDeckTheme(dflt(), BUILTIN_THEMES[0], false);
  assert.equal(plain.theme, 'light');
  assert.match(plain.colors!.bg!, /^#[0-9a-f]{6}$/i);
});
