// Run after `tauri android init` (src-tauri/gen/android is generated, not kept in git).
// Tauri's MainActivity draws edge to edge, so the status bar, the navigation bar and the keyboard cover the app.
// This replaces it with one that pads the content by those insets.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

export function mainActivity(original) {
  const pkg = /^package\s+(\S+)/m.exec(original)?.[1]
  if (!pkg || !/class\s+MainActivity\s*:\s*TauriActivity/.test(original))
    throw new Error('MainActivity.kt is not the Tauri template this script knows')
  return `package ${pkg}

import android.os.Bundle
import android.view.View
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    val content = findViewById<View>(android.R.id.content)
    ViewCompat.setOnApplyWindowInsetsListener(content) { view, insets ->
      val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
      val keyboard = insets.getInsets(WindowInsetsCompat.Type.ime())
      view.setPadding(bars.left, bars.top, bars.right, maxOf(bars.bottom, keyboard.bottom))
      WindowInsetsCompat.CONSUMED
    }
  }
}
`
}

export function prepare(root = 'src-tauri/gen/android') {
  const files = readdirSync(root, { recursive: true }).filter(f => String(f).endsWith('MainActivity.kt'))
  if (files.length !== 1) throw new Error(`expected one MainActivity.kt under ${root}, found ${files.length}`)
  const path = join(root, String(files[0]))
  writeFileSync(path, mainActivity(readFileSync(path, 'utf8')))
  return path
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) console.log('patched', prepare())
