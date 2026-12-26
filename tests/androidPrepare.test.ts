import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
// @ts-ignore plain script, no types
import { mainActivity, prepare } from '../scripts/android-prepare.mjs'

const template = `package app.dadepira.desktop

import android.os.Bundle
import androidx.activity.enableEdgeToEdge

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
  }
}
`

test('android: the generated activity is padded by the system bars and keyboard', () => {
  const root = mkdtempSync(join(tmpdir(), 'droid-'))
  const dir = join(root, 'app/src/main/java/app/dadepira/desktop')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'MainActivity.kt'), template)
  writeFileSync(join(root, 'app/build.gradle.kts'), 'plugins {}\n')
  prepare(root)
  const out = readFileSync(join(dir, 'MainActivity.kt'), 'utf8')
  assert.match(out, /^package app\.dadepira\.desktop\n/)
  assert.match(out, /Type\.systemBars\(\)/)
  assert.match(out, /Type\.ime\(\)/)
  assert.match(out, /startUpdateFlowForResult/)
  assert.match(readFileSync(join(root, 'app/build.gradle.kts'), 'utf8'), /app-update:2\.1\.0/)
})

test('android: an unknown activity template stops the build', () => {
  assert.throws(() => mainActivity('package a.b\n\nclass Other'))
})
