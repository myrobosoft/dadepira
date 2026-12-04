import assert from 'node:assert/strict';
import { describe, test as it } from 'node:test';
import { fillTemplate, formTemplate, isTruthy, listPlaceholders, searchRows, starterTemplate, unknownFields } from '../src/core/forms';

const cols = ['Name', 'Active', 'City'];
const ctx = { index: 0, total: 3, date: '2026-10-27' };

describe('forms', () => {
  it('fills fields and escapes html', () => {
    const out = fillTemplate('<p>Hi {{Name}} from {{ city }}</p>', cols, ['<b>Ali</b>', 1, 'Tehran'], ctx);
    assert.equal(out, '<p>Hi &lt;b&gt;Ali&lt;/b&gt; from Tehran</p>');
  });
  it('handles placeholders split by formatting tags and nbsp', () => {
    assert.equal(fillTemplate('{{<b>Na</b>me}}', cols, ['Sara', 1, 'x'], ctx), 'Sara');
    assert.equal(fillTemplate('{{&nbsp;Name&nbsp;}}', cols, ['Sara', 1, 'x'], ctx), 'Sara');
  });
  it('renders checkboxes from true/false and equality', () => {
    assert.ok(String(fillTemplate('{{?Active}}', cols, ['a', 1, 'c'], ctx)).includes('☑'));
    assert.ok(String(fillTemplate('{{?Active}}', cols, ['a', 0, 'c'], ctx)).includes('☐'));
    assert.ok(String(fillTemplate('{{?Active}}', cols, ['a', 'بله', 'c'], ctx)).includes('☑'));
    assert.ok(String(fillTemplate('{{?City=tehran}}', cols, ['a', 0, 'Tehran'], ctx)).includes('☑'));
    assert.ok(String(fillTemplate('{{?City=Shiraz}}', cols, ['a', 0, 'Tehran'], ctx)).includes('☐'));
  });
  it('special keywords and unknown fields', () => {
    assert.equal(fillTemplate('{{#}}/{{total}} {{date}}', cols, ['a', 0, 'c'], { index: 1, total: 3, date: 'D' }), '2/3 D');
    assert.ok(String(fillTemplate('{{Nope}}', cols, ['a', 0, 'c'], ctx)).includes('⟦Nope⟧'));
    assert.deepEqual(unknownFields('{{Name}} {{?Zed}} {{#}}', cols), ['Zed']);
  });
  it('null values are empty; lists placeholders', () => {
    assert.equal(fillTemplate('[{{Name}}]', cols, [null, 0, 'c'], ctx), '[]');
    assert.deepEqual(listPlaceholders('{{A}}{{?B=1}}').map((p) => [p.kind, p.name, p.equals]), [['field', 'A', undefined], ['check', 'B', '1']]);
  });
  it('truthiness', () => {
    assert.deepEqual([isTruthy('Yes'), isTruthy('no'), isTruthy(2), isTruthy(null)], [true, false, true, false]);
  });
  it('search and starter template', () => {
    const rows: (string | number | null)[][] = [['Ali', 1, 'Tehran'], ['Sara', 0, 'Shiraz']];
    assert.deepEqual(searchRows(rows, 'shi'), [1]);
    assert.deepEqual(searchRows(rows, ''), [0, 1]);
    const t = starterTemplate('T', cols, rows);
    assert.ok(String(t).includes('{{?Active}}'));
    assert.ok(String(t).includes('{{Name}}'));
  });
});

import { resolveSources } from '../src/core/forms';

it('forms: extra queries linked by a shared column, qualified fields and repeating rows', () => {
  const main = { columns: ['id', 'name'], rows: [[1, 'Ann'], [2, 'Bob']] };
  const orders = { columns: ['cust', 'item', 'qty'], rows: [[1, 'pen', 2], [1, 'ink', 5], [2, 'cap', 1]] };
  const get = (id: string) => (id === 'o' ? orders : undefined);
  const src = [{ id: 's', alias: 'Ord', queryId: 'o', mainCol: 'id', col: 'cust' }];
  const sources = resolveSources(src, get as never, main.columns, main.rows[0]);
  assert.equal(sources.ord.rows.length, 2);
  const ctx = { index: 0, total: 2, date: 'd', sources };
  assert.equal(fillTemplate('{{name}}: {{ord.item}}', main.columns, main.rows[0], ctx), 'Ann: pen');
  assert.equal(fillTemplate('{{#each ord}}[{{item}}x{{qty}}]{{/each}}', main.columns, main.rows[0], ctx), '[penx2][inkx5]');
  const tbl = '<table><tr><td>H</td></tr><tr><td>{{#each ord}}{{ord.item}}</td><td>{{qty}}</td></tr></table>';
  const out = fillTemplate(tbl, main.columns, main.rows[0], ctx);
  assert.equal((out.match(/<tr>/g) ?? []).length, 3);
  assert.ok(out.includes('ink') && !out.includes('cap'));
  assert.deepEqual(unknownFields('{{ord.item}} {{ord.nope}} {{#each ord}} {{name}}', main.columns, { ord: orders.columns }), ['ord.nope']);
  // unlinked source: every row
  const all = resolveSources([{ id: 's', alias: 'o', queryId: 'o' }], get as never, main.columns, main.rows[1]);
  assert.equal(all.o.rows.length, 3);
  it('formTemplate builds repeat rows from an extra source', () => {
    const h = formTemplate('invoice', 'X', ['Customer', 'City'], { alias: 'items', columns: ['Item', 'Qty'] }, false);
    assert.ok(h.includes('{{#each items}}') && h.includes('{{items.Qty}}') && h.includes('{{Customer}}'));
    assert.ok(formTemplate('card', 'X', ['A', 'B'], null, true).includes('{{B}}'));
  });
});
