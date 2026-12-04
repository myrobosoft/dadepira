import assert from 'node:assert/strict';
import { test } from 'node:test';

// packText / unpackText use window-free browser streams; Node has the same APIs.
(globalThis as unknown as { window: unknown }).window = globalThis;
test('packed projects shrink and round-trip', async () => {
  const { packText, unpackText, hashEmbedded } = await import('../src/core/standalone');
  const rows = Array.from({ length: 20_000 }, (_, i) => [i, 'city ' + (i % 40), (i * 7.31) % 1000]);
  const json = JSON.stringify({ format: 'dadepira-project', tables: [{ name: 't', rows }] });
  const packed = await packText(json);
  assert.ok(packed.startsWith('gz64:'));
  assert.ok(packed.length < json.length / 3, `${packed.length} vs ${json.length}`);
  assert.equal(await unpackText(packed), json);
  assert.equal(await unpackText(json), json, 'plain text passes through');
  assert.equal(await packText('{"small":1}'), '{"small":1}', 'small projects stay plain');
  assert.equal(hashEmbedded('abc'), hashEmbedded('abc'));
  assert.notEqual(hashEmbedded(packed), hashEmbedded(packed.slice(0, -4) + 'AAAA'));
});
