// node scripts/bump-version.mjs <x.y.z | patch | minor | major>
// Sets the version in package.json, src-tauri/tauri.conf.json and src-tauri/Cargo.toml and adds a heading to CHANGELOG.md.
import fs from 'node:fs';
import { execSync } from 'node:child_process';

const arg = process.argv[2];
if (!arg) { console.error('usage: node scripts/bump-version.mjs <x.y.z|patch|minor|major>'); process.exit(1); }
const pkgPath = 'package.json';
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
const cur = pkg.version.split('.').map(Number);
let next;
if (/^\d+\.\d+\.\d+(-[0-9A-Za-z.]+)?$/.test(arg)) next = arg;
else if (arg === 'patch') next = `${cur[0]}.${cur[1]}.${cur[2] + 1}`;
else if (arg === 'minor') next = `${cur[0]}.${cur[1] + 1}.0`;
else if (arg === 'major') next = `${cur[0] + 1}.0.0`;
else { console.error('not a version:', arg); process.exit(1); }

// Never go backwards or reuse a released version: compare with the git tags (local and, if known, remote).
const cmp = (a, b) => { for (let i = 0; i < 3; i++) { if (a[i] !== b[i]) return a[i] - b[i]; } return 0; };
let tags = [];
try { tags = execSync('git tag --list "v*"', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n').map((t) => t.trim()).filter(Boolean); } catch { /* not a git checkout */ }
const nums = (v) => v.replace(/^v/, '').split('-')[0].split('.').map(Number);
const newest = tags.map(nums).filter((n) => n.length === 3 && n.every(Number.isFinite)).sort(cmp).pop();
if (newest && cmp(nums(next), newest) <= 0) {
  const top = newest.join('.');
  console.error(`Refusing: version ${next} is not newer than the latest tag v${top}.\nIf package.json is behind the tags, pass the version explicitly, e.g.  npm run version:bump -- ${newest[0]}.${newest[1]}.${newest[2] + 1}`);
  process.exit(1);
}

const edit = (file, fn) => { if (!fs.existsSync(file)) return; const a = fs.readFileSync(file, 'utf8'); const b = fn(a); if (a === b) console.warn('unchanged:', file); fs.writeFileSync(file, b); };
edit(pkgPath, (s) => s.replace(/("version":\s*")[^"]+(")/, `$1${next}$2`));
edit('src-tauri/tauri.conf.json', (s) => s.replace(/("version":\s*")[^"]+(")/, `$1${next}$2`));
edit('src-tauri/Cargo.toml', (s) => s.replace(/^version = "[^"]+"/m, `version = "${next}"`));
edit('CHANGELOG.md', (s) => (s.includes(`## ${next}`) ? s : s.replace(/^# Changelog\n/, `# Changelog\n\n## ${next}\n- \n`)));
console.log(`version ${pkg.version} → ${next}\nNext: edit CHANGELOG.md, commit, then  git tag v${next} && git push --tags`);
