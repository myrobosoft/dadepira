import test from 'node:test';
import assert from 'node:assert/strict';
import { flashFill } from '../src/core/flashFill';

const fill = (src: string[][], tgt: string[]) => flashFill(src, tgt)?.values;

test('first name / last name', () => {
  const src = [['Ali Rezaei'], ['Sara Karimi'], ['Mona Ahmadi-Nia'], ['John  Smith']];
  assert.deepEqual(fill(src, ['Ali', '', '', '']), [null, 'Sara', 'Mona', 'John']);
  assert.deepEqual(fill(src, ['', 'Karimi', '', '']), ['Rezaei', null, 'Ahmadi-Nia', 'Smith']);
});
test('initials with separators', () => {
  const src = [['John Smith'], ['Mary Jane'], ['Omar Khan']];
  assert.deepEqual(fill(src, ['J. Smith', '', '']), [null, 'M. Jane', 'O. Khan']);
});
test('upper case and combine two columns', () => {
  assert.deepEqual(fill([['abc'], ['xyz']], ['ABC', '']), [null, 'XYZ']);
  const src = [['Ali', 'Rezaei'], ['Sara', 'Karimi'], ['Mona', 'Ahmadi']];
  assert.deepEqual(fill(src, ['Rezaei, Ali', '', '']), [null, 'Karimi, Sara', 'Ahmadi, Mona']);
});
test('email user / domain and digits', () => {
  const src = [['ali@x.com'], ['sara@y.org']];
  assert.deepEqual(fill(src, ['ali', '']), [null, 'sara']);
  assert.deepEqual(fill(src, ['', 'y.org']), ['x.com', null]);
  assert.deepEqual(fill([['Tel: 0912-555'], ['Tel: 0935-777']], ['0912555', '']), [null, '0935777']);
});
test('first characters, header row ignored, nothing learnable', () => {
  assert.deepEqual(fill([['Name'], ['Alice'], ['Bob12']], ['Code', 'AL', '']), [null, null, 'BO']);
  assert.equal(flashFill([['a'], ['b'], ['c']], ['x', 'q', '']), null);
});
