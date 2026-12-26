import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Replica, merge } from '../src/core/collab/merge';
import { appendTxn, createProject, fingerprint, MemoryDir, newIdentity, openIdentity, openProject, pendingJoins, poll, refresh, writeSnapshot, writePresence, readPresence, rotateKey, requestJoin, sealIdentity, setMember } from '../src/core/collab/secure';
import type { Session } from '../src/core/collab/secure';

const text = (b: Uint8Array) => new TextDecoder().decode(b);
const bytes = (s: string) => new TextEncoder().encode(s);

async function team() {
  const dir = new MemoryDir();
  const ada = await newIdentity('Ada'), bob = await newIdentity('Bob'), eve = await newIdentity('Eve');
  let admin = await createProject(dir, ada, 'Budget');
  const fp = admin.adminFp;
  await requestJoin(dir, bob);
  await requestJoin(dir, eve);
  admin = await setMember(admin, bob.id, 'editor');
  admin = await setMember(admin, eve.id, 'viewer');
  const sb = await openProject(dir, bob, fp);
  const se = await openProject(dir, eve, fp);
  return { dir, ada, bob, eve, admin, sb, se, fp };
}
const send = async (s: Session, r: Replica, key: string, v: string) => { const t = r.begin().set(key, v).commit()!; await appendTxn(s, t); return t; };

test('invite, approve and exchange edits through the folder; log files are encrypted', async () => {
  const { dir, ada, bob, admin, sb, fp } = await team();
  assert.equal(admin.role, 'admin'); assert.equal(sb.role, 'editor');
  const ra = new Replica(ada.id), rb = new Replica(bob.id);
  await send(admin, ra, 'cell:S:0:0', 'secret-value-123');
  const p = await poll(sb);
  assert.equal(p.txns.length, 1);
  rb.receive(p.txns);
  assert.equal(rb.get('cell:S:0:0'), 'secret-value-123');
  for (const [k, v] of dir.files) if (k.startsWith('log/')) assert.ok(!text(v).includes('secret-value'));
  assert.equal(p.problems.length, 0);
  // incremental polling skips files already read
  const p2 = await poll(sb, p.seen);
  assert.equal(p2.txns.length, 0);
  assert.ok(fp.length > 10);
  void bob;
});

test('two editors write at once through the folder and converge', async () => {
  const { admin, sb, ada, bob } = await team();
  const ra = new Replica(ada.id), rb = new Replica(bob.id);
  await send(admin, ra, 'k', 'A');
  await send(sb, rb, 'k', 'B');
  await send(admin, ra, 'other', '1');
  const pa = await poll(admin), pb = await poll(sb);
  ra.receive(pb.txns); rb.receive(pa.txns);
  assert.deepEqual([...ra.view().state].sort(), [...rb.view().state].sort());
  assert.equal(ra.view().rejected.length, 1);
});

test('a viewer can read but cannot write, and forged viewer files are ignored', async () => {
  const { dir, se, admin, eve, ada } = await team();
  await assert.rejects(appendTxn(se, new Replica(eve.id).begin().set('x', 1).commit()!), /viewers cannot write/);
  // Eve bypasses the app and drops a file made with her own key
  const forged = await (async () => {
    const s2: Session = { ...se, role: 'editor' };
    await appendTxn(s2, new Replica(eve.id).begin().set('x', 'evil').commit()!);
  })();
  void forged;
  const p = await poll(admin);
  assert.equal(p.txns.length, 0);
  assert.ok(p.problems.some((x) => x.reason === 'not-allowed'));
  const ra = new Replica(ada.id);
  await send(admin, ra, 'ok', 'yes');
  assert.equal((await poll(se)).txns.length, 1);
  void dir;
});

test('tampering with a log file is detected; the other files still load', async () => {
  const { dir, admin, sb, ada, bob } = await team();
  const ra = new Replica(ada.id), rb = new Replica(bob.id);
  await send(admin, ra, 'a', '1');
  await send(sb, rb, 'b', '2');
  const path = [...dir.files.keys()].find((k) => k.startsWith(`log/${bob.id}/`))!;
  const f = JSON.parse(text(dir.files.get(path)!));
  f.ct = f.ct.slice(0, -4) + 'AAAA';
  dir.files.set(path, bytes(JSON.stringify(f)));
  const p = await poll(admin);
  assert.equal(p.txns.length, 1);
  assert.deepEqual(p.problems.map((x) => x.reason), ['bad-signature']);
  // a file copied under another person's name is refused
  const ok = [...dir.files.keys()].find((k) => k.startsWith(`log/${ada.id}/`))!;
  dir.files.set(`log/${bob.id}/00000099.txn`, dir.files.get(ok)!);
  assert.ok((await poll(admin)).problems.some((x) => x.reason === 'name-mismatch'));
});

test('half-written files are skipped now and read later; log files are never overwritten', async () => {
  const { dir, admin, sb, ada } = await team();
  const ra = new Replica(ada.id);
  const t = await send(admin, ra, 'a', '1');
  const path = `log/${ada.id}/${String(t.seq).padStart(8, '0')}.txn`;
  const full = dir.files.get(path)!;
  dir.files.set(path, full.slice(0, 40)); // being copied
  const p1 = await poll(sb);
  assert.equal(p1.txns.length, 0);
  assert.deepEqual(p1.problems.map((x) => x.reason), ['unreadable']);
  dir.files.set(path, full);
  const p2 = await poll(sb, p1.seen);
  assert.equal(p2.txns.length, 1);
  await assert.rejects(appendTxn(admin, t), /exists/);
});

test('joining without a fingerprint takes the admin from the folder, and still refuses a forged member list', async () => {
  const { dir, bob, fp } = await team();
  const s = await openProject(dir, bob, '');
  assert.equal(s.adminFp, fp);
  const m = JSON.parse(text(dir.files.get('manifest.json')!));
  m.name = 'changed';
  dir.files.set('manifest.json', bytes(JSON.stringify(m)));
  await assert.rejects(openProject(dir, bob, ''), /changed by someone other than the admin/);
});

test('member list: forged manifest, wrong admin fingerprint and non-members are refused', async () => {
  const { dir, bob, fp, admin } = await team();
  const outsider = await newIdentity('Mallory');
  await assert.rejects(openProject(dir, outsider, fp), /not-member/);
  await assert.rejects(openProject(dir, bob, '0000-0000-0000-0000-0000'), /wrong-admin/);
  // Mallory edits the manifest to make herself admin-signed editor
  const m = JSON.parse(text(dir.files.get('manifest.json')!));
  m.members.push({ id: outsider.id, name: 'M', role: 'editor', signPub: outsider.signPub, ecdhPub: outsider.ecdhPub, keys: m.members[0].keys });
  dir.files.set('manifest.json', bytes(JSON.stringify(m)));
  await assert.rejects(openProject(dir, bob, fp), /changed by someone other than the admin/);
  void admin;
});

test('revoking a member: their later edits are ignored, earlier ones stay; old manifests are kept', async () => {
  const { dir, admin, sb, ada, bob } = await team();
  const ra = new Replica(ada.id), rb = new Replica(bob.id);
  const t1 = await send(sb, rb, 'before', 'kept');
  let adm = await setMember(admin, bob.id, 'revoked', t1.lamport);
  const t2 = await send(sb, rb, 'after', 'dropped'); // Bob's app still has the old session
  await send(adm, ra, 'x', '1');
  const sa = await refresh(adm);
  const p = await poll(sa);
  const state = merge(p.txns).state;
  assert.equal(state.get('before'), 'kept');
  assert.equal(state.has('after'), false);
  assert.ok(p.problems.some((x) => x.reason === 'after-revocation'));
  assert.ok(dir.files.has('manifest-history/1.json') && dir.files.has('manifest-history/3.json'));
  await assert.rejects(openProject(dir, (await newIdentity('x')), adm.adminFp), /not-member/);
  void t2;
});

test('identity keys are stored sealed with a password', async () => {
  const me = await newIdentity('Ada');
  const blob = await sealIdentity(me, 'pass phrase', 1000);
  assert.ok(!blob.includes(me.signPriv.d as string));
  const back = await openIdentity(blob, 'pass phrase');
  assert.equal(back.id, me.id);
  await assert.rejects(openIdentity(blob, 'wrong'), /wrong-password/);
  assert.equal((await fingerprint(me.signPub)).replace(/-/g, '').slice(0, 12), me.id);
});

test('pending join requests list the fingerprint to compare with the person', async () => {
  const dir = new MemoryDir();
  const ada = await newIdentity('Ada'), bob = await newIdentity('Bob');
  const admin = await createProject(dir, ada, 'P');
  await requestJoin(dir, bob);
  const list = await pendingJoins(admin);
  assert.equal(list.length, 1);
  assert.equal(list[0].fingerprint, await fingerprint(bob.signPub));
  await assert.rejects(setMember(await openProject(dir, ada, admin.adminFp).then((s) => ({ ...s, role: 'editor' as const })), bob.id, 'editor'), /not-admin/);
});

test('snapshot bundle: a new reader gets everything from one file, later files still arrive, a forged entry is still rejected', async () => {
  const { dir, ada, bob, admin, sb } = await team();
  const ra = new Replica(ada.id), rb = new Replica(bob.id);
  for (let i = 0; i < 5; i++) await send(admin, ra, 'k' + i, 'v' + i);
  await send(sb, rb, 'kb', 'vb');
  assert.equal(await writeSnapshot(sb), 6);
  const first = await poll(sb);
  assert.equal(first.txns.length, 6);
  // reader that starts with an empty `seen` and only the bundle present
  const dir2 = new MemoryDir();
  for (const [k, v] of dir.files) if (!k.startsWith('log/')) dir2.files.set(k, v);
  const sb2 = { ...sb, dir: dir2 };
  const viaBundle = await poll(sb2);
  assert.equal(viaBundle.txns.length, 6);
  assert.equal(viaBundle.problems.length, 0);
  // new file after the bundle
  await send(admin, ra, 'late', '1');
  assert.equal((await poll(sb, first.seen)).txns.length, 1);
  // forge: change an entry's ciphertext inside a bundle
  const name = [...dir2.files.keys()].find((k) => k.startsWith('snapshot/'))!;
  const b = JSON.parse(text(dir2.files.get(name)!));
  const f = JSON.parse(b.files[0].raw); f.ct = f.ct.slice(0, -4) + 'AAAA'; b.files[0].raw = JSON.stringify(f);
  dir2.files.set(name, bytes(JSON.stringify(b)));
  const forged = await poll(sb2);
  assert.equal(forged.txns.length, 5);
  assert.equal(forged.problems[0].reason, 'bad-signature');
});

test('presence: others see where a member is; forged or revoked records are skipped', async () => {
  const { dir, ada, bob, eve, admin, sb, se } = await team();
  await writePresence(sb, { sheet: 's1', cell: 'B2' }, 1);
  await writePresence(se, { sheet: 's2' }, 1); // a viewer may also show presence
  const seen = await readPresence(admin);
  assert.deepEqual(seen.map((p) => p.name).sort(), ['Bob', 'Eve']);
  assert.equal(seen.find((p) => p.id === bob.id)!.cell, 'B2');
  assert.equal((await readPresence(sb)).some((p) => p.id === bob.id), false);
  // Eve tries to write a record under Bob's name
  const forged = JSON.parse(text(dir.files.get(`presence/${eve.id}.json`)!));
  forged.id = bob.id;
  dir.files.set(`presence/${bob.id}.json`, bytes(JSON.stringify(forged)));
  assert.equal((await readPresence(admin)).filter((p) => p.id === bob.id).length, 0);
  void ada;
});

test('key rotation: a revoked member cannot read later changes; the others and newcomers can read everything', async () => {
  const { dir, ada, bob, eve, admin, sb, se, fp } = await team();
  const ra = new Replica(ada.id);
  await send(admin, ra, 'old', 'before');
  let adm = await setMember(admin, bob.id, 'revoked', 0);
  adm = await rotateKey(adm);
  assert.equal(adm.epoch, 2);
  await send(adm, ra, 'new', 'after-rotation');
  // Bob (revoked) keeps what he had but cannot decrypt epoch-2 files
  const bobNow = await refresh(sb);
  assert.equal(bobNow.role, 'revoked');
  const pb = await poll(bobNow);
  assert.equal(pb.txns.some((t) => t.writes[0].key === 'new'), false);
  assert.equal(pb.txns.some((t) => t.writes[0].key === 'old'), true);
  // Eve refreshes and reads both epochs
  const eve2 = await refresh(se);
  assert.equal(eve2.epoch, 2);
  assert.deepEqual((await poll(eve2)).txns.map((t) => t.writes[0].key).sort(), ['new', 'old']);
  // a newcomer approved after the rotation gets all epochs
  const carl = await newIdentity('Carl');
  await requestJoin(dir, carl);
  adm = await setMember(adm, carl.id, 'editor');
  const sc = await openProject(dir, carl, fp);
  assert.equal(sc.epoch, 2);
  assert.equal((await poll(sc)).txns.length, 2);
  // new writes by Carl use epoch 2 and Eve can read them
  const rc = new Replica(carl.id);
  await send(sc, rc, 'c', '1');
  assert.equal((await poll(await refresh(eve2), new Set())).txns.some((t) => t.client === carl.id), true);
  void eve;
});
