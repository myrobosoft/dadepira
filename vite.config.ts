import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { normalizeRepo } from './src/core/version';
import { thirdPartyNotices } from './scripts/third-party-notices.mjs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string; repository?: string | { url?: string } };
// GitHub repository used by the (opt-in) update check: package.json "repository" or, at build time, DADEPIRA_REPO=owner/repo
const repo = normalizeRepo(process.env.DADEPIRA_REPO || (typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url));

export default defineConfig({
  plugins: [react()],
  base: './',
  define: { __APP_VERSION__: JSON.stringify(pkg.version), __APP_REPO__: JSON.stringify(repo), __THIRD_PARTY__: JSON.stringify(thirdPartyNotices(fileURLToPath(new URL('.', import.meta.url)))) },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
});
