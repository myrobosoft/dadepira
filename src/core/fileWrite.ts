// Saving to one and the same file: the first save asks where, later saves overwrite that file silently
// (File System Access API; browsers without it fall back to a normal download).

interface WritableLike { write(data: Blob): Promise<void>; close(): Promise<void> }
interface HandleLike {
  name: string;
  createWritable(): Promise<WritableLike>;
  queryPermission?(o: { mode: 'readwrite' }): Promise<string>;
  requestPermission?(o: { mode: 'readwrite' }): Promise<string>;
}
type Picker = (o: { suggestedName: string; types: { description: string; accept: Record<string, string[]> }[] }) => Promise<HandleLike>;

import { baseName, isTauri, pickSavePath, writePathText } from './tauri';

const handles = new Map<string, HandleLike>();
const nativePaths = new Map<string, string>();

export const canOverwrite = (): boolean => isTauri() || typeof (window as unknown as { showSaveFilePicker?: Picker }).showSaveFilePicker === 'function';

/**
 * Writes `text`. Returns the file name that was written, 'download' when it fell back to a download, or null when the user cancelled.
 * `slot` separates kinds of files (page / project) so each remembers its own file.
 */
export async function writeToFile(slot: string, suggested: string, text: string, mime: string, ext: string, download: (name: string, text: string) => void): Promise<string | null> {
  if (isTauri()) {
    try {
      let path = nativePaths.get(slot);
      if (!path) {
        const p = await pickSavePath(suggested);
        if (!p) return null;
        path = p;
        nativePaths.set(slot, path);
      }
      await writePathText(path, text);
      return baseName(path);
    } catch {
      nativePaths.delete(slot);
      download(suggested, text);
      return 'download';
    }
  }
  const picker = (window as unknown as { showSaveFilePicker?: Picker }).showSaveFilePicker;
  if (!picker) {
    download(suggested, text);
    return 'download';
  }
  try {
    let h = handles.get(slot);
    if (h) {
      const p = (await h.queryPermission?.({ mode: 'readwrite' })) ?? 'granted';
      if (p !== 'granted' && (await h.requestPermission?.({ mode: 'readwrite' })) !== 'granted') h = undefined;
    }
    if (!h) {
      h = await picker.call(window, { suggestedName: suggested, types: [{ description: ext, accept: { [mime]: [ext] } }] });
      handles.set(slot, h);
    }
    const w = await h.createWritable();
    await w.write(new Blob([text], { type: `${mime};charset=utf-8` }));
    await w.close();
    return h.name;
  } catch (e) {
    if ((e as { name?: string })?.name === 'AbortError') return null;
    handles.delete(slot);
    download(suggested, text);
    return 'download';
  }
}

/** Forget the remembered file (Save as…). */
export function forgetFile(slot: string): void {
  handles.delete(slot);
  nativePaths.delete(slot);
}
