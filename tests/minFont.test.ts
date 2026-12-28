import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/** Arrow glyphs inside small buttons and the page number of the printed handout are not reading text. */
const EXCEPT = ['.sx-caret', '.ho-n', '.sx-filter', '.sx-dd'];

test('no text of the app is smaller than 11 px', () => {
  const css = readFileSync(new URL('../src/styles/app.css', import.meta.url), 'utf8').split('\n');
  const small = css.filter((l) => !EXCEPT.some((x) => l.startsWith(x)) && /font(-size)?:[^;}]*(?<![\d.])(\d|10)(\.\d+)?px/.test(l));
  assert.deepEqual(small, []);
});
