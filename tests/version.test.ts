import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkForUpdate, compareVersions, normalizeRepo, parseVersion, shouldAutoCheck, DAY_MS } from '../src/core/version';

test('compareVersions follows semver', () => {
  assert.equal(compareVersions('0.2.0', '0.10.0'), -1);
  assert.equal(compareVersions('v1.0.0', '1.0.0'), 0);
  assert.equal(compareVersions('1.0.0', '1.0.0-beta.2'), 1);
  assert.equal(compareVersions('1.0.0-beta.2', '1.0.0-beta.11'), -1);
  assert.equal(compareVersions('1.0.0-alpha', '1.0.0-alpha.1'), -1);
  assert.equal(compareVersions('1.0.0-1', '1.0.0-alpha'), -1);
  assert.equal(compareVersions('2.0.0+build5', '2.0.0'), 0);
  assert.equal(compareVersions('latest', '1.0.0'), null);
  assert.equal(parseVersion('1.2'), null);
});

test('normalizeRepo accepts the usual spellings and rejects the rest', () => {
  for (const s of ['owner/repo', 'https://github.com/owner/repo', 'https://github.com/owner/repo.git', 'git+https://github.com/owner/repo.git', 'git@github.com:owner/repo.git', 'github:owner/repo', ' https://github.com/owner/repo/ ']) assert.equal(normalizeRepo(s), 'owner/repo', s);
  for (const s of ['', 'https://evil.example/owner/repo', 'owner', 'a/b/c', undefined, null]) assert.equal(normalizeRepo(s as string), '', String(s));
});

const resp = (status: number, body: unknown) => async () => ({ ok: status >= 200 && status < 300, status, json: async () => body });

test('checkForUpdate: new, current, none, error, unconfigured', async () => {
  const rel = { tag_name: 'v0.3.0', html_url: 'https://github.com/o/r/releases/tag/v0.3.0', body: ' notes ' };
  const n = await checkForUpdate({ repo: 'o/r', current: '0.2.0', fetchFn: resp(200, rel) });
  assert.deepEqual(n, { state: 'new', latest: '0.3.0', url: rel.html_url, notes: 'notes' });
  assert.equal((await checkForUpdate({ repo: 'o/r', current: '0.3.0', fetchFn: resp(200, rel) })).state, 'current');
  assert.equal((await checkForUpdate({ repo: 'o/r', current: '0.4.0', fetchFn: resp(200, rel) })).state, 'current');
  assert.equal((await checkForUpdate({ repo: 'o/r', current: '0.2.0', fetchFn: resp(404, {}) })).state, 'none');
  assert.equal((await checkForUpdate({ repo: 'o/r', current: '0.2.0', fetchFn: resp(200, { tag_name: 'nightly' }) })).state, 'none');
  assert.equal((await checkForUpdate({ repo: 'o/r', current: '0.2.0', fetchFn: resp(200, { ...rel, draft: true }) })).state, 'none');
  assert.deepEqual(await checkForUpdate({ repo: 'o/r', current: '0.2.0', fetchFn: resp(403, {}) }), { state: 'error', message: 'HTTP 403' });
  const boom = await checkForUpdate({ repo: 'o/r', current: '0.2.0', fetchFn: async () => { throw new Error('offline'); } });
  assert.deepEqual(boom, { state: 'error', message: 'offline' });
  assert.equal((await checkForUpdate({ repo: '', current: '0.2.0', fetchFn: resp(200, rel) })).state, 'unconfigured');
});

test('checkForUpdate never trusts a release link outside the repository', async () => {
  const r = await checkForUpdate({ repo: 'o/r', current: '0.1.0', fetchFn: resp(200, { tag_name: '1.0.0', html_url: 'https://evil.example/x' }) });
  assert.equal(r.state === 'new' && r.url, 'https://github.com/o/r/releases');
  const r2 = await checkForUpdate({ repo: 'o/r', current: '0.1.0', fetchFn: resp(200, { tag_name: '1.0.0', html_url: 'https://github.com/other/repo/releases/1' }) });
  assert.equal(r2.state === 'new' && r2.url, 'https://github.com/o/r/releases');
});

test('shouldAutoCheck: off by default, once a day', () => {
  const now = 10 * DAY_MS;
  assert.equal(shouldAutoCheck(false, 0, now), false);
  assert.equal(shouldAutoCheck(true, 0, now), true);
  assert.equal(shouldAutoCheck(true, now - 1000, now), false);
  assert.equal(shouldAutoCheck(true, now - DAY_MS, now), true);
  assert.equal(shouldAutoCheck(true, now + 5000, now), true, 'clock moved back');
  assert.equal(shouldAutoCheck(true, NaN, now), true);
});
