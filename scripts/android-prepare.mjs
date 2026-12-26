// Run after `tauri android init` (src-tauri/gen/android is generated, not kept in git).
// Tauri's MainActivity draws edge to edge, so the status bar, the navigation bar and the keyboard cover the app.
// This replaces it with one that pads the content by those insets, and that asks Google Play for a newer version
// (Play's own in-app update; in an APK installed from elsewhere the request just fails and nothing is shown).
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

export function mainActivity(original) {
  const pkg = /^package\s+(\S+)/m.exec(original)?.[1]
  if (!pkg || !/class\s+MainActivity\s*:\s*TauriActivity/.test(original))
    throw new Error('MainActivity.kt is not the Tauri template this script knows')
  return `package ${pkg}

import android.app.AlertDialog
import android.content.Context
import android.os.Bundle
import android.view.View
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import com.google.android.play.core.appupdate.AppUpdateManagerFactory
import com.google.android.play.core.appupdate.AppUpdateOptions
import com.google.android.play.core.install.InstallStateUpdatedListener
import com.google.android.play.core.install.model.AppUpdateType
import com.google.android.play.core.install.model.InstallStatus
import com.google.android.play.core.install.model.UpdateAvailability
import java.util.Locale

class MainActivity : TauriActivity() {
  private val updates by lazy { AppUpdateManagerFactory.create(this) }
  private val updateFlow = registerForActivityResult(ActivityResultContracts.StartIntentSenderForResult()) { }
  private val onInstall = InstallStateUpdatedListener { if (it.installStatus() == InstallStatus.DOWNLOADED) askRestart() }
  private var restartDialog: AlertDialog? = null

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
    updates.registerListener(onInstall)
  }

  override fun onResume() {
    super.onResume()
    offerUpdate()
  }

  override fun onDestroy() {
    updates.unregisterListener(onInstall)
    super.onDestroy()
  }

  // Offers a newer Play version at most once a day; a downloaded one is offered until it is installed.
  private fun offerUpdate() {
    updates.appUpdateInfo.addOnSuccessListener { info ->
      val prefs = getSharedPreferences("updates", Context.MODE_PRIVATE)
      val now = System.currentTimeMillis()
      if (info.installStatus() == InstallStatus.DOWNLOADED) {
        askRestart()
      } else if (info.updateAvailability() == UpdateAvailability.UPDATE_AVAILABLE &&
        info.isUpdateTypeAllowed(AppUpdateType.FLEXIBLE) && now - prefs.getLong("asked", 0L) > 86_400_000L) {
        prefs.edit().putLong("asked", now).apply()
        updates.startUpdateFlowForResult(info, updateFlow, AppUpdateOptions.newBuilder(AppUpdateType.FLEXIBLE).build())
      }
    }
  }

  private fun askRestart() {
    if (isFinishing || restartDialog?.isShowing == true) return
    val fa = Locale.getDefault().language == "fa"
    restartDialog = AlertDialog.Builder(this)
      .setMessage(if (fa) "نسخهٔ تازه دانلود شد. برای نصب، برنامه دوباره باز می‌شود." else "The new version has been downloaded. The app restarts to install it.")
      .setPositiveButton(if (fa) "نصب" else "Install") { _, _ -> updates.completeUpdate() }
      .setNegativeButton(if (fa) "بعداً" else "Later", null)
      .show()
  }
}
`
}

export const PLAY_UPDATE = 'implementation("com.google.android.play:app-update:2.1.0")'

export function appGradle(original) {
  if (original.includes(PLAY_UPDATE)) return original
  return `${original.trimEnd()}\n\ndependencies {\n    ${PLAY_UPDATE}\n}\n`
}

export function prepare(root = 'src-tauri/gen/android') {
  const files = readdirSync(root, { recursive: true }).filter(f => String(f).endsWith('MainActivity.kt'))
  if (files.length !== 1) throw new Error(`expected one MainActivity.kt under ${root}, found ${files.length}`)
  const path = join(root, String(files[0]))
  const gradle = join(root, 'app/build.gradle.kts')
  const patched = [mainActivity(readFileSync(path, 'utf8')), appGradle(readFileSync(gradle, 'utf8'))]
  writeFileSync(path, patched[0])
  writeFileSync(gradle, patched[1])
  return path
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) console.log('patched', prepare())
