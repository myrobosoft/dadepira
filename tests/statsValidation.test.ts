import test from 'node:test';
import assert from 'node:assert/strict';
import { compareAll } from '../scripts/validation/compare';

// The engine's results against SciPy reference values (tests/fixtures/statRefs.json, made by scripts/validation/gen_refs.py).
test('statistics engine agrees with SciPy', () => {
  const rows = compareAll();
  assert.ok(rows.length > 300);
  const bad = rows.filter((r) => !r.ok);
  assert.deepEqual(bad.map((r) => `${r.scenario}/${r.test}/${r.field}: engine ${r.engine} vs scipy ${r.scipy}`), []);
});
