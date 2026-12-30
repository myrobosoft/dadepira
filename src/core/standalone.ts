// Support for the single-file offline build (scripts/make-standalone.mjs).
// In that build the page knows its own pristine HTML, so it can write a copy of itself with the project JSON embedded.

import { trimTemplate, type LightOptions } from './lightCopy';

interface DdWindow {
  __DD_STANDALONE?: boolean;
  __DD_TEMPLATE?: string;
}
const w = window as unknown as DdWindow;

export const EMBED_ID = 'dd-data';

/** True only in the single-file build, where saving a standalone copy is possible. */
export function canSaveStandalone(): boolean {
  return w.__DD_STANDALONE === true && typeof w.__DD_TEMPLATE === 'string';
}

/** The project JSON (or encrypted envelope) embedded in this very page, if any. */
export function readEmbeddedData(): string | null {
  const el = document.getElementById(EMBED_ID);
  const t = el?.textContent?.trim();
  return t ? t : null;
}

const GZ = 'gz64:';
/** Compressed embedding needs the browser's native gzip streams (all current browsers). */
export const canPack = (): boolean => typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';

/** Gzip + base64 for big projects: a 20 MB table set becomes a few MB, so the file is smaller and the page loads faster. */
export async function packText(text: string): Promise<string> {
  if (text.length < 100_000 || !canPack()) return text;
  const buf = await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return GZ + btoa(s);
}

/** Reverses packText; text that was not packed is returned as it is. */
export async function unpackText(text: string): Promise<string> {
  if (!text.startsWith(GZ)) return text;
  if (!canPack()) throw new Error('This file is compressed and needs a newer browser.');
  const bin = atob(text.slice(GZ.length));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
}

/** Where the page starts (set by the options dialog). Kept outside the data so it can be read without unpacking anything. */
export interface StartInfo {
  view: 'dashboard' | 'present' | 'apps' | 'forms';
  id: string;
  kiosk?: boolean;
  /** the full-screen page cannot be opened up with Shift+click or #full */
  lock?: boolean;
  /** protected full-screen file: show a sign-in page first (the item itself stays inside the encrypted part) */
  login?: boolean;
}
export function readEmbeddedStart(): StartInfo | null {
  try {
    const raw = document.getElementById(EMBED_ID)?.getAttribute('data-open');
    const o = raw ? (JSON.parse(decodeURIComponent(raw)) as StartInfo) : null;
    return o && typeof o.id === 'string' && ['dashboard', 'present', 'apps', 'forms'].includes(o.view) ? o : null;
  } catch {
    return null;
  }
}

/** JSON can safely contain "<\/" and "<\!--" inside an inline script: both are valid JSON escapes of the same characters. */
function escapeForScript(json: string): string {
  return json.replace(/<\//g, '<\\/').replace(/<!--/g, '<\\u0021--');
}

const EMBED_RE = new RegExp(`<script id="${EMBED_ID}"[^>]*>[\\s\\S]*?</script>`);

/** A complete copy of the app page with `data` embedded. Throws if this is not the standalone build. */
export function buildStandaloneHtml(data: string, start?: StartInfo | null, light?: LightOptions): string {
  if (!canSaveStandalone()) throw new Error('not standalone');
  const clean = (w.__DD_TEMPLATE as string).replace(EMBED_RE, '');
  const tpl = light ? trimTemplate(clean, light) : clean;
  const meta = start ? ` data-open="${encodeURIComponent(JSON.stringify(start))}"` : '';
  const tag = `<script id="${EMBED_ID}" type="application/json"${meta}>${escapeForScript(data)}</script>`;
  const marker = '<div id="root"></div>';
  if (!tpl.includes(marker)) throw new Error('template');
  return tpl.replace(marker, () => marker + tag);
}

/** Small stable hash, used to give each embedded project its own local auto-save slot. */
/** Slot key of an embedded project. Big packed payloads are sampled instead of hashed byte by byte (that alone took a noticeable moment). */
export function hashEmbedded(s: string): string {
  if (s.startsWith(GZ) && s.length > 500_000) {
    const mid = s.length >> 1;
    return hashString(`${s.length}|${s.slice(0, 3000)}|${s.slice(mid, mid + 3000)}|${s.slice(-3000)}`);
  }
  return hashString(s);
}

export function hashString(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}
