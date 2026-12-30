import { readLight } from './lightCopy';
// Lazy loader for the supplied rich-text editor (vendor/word-editor.single.html, split by scripts/extract-word-editor.mjs).
// It is loaded from public/vendor/ only when the Reports page is opened, so it costs nothing elsewhere.

export interface WdChartSpec {
  type: string;
  title: string;
  cats: string[];
  series: { name: string; vals: number[] }[];
  w: number;
  h: number;
  legend: boolean;
}

/** The editor's history API (undo/redo, depth, events); see the editor's config guide. */
export interface WdHistory {
  undo(): boolean;
  redo(): boolean;
  canUndo(): boolean;
  canRedo(): boolean;
  depth(): { undo: number; redo: number };
  clear(): void;
  on(event: 'history', fn: (e: { canUndo: boolean; canRedo: boolean; undoDepth: number; redoDepth: number }) => void): () => void;
}

export interface WdEditor {
  history: WdHistory;
  getHtml(): string;
  getPage(): unknown;
  setHtml(html: string): void;
  setChart(img: HTMLImageElement, spec: WdChartSpec): void;
}

export interface WdMountOptions {
  html: string;
  page?: unknown;
  lang: 'fa' | 'en';
  onLang?: (lang: string) => void;
  onChange?: (ed: WdEditor) => void;
  /** Plugin definitions ({id,name,version,description,markers,code}); see public/vendor/plugins.json. */
  plugins?: unknown[];
  /** Editor configuration (theme, ui, features, hooks…); see the editor's config guide. */
  config?: Record<string, unknown>;
}

/** What mountWordApp returns: the whole app shell, with the text editor inside as `editor`. */
export interface WdApp {
  editor: WdEditor;
  destroy(): void;
  /** Present when the editor was mounted with `config.ui.hostRibbon`: its tab strip and panel, to be placed in the host's own ribbon. */
  ribbon?: { tabs: HTMLElement; panel: HTMLElement; root: HTMLElement; setTab(id: string): void; getTab(): string; onTab(cb: (id: string) => void): () => void; onCollapse(cb: (collapsed: boolean) => void): () => void; sync(): void };
}

interface WdApi {
  mountWordApp(el: HTMLElement, opts: WdMountOptions): WdApp;
}

let loading: Promise<WdApi> | null = null;
let pluginsLoading: Promise<unknown[]> | null = null;

/** The editor plugins: embedded in the standalone build, otherwise fetched from vendor/plugins.json. */
export function loadEditorPlugins(): Promise<unknown[]> {
  if (pluginsLoading) return pluginsLoading;
  pluginsLoading = (async () => {
    try {
      const emb = document.getElementById('dd-wd-plugins');
      if (readLight()?.editor === false) return [];
      if (emb?.textContent) return JSON.parse(emb.textContent) as unknown[];
      const r = await fetch(url('plugins.json'));
      return r.ok ? ((await r.json()) as unknown[]) : [];
    } catch {
      return [];
    }
  })();
  return pluginsLoading;
}

function url(name: string): string {
  return new URL(`vendor/${name}`, document.baseURI).href;
}

export function loadWordEditor(): Promise<WdApi> {
  const w = window as unknown as { Wd?: WdApi };
  if (w.Wd) return Promise.resolve(w.Wd);
  if (loading) return loading;
  loading = new Promise<WdApi>((resolve, reject) => {
    if (readLight()?.editor === false) {
      const css = document.getElementById('dd-wd-css');
      if (css && !document.getElementById('wd-css')) {
        const st = document.createElement('style');
        st.id = 'wd-css';
        st.textContent = css.textContent;
        document.head.appendChild(st);
      }
      reject(new Error('this light copy has no editor'));
      return;
    }
    // Standalone build: the editor sources are embedded in the page itself.
    const embJs = document.getElementById('dd-wd-js');
    const embCss = document.getElementById('dd-wd-css');
    if (embJs && embCss) {
      const st = document.createElement('style');
      st.id = 'wd-css';
      st.textContent = embCss.textContent;
      document.head.appendChild(st);
      const sc = document.createElement('script');
      sc.textContent = embJs.textContent;
      document.head.appendChild(sc);
      if (w.Wd) resolve(w.Wd);
      else reject(new Error('editor missing'));
      return;
    }
    if (!document.getElementById('wd-css')) {
      const link = document.createElement('link');
      link.id = 'wd-css';
      link.rel = 'stylesheet';
      link.href = url('wd.css');
      document.head.appendChild(link);
    }
    const s = document.createElement('script');
    s.src = url('wd.js');
    s.onload = () => (w.Wd ? resolve(w.Wd) : reject(new Error('editor missing')));
    s.onerror = () => reject(new Error('editor failed to load'));
    document.head.appendChild(s);
  }).catch((e) => {
    loading = null; // allow a retry
    throw e;
  });
  return loading;
}
