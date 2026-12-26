// The licence texts of everything built into the app, read from node_modules at build time so they match what ships.
// Used by vite.config.ts; the result is shown under About.
import fs from 'node:fs';
import path from 'node:path';

const LICENSE_FILE = /^(licen[cs]e|copying|notice|ofl)([.\-].*)?$/i;

/** Packages that end up in the built app: everything in the lock file that is not only for development. */
export function runtimePackages(lock) {
  return Object.entries(lock.packages ?? {})
    .filter(([key, p]) => key.startsWith('node_modules/') && !p.dev && !p.optional && !p.devOptional)
    .map(([key, p]) => ({ name: key.slice(key.lastIndexOf('node_modules/') + 'node_modules/'.length), dir: key, version: p.version, license: p.license ?? '' }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

const EXTRA = [
  'SQLite (inside sql.js) is in the public domain: https://sqlite.org/copyright.html',
  'The desktop and Android apps are also built with Tauri (MIT or Apache-2.0, https://tauri.app) and Rust libraries under their own licences.',
  'The Android app from Google Play also includes the Google Play in-app update library, under the Play Core Software Development Kit Terms of Service.',
].join('\n');

/** One plain text with every package and its licence files. Stops the build when a text is missing. */
export function thirdPartyNotices(root) {
  const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
  const parts = runtimePackages(lock).map((p) => {
    const dir = path.join(root, p.dir);
    const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => LICENSE_FILE.test(f)).sort() : [];
    if (!files.length) throw new Error(`third-party notices: no licence file for ${p.name} (run npm install)`);
    const text = files.map((f) => fs.readFileSync(path.join(dir, f), 'utf8').trim()).join('\n\n');
    return `== ${p.name} ${p.version}${p.license ? ` (${p.license})` : ''} ==\n\n${text}`;
  });
  return [...parts, EXTRA].join('\n\n\n').replace(/\r\n/g, '\n') + '\n';
}
