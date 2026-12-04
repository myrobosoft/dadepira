// Splits vendor/word-editor.single.html into public/vendor/wd.js + wd.css so the app can load the editor lazily.
// Run again whenever vendor/word-editor.single.html is replaced:  node scripts/extract-word-editor.mjs
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../vendor/word-editor.single.html', import.meta.url), 'utf8');
const line = html.split('\n').find((l) => l.includes('window.__WD='));
if (!line) throw new Error('bundle not found');
const start = line.indexOf('window.__WD=') + 'window.__WD='.length;
const bundle = JSON.parse(line.slice(start, line.lastIndexOf('}') + 1));
fs.mkdirSync(new URL('../public/vendor/', import.meta.url), { recursive: true });
fs.writeFileSync(new URL('../public/vendor/wd.js', import.meta.url), bundle.js);
fs.writeFileSync(new URL('../public/vendor/wd.css', import.meta.url), bundle.css);
// Plugins (data analyst, formula library, ...) ship as JSON in <script id="wd-plugins">.
const pm = html.match(/<script id="wd-plugins" type="application\/json">([\s\S]*?)<\/script>/);
const plugins = pm ? JSON.parse(pm[1]) : [];
fs.writeFileSync(new URL('../public/vendor/plugins.json', import.meta.url), JSON.stringify(plugins));
console.log('plugins:', plugins.map((p) => p.id).join(', ') || '(none)');
console.log('wrote public/vendor/wd.js', bundle.js.length, 'bytes; wd.css', bundle.css.length, 'bytes');
