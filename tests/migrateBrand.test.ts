import { test } from 'node:test';
import assert from 'node:assert/strict';
import { migrateLegacyKeys } from '../src/core/migrateBrand';
import { parseProject } from '../src/core/storage';
import { isEncryptedText } from '../src/core/crypto';
import { isSplitManifest } from '../src/core/splitStore';

function mem(init: Record<string, string>) {
  const m = new Map(Object.entries(init));
  return { get length() { return m.size; }, key: (i: number) => [...m.keys()][i] ?? null, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
}

test('legacy keys are copied once and never overwrite new ones', () => {
  const s = mem({ 'datadeck.lang': 'fa', 'datadeck.theme': 'dark', 'dadepira.theme': 'light', 'other': 'x' });
  assert.equal(migrateLegacyKeys(s), 1);
  assert.equal(s.m.get('dadepira.lang'), 'fa');
  assert.equal(s.m.get('dadepira.theme'), 'light');
  assert.equal(s.m.get('datadeck.lang'), 'fa'); // old one stays
  assert.equal(migrateLegacyKeys(s), 0);
});
test('files saved under the old name still open', () => {
  const old = JSON.stringify({ format: 'datadeck-project', version: 1, name: 'x', tables: [] });
  const neu = JSON.stringify({ format: 'dadepira-project', version: 1, name: 'x', tables: [] });
  assert.equal(parseProject(old).name, 'x');
  assert.equal(parseProject(neu).name, 'x');
  assert.ok(isEncryptedText('{"format":"datadeck-encrypted","v":1}') && isEncryptedText('{"format":"dadepira-encrypted","v":1}'));
  assert.ok(isSplitManifest({ format: 'datadeck-split' }) && isSplitManifest({ format: 'dadepira-split' }));
});
