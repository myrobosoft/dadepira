import assert from 'node:assert/strict';
import { test } from 'node:test';
import { listItems, parseCells, cellsToText, cellsFromTable, fitRect, fxStyle, footerFor, safeLink, tableEl, imageEl } from '../src/core/slideRich';

test('lists', () => {
  assert.deepEqual(listItems('a\n\n- b\n3) c', 'number'), [{ mark: '1.', text: 'a' }, { mark: '', text: '' }, { mark: '2.', text: 'b' }, { mark: '3.', text: 'c' }]);
  assert.equal(listItems('x', 'bullet')[0].mark, '•');
  assert.equal(listItems('x', 'number', true)[0].mark, '۱.');
});
test('cells: paste, pad, round-trip, from table', () => {
  assert.deepEqual(parseCells('a\tb\tc\n1\t2\n'), [['a', 'b', 'c'], ['1', '2', '']]);
  assert.deepEqual(parseCells('a,b\n1,2'), [['a', 'b'], ['1', '2']]);
  assert.equal(cellsToText([['a', 'b'], ['1', '2']]), 'a\tb\n1\t2');
  assert.deepEqual(cellsFromTable(['n', 'v'], [['x', 1.23456789], ['y', null], ['z', 3]], 2), [['n', 'v'], ['x', '1.234568'], ['y', '']]);
  assert.equal(tableEl({ x: 0, y: 0, w: 1, h: 1 }, [['a']]).header, true);
  assert.equal(imageEl({ x: 0, y: 0, w: 1, h: 1 }, 'data:x').fit, 'contain');
});
test('image fit, fx, footer, links', () => {
  const r = fitRect(4000, 2000, 1400, 800);
  assert.equal(r.w, 1400); assert.equal(r.h, 700); assert.equal(r.x, 260);
  assert.deepEqual(fxStyle({}), {});
  assert.deepEqual(fxStyle({ rot: 15, opacity: 0.5, shadow: true }), { transform: 'rotate(15deg)', opacity: 0.5, filter: 'drop-shadow(0 8px 14px rgba(0,0,0,.35))' });
  assert.equal(footerFor(undefined, 0, 3), null);
  assert.equal(footerFor({ text: 'Co', number: true, skipFirst: true }, 0, 3), null);
  assert.deepEqual(footerFor({ text: 'Co', number: true, skipFirst: true }, 1, 3), { text: 'Co', num: '2 / 3' });
  assert.equal(safeLink('javascript:alert(1)'), ''); assert.equal(safeLink(' https://a.b '), 'https://a.b'); assert.equal(safeLink('#p=1'), '#p=1');
});
