// Secure shared-folder log for collaboration.
//
// Layout of a shared project folder (any folder several computers can reach: network share, synced folder, USB drive):
//   manifest.json            members, roles, the content key wrapped for each member; signed by the project admin
//   manifest-history/N.json  every older manifest (never deleted)
//   join/<id>.json           join requests (public keys only)
//   log/<client>/<seq>.txn   one file per transaction: AES-GCM encrypted, signed by its author; written once, never changed
//
// Security model
//  * Content is encrypted with a random 256-bit key K (AES-GCM). K is wrapped separately for every member with
//    an ECDH shared secret between the admin and that member, so nobody types or sends the project key.
//  * Every transaction is signed (ECDSA P-256) by its author. Readers check the signature against the member list and
//    ignore transactions from non-members, from viewers, or with a bad signature / changed bytes. The member list is
//    signed by the admin; the admin's key is remembered by whoever joins (trusted on first use).
//  * A viewer can read (has K) but their transactions are never accepted. Roles: admin, editor, viewer, revoked.
//  * Files are written to a temporary name and renamed, and a log file is never overwritten: readers never see half files,
//    and a crash cannot damage earlier work. Corrupt files are reported and skipped, not fatal.
//  Limits (stated honestly): a member who left still holds K and can read what was written before; removing a member
//  stops their future edits being accepted but does not re-encrypt the old log. Read-only roles are enforced by
//  the signatures, not by hiding data from someone who has K.

import { fromB64, toB64 } from '../crypto';
import type { Txn } from './merge';

const subtle = globalThis.crypto.subtle;
const enc = new TextEncoder();
const dec = new TextDecoder();

// ------------------------------------------------------------------ storage abstraction
export interface Dir {
  list(path: string): Promise<string[]>; // names inside a folder, [] when it does not exist
  read(path: string): Promise<Uint8Array | null>;
  /** creates the file; throws when it already exists (log files are never overwritten) */
  writeNew(path: string, data: Uint8Array): Promise<void>;
  /** replaces the file atomically (temporary name + rename) */
  replace(path: string, data: Uint8Array): Promise<void>;
}

export class MemoryDir implements Dir {
  files = new Map<string, Uint8Array>();
  async list(path: string) {
    const p = path.replace(/\/$/, '') + '/';
    const out = new Set<string>();
    for (const k of this.files.keys()) if (k.startsWith(p)) out.add(k.slice(p.length).split('/')[0]);
    return [...out];
  }
  async read(path: string) { return this.files.get(path) ?? null; }
  async writeNew(path: string, data: Uint8Array) { if (this.files.has(path)) throw new Error('exists: ' + path); this.files.set(path, data); }
  async replace(path: string, data: Uint8Array) { this.files.set(path, data); }
}

// ------------------------------------------------------------------ helpers
export type Role = 'admin' | 'editor' | 'viewer' | 'revoked';
const bytes = (s: string) => enc.encode(s);
const text = (b: Uint8Array) => dec.decode(b);
const ab = (u: Uint8Array): ArrayBuffer => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;

export function canon(v: unknown): string {
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().filter((k) => (v as Record<string, unknown>)[k] !== undefined).map((k) => JSON.stringify(k) + ':' + canon((v as Record<string, unknown>)[k])).join(',') + '}';
  return JSON.stringify(v);
}

async function sha256(data: Uint8Array): Promise<Uint8Array> { return new Uint8Array(await subtle.digest('SHA-256', ab(data))); }
export async function fingerprint(pubSign: JsonWebKey): Promise<string> {
  const h = await sha256(bytes(canon({ crv: pubSign.crv, kty: pubSign.kty, x: pubSign.x, y: pubSign.y })));
  return [...h.slice(0, 10)].map((x) => x.toString(16).padStart(2, '0')).join('').replace(/(.{4})/g, '$1-').replace(/-$/, '');
}

const SIGN = { name: 'ECDSA', namedCurve: 'P-256' } as const;
const ECDH = { name: 'ECDH', namedCurve: 'P-256' } as const;

async function aesKeyFromBits(bits: Uint8Array, label: string): Promise<CryptoKey> {
  const k = await sha256(new Uint8Array([...bits, ...bytes('|' + label)]));
  return subtle.importKey('raw', ab(k), 'AES-GCM', false, ['encrypt', 'decrypt']);
}
async function seal(key: CryptoKey, plain: Uint8Array, aad: string): Promise<{ iv: string; ct: string }> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv: ab(iv), additionalData: ab(bytes(aad)) }, key, ab(plain)));
  return { iv: toB64(iv), ct: toB64(ct) };
}
async function open(key: CryptoKey, iv: string, ct: string, aad: string): Promise<Uint8Array> {
  return new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: ab(fromB64(iv)), additionalData: ab(bytes(aad)) }, key, ab(fromB64(ct))));
}
async function sign(priv: CryptoKey, data: string): Promise<string> { return toB64(new Uint8Array(await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, priv, ab(bytes(data))))); }
async function verify(pub: JsonWebKey, sig: string, data: string): Promise<boolean> {
  try {
    const k = await subtle.importKey('jwk', pub, SIGN, false, ['verify']);
    return await subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, ab(fromB64(sig)), ab(bytes(data)));
  } catch { return false; }
}

// ------------------------------------------------------------------ identity (a person's keys on their own computer)
export interface Identity { id: string; name: string; signPub: JsonWebKey; signPriv: JsonWebKey; ecdhPub: JsonWebKey; ecdhPriv: JsonWebKey }
export async function newIdentity(name: string): Promise<Identity> {
  const s = await subtle.generateKey(SIGN, true, ['sign', 'verify']);
  const e = await subtle.generateKey(ECDH, true, ['deriveBits']);
  const signPub = await subtle.exportKey('jwk', s.publicKey);
  const id = (await fingerprint(signPub)).replace(/-/g, '').slice(0, 12);
  return { id, name, signPub, signPriv: await subtle.exportKey('jwk', s.privateKey), ecdhPub: await subtle.exportKey('jwk', e.publicKey), ecdhPriv: await subtle.exportKey('jwk', e.privateKey) };
}

/** The identity as stored on disk: private keys sealed with the person's password (PBKDF2 → AES-GCM). */
export async function sealIdentity(id: Identity, password: string, iterations = 200_000): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const k = await pwKey(password, salt, iterations);
  const { iv, ct } = await seal(k, bytes(JSON.stringify(id)), 'identity');
  return JSON.stringify({ format: 'dadepira-identity', v: 1, iterations, salt: toB64(salt), iv, ct, id: id.id, name: id.name });
}
export async function openIdentity(blob: string, password: string): Promise<Identity> {
  const o = JSON.parse(blob);
  const k = await pwKey(password, fromB64(o.salt), o.iterations);
  try { return JSON.parse(text(await open(k, o.iv, o.ct, 'identity'))); } catch { throw new Error('wrong-password'); }
}
async function pwKey(password: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const base = await subtle.importKey('raw', ab(bytes(password)), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: ab(salt), iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

// ------------------------------------------------------------------ manifest
export interface Member { id: string; name: string; role: Role; signPub: JsonWebKey; ecdhPub: JsonWebKey; /** the project key of every epoch, wrapped for this member (epoch -> wrap) */ keys: Record<string, { iv: string; ct: string }>; /** lamport after which a revoked member's transactions are ignored */ since?: number }
export interface Manifest { format: 'dadepira-shared'; v: 1; project: string; name: string; version: number; adminId: string; /** current key epoch (1 until the admin rotates the key) */ epoch?: number; members: Member[]; sig: string }
const manifestBody = (m: Omit<Manifest, 'sig'>) => canon(m);

export class CollabError extends Error {
  constructor(public code: 'no-project' | 'not-member' | 'bad-manifest' | 'wrong-admin' | 'not-admin' | 'exists' | 'unknown-request', msg?: string) { super(msg ?? code); }
}

export interface Session {
  dir: Dir; me: Identity;
  /** key of the current epoch (used for writing) */
  K: CryptoKey; Kraw: Uint8Array;
  /** every epoch key this member holds (used for reading older files) */
  keys: Map<number, CryptoKey>; raws: Map<number, Uint8Array>; epoch: number;
  manifest: Manifest; adminFp: string; role: Role;
}
const importK = (raw: Uint8Array) => subtle.importKey('raw', ab(raw), 'AES-GCM', false, ['encrypt', 'decrypt']);
async function unwrapAll(m: Manifest, me: Identity): Promise<{ raws: Map<number, Uint8Array>; keys: Map<number, CryptoKey> }> {
  const mine = m.members.find((x) => x.id === me.id);
  const admin = m.members.find((x) => x.id === m.adminId)!;
  const raws = new Map<number, Uint8Array>(), keys = new Map<number, CryptoKey>();
  for (const [e, w] of Object.entries(mine?.keys ?? {})) {
    const raw = await unwrap(w, me.ecdhPriv, admin.ecdhPub, m.project, me.id);
    raws.set(+e, raw); keys.set(+e, await importK(raw));
  }
  return { raws, keys };
}

async function wrapFor(Kraw: Uint8Array, adminEcdhPriv: JsonWebKey, memberEcdhPub: JsonWebKey, project: string, memberId: string) {
  const priv = await subtle.importKey('jwk', adminEcdhPriv, ECDH, false, ['deriveBits']);
  const pub = await subtle.importKey('jwk', memberEcdhPub, ECDH, false, []);
  const bits = new Uint8Array(await subtle.deriveBits({ name: 'ECDH', public: pub }, priv, 256));
  return seal(await aesKeyFromBits(bits, 'wrap'), Kraw, `${project}|${memberId}`);
}
async function unwrap(w: { iv: string; ct: string }, myEcdhPriv: JsonWebKey, otherEcdhPub: JsonWebKey, project: string, myId: string): Promise<Uint8Array> {
  const priv = await subtle.importKey('jwk', myEcdhPriv, ECDH, false, ['deriveBits']);
  const pub = await subtle.importKey('jwk', otherEcdhPub, ECDH, false, []);
  const bits = new Uint8Array(await subtle.deriveBits({ name: 'ECDH', public: pub }, priv, 256));
  return open(await aesKeyFromBits(bits, 'wrap'), w.iv, w.ct, `${project}|${myId}`);
}
async function signManifest(me: Identity, m: Omit<Manifest, 'sig'>): Promise<Manifest> {
  const priv = await subtle.importKey('jwk', me.signPriv, SIGN, false, ['sign']);
  return { ...m, sig: await sign(priv, manifestBody(m)) };
}
async function writeManifest(dir: Dir, m: Manifest) {
  await dir.writeNew(`manifest-history/${m.version}.json`, bytes(JSON.stringify(m)));
  await dir.replace('manifest.json', bytes(JSON.stringify(m)));
}

/** Creates a shared project in an empty folder; the creator is the admin. Returns the session and the admin fingerprint to give to people you invite. */
export async function createProject(dir: Dir, me: Identity, name: string): Promise<Session> {
  if (await dir.read('manifest.json')) throw new CollabError('exists');
  const Kraw = crypto.getRandomValues(new Uint8Array(32));
  const project = toB64(crypto.getRandomValues(new Uint8Array(9)));
  const wrap = await wrapFor(Kraw, me.ecdhPriv, me.ecdhPub, project, me.id);
  const m = await signManifest(me, { format: 'dadepira-shared', v: 1, project, name, version: 1, adminId: me.id, epoch: 1, members: [{ id: me.id, name: me.name, role: 'admin', signPub: me.signPub, ecdhPub: me.ecdhPub, keys: { '1': wrap } }] });
  await writeManifest(dir, m);
  const K = await importK(Kraw);
  return { dir, me, Kraw, K, keys: new Map([[1, K]]), raws: new Map([[1, Kraw]]), epoch: 1, manifest: m, adminFp: await fingerprint(me.signPub), role: 'admin' };
}

/** A person asks to join: only public keys are written to the folder. */
export async function requestJoin(dir: Dir, me: Identity): Promise<void> {
  await dir.replace(`join/${me.id}.json`, bytes(JSON.stringify({ id: me.id, name: me.name, signPub: me.signPub, ecdhPub: me.ecdhPub })));
}
export async function pendingJoins(s: Session): Promise<{ id: string; name: string; fingerprint: string }[]> {
  const out = [];
  for (const f of await s.dir.list('join')) {
    const b = await s.dir.read('join/' + f);
    if (!b || s.manifest.members.some((m) => m.id === f.replace(/\.json$/, ''))) continue;
    try { const o = JSON.parse(text(b)); out.push({ id: o.id as string, name: String(o.name), fingerprint: await fingerprint(o.signPub) }); } catch { /* ignore broken request */ }
  }
  return out;
}

/** Admin only: adds a person or changes a role. */
export async function setMember(s: Session, id: string, role: Role, since?: number): Promise<Session> {
  if (s.role !== 'admin') throw new CollabError('not-admin');
  let members = [...s.manifest.members];
  const i = members.findIndex((m) => m.id === id);
  if (i >= 0) {
    if (id === s.manifest.adminId && role !== 'admin') throw new CollabError('not-admin', 'the admin cannot demote themselves');
    members[i] = { ...members[i], role, since: role === 'revoked' ? since : undefined };
    if (role !== 'revoked') {
      // a member who comes back gets the keys of every epoch (including those made while they were out)
      const keys = { ...members[i].keys };
      for (const [e, raw] of s.raws) if (!keys[e]) keys[e] = await wrapFor(raw, s.me.ecdhPriv, members[i].ecdhPub, s.manifest.project, id);
      members[i].keys = keys;
    }
  } else {
    const b = await s.dir.read(`join/${id}.json`);
    if (!b) throw new CollabError('unknown-request');
    const o = JSON.parse(text(b));
    const keys: Record<string, { iv: string; ct: string }> = {};
    for (const [e, raw] of s.raws) keys[e] = await wrapFor(raw, s.me.ecdhPriv, o.ecdhPub, s.manifest.project, o.id);
    members.push({ id: o.id, name: String(o.name), role, signPub: o.signPub, ecdhPub: o.ecdhPub, keys });
  }
  const m = await signManifest(s.me, { format: 'dadepira-shared', v: 1, project: s.manifest.project, name: s.manifest.name, version: s.manifest.version + 1, adminId: s.manifest.adminId, epoch: s.epoch, members });
  await writeManifest(s.dir, m);
  return { ...s, manifest: m };
}

/** Admin only: makes a new project key and wraps it for every member who is not revoked. Use it after revoking someone:
 *  from then on new changes are encrypted with a key that person never receives (what they already have, they keep). */
export async function rotateKey(s: Session): Promise<Session> {
  if (s.role !== 'admin') throw new CollabError('not-admin');
  const epoch = s.epoch + 1;
  const Kraw = crypto.getRandomValues(new Uint8Array(32));
  const members: Member[] = [];
  for (const m of s.manifest.members) {
    members.push(m.role === 'revoked' ? m : { ...m, keys: { ...m.keys, [epoch]: await wrapFor(Kraw, s.me.ecdhPriv, m.ecdhPub, s.manifest.project, m.id) } });
  }
  const m = await signManifest(s.me, { format: 'dadepira-shared', v: 1, project: s.manifest.project, name: s.manifest.name, version: s.manifest.version + 1, adminId: s.manifest.adminId, epoch, members });
  await writeManifest(s.dir, m);
  const K = await importK(Kraw);
  return { ...s, manifest: m, epoch, K, Kraw, keys: new Map([...s.keys, [epoch, K]]), raws: new Map([...s.raws, [epoch, Kraw]]) };
}

/** Opens a project. With an `adminFp` (remembered from an earlier visit) a member list signed by another key is refused;
 *  with '' the admin named in the folder is trusted (first visit) and returned in the session. */
export async function openProject(dir: Dir, me: Identity, adminFp: string): Promise<Session> {
  const b = await dir.read('manifest.json');
  if (!b) throw new CollabError('no-project');
  const m = await readManifest(b, adminFp);
  const mine = m.members.find((x) => x.id === me.id);
  if (!mine || mine.role === 'revoked') throw new CollabError('not-member');
  const epoch = m.epoch ?? 1;
  const { raws, keys } = await unwrapAll(m, me);
  const K = keys.get(epoch), Kraw = raws.get(epoch);
  if (!K || !Kraw) throw new CollabError('not-member', 'no key for the current epoch');
  const pinned = adminFp || (await fingerprint(m.members.find((x) => x.id === m.adminId)!.signPub));
  return { dir, me, Kraw, K, keys, raws, epoch, manifest: m, adminFp: pinned, role: mine.role };
}
async function readManifest(b: Uint8Array, adminFp: string): Promise<Manifest> {
  let m: Manifest;
  try { m = JSON.parse(text(b)); } catch { throw new CollabError('bad-manifest'); }
  const admin = m.members?.find((x) => x.id === m.adminId);
  if (!admin || m.format !== 'dadepira-shared') throw new CollabError('bad-manifest');
  if (adminFp && (await fingerprint(admin.signPub)) !== adminFp) throw new CollabError('wrong-admin');
  const { sig, ...body } = m;
  if (!(await verify(admin.signPub, sig, manifestBody(body)))) throw new CollabError('bad-manifest', 'the member list was changed by someone other than the admin');
  return m;
}
/** Re-reads the member list (after the admin changed it). */
export async function refresh(s: Session): Promise<Session> {
  const b = await s.dir.read('manifest.json');
  if (!b) throw new CollabError('no-project');
  const m = await readManifest(b, s.adminFp);
  if (m.version < s.manifest.version) throw new CollabError('bad-manifest', 'the member list went back to an older version');
  const role = m.members.find((x) => x.id === s.me.id)?.role ?? 'revoked';
  const epoch = m.epoch ?? 1;
  if (role === 'revoked' || epoch === s.epoch) return { ...s, manifest: m, role };
  // the admin rotated the key: pick up the new one
  const { raws, keys } = await unwrapAll(m, s.me);
  const K = keys.get(epoch), Kraw = raws.get(epoch);
  if (!K || !Kraw) return { ...s, manifest: m, role: 'revoked' };
  return { ...s, manifest: m, role, epoch, K, Kraw, keys, raws };
}

// ------------------------------------------------------------------ the log
interface TxnFile { v: 1; client: string; seq: number; /** key epoch (missing = 1) */ epoch?: number; iv: string; ct: string; sig: string }
const sigText = (project: string, f: { client: string; seq: number; iv: string; ct: string; epoch?: number }) => `${project}|${f.client}|${f.seq}|${f.iv}|${f.ct}` + (f.epoch && f.epoch > 1 ? `|e${f.epoch}` : '');
const fileName = (seq: number) => String(seq).padStart(8, '0') + '.txn';

/** Writes one transaction. Only admins and editors may; the file is created once and never touched again. */
export async function appendTxn(s: Session, t: Txn): Promise<void> {
  if (s.role !== 'admin' && s.role !== 'editor') throw new CollabError('not-member', 'viewers cannot write');
  if (t.client !== s.me.id) throw new Error('a transaction must carry its author id');
  const { iv, ct } = await seal(s.K, bytes(JSON.stringify(t)), `${t.client}:${t.seq}`);
  const priv = await subtle.importKey('jwk', s.me.signPriv, SIGN, false, ['sign']);
  const f: TxnFile = { v: 1, client: t.client, seq: t.seq, ...(s.epoch > 1 ? { epoch: s.epoch } : {}), iv, ct, sig: '' };
  f.sig = await sign(priv, sigText(s.manifest.project, f));
  await s.dir.writeNew(`log/${t.client}/${fileName(t.seq)}`, bytes(JSON.stringify(f)));
}

export interface Problem { path: string; reason: 'unreadable' | 'bad-signature' | 'not-allowed' | 'tampered' | 'name-mismatch' | 'after-revocation' }
export interface Poll { txns: Txn[]; problems: Problem[]; /** files already seen, pass back to skip them next time */ seen: Set<string> }

/** Verifies one log file (the same checks whether it was read alone or from a snapshot bundle). Returns the transaction or null (problem recorded). */
async function readFile(s: Session, path: string, rawText: string, problems: Problem[], bad: Set<string>): Promise<Txn | null> {
  const m = /^log\/([^/]+)\/(.+)$/.exec(path);
  if (!m) { problems.push({ path, reason: 'name-mismatch' }); return null; }
  const [, client, name] = m;
  const member = s.manifest.members.find((x) => x.id === client);
  const reject = (reason: Problem['reason']) => { problems.push({ path, reason }); bad.add(path); return null; };
  const f = JSON.parse(rawText) as TxnFile;
  if (f.client !== client || fileName(f.seq) !== name) return reject('name-mismatch');
  if (!member || (member.role !== 'admin' && member.role !== 'editor' && member.role !== 'revoked')) return reject('not-allowed');
  if (!(await verify(member.signPub, f.sig, sigText(s.manifest.project, f)))) return reject('bad-signature');
  const key = s.keys.get(f.epoch ?? 1);
  if (!key) throw new Error('no key for epoch ' + (f.epoch ?? 1)); // maybe the member list is not up to date yet: retried later
  const t = JSON.parse(text(await open(key, f.iv, f.ct, `${f.client}:${f.seq}`))) as Txn;
  if (t.client !== client || t.seq !== f.seq || t.id !== `${client}:${f.seq}`) return reject('tampered');
  if (member.role === 'revoked' && (member.since === undefined || t.lamport > member.since)) return reject('after-revocation');
  return t;
}

/** Reads every new log file (and new snapshot bundles), verifies it and returns the transactions that are valid. Bad files are reported, never fatal. */
export async function poll(s: Session, seen: Set<string> = new Set()): Promise<Poll> {
  const txns: Txn[] = [];
  const problems: Problem[] = [];
  const next = new Set(seen);
  // snapshot bundles: many log files in one read. Each entry is still verified on its own, so a bundle adds no trust.
  for (const name of (await s.dir.list('snapshot')).sort()) {
    const bp = `snapshot/${name}`;
    if (!name.endsWith('.bundle') || next.has(bp)) continue;
    const raw = await s.dir.read(bp);
    if (!raw) continue;
    try {
      const b = JSON.parse(text(raw)) as { v: number; files: { path: string; raw: string }[] };
      for (const e of b.files) {
        if (next.has(e.path)) continue;
        try { const t = await readFile(s, e.path, e.raw, problems, next); if (t) { txns.push(t); next.add(e.path); } } catch { problems.push({ path: e.path, reason: 'unreadable' }); }
      }
      next.add(bp);
    } catch { problems.push({ path: bp, reason: 'unreadable' }); }
  }
  for (const client of await s.dir.list('log')) {
    for (const name of (await s.dir.list(`log/${client}`)).sort()) {
      const path = `log/${client}/${name}`;
      if (!name.endsWith('.txn') || next.has(path)) continue;
      const raw = await s.dir.read(path);
      if (!raw) continue;
      try {
        const t = await readFile(s, path, text(raw), problems, next);
        if (t) { txns.push(t); next.add(path); }
      } catch {
        problems.push({ path, reason: 'unreadable' }); // maybe still being copied: try again next time
      }
    }
  }
  return { txns, problems, seen: next };
}

/** Packs every valid log file into one new bundle so that opening a long project needs few reads. Old files stay where they are. */
export async function writeSnapshot(s: Session): Promise<number> {
  if (s.role !== 'admin' && s.role !== 'editor') throw new CollabError('not-member', 'viewers cannot write');
  const files: { path: string; raw: string }[] = [];
  for (const client of await s.dir.list('log')) {
    for (const name of (await s.dir.list(`log/${client}`)).sort()) {
      if (!name.endsWith('.txn')) continue;
      const raw = await s.dir.read(`log/${client}/${name}`);
      if (raw) files.push({ path: `log/${client}/${name}`, raw: text(raw) });
    }
  }
  if (!files.length) return 0;
  await s.dir.writeNew(`snapshot/${String(Date.now()).padStart(15, '0')}-${s.me.id}.bundle`, bytes(JSON.stringify({ v: 1, files })));
  return files.length;
}

// ------------------------------------------------------------------ presence (who is where)
export interface Presence { id: string; name: string; sheet?: string; cell?: string; /** changes with every write; a reader treats a member as present while it keeps changing */ n: number }
interface PresenceFile { v: 1; id: string; iv: string; ct: string; sig: string }

/** Publishes where this member is. Encrypted and signed like everything else; the file is simply replaced (it is not part of the history). */
export async function writePresence(s: Session, where: { sheet?: string; cell?: string }, n: number): Promise<void> {
  const body = JSON.stringify({ id: s.me.id, name: s.me.name, ...where, n });
  const { iv, ct } = await seal(s.K, bytes(body), 'presence:' + s.me.id);
  const priv = await subtle.importKey('jwk', s.me.signPriv, SIGN, false, ['sign']);
  const f: PresenceFile = { v: 1, id: s.me.id, iv, ct, sig: await sign(priv, `${s.manifest.project}|presence|${s.me.id}|${iv}|${ct}`) };
  await s.dir.replace(`presence/${s.me.id}.json`, bytes(JSON.stringify(f)));
}

/** The other members' latest presence records (invalid, unsigned or revoked ones are skipped). */
export async function readPresence(s: Session): Promise<Presence[]> {
  const out: Presence[] = [];
  for (const name of await s.dir.list('presence')) {
    if (!name.endsWith('.json') || name === `${s.me.id}.json`) continue;
    try {
      const raw = await s.dir.read(`presence/${name}`);
      if (!raw) continue;
      const f = JSON.parse(text(raw)) as PresenceFile;
      const m = s.manifest.members.find((x) => x.id === f.id);
      if (!m || m.role === 'revoked' || `${f.id}.json` !== name) continue;
      if (!(await verify(m.signPub, f.sig, `${s.manifest.project}|presence|${f.id}|${f.iv}|${f.ct}`))) continue;
      const p = JSON.parse(text(await open(s.K, f.iv, f.ct, 'presence:' + f.id))) as Presence;
      if (p.id === f.id) out.push(p);
    } catch { /* half-written: next time */ }
  }
  return out;
}
