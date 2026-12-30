import { bindParams } from '../core/queryParams';
import { buildSql } from '../core/sqlBuilder';
import { setSqlDecisions } from '../core/mcdm/sqlFuncs';
import { isEncryptedText } from '../core/crypto';
import { trackFileDirty } from './fileState';
import { noteChange, startVersions } from './versions';
import { readLight } from '../core/lightCopy';
import { hashEmbedded, readEmbeddedData, readEmbeddedStart, unpackText } from '../core/standalone';
import { idbDeleteProject, idbGet, parseProject } from '../core/storage';
import { isSplitManifest, loadSplit, saveSplit } from '../core/splitStore';
import type { SavedChunks } from '../core/splitStore';
import type { Lang, ThemeId } from '../core/types';
import { THEMES } from '../core/types';
import { applyStart, loadProject } from './actions';
import { getState, setState, subscribe } from './store';
import { installBrowserRunner, setCustomFunctions, setUdfData, udfRefresh, hasDataFns } from '../core/udf';
import type { UdfData } from '../core/udf';
import { engine } from '../core/appEngine';
import { Workbook, usedBounds } from '../core/sheet';
import { XlError } from '../core/a1';

const LANG_KEY = 'dadepira.lang';
const THEME_KEY = 'dadepira.theme';
const PROJECT_KEY = 'project';
const NOAUTO_KEY = 'dadepira.noautosave';
/** Storage key of the open project's auto-save (set once the project is loaded). */
let activeKey: string | null = null;
/** Storage key of the open project (null before one is loaded). */
export const activeProjectKey = (): string | null => activeKey;

function noAutoList(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(NOAUTO_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** Turns the browser copy on or off for the open project; turning it off also removes what is already stored. */
export async function setAutosave(on: boolean): Promise<void> {
  if (!activeKey) return;
  const list = noAutoList().filter((k) => k !== activeKey);
  if (!on) list.push(activeKey);
  try {
    localStorage.setItem(NOAUTO_KEY, JSON.stringify(list));
  } catch {
    /* storage blocked */
  }
  setState({ autosaveOn: on });
  if (!on) await idbDeleteProject(activeKey);
}

let discardPendingSave: (() => void) | null = null;

/** Removes the open project's copy from this browser. The saved file is not touched. */
export async function clearBrowserCopy(): Promise<boolean> {
  return activeKey ? idbDeleteProject(activeKey) : true;
}

/** Waits for a quiet moment so a save never lands in the middle of typing or scrolling. */
function whenIdle(): Promise<void> {
  return new Promise((resolve) => {
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => void }).requestIdleCallback;
    if (ric) ric(() => resolve(), { timeout: 1500 });
    else setTimeout(resolve, 0);
  });
}

/** Applies language, direction and theme to <html>. */
export function applyDocument(lang: Lang, theme: ThemeId): void {
  const el = document.documentElement;
  el.lang = lang;
  el.dir = lang === 'fa' ? 'rtl' : 'ltr';
  el.dataset.theme = theme;
}

/** Reads preferences synchronously so the first paint already has the right language and theme. */
export function loadPreferences(): void {
  let lang: Lang = navigator.language?.toLowerCase().startsWith('fa') ? 'fa' : 'en';
  let theme: ThemeId = 'light';
  let simple = false;
  try {
    const l = localStorage.getItem(LANG_KEY);
    if (l === 'fa' || l === 'en') lang = l;
    simple = localStorage.getItem('dadepira.simple') === '1';
    const t = localStorage.getItem(THEME_KEY) as ThemeId | null;
    if (t && THEMES.includes(t)) theme = t;
    else if (!t && window.matchMedia?.('(prefers-color-scheme: dark)').matches) theme = 'dark';
  } catch {
    /* storage unavailable */
  }
  setState({ lang, theme, simple });
  applyDocument(lang, theme);
}

/** Restores the last auto-saved project, then keeps saving changes (debounced). */
/** Keeps the custom-function runtime in step with the project; a freshly loaded project is untrusted until allowed. */
const dataIds = new WeakMap<object, number>();
let dataSeq = 0;
const idOf = (o: object) => dataIds.get(o) ?? (dataIds.set(o, ++dataSeq), dataSeq);

/** What custom functions may read (through DD): tables, queries and the computed values of sheets. */
const udfData: UdfData = {
  tables: () => getState().tables.map((t) => t.name),
  table: (name) => {
    const t = getState().tables.find((x) => x.name.toLowerCase() === name.toLowerCase());
    return t ? { columns: t.columns.map((c) => c.name), rows: t.rows } : null;
  },
  query: async (sql) => {
    const st = getState();
    const r = await engine.run(sql, st.tables, st.tablesVersion, 100_000);
    return { columns: r.columns, rows: r.rows };
  },
  savedQuery: async (name, params) => {
    const st = getState();
    const q = st.queries.find((x) => x.id === name) ?? st.queries.find((x) => x.name.trim().toLowerCase() === name.trim().toLowerCase());
    if (!q) throw new Error('no saved query "' + name + '"');
    const base = q.manualSql ?? buildSql(q, st.tables);
    const vals: Record<string, string | number | null> = { ...(q.params ?? {}) };
    for (const [k, v] of Object.entries(params)) vals[k] = v === null || v === undefined ? null : typeof v === 'number' ? v : String(v);
    const r = await engine.run(bindParams(base, vals), st.tables, st.tablesVersion, 100_000);
    return { columns: r.columns, rows: r.rows };
  },
  sheets: () => getState().sheets.map((x) => x.name),
  sheet: (name) => {
    const sheets = getState().sheets;
    const si = sheets.findIndex((x) => x.name.toLowerCase() === name.toLowerCase());
    if (si < 0) return null;
    const wb = new Workbook(sheets);
    const { rows, cols } = usedBounds(sheets[si]);
    const out: unknown[][] = [];
    for (let r = 0; r < rows; r++) {
      const line: unknown[] = [];
      for (let c = 0; c < cols; c++) {
        const v = wb.get(si, r, c);
        line.push(v instanceof XlError ? v.code : v === undefined ? null : v);
      }
      out.push(line);
    }
    return out;
  },
  epoch: () => {
    const s = getState();
    return s.tablesVersion + '|' + s.sheets.map((x) => idOf(x.data) + ':' + x.name).join(',');
  },
};

export function startUdfSync(): void {
  installBrowserRunner();
  setUdfData(udfData);
  let lastEpoch = udfData.epoch();
  let lastFns = getState().functions;
  setCustomFunctions(lastFns);
  subscribe(() => {
    const f = getState().functions;
    if (f !== lastFns) {
      lastFns = f;
      setCustomFunctions(f);
    }
    if (hasDataFns()) {
      const ep = udfData.epoch();
      if (ep !== lastEpoch) {
        lastEpoch = ep;
        udfRefresh();
      }
    }
  });
}

export async function startPersistence(): Promise<void> {
  subscribe(() => {
    const s = getState();
    applyDocument(s.lang, s.theme);
  });

  // A standalone file carries its project inside the page. Later edits are auto-saved under a key of their own,
  // so opening the file again continues where the user left off, and other projects' auto-saves are never touched.
  const embedded = readEmbeddedData();
  const encryptedEmbed = embedded !== null && isEncryptedText(embedded);
  // a light copy keeps its own draft: editing it must never show up in the full file it was made from
  const light = readLight();
  const key = embedded === null ? PROJECT_KEY : `${PROJECT_KEY}:${hashEmbedded(embedded)}${light ? ':light' : ''}`;
  if (light) setState({ lightViews: light.views });
  activeKey = key;
  const autoOn = !noAutoList().includes(key);
  setState({ autosaveOn: autoOn });

  if (encryptedEmbed) {
    // Never write a protected project's plain text into the browser's storage.
    setState({ hydrated: true, saveStatus: 'idle', passwordPrompt: { mode: 'decrypt', text: embedded, ...(readEmbeddedStart()?.kiosk ? { login: true } : {}) } });
    return;
  }
  const stored = autoOn ? await idbGet<unknown>(key) : undefined;
  const savedChunks: SavedChunks = new Map();
  try {
    if (isSplitManifest(stored)) loadProject(await loadSplit(key, stored, savedChunks));
    else if (typeof stored === 'string' || embedded) loadProject(parseProject((stored as string | undefined) ?? (await unpackText(embedded!))));
    applyStart(readEmbeddedStart());
  } catch {
    /* a corrupt auto-save is ignored: a standalone file falls back to the data inside the file itself */
    savedChunks.clear();
    try {
      if (embedded) {
        loadProject(parseProject(await unpackText(embedded)));
        applyStart(readEmbeddedStart());
      }
    } catch {
      /* nothing usable */
    }
  }
  if (light && !light.views.includes(getState().view) && !getState().kiosk) setState({ view: light.views[0] });
  setState({ hydrated: true, saveStatus: 'idle' });
  // a newer auto-saved copy than the file itself means the file is out of date
  trackFileDirty(embedded !== null && stored !== undefined);
  if (autoOn) void whenIdle().then(() => startVersions(key));

  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending = false;
  let last = getState();
  // "Close project": forget what is waiting to be written, so closing is not undone 0.7 s later by the auto-save
  discardPendingSave = () => {
    clearTimeout(timer);
    pending = false;
    last = getState();
    savedChunks.clear();
  };
  setSqlDecisions(getState().decisions);
  subscribe(() => {
    const s = getState();
    if (s.decisions !== last.decisions) setSqlDecisions(s.decisions);
    const changed =
      s.tables !== last.tables ||
      s.relations !== last.relations ||
      s.queries !== last.queries ||
      s.layout !== last.layout ||
      s.dashboards !== last.dashboards ||
      s.presentations !== last.presentations ||
      s.reports !== last.reports ||
      s.forms !== last.forms ||
      s.apps !== last.apps ||
      s.surveys !== last.surveys ||
      s.decisions !== last.decisions ||
      s.sheets !== last.sheets ||
      s.themes !== last.themes ||
      s.functions !== last.functions ||
      s.accessConfig !== last.accessConfig ||
      s.projectName !== last.projectName;
    last = s;
    if (!changed) return;
    if (!getState().autosaveOn) return;
    pending = true;
    setState({ saveStatus: 'saving' });
    clearTimeout(timer);
    timer = setTimeout(async () => {
      pending = false;
      await whenIdle();
      if (!getState().autosaveOn) return;
      const cur = getState();
      const n = await saveSplit(
        key,
        {
          name: cur.projectName,
          tables: cur.tables,
          relations: cur.relations,
          queries: cur.queries,
          layout: cur.layout,
          dashboards: cur.dashboards,
          presentations: cur.presentations,
          reports: cur.reports,
          forms: cur.forms,
          apps: cur.apps,
          surveys: cur.surveys,
          decisions: cur.decisions,
          sheets: cur.sheets,
          themes: cur.themes,
          functions: cur.functions,
          access: cur.accessConfig ?? undefined,
        },
        savedChunks,
      );
      // another edit may have arrived while writing: only claim "saved" if nothing newer is pending
      if (getState() === cur || !pending) setState({ saveStatus: n >= 0 ? 'saved' : 'error' });
      if (n >= 0) noteChange(key);
    }, 700);
  });
}

/** Closing a project: nothing waiting to be saved is written and the browser's copy is deleted. */
export async function closeBrowserCopy(): Promise<boolean> {
  discardPendingSave?.();
  return clearBrowserCopy();
}
