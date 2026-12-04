# Releasing / انتشار

## One-time setup on GitHub
1. Create the repository and set it in `package.json`:
   `"repository": "github:OWNER/REPO"` (or build with `DADEPIRA_REPO=OWNER/REPO`). This is where the in-app update check looks; without it the “Check for updates” box is hidden.
2. Run `npm install` once and **commit `package-lock.json`** (CI uses `npm ci`).
3. Settings → Pages → Source: *GitHub Actions* (the PWA is deployed by `.github/workflows/pages.yml` on every push to `main`).

## Each release
```
npm run version:bump -- patch      # or minor / major / 1.4.0  — updates package.json, tauri.conf.json, Cargo.toml, CHANGELOG.md
# write the CHANGELOG entry, commit
git tag vX.Y.Z && git push && git push --tags
```
The tag must equal the version (the workflow stops otherwise). `release.yml` then builds the single HTML page and the Windows/macOS/Linux installers and attaches them to the GitHub Release. Publish the release (not a draft) — the update check only sees published, non-draft releases.

## How users get updates
| Version | How it updates |
|---|---|
| Web / PWA | The service worker replaces its cache on the next visit; an open page shows “DadePira was updated — reload”. |
| Single HTML / desktop installer | **About → Check for updates** (or tick “Check automatically once a day”) compares with the latest GitHub release and links to its page. Off by default; one request to `api.github.com`, nothing from the project is sent. |
| Silent auto-install on desktop | Not included. It needs the Tauri updater plugin and a signing key (`tauri signer generate`); add it when you are ready to host signed update files. |

## Before tagging
`npm run typecheck && npm test && npm run build:all` (the same as `.github/workflows/ci.yml`).

## Android APK

`.github/workflows/android.yml` builds an installable APK (Tauri 2 mobile, arm64 + armv7). Run it from Actions ▸ *Android APK* ▸ *Run workflow*, or push a `v*` tag (the APK is attached to the draft release).

- Without secrets the APK is signed with a throw-away debug key: it installs, but a later build signed by another key cannot update it.
- For updates, create a key once (`keytool -genkeypair -keystore release.jks -alias dadepira -keyalg RSA -keysize 2048 -validity 10000`), then add the repository secrets `ANDROID_KEYSTORE_BASE64` (`base64 -w0 release.jks`), `ANDROID_KEYSTORE_PASSWORD` (the store and key password must be the same) and `ANDROID_KEY_ALIAS`. Keep the .jks safe: losing it means users must uninstall to update.
- Not tested yet; the first run may need a small fix, send the log. Installing the PWA from the web page remains the simplest route on a phone.
