// npm run doctor — checks what is needed to build each DadePira output and tells you how to install what is missing.
// Nothing is installed unless you pass --fix (which only runs `npm install`). / چیزی نصب نمی‌شود مگر با --fix (فقط npm install).
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { platform } from 'node:os';

const OS = platform(); // linux | darwin | win32
const run = (cmd, args = []) => { try { const r = spawnSync(cmd, args, { encoding: 'utf8', shell: OS === 'win32' }); return r.status === 0 ? (r.stdout || '').trim() : null; } catch { return null; } };
const bin = (n) => existsSync(`node_modules/.bin/${n}`) || existsSync(`node_modules/.bin/${n}.cmd`);
const major = (v) => parseInt(String(v).replace(/^v/, ''), 10);

const checks = {
  node: () => { const v = process.version; return major(v) >= 22 ? { ok: true, note: v } : { ok: false, note: v }; },
  npm: () => { const v = run('npm', ['-v']); return { ok: !!v, note: v ?? '' }; },
  deps: () => { const miss = ['vite', 'tsc', 'tsx'].filter((b) => !bin(b)); return { ok: miss.length === 0, note: miss.join(', ') }; },
  rust: () => { const v = run('rustc', ['--version']), c = run('cargo', ['--version']); return { ok: !!v && !!c, note: v ?? '' }; },
  tauriCli: () => ({ ok: bin('tauri'), note: '' }),
  sys: () => {
    if (OS === 'linux') {
      if (!run('pkg-config', ['--version'])) return { ok: false, note: 'pkg-config' };
      const miss = ['webkit2gtk-4.1', 'gtk+-3.0', 'librsvg-2.0'].filter((l) => run('pkg-config', ['--exists', l]) === null && spawnSync('pkg-config', ['--exists', l]).status !== 0);
      return { ok: miss.length === 0, note: miss.join(', ') };
    }
    if (OS === 'darwin') return { ok: !!run('xcode-select', ['-p']), note: 'Xcode Command Line Tools' };
    return { ok: null, note: 'MSVC Build Tools + WebView2' }; // Windows: cannot be detected reliably
  },
};

const HOW = {
  node: ['Install Node.js 22 or newer: https://nodejs.org (or `nvm install 22`).', 'Node.js نسخهٔ ۲۲ یا بالاتر را از https://nodejs.org نصب کنید (یا `nvm install 22`).'],
  npm: ['npm comes with Node.js — reinstall Node.js.', 'npm همراه Node.js می‌آید؛ Node.js را دوباره نصب کنید.'],
  deps: ['Run `npm install` in the project folder (or `npm run doctor -- --fix`).', 'در پوشهٔ پروژه `npm install` را اجرا کنید (یا `npm run doctor -- --fix`).'],
  rust: ['Install Rust: https://rustup.rs  (then reopen the terminal).', 'Rust را از https://rustup.rs نصب کنید (و ترمینال را دوباره باز کنید).'],
  tauriCli: ['Run `npm install` (the Tauri CLI is a dev dependency).', '`npm install` را اجرا کنید (Tauri CLI جزو وابستگی‌های توسعه است).'],
  sys: {
    linux: ['Debian/Ubuntu: sudo apt install libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev libssl-dev build-essential pkg-config', 'روی دبیان/اوبونتو: همان دستور apt بالا؛ روی فدورا: sudo dnf install webkit2gtk4.1-devel gtk3-devel librsvg2-devel openssl-devel'],
    darwin: ['Run `xcode-select --install`.', 'دستور `xcode-select --install` را اجرا کنید.'],
    win32: ['Install “Microsoft C++ Build Tools” (Desktop development with C++) and WebView2 (preinstalled on Windows 11). https://tauri.app/start/prerequisites/', 'نصب «Microsoft C++ Build Tools» (گزینهٔ Desktop development with C++) و WebView2 (در ویندوز ۱۱ از قبل هست). https://tauri.app/start/prerequisites/'],
  },
};

const OUTPUTS = [
  { id: 'dev', cmd: 'npm run dev / npm test', fa: 'اجرای توسعه و تست', needs: ['node', 'npm', 'deps'] },
  { id: 'standalone', cmd: 'npm run build:standalone', fa: 'تک‌فایل HTML (dist-standalone/dadepira.html)', needs: ['node', 'npm', 'deps'] },
  { id: 'pwa', cmd: 'npm run build:pwa', fa: 'وب نصب‌پذیر PWA (پوشهٔ dist/)', needs: ['node', 'npm', 'deps'] },
  { id: 'desktop', cmd: 'npm run build:desktop', fa: 'برنامهٔ دسکتاپ (exe/msi، dmg، AppImage/deb)', needs: ['node', 'npm', 'deps', 'rust', 'tauriCli', 'sys'] },
];

const args = process.argv.slice(2);
if (args.includes('--fix')) {
  console.log('→ npm install …');
  spawnSync('npm', ['install'], { stdio: 'inherit', shell: OS === 'win32' });
}

const res = {};
for (const k of Object.keys(checks)) res[k] = checks[k]();
const sym = (r) => (r.ok === true ? '✓' : r.ok === false ? '✗' : '?');
const label = { node: 'Node.js ≥ 22', npm: 'npm', deps: 'project packages (node_modules)', rust: 'Rust (rustc + cargo)', tauriCli: 'Tauri CLI', sys: OS === 'linux' ? 'system libraries (WebKitGTK, GTK, librsvg)' : OS === 'darwin' ? 'Xcode Command Line Tools' : 'Windows build tools (C++ Build Tools, WebView2)' };

console.log('\nDadePira — build prerequisites / پیش‌نیازهای ساخت\n');
const missing = new Set();
for (const o of OUTPUTS) {
  const st = o.needs.map((n) => res[n].ok);
  const status = st.every((x) => x === true) ? 'READY / آماده' : st.some((x) => x === false) ? 'MISSING / ناقص' : 'CHECK MANUALLY / دستی بررسی شود';
  console.log(`● ${o.cmd}\n  ${o.fa}\n  ${status}`);
  for (const n of o.needs) { const r = res[n]; console.log(`    ${sym(r)} ${label[n]}${r.note ? '  (' + r.note + ')' : ''}`); if (r.ok !== true) missing.add(n); }
  console.log('');
}
if (missing.size) {
  console.log('How to install what is missing (optional) / روش نصب موارد ناقص (اختیاری):\n');
  for (const n of missing) { const h = n === 'sys' ? HOW.sys[OS] ?? HOW.sys.linux : HOW[n]; console.log(`  - ${label[n]}\n      ${h[0]}\n      ${h[1]}`); }
  console.log('\nThe browser-only outputs (single HTML, PWA) need only Node + packages; the desktop app also needs Rust and the system libraries.\nخروجی‌های وب (HTML تک‌فایل، PWA) فقط Node و بسته‌ها می‌خواهند؛ برنامهٔ دسکتاپ Rust و کتابخانه‌های سیستمی هم لازم دارد.');
} else console.log('Everything needed is installed. / همه‌چیز آماده است.');
