import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { widgetInsert } from '../src/core/reportInsert';
import type { Widget } from '../src/core/types';

const result = { columns: ['city', 'cat', 'amount'] };
const rows = [['A<b>', 'x', 10], ['A<b>', 'y', 30], ['B', 'x', 20]];
const w = (p: Partial<Widget>): Widget => ({ id: 'w', type: 'column', title: 'T', queryId: 'q', x: 'city', y: ['amount'], agg: 'sum', stacked: false, sort: 'none', limit: 0, rect: { x: 0, y: 0, w: 1, h: 1 }, ...p });
const o = { otherLabel: 'Other', totalLabel: 'Total' };

describe('report insert', () => {
  test('column chart becomes a native editor chart', () => {
    const r = widgetInsert(w({}), result, rows, o);
    assert.equal(r?.kind, 'chart');
    if (r?.kind === 'chart') {
      assert.deepEqual(r.spec.cats, ['A<b>', 'B']);
      assert.deepEqual(r.spec.series[0].vals, [40, 20]);
      assert.equal(r.spec.legend, false);
    }
  });
  test('stacked multi-series column maps to "stack"; pie folds into Other', () => {
    const r = widgetInsert(w({ y: ['amount', 'amount'], stacked: true }), result, rows, o);
    assert.equal(r?.kind === 'chart' && r.spec.type, 'stack');
    const p = widgetInsert(w({ type: 'pie', limit: 1 }), result, rows, o);
    assert.deepEqual(p?.kind === 'chart' && p.spec.cats, ['A<b>', 'Other']);
  });
  test('table and pivot become escaped HTML tables', () => {
    const t = widgetInsert(w({ type: 'table' }), result, rows, o);
    assert.ok(t?.kind === 'html' && t.html.includes('A&lt;b&gt;') && !t.html.includes('A<b>'));
    const pv = widgetInsert(w({ type: 'pivot', z: 'cat' }), result, rows, o);
    assert.ok(pv?.kind === 'html');
    if (pv?.kind === 'html') {
      assert.match(pv.html, /<th>Total<\/th>/);
      assert.match(pv.html, /<td>40<\/td>/);
    }
  });
  test('kpi and incomplete widgets', () => {
    const k = widgetInsert(w({ type: 'kpi', y: ['amount'] }), result, rows, o);
    assert.ok(k?.kind === 'html' && k.html.includes('60'));
    assert.equal(widgetInsert(w({ x: '' }), result, rows, o), null);
  });
});
