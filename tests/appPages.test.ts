import test from 'node:test';
import assert from 'node:assert/strict';
import { HOME, addPage, commitPage, defaultPage, eachBlock, movePage, newBlock, pageEntries, removePage, renamePage, usedSources, viewPage } from '../src/core/appPage';
import { dashboardBlocks, presentationBlocks } from '../src/core/appFromProject';
import { emptyQuery } from '../src/core/sqlBuilder';
import type { Dashboard, Presentation } from '../src/core/types';

const base = () => defaultPage('T', 's1', 'en', 'static');

test('pages: add, view, edit and commit back', () => {
  const b = newBlock('text', 's1', 'en');
  const { page, id } = addPage(base(), 'Second', [b]);
  assert.deepEqual(pageEntries(page, 'en').map((e) => e.name), ['Home', 'Second']);
  const v = viewPage(page, id);
  assert.equal(v.body[0].id, b.id);
  const edited = { ...v, body: [...v.body, newBlock('divider', '', 'en')], header: [] };
  const back = commitPage(page, edited, id);
  assert.equal(back.pages![0].body.length, 2);
  assert.equal(back.body.length, page.body.length, 'home body untouched');
  assert.equal(back.header.length, 0, 'header is shared');
  const home = commitPage(back, { ...viewPage(back, HOME), body: [] }, HOME);
  assert.equal(home.body.length, 0);
  assert.equal(home.pages!.length, 1);
});

test('pages: rename, move, remove; blocks of every page count as used', () => {
  let { page } = addPage(base(), 'B', [newBlock('records', 'sX', 'en')]);
  page = addPage(page, 'C', []).page;
  page = renamePage(page, HOME, 'Start');
  assert.equal(pageEntries(page, 'fa')[0].name, 'Start');
  page = movePage(page, page.pages![1].id, -1);
  assert.deepEqual(page.pages!.map((p) => p.name), ['C', 'B']);
  assert.ok(usedSources(page).has('sX') && usedSources(page).has('s1'));
  let n = 0;
  eachBlock(page, () => n++);
  assert.ok(n > 5);
  page = removePage(page, page.pages![0].id);
  assert.equal(page.pages!.length, 1);
});

test('dashboard and presentation become blocks and sources', () => {
  const q = { ...emptyQuery('q1', 'Sales'), base: 't' };
  const w = (id: string, type: 'column' | 'kpi' | 'table', x: number, y: number) => ({ id, type, title: id, queryId: 'q1', x: 'cat', y: ['amt'], agg: 'sum' as const, stacked: false, sort: 'none' as const, limit: 0, rect: { x, y, w: 4, h: 3 } });
  const dash: Dashboard = { id: 'd1', name: 'Dash', filters: [], widgets: [w('a', 'kpi', 0, 0), w('b', 'column', 4, 0), w('c', 'table', 0, 3)] };
  const r = dashboardBlocks(dash, [q], [], 'en');
  assert.equal(r.sources.length, 1);
  assert.equal(r.blocks[0].type, 'heading');
  assert.equal(r.blocks[1].type, 'columns');
  assert.equal(r.blocks[1].cols!.length, 2);
  assert.equal(r.blocks[2].type, 'records');
  const pres: Presentation = { id: 'p', name: 'Deck', slides: [
    { id: 's1', theme: 'plain', notes: '', elements: [{ id: 'e1', kind: 'text', rect: { x: 0, y: 0, w: 1, h: 1 }, text: 'Hello', size: 40, bold: true, italic: false, align: 'start', color: 'text', role: 'title' }, { id: 'e2', kind: 'chart', rect: { x: 0, y: 5, w: 1, h: 1 }, dashboardId: 'd1', widgetId: 'b' }] },
    { id: 's2', theme: 'plain', notes: '', elements: [] },
  ] };
  const pr = presentationBlocks(pres, [dash], [q], [], 'en');
  const tabs = pr.blocks[1];
  assert.equal(tabs.type, 'tabs');
  assert.equal(tabs.cols!.length, 2);
  assert.equal(tabs.cols![0][0].type, 'heading');
  assert.equal(tabs.cols![0][1].type, 'chart');
  assert.equal(String(tabs.p.titles).split('\n')[0], 'Hello');
});
