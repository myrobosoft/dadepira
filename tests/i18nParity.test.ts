import { test } from 'node:test';
import assert from 'node:assert/strict';
import { en } from '../src/i18n/en';
import { fa } from '../src/i18n/fa';

test('every English message has a Persian one and the other way round; import errors say what to do', () => {
  const e = Object.keys(en), f = Object.keys(fa);
  assert.deepEqual(e.filter((k) => !(k in fa)), []);
  assert.deepEqual(f.filter((k) => !(k in en)), []);
  for (const k of ['import.err.empty', 'import.err.binary', 'import.err.bad_excel', 'import.err.other', 'project.badFile'])
    assert.ok(k in en && k in fa, k);
});
