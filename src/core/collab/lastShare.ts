// The last shared folder used on this device, so a person does not have to find it again after closing the app.
// Kept in the app database, and only when auto-save is allowed. A server's token is never stored.
import { idbGet, idbWriteMany } from '../storage';
import { handleDir } from './fsDir';
import type { DirHandleLike } from './fsDir';
import { httpDir, pingServer } from './httpDir';
import type { Dir } from './secure';

export type ShareRef = { kind: 'folder'; handle: DirHandleLike } | { kind: 'server'; url: string };
export interface LastShare { name: string; ref: ShareRef }

const KEY = 'collab.last';
type Permitted = DirHandleLike & { requestPermission?: (o: { mode: 'readwrite' }) => Promise<string> };

export const loadLastShare = (): Promise<LastShare | undefined> => idbGet<LastShare>(KEY);
export const saveLastShare = (last: LastShare): Promise<boolean> => idbWriteMany([[KEY, last]]);
export const forgetLastShare = (): Promise<boolean> => idbWriteMany([], [KEY]);

/** Must be called directly from a click: the browser only asks for folder permission then. */
export async function reopenShare(last: LastShare): Promise<Dir> {
  if (last.ref.kind === 'server') {
    await pingServer(last.ref.url);
    return httpDir(last.ref.url);
  }
  const h = last.ref.handle as Permitted;
  if (h.requestPermission && (await h.requestPermission({ mode: 'readwrite' })) !== 'granted') throw new Error('permission');
  return handleDir(h);
}
