import { startAutoUpdateCheck, watchServiceWorkerUpdates } from './store/updates';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import '@fontsource-variable/vazirmatn';
import './styles/themes.css';
import './styles/app.css';
import { App } from './App';
import { loadPreferences, startPersistence, startUdfSync } from './store/persistence';
import { migrateLegacyKeys } from './core/migrateBrand';

// the app used to be called DataDeck: keep the settings of an existing browser profile
try { migrateLegacyKeys(localStorage); } catch { /* storage blocked */ }

/** PWA: only on the real web build (http/https); never in the single-file page, the desktop app or the dev server. */
function registerServiceWorker(): void {
  const w = window as unknown as { __DD_STANDALONE?: boolean; __TAURI__?: unknown };
  if (import.meta.env?.DEV || w.__DD_STANDALONE || w.__TAURI__) return;
  if (!('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return;
  watchServiceWorkerUpdates();
  window.addEventListener('load', () => {
    navigator.serviceWorker?.register('./sw.js')?.catch(() => undefined);
  });
}

loadPreferences();
startUdfSync();
void startPersistence();

registerServiceWorker();
startAutoUpdateCheck();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
