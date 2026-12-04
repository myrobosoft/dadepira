// Sheet protection extras: an optional password and "write-once" ranges (a cell can be filled once, then it is locked).
// Pure functions. The password is only a deterrent: the hash is stored in the project file, so this is not encryption.
import type { Rect } from './a1';
import type { Sheet } from './sheet';

/** cyrb53 string hash, hex. Not cryptographic. */
export function hashPass(p: string): string {
  let h1 = 0xdeadbeef ^ 7, h2 = 0x41c6ce57 ^ 7;
  const s = 'dadepira:' + p;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}

export const inRect = (rc: Rect, r: number, c: number) => r >= rc.r1 && r <= rc.r2 && c >= rc.c1 && c <= rc.c2;
export const inWriteOnce = (sh: Pick<Sheet, 'writeOnce'>, r: number, c: number) => !!sh.writeOnce?.some((rc) => inRect(rc, r, c));

/** Turn protection on, optionally with a password and write-once ranges. */
export function lockSheet(sh: Sheet, opts: { password?: string; writeOnce?: Rect[] } = {}): Sheet {
  return {
    ...sh,
    protect: true,
    protectPass: opts.password ? hashPass(opts.password) : undefined,
    writeOnce: opts.writeOnce && opts.writeOnce.length ? opts.writeOnce : undefined,
  };
}

/** Turn protection off; null when the sheet has a password and `password` is wrong. */
export function unlockSheet(sh: Sheet, password = ''): Sheet | null {
  if (sh.protectPass && sh.protectPass !== hashPass(password)) return null;
  return { ...sh, protect: undefined, protectPass: undefined, writeOnce: undefined };
}
