import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planAnimations, animState, advance } from '../src/core/slideAnim';
import type { ElAnim } from '../src/core/types';

const e = (id: string, anim?: ElAnim) => ({ id, anim });
test('groups, with / after timing', () => {
  const p = planAnimations([e('bg'), e('a', { kind: 'fade', on: 'with' }), e('b', { kind: 'flyL', on: 'click' }), e('c', { kind: 'zoom', on: 'after', ms: 300, delay: 100 }), e('d', { kind: 'fade', on: 'with', delay: 50 }), e('f', { kind: 'wipe', on: 'click' })]);
  assert.equal(p.clicks, 2);
  assert.equal(p.steps.has('bg'), false);
  assert.deepEqual(p.steps.get('a'), { group: 0, delay: 0, ms: 600, kind: 'fade' });
  assert.equal(p.steps.get('b')!.group, 1);
  assert.deepEqual(p.steps.get('c'), { group: 1, delay: 700, ms: 300, kind: 'zoom' });
  assert.equal(p.steps.get('d')!.delay, 50); assert.equal(p.steps.get('f')!.group, 2);
  assert.equal(animState(p, 'bg', 0), 'shown');
  assert.equal(animState(p, 'b', 0), 'hidden'); assert.equal(animState(p, 'b', 1), 'play'); assert.equal(animState(p, 'b', 2), 'shown');
  assert.equal(animState(p, 'a', 0), 'play'); assert.equal(animState(p, 'a', 1), 'shown');
});
test('advance through clicks then slides, and back', () => {
  const plans = [planAnimations([e('x', { kind: 'fade', on: 'click' })]), planAnimations([]), planAnimations([e('y', { kind: 'fade', on: 'click' }), e('z', { kind: 'fade', on: 'click' })])];
  assert.deepEqual(advance(0, 0, plans, 1), [0, 1]);
  assert.deepEqual(advance(0, 1, plans, 1), [1, 0]);
  assert.deepEqual(advance(1, 0, plans, 1), [2, 0]);
  assert.deepEqual(advance(2, 2, plans, 1), [2, 2]);
  assert.deepEqual(advance(2, 0, plans, -1), [1, 0]);
  assert.deepEqual(advance(1, 0, plans, -1), [0, 1]);
  assert.deepEqual(advance(0, 1, plans, -1), [0, 0]);
  assert.deepEqual(advance(0, 0, plans, -1), [0, 0]);
});
