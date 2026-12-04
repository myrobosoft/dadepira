// Turns the Vite build (dist/) into ONE html file that works offline from disk (file://) with no server:
// JS, CSS, fonts, the SQLite wasm and the rich-text editor are all inlined.
//
//   node scripts/make-standalone.mjs [distDir] [outFile]
//
// The page also records its own pristine HTML at load time, which is how "Save as standalone HTML" can write
// a copy of the app with the project JSON embedded.
import fs from 'node:fs';
import path from 'node:path';

const dist = path.resolve(process.argv[2] ?? 'dist');
const out = path.resolve(process.argv[3] ?? path.join(dist, '..', 'dist-standalone', 'dadepira.html'));
const publicDir = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', 'public');

const MIME = { '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml', '.png': 'image/png', '.ttf': 'font/ttf' };
const b64 = (buf) => Buffer.from(buf).toString('base64');
const read = (p) => fs.readFileSync(p);
const text = (p) => fs.readFileSync(p, 'utf8');
/** Makes text safe inside an inline <script>/<style> element. */
const safeInline = (s, tag) => s.replace(new RegExp(`</(${tag})`, 'gi'), '<\\/$1').replace(/<!--/g, '<\\!--');

let html = text(path.join(dist, 'index.html'));

// --- CSS: inline stylesheet links, turning url(...) references into data URIs
html = html.replace(/<link[^>]*rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g, (_m, href) => {
  const file = path.resolve(dist, href);
  let css = text(file);
  css = css.replace(/url\(\s*["']?([^)"']+?)["']?\s*\)/g, (m, u) => {
    if (u.startsWith('data:') || /^https?:/.test(u)) return m;
    const f = path.resolve(path.dirname(file), u.split('?')[0].split('#')[0]);
    if (!fs.existsSync(f)) return m;
    return `url(data:${MIME[path.extname(f)] ?? 'application/octet-stream'};base64,${b64(read(f))})`;
  });
  return `<style>${safeInline(css, 'style')}</style>`;
});

// --- favicon
html = html.replace(/<link[^>]*rel="icon"[^>]*href="([^"]+)"[^>]*>/g, (_m, href) => {
  const f = path.resolve(dist, href);
  return fs.existsSync(f) ? `<link rel="icon" href="data:${MIME[path.extname(f)] ?? 'image/svg+xml'};base64,${b64(read(f))}">` : '';
});

// --- PWA-only tags make no sense in a single file opened from disk
html = html.replace(/<link[^>]*rel="(manifest|apple-touch-icon)"[^>]*>/g, '');

// --- scripts: inline as classic-order-preserving module scripts
let appJs = '';
html = html.replace(/<script[^>]*src="([^"]+)"[^>]*><\/script>/g, (_m, src) => {
  appJs += `<script type="module">${safeInline(text(path.resolve(dist, src)), 'script')}</script>`;
  return '';
});

// --- wasm (sql.js) and the editor, embedded as data for the loaders in the app
const wasmFiles = [];
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name.endsWith('.wasm')) wasmFiles.push(p);
  }
})(dist);
const wasm = wasmFiles[0];
const wd = path.join(publicDir, 'vendor');
const wdJs = fs.existsSync(path.join(wd, 'wd.js')) ? text(path.join(wd, 'wd.js')) : null;
const wdCss = fs.existsSync(path.join(wd, 'wd.css')) ? text(path.join(wd, 'wd.css')) : null;
const pluginsFile = path.join(wd, 'plugins.json');
const wdPlugins = fs.existsSync(pluginsFile) ? text(pluginsFile) : null;
if (wdJs && /<\/script/i.test(wdJs)) console.warn('warning: editor bundle contains "</script"; it will be escaped');

const head =
  '<script>window.__DD_STANDALONE=true;' + (wasm ? `window.__DD_WASM_B64="${b64(read(wasm))}";` : '') + '</script>' +
  (wdJs && wdCss ? `<script id="dd-wd-js" type="text/plain">${safeInline(wdJs, 'script')}</script><script id="dd-wd-css" type="text/plain">${safeInline(wdCss, 'script')}</script>` : '') +
  (wdPlugins ? `<script id="dd-wd-plugins" type="text/plain">${wdPlugins.replace(/</g, '\\u003c')}</script>` : '');

// Records the pristine page (before the app mounts) so it can be saved again later. It must come after the app
// script tag so the recorded copy contains the app; module scripts are deferred, so the DOM is still pristine here.
const capture = '<script>window.__DD_TEMPLATE="<!DOCTYPE html>"+document.documentElement.outerHTML;</script>';

// Splice at the LAST real closing tags (inlined code, e.g. the editor, contains literal "</head>" / "</body>" text),
// and never use replacement strings (they would expand `$&`, `$'` found inside the inlined code).
const splice = (src, marker, insert, where) => {
  const i = src.lastIndexOf(marker);
  if (i < 0) throw new Error(`marker ${marker} not found`);
  return src.slice(0, where === 'before' ? i : i + marker.length) + insert + src.slice(where === 'before' ? i : i + marker.length);
};
// Order matters: the head goes in first (while the page is still pristine), then the body; inlined code contains
// literal "</head>" / "</body>" text, so the real closing tags are located before any code is added after them.
html = splice(html, '</head>', head, 'before');
html = splice(html, '</body>', appJs + capture, 'before');

fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html);
console.log(`wrote ${out} (${(Buffer.byteLength(html) / 1048576).toFixed(2)} MB)${wasm ? '' : ' - WARNING: no .wasm found'}`);
