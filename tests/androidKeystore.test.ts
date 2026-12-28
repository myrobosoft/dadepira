import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('../scripts/android-keystore-check.sh', import.meta.url));
const skip = process.platform === 'win32' || spawnSync('keytool', ['-help']).error ? 'needs bash and keytool' : false;

/** A throw-away keystore made for this test only. */
function makeKey(): string {
  const dir = mkdtempSync(join(tmpdir(), 'ks-'));
  try {
    const file = join(dir, 't.jks');
    execFileSync('keytool', ['-genkeypair', '-keystore', file, '-storetype', 'PKCS12', '-storepass', 'test-pass', '-keypass', 'test-pass', '-alias', 'dadepira', '-keyalg', 'RSA', '-keysize', '2048', '-validity', '1', '-dname', 'CN=test'], { stdio: 'ignore' });
    return readFileSync(file).toString('base64');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const check = (b64: string, pass: string, alias: string) => {
  const r = spawnSync('bash', [SCRIPT], { env: { PATH: process.env.PATH, KS_B64: b64, KS_PASS: pass, KS_ALIAS: alias }, encoding: 'utf8' });
  return { code: r.status, out: r.stdout + r.stderr };
};

test('android signing secrets are checked before the build', { skip }, () => {
  const b64 = makeKey();
  const good = check(b64, 'test-pass', 'dadepira');
  assert.equal(good.code, 0, good.out);
  assert.equal(check(b64.replace(/(.{76})/g, '$1\r\n'), 'test-pass', 'dadepira').code, 0, 'line breaks from pasting are fine');

  const none = check('', '', '');
  assert.equal(none.code, 0);
  assert.match(none.out, /throw-away/);

  for (const [args, why] of [
    [['', 'test-pass', 'dadepira'], /BASE64 is empty/],
    [[b64, '', 'dadepira'], /PASSWORD is empty/],
    [[b64, 'test-pass', ''], /ALIAS is empty/],
    [['not base64 !!', 'test-pass', 'dadepira'], /not valid base64/],
    [[b64.slice(0, 400), 'test-pass', 'dadepira'], /not a complete keystore/],
    [[b64, 'wrong-pass', 'dadepira'], /PASSWORD does not open/],
    [[b64, 'test-pass', 'other'], /ALIAS is not a key/],
  ] as const) {
    const r = check(args[0], args[1], args[2]);
    assert.equal(r.code, 1, `${why}: ${r.out}`);
    assert.match(r.out, why);
    assert.ok(!r.out.includes(b64.slice(0, 40)) && !r.out.includes('test-pass') && !r.out.includes('wrong-pass'), 'secrets are never printed');
  }
});
