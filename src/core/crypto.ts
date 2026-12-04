// Password-protected project files.
//
// The password is stretched with PBKDF2-HMAC-SHA256 into an AES-256 key, and the project JSON (gzip-compressed
// when the browser can) is sealed with AES-GCM. GCM authenticates the data, so a wrong password and a tampered
// file are both detected. The header is bound to the ciphertext as additional authenticated data.
// Nothing about the password or key is ever stored.

export const DEFAULT_ITERATIONS = 600_000;
const MAX_ITERATIONS = 5_000_000;

export interface EncryptedFile {
  format: 'dadepira-encrypted' | 'datadeck-encrypted';
  version: 1;
  kdf: { name: 'PBKDF2'; hash: 'SHA-256'; iterations: number; salt: string };
  cipher: { name: 'AES-GCM'; iv: string };
  compressed: boolean;
  data: string;
}

export type DecryptErrorCode = 'wrong-password' | 'corrupt' | 'unsupported';
export class DecryptError extends Error {
  constructor(public code: DecryptErrorCode) {
    super(code);
  }
}

export function isEncryptedText(text: string): boolean {
  const head = text.slice(0, 400);
  return head.includes('"dadepira-encrypted"') || head.includes('"datadeck-encrypted"');
}

// ------------------------------------------------------------------ helpers

export function toB64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromB64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

async function pipe(bytes: Uint8Array, stream: { writable: WritableStream; readable: ReadableStream }): Promise<Uint8Array> {
  const w = stream.writable.getWriter();
  void w.write(bytes as BufferSource).then(() => w.close());
  return new Uint8Array(await new Response(stream.readable).arrayBuffer());
}

const canCompress = () => typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';

async function deriveKey(password: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const enc = new TextEncoder().encode(password.normalize('NFKC'));
  const base = await crypto.subtle.importKey('raw', enc, 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

/** Fixed-order header bytes, so the same values always authenticate the same way. */
function aad(f: Pick<EncryptedFile, 'format' | 'version' | 'kdf' | 'cipher' | 'compressed'>): BufferSource {
  return new TextEncoder().encode(JSON.stringify([f.format, f.version, f.kdf.name, f.kdf.hash, f.kdf.iterations, f.kdf.salt, f.cipher.name, f.cipher.iv, f.compressed]));
}

// --------------------------------------------------------------------- API

export async function encryptText(plain: string, password: string, iterations = DEFAULT_ITERATIONS): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  let bytes: Uint8Array = new TextEncoder().encode(plain);
  const compressed = canCompress();
  if (compressed) bytes = await pipe(bytes, new CompressionStream('gzip'));
  const head = {
    format: 'dadepira-encrypted' as const,
    version: 1 as const,
    kdf: { name: 'PBKDF2' as const, hash: 'SHA-256' as const, iterations, salt: toB64(salt) },
    cipher: { name: 'AES-GCM' as const, iv: toB64(iv) },
    compressed,
  };
  const key = await deriveKey(password, salt, iterations);
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource, additionalData: aad(head) }, key, bytes as BufferSource);
  const file: EncryptedFile = { ...head, data: toB64(new Uint8Array(sealed)) };
  return JSON.stringify(file);
}

export async function decryptText(text: string, password: string): Promise<string> {
  let f: EncryptedFile;
  try {
    f = JSON.parse(text) as EncryptedFile;
  } catch {
    throw new DecryptError('corrupt');
  }
  if (!f || (f.format !== 'dadepira-encrypted' && f.format !== 'datadeck-encrypted')) throw new DecryptError('corrupt');
  if (f.version !== 1 || f.kdf?.name !== 'PBKDF2' || f.kdf.hash !== 'SHA-256' || f.cipher?.name !== 'AES-GCM') throw new DecryptError('unsupported');
  const it = f.kdf.iterations;
  if (!Number.isInteger(it) || it < 1 || it > MAX_ITERATIONS) throw new DecryptError('unsupported');
  let salt: Uint8Array, iv: Uint8Array, data: Uint8Array;
  try {
    salt = fromB64(f.kdf.salt);
    iv = fromB64(f.cipher.iv);
    data = fromB64(f.data);
  } catch {
    throw new DecryptError('corrupt');
  }
  if (iv.length !== 12 || salt.length < 8) throw new DecryptError('corrupt');
  let plain: Uint8Array;
  try {
    const key = await deriveKey(password, salt, it);
    plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv as BufferSource, additionalData: aad(f) }, key, data as BufferSource));
  } catch {
    // GCM cannot tell "wrong key" from "modified file"; the first is by far the common case.
    throw new DecryptError('wrong-password');
  }
  if (f.compressed) {
    if (!canCompress()) throw new DecryptError('unsupported');
    try {
      plain = await pipe(plain, new DecompressionStream('gzip'));
    } catch {
      throw new DecryptError('corrupt');
    }
  }
  return new TextDecoder().decode(plain);
}

/** 0 (empty) … 4 (strong). A length-first heuristic, not a guarantee. */
export function passwordStrength(pw: string): 0 | 1 | 2 | 3 | 4 {
  if (!pw) return 0;
  let classes = 0;
  if (/[a-z]/.test(pw)) classes++;
  if (/[A-Z]/.test(pw)) classes++;
  if (/[0-9۰-۹]/.test(pw)) classes++;
  if (/[^A-Za-z0-9۰-۹]/.test(pw)) classes++;
  if (new Set(pw).size < 4) return 1;
  if (pw.length < 8) return 1;
  if (pw.length >= 16 || (pw.length >= 12 && classes >= 3)) return 4;
  if (pw.length >= 12 || classes >= 3) return 3;
  return 2;
}
