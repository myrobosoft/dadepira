// node scripts/bump-version.mjs <x.y.z | patch | minor | major>
// Sets the version in package.json, src-tauri/tauri.conf.json and src-tauri/Cargo.toml and adds a heading to CHANGELOG.md.
import fs from 'node:fs';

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

const edit = (file, fn) => { if (!fs.existsSync(file)) return; const a = fs.readFileSync(file, 'utf8'); const b = fn(a); if (a === b) console.warn('unchanged:', file); fs.writeFileSync(file, b); };
edit(pkgPath, (s) => s.replace(/("version":\s*")[^"]+(")/, `$1${next}$2`));
edit('src-tauri/tauri.conf.json', (s) => s.replace(/("version":\s*")[^"]+(")/, `$1${next}$2`));
edit('src-tauri/Cargo.toml', (s) => s.replace(/^version = "[^"]+"/m, `version = "${next}"`));
edit('CHANGELOG.md', (s) => (s.includes(`## ${next}`) ? s : s.replace(/^# Changelog\n/, `# Changelog\n\n## ${next}\n- \n`)));
console.log(`version ${pkg.version} → ${next}\nNext: edit CHANGELOG.md, commit, then  git tag v${next} && git push --tags`);
