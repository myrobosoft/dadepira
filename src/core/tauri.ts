// Desktop app (Tauri) bridge. In the browser / single-file page / PWA none of this is active (isTauri() is false).
// The app uses the global `window.__TAURI__` (tauri.conf.json: withGlobalTauri) so no npm package is needed.

interface SaveOptions { defaultPath?: string; filters?: { name: string; extensions: string[] }[] }
interface TauriGlobal {
  dialog?: { save(o?: SaveOptions): Promise<string | null> };
  fs?: { writeFile(path: string, data: Uint8Array): Promise<void>; writeTextFile(path: string, data: string): Promise<void> };
}

const api = (): TauriGlobal | undefined => (window as unknown as { __TAURI__?: TauriGlobal }).__TAURI__;

export const isTauri = (): boolean => !!api()?.dialog && !!api()?.fs;

/** The installed Android app (not the web app opened on an Android phone). */
export const isAndroidApp = (): boolean => !!(globalThis as { __TAURI__?: unknown }).__TAURI__ && /Android/i.test(globalThis.navigator?.userAgent ?? '');

export const baseName = (p: string): string => p.split(/[\\/]/).pop() || p;

const extOf = (name: string): string => (name.includes('.') ? name.split('.').pop()! : '');

/** Asks where to save (native dialog). Returns the chosen path, or null when cancelled. */
export async function pickSavePath(suggested: string): Promise<string | null> {
  const ext = extOf(suggested);
  return (await api()!.dialog!.save({ defaultPath: suggested, filters: ext ? [{ name: ext.toUpperCase(), extensions: [ext] }] : undefined })) ?? null;
}

export async function writePathText(path: string, text: string): Promise<void> {
  await api()!.fs!.writeTextFile(path, text);
}

export async function writePathBytes(path: string, bytes: Uint8Array): Promise<void> {
  await api()!.fs!.writeFile(path, bytes);
}

/** One-shot "save as" of bytes (exports). Returns false when cancelled. */
export async function saveBytesNative(suggested: string, bytes: Uint8Array): Promise<boolean> {
  const p = await pickSavePath(suggested);
  if (!p) return false;
  await writePathBytes(p, bytes);
  return true;
}
