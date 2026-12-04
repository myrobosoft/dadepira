import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
// @ts-expect-error plain .mjs script
import { createServer } from '../scripts/collab-server.mjs';
import { httpDir } from '../src/core/collab/httpDir';
import { createProject, newIdentity, openProject, poll, appendTxn, fingerprint, requestJoin, pendingJoins, setMember } from '../src/core/collab/secure';
import { Replica } from '../src/core/collab/merge';

test('the file server: exclusive create, replace, listing, path safety, token; a whole project works through it', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dp-'));
  process.argv.push('--dir', dir, '--token', 'sekrit');
  // the server module reads its options at import; import it fresh with those args
  const mod = await import('../scripts/collab-server.mjs?x=' + Date.now());
  const srv = (mod.createServer ?? createServer)();
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  try {
    const bad = httpDir(base, 'wrong');
    await assert.rejects(() => bad.list(''), /token/);
    const d = httpDir(base, 'sekrit');
    await d.writeNew('a/b.txt', new Uint8Array([1, 2]));
    await assert.rejects(() => d.writeNew('a/b.txt', new Uint8Array([9])), /exists/);
    assert.deepEqual([...(await d.read('a/b.txt'))!], [1, 2]);
    await d.replace('a/b.txt', new Uint8Array([3]));
    assert.deepEqual([...(await d.read('a/b.txt'))!], [3]);
    assert.deepEqual(await d.list('a'), ['b.txt']);
    assert.equal(await d.read('nothing'), null);
    assert.deepEqual(await d.list('nowhere'), []);
    await assert.rejects(() => d.read('../etc/passwd'), /Server error 400/);
    // a real shared project through the server
    const ada = await newIdentity('Ada'), bob = await newIdentity('Bob');
    const s = await createProject(d, ada, 'P');
    await requestJoin(d, bob);
    const pj = await pendingJoins(s);
    const s2 = await setMember(s, pj[0].id, 'editor');
    const sb = await openProject(d, bob, await fingerprint(ada.signPub));
    await appendTxn(s2, new Replica(ada.id).begin('x').set('k', 'v').commit()!);
    assert.equal((await poll(sb)).txns.length, 1);
  } finally { srv.close(); await fs.rm(dir, { recursive: true, force: true }); }
});
