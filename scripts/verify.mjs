// One command that runs every check that can only be run on a real machine and writes verify-report.txt (send me that file).
//   node scripts/verify.mjs            -> typecheck, unit tests, web build, PWA, single-file page
//   node scripts/verify.mjs --desktop  -> also compile the Tauri desktop app (needs Rust; takes a few minutes)
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';

const desktop = process.argv.includes('--desktop');
const steps = [
  ['typecheck (tsc)', 'npx tsc --noEmit -p .'],
  ['unit tests', 'npm test'],
  ['web build + PWA (dist/)', 'npm run build:pwa'],
  ['single-file page', 'node scripts/make-standalone.mjs dist dist-standalone/dadepira.html'],
  ...(desktop ? [['desktop app (Tauri)', 'npm run build:desktop']] : []),
];
const lines = [`DadePira verify  ${new Date().toISOString()}  node ${process.version}  ${process.platform}`, ''];
let bad = 0;
for (const [name, cmd] of steps) {
  process.stdout.write(`… ${name}\n`);
  const r = spawnSync(cmd, { shell: true, encoding: 'utf8', maxBuffer: 1 << 28 });
  const ok = r.status === 0;
  if (!ok) bad++;
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`.trim().split('\n');
  lines.push(`${ok ? 'OK  ' : 'FAIL'} ${name}`);
  if (!ok) lines.push(...out.slice(-60).map((l) => '     ' + l));
  console.log(ok ? '   OK' : '   FAIL');
}
if (fs.existsSync('dist-standalone/dadepira.html')) lines.push('', `dadepira.html: ${(fs.statSync('dist-standalone/dadepira.html').size / 1048576).toFixed(1)} MB`);
lines.push('', bad ? `${bad} step(s) failed` : 'ALL OK');
fs.writeFileSync('verify-report.txt', lines.join('\n') + '\n');
console.log(`\n${bad ? bad + ' step(s) failed' : 'ALL OK'} -> verify-report.txt`);
process.exit(bad ? 1 : 0);
