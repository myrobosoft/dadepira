import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { thirdPartyNotices } from '../scripts/third-party-notices.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('notices: every dependency of the app is listed with its licence text', () => {
  const text = thirdPartyNotices(root);
  const deps = Object.keys(JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).dependencies);
  for (const d of deps) assert.ok(text.includes(`== ${d} `), d);
  assert.match(text, /Permission is hereby granted/);
  assert.match(text, /SIL OPEN FONT LICENSE/i);
});

test('notices: development tools are left out, and a missing licence text stops the build', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'notices-'));
  const lock = { packages: { '': {}, 'node_modules/a': { version: '1.0.0', license: 'MIT' }, 'node_modules/tool': { version: '2.0.0', dev: true } } };
  fs.writeFileSync(path.join(dir, 'package-lock.json'), JSON.stringify(lock));
  assert.throws(() => thirdPartyNotices(dir), /no licence file for a/);
  fs.mkdirSync(path.join(dir, 'node_modules/a'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'node_modules/a/LICENSE'), 'Copyright A');
  const text = thirdPartyNotices(dir);
  assert.match(text, /== a 1\.0\.0 \(MIT\) ==\n\nCopyright A/);
  assert.ok(!text.includes('tool 2.0.0'));
  fs.rmSync(dir, { recursive: true, force: true });
});
