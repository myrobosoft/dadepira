// Shared pieces of the browser tests: a tiny static server for dist/, and a headless Chromium.
//   E2E_URL      test an already running copy instead of serving dist/ (e.g. http://localhost:4173/)
//   CHROME_PATH  use this Chromium/Chrome binary (handy on a Raspberry Pi: /usr/bin/chromium)
//   E2E_SQL=0    skip the tests that need the real SQL engine
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const fixture = (name) => path.join(root, 'e2e', 'fixtures', name);
export const SQL = process.env.E2E_SQL !== '0';

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };

/** Returns { url, close } for the app: E2E_URL if given, else a static server for dist/. Returns null when there is nothing to test. */
export async function startApp() {
  if (process.env.E2E_URL) return { url: process.env.E2E_URL, close: async () => {} };
  const dist = path.join(root, 'dist');
  if (!fs.existsSync(path.join(dist, 'index.html'))) return null;
  const server = http.createServer((req, res) => {
    const p = decodeURIComponent((req.url ?? '/').split('?')[0]);
    const f = path.join(dist, p.endsWith('/') ? p + 'index.html' : p);
    if (!f.startsWith(dist) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(f)] ?? 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return { url: `http://127.0.0.1:${server.address().port}/index.html`, close: () => new Promise((ok) => server.close(ok)) };
}

/** Loads Playwright; returns null (with a hint) when it is not installed. */
export async function loadBrowser() {
  let pw;
  try { pw = await import('playwright'); } catch { return null; }
  return pw.chromium.launch(launchOptions());
}

// E2E_CHANNEL=chromium: the full browser instead of the lighter "headless shell" that Playwright starts by default
const launchOptions = () => (process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : process.env.E2E_CHANNEL ? { channel: process.env.E2E_CHANNEL } : {});

/** A page in a browser of its own with a real profile folder. Newer Chromium crashes when a temporary profile keeps a private-folder handle (the sharing test). */
export async function newProfilePage() {
  const { chromium } = await import('playwright');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dadepira-e2e-'));
  const ctx = await chromium.launchPersistentContext(dir, { ...launchOptions(), viewport: { width: 1300, height: 800 }, acceptDownloads: true });
  // the browser may still be writing for a moment after it closes; a leftover temp folder must not fail a test
  ctx.on('close', () => { try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* left for the system to clean */ } });
  return watchErrors(ctx.pages()[0] ?? (await ctx.newPage()));
}

function watchErrors(page) {
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(String(e).slice(0, 300)));
  return page;
}

/** A fresh page (own context) that collects JavaScript errors in page.errors. */
export async function newPage(browser, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1300, height: 800 }, acceptDownloads: true, ...opts });
  return watchErrors(await ctx.newPage());
}

export async function openApp(page, url) {
  await page.goto(url);
  await page.waitForSelector('.sidebar nav button');
}

/** Opens a project file through the header's file input. */
export async function openProject(page, file) {
  await page.setInputFiles('header input[type=file]', file);
  await page.waitForTimeout(800);
}

/** Opens a sidebar view by its name (English or Persian), e.g. goView(page, /dashboard|داشبورد/i). Looking by name keeps the tests working when views are added or reordered. */
export async function goView(page, name) {
  for (const b of await page.$$('.sidebar nav button')) {
    if (name.test(await b.innerText())) { await b.click(); await page.waitForTimeout(800); return; }
  }
  throw new Error(`no sidebar view matches ${name}`);
}
