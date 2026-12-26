// Real folders for the shared-project log: browsers (File System Access API, also OPFS) and the desktop app (Tauri).
import type { Dir } from './secure';

// ---- browser: FileSystemDirectoryHandle -------------------------------------------------------
interface WritableLike { write(d: Uint8Array): Promise<void>; close(): Promise<void> }
interface FileHandleLike { getFile(): Promise<{ arrayBuffer(): Promise<ArrayBuffer> }>; createWritable(): Promise<WritableLike> }
export interface DirHandleLike {
  name: string;
  getDirectoryHandle(name: string, o?: { create?: boolean }): Promise<DirHandleLike>;
  getFileHandle(name: string, o?: { create?: boolean }): Promise<FileHandleLike>;
  keys(): AsyncIterable<string>;
}

const parts = (p: string) => p.split('/').filter(Boolean);
const isMissing = (e: unknown) => { const n = (e as { name?: string })?.name; return n === 'NotFoundError' || n === 'TypeMismatchError'; };

/** A Dir on top of a directory handle (from showDirectoryPicker() or navigator.storage.getDirectory()).
 *  Writing uses createWritable(), which writes to a swap file and only replaces the real file when closed, so readers never see half files. */
export function handleDir(root: DirHandleLike): Dir {
  async function folder(path: string[], create: boolean): Promise<DirHandleLike | null> {
    let d = root;
    for (const p of path) {
      try { d = await d.getDirectoryHandle(p, { create }); } catch (e) { if (isMissing(e)) return null; throw e; }
    }
    return d;
  }
  async function put(path: string, data: Uint8Array) {
    const p = parts(path);
    const name = p.pop()!;
    const d = (await folder(p, true))!;
    const w = await (await d.getFileHandle(name, { create: true })).createWritable();
    await w.write(data);
    await w.close();
  }
  return {
    async list(path) {
      const d = await folder(parts(path), false);
      if (!d) return [];
      const out: string[] = [];
      for await (const k of d.keys()) out.push(k);
      return out;
    },
    async read(path) {
      const p = parts(path);
      const name = p.pop()!;
      const d = await folder(p, false);
      if (!d) return null;
      try { return new Uint8Array(await (await (await d.getFileHandle(name)).getFile()).arrayBuffer()); } catch (e) { if (isMissing(e)) return null; throw e; }
    },
    async writeNew(path, data) {
      if (await this.read(path)) throw new Error('exists: ' + path);
      await put(path, data);
    },
    replace: put,
  };
}

/** `handle` is only set in the browser, where it can be remembered; the desktop app asks for the folder each time. */
export interface Picked { name: string; dir: Dir; handle?: DirHandleLike }

export const canPickFolder = (): boolean => typeof (globalThis as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function';

/** Asks the user for a folder (browser). Returns null when cancelled. */
export async function pickBrowserFolder(): Promise<Picked | null> {
  try {
    const h = await (globalThis as unknown as { showDirectoryPicker(o?: unknown): Promise<DirHandleLike> }).showDirectoryPicker({ mode: 'readwrite' });
    return { name: h.name, dir: handleDir(h), handle: h };
  } catch (e) {
    if ((e as { name?: string }).name === 'AbortError') return null;
    throw e;
  }
}

// ---- desktop (Tauri) --------------------------------------------------------------------------
interface TauriFs {
  readDir(p: string): Promise<{ name: string }[]>;
  readFile(p: string): Promise<Uint8Array>;
  writeFile(p: string, d: Uint8Array): Promise<void>;
  exists(p: string): Promise<boolean>;
  mkdir(p: string, o?: { recursive?: boolean }): Promise<void>;
  rename(a: string, b: string): Promise<void>;
}
const tauri = () => (globalThis as unknown as { __TAURI__?: { fs?: TauriFs; dialog?: { open(o: unknown): Promise<string | null> } } }).__TAURI__;
export const canPickTauriFolder = (): boolean => !!tauri()?.dialog?.open && !!tauri()?.fs?.readDir;

/** A Dir on a native path. Files are written to `name.tmp` and renamed, so readers never see half files. */
export function tauriDir(root: string): Dir {
  const fs = () => tauri()!.fs!;
  const join = (p: string) => root.replace(/[\\/]+$/, '') + '/' + p.replace(/^\/+/, '');
  async function put(path: string, data: Uint8Array) {
    const full = join(path);
    const i = full.lastIndexOf('/');
    await fs().mkdir(full.slice(0, i), { recursive: true });
    const tmp = full + '.tmp';
    await fs().writeFile(tmp, data);
    await fs().rename(tmp, full);
  }
  return {
    async list(path) { const f = join(path); return (await fs().exists(f)) ? (await fs().readDir(f)).map((x) => x.name).filter((n) => !n.endsWith('.tmp')) : []; },
    async read(path) { const f = join(path); return (await fs().exists(f)) ? new Uint8Array(await fs().readFile(f)) : null; },
    async writeNew(path, data) { if (await fs().exists(join(path))) throw new Error('exists: ' + path); await put(path, data); },
    replace: put,
  };
}

/** Asks the user for a folder (desktop app). */
export async function pickTauriFolder(): Promise<{ name: string; dir: Dir } | null> {
  const p = await tauri()!.dialog!.open({ directory: true, multiple: false });
  return p ? { name: p.split(/[\\/]/).filter(Boolean).pop() ?? p, dir: tauriDir(p) } : null;
}

export const canShareFolder = (): boolean => canPickTauriFolder() || canPickFolder();
export const pickFolder = (): Promise<Picked | null> => (canPickTauriFolder() ? pickTauriFolder() : pickBrowserFolder());
