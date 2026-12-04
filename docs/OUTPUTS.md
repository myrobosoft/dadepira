# Outputs and prerequisites / خروجی‌ها و پیش‌نیازها

Run `npm run doctor` to see which outputs you can build now and what is missing. It only reports; it installs nothing
(`npm run doctor -- --fix` only runs `npm install`). Every install below is optional — install only what you need.
با `npm run doctor` ببینید کدام خروجی‌ها را می‌توانید همین حالا بسازید و چه چیزی کم است. فقط گزارش می‌دهد و چیزی نصب نمی‌کند؛ نصب‌ها همه اختیاری‌اند.

## A. Outputs from inside the app (nothing to install) / خروجی از داخل برنامه (بدون نصب)

| Output / خروجی | Where / کجا | Needs / پیش‌نیاز |
|---|---|---|
| Project file `.dadepira.json` (optional password) | Save | a browser |
| Standalone HTML with your data | Save ▾ → Save as standalone HTML | the app itself must be the single-file build (B1) |
| One dashboard / presentation / app as offline HTML | toolbar "Offline HTML" / "Download HTML" | apps: nothing; dashboards & presentations: single-file build |
| SQL (`CREATE TABLE`/`INSERT`/`CREATE VIEW`) | Save ▾ → Export SQL | nothing |
| CSV / Excel for tables and sheets | Data / Sheets | nothing |
| PDF of reports, print views, forms | Print → "Save as PDF" in the browser dialog | a browser (Chrome/Edge/Firefox) |
| PowerPoint `.pptx` of a presentation | Presentations → "PowerPoint" | nothing (opens in PowerPoint / LibreOffice; charts and app views become marked boxes, animations are not exported) |
| Flowchart as SVG / PNG / PDF (one file per page) | flowchart panel or visual designer → SVG / PNG / PDF | a browser (PDF uses the print dialog) |
| Macro bundle `.json` | ▶ Macros → Export | nothing |

## B. Building the app versions yourself / ساخت نسخه‌های برنامه

Common to B1–B3: **Node.js 22+** (https://nodejs.org) and, once, `npm install` in the project folder.
مشترک: Node.js نسخهٔ ۲۲ به بالا و یک‌بار `npm install`.

| # | Version / نسخه | Command | Output | Extra needs |
|---|---|---|---|---|
| B1 | Single HTML (no server) | `npm run build:standalone` | `dist-standalone/dadepira.html` | — |
| B2 | Web + PWA (installable, offline) | `npm run build:pwa` | `dist/` | host over HTTPS (e.g. GitHub Pages) to install it |
| B3 | Both web versions | `npm run build:all` | `dist/` + single HTML | — |
| B4 | Desktop app (Tauri v2) | `npm run build:desktop` | `src-tauri/target/release/bundle/` | Rust + system libraries (below) |

### Desktop (B4) prerequisites
- **Rust** — https://rustup.rs (reopen the terminal afterwards).
- **Windows:** Microsoft C++ Build Tools ("Desktop development with C++") and WebView2 (already on Windows 11).
- **macOS:** `xcode-select --install`.
- **Linux (Debian/Ubuntu):** `sudo apt install libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev libssl-dev build-essential pkg-config`; Fedora: `sudo dnf install webkit2gtk4.1-devel gtk3-devel librsvg2-devel openssl-devel`.
- Installers are built for the system you build on (a `.msi/.exe` needs Windows, `.dmg` needs macOS, `.AppImage/.deb` needs Linux). To get all three without owning all three machines, tag a release (`v*`): `.github/workflows/release.yml` builds them on GitHub.
- Mac icon: `npx tauri icon src-tauri/icons/icon.png` regenerates `icon.icns`.

### Checks / بررسی
- `npm test` — unit tests. `npm run verify` / `npm run verify:desktop` — build verification (see `scripts/verify.mjs`).
