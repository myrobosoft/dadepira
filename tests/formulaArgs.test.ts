import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildCall, parseCall, paramsOf, splitArgs } from '../src/core/formulaArgs';

test('splitArgs respects nesting and quotes', () => {
  assert.deepEqual(splitArgs('A1:A3, IF(B1>1, "x,y", 2), 5'), ['A1:A3', 'IF(B1>1, "x,y", 2)', '5']);
  assert.deepEqual(splitArgs(''), []);
});
test('parseCall: whole-cell calls only, unfinished calls while typing', () => {
  assert.deepEqual(parseCall('=sum(A1:A3, 2)'), { name: 'SUM', args: ['A1:A3', '2'] });
  assert.equal(parseCall('=SUM(A1)+1'), null);
  assert.equal(parseCall('hello'), null);
  assert.deepEqual(parseCall('=IF(A1>5,"yes"'), { name: 'IF', args: ['A1>5', '"yes"'] });
  assert.deepEqual(parseCall('=A1*2'), null);
});
test('paramsOf reads the hint (optional/variadic) and falls back to min/max', () => {
  const p = paramsOf('SUMIF');
  assert.deepEqual(p.map((x) => [x.name, x.optional]), [['range', false], ['criteria', false], ['sum_range', true]]);
  assert.ok(paramsOf('SUM').some((x) => x.variadic));
  assert.ok(paramsOf('ABS').length >= 1);
});
test('buildCall drops trailing empty arguments', () => {
  assert.equal(buildCall('IF', ['A1>1', '"y"', '']), '=IF(A1>1, "y")');
});
