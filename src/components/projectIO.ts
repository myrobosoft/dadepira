import { decodeBytes, looksBinary, buildDraftAsync, buildCsvDraftAsync, ImportError } from '../core/importers';
import { xlsxToSheets } from '../core/xlsx';
import type { ImportDraft } from '../core/importers';
import { downloadText, safeFileName } from '../core/exporters';
import { DecryptError, decryptText, encryptText, isEncryptedText } from '../core/crypto';
import { buildStandaloneHtml, canSaveStandalone, packText, unpackText } from '../core/standalone';
import { ProjectFormatError, parseProject, serializeProject } from '../core/storage';
import { tr } from '../i18n';
import { askConfirm, closeConfirm, loadProject, newProject, openPasswordPrompt, queueImports, setProgress, setView, toast } from '../store/actions';
import { getState, setState } from '../store/store';
import { trackFileDirty } from '../store/fileState';
import { closeBrowserCopy } from '../store/persistence';
import { markFileSaved } from '../store/fileState';
import { writeToFile, forgetFile } from '../core/fileWrite';
import { subsetProject } from '../core/exportSubset';
import type { SubsetKind } from '../core/exportSubset';
import { projectToSql } from '../core/sqlExport';
import type { SqlExportOptions } from '../core/sqlExport';

/** Cheap check so project files dropped onto the app are opened, not imported as tables. */
function looksLikeProject(text: string): boolean {
  const head = text.slice(0, 400);
  return head.includes('"dadepira-project"') || head.includes('"datadeck-project"') || isEncryptedText(text);
}

export function openProjectText(text: string, wasProtected = false): void {
  if (isEncryptedText(text)) {
    openPasswordPrompt({ mode: 'decrypt', text });
    return;
  }
  let project;
  try {
    project = parseProject(text);
  } catch (e) {
    toast('error', tr('project.openFail', { reason: e instanceof ProjectFormatError ? tr('project.badFile') : String(e) }), 9000);
    return;
  }
  const apply = () => {
    loadProject(project);
    setState({ protectedProject: wasProtected });
    trackFileDirty(false);
    toast('success', tr('project.opened', { name: project.name }));
  };
  if (getState().tables.length > 0 || getState().queries.length > 0) {
    askConfirm({
      title: tr('project.replaceTitle'),
      message: tr('project.replaceMsg'),
      confirmLabel: tr('project.replaceConfirm'),
      danger: true,
      onConfirm: () => {
        closeConfirm();
        apply();
      },
    });
  } else apply();
}

/** One draft per non-empty sheet of an Excel file. The sheet goes through the same layout analysis as a CSV (metadata lines, header rows). */
async function xlsxDrafts(f: File): Promise<ImportDraft[]> {
  const sheets = await xlsxToSheets(await f.arrayBuffer(), () => Math.random().toString(36).slice(2));
  const field = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const out: ImportDraft[] = [];
  for (const sh of sheets) {
    const rows = sh.data.map((r) => r.map((c) => (c ?? '').toString()));
    while (rows.length && rows[rows.length - 1].every((c) => c.trim() === '')) rows.pop();
    if (rows.length < 2) continue;
    const text = rows.map((r) => r.map(field).join(',')).join('\n');
    const d = await buildCsvDraftAsync(`${f.name.replace(/\.xlsx$/i, '')}${sheets.length > 1 ? '_' + sh.name : ''}.csv`, text, { delimiter: ',', hasHeader: true }, (p) => setProgress({ label: f.name, pct: p }));
    out.push(d);
  }
  if (!out.length) throw new ImportError('empty');
  return out;
}

/** Reads data files into import drafts (one per CSV/JSON file, one per non-empty Excel sheet). Project files go to `onProject`; without it they are rejected. */
export async function filesToDrafts(files: File[], onProject?: (text: string) => void): Promise<ImportDraft[]> {
  const drafts: ImportDraft[] = [];
  for (const f of files) {
    try {
      if (/\.xlsx$/i.test(f.name)) {
        try { drafts.push(...(await xlsxDrafts(f))); } catch (e) { throw e instanceof ImportError ? e : new ImportError('bad_excel'); }
        continue;
      }
      const buf = await f.arrayBuffer();
      if (looksBinary(buf)) throw new ImportError('binary');
      const text = decodeBytes(buf);
      if (looksLikeProject(text)) {
        if (!onProject) throw new ImportError('unsupported');
        onProject(text);
        continue;
      }
      drafts.push(await buildDraftAsync(f.name, text, (p) => setProgress({ label: f.name, pct: p })));
    } catch (e) {
      const code = e instanceof ImportError ? e.code : null;
      toast('error', tr('import.fail', { file: f.name, reason: code ? tr(`import.err.${code}`) : `${tr('import.err.other')} (${e instanceof Error ? e.message : String(e)})` }), 9000);
    }
  }
  setProgress(null);
  return drafts;
}

/** Handles files from the picker or drag-and-drop: project files open, data files go to the import dialog. */
export async function importFiles(files: File[]): Promise<void> {
  const drafts = await filesToDrafts(files, openProjectText);
  if (drafts.length > 0) {
    setView('data');
    queueImports(drafts);
  }
}

function currentProjectJson(name: string): string {
  const s = getState();
  return serializeProject({
    name,
    tables: s.tables,
    relations: s.relations,
    queries: s.queries,
    layout: s.layout,
    dashboards: s.dashboards,
    presentations: s.presentations,
    reports: s.reports,
    forms: s.forms,
    apps: s.apps,
    surveys: s.surveys,
    decisions: s.decisions,
    sheets: s.sheets,
    themes: s.themes,
    functions: s.functions,
  });
}

export async function saveProjectFile(asNew = false): Promise<void> {
  const name = getState().projectName.trim() || tr('project.untitled');
  if (asNew) forgetFile('json');
  const r = await writeToFile('json', `${safeFileName(name)}.dadepira.json`, currentProjectJson(name), 'application/json', '.json', (n, t) => downloadText(n, t, 'application/json'));
  if (r === null) return;
  markFileSaved(r === 'download' ? null : r);
  toast('success', tr('project.saved'));
}

/** Seals the project with the password and downloads it. The password is never kept. */
export async function saveEncryptedProject(password: string): Promise<void> {
  const name = getState().projectName.trim() || tr('project.untitled');
  const sealed = await encryptText(currentProjectJson(name), password);
  downloadText(`${safeFileName(name)}.dadepira.enc.json`, sealed, 'application/json');
  markFileSaved(null);
  toast('success', tr('crypto.saved'));
}

/** Decrypts and opens a protected file. Returns an error code to show inline, or null on success. */
export async function openEncryptedProject(text: string, password: string): Promise<'wrong-password' | 'corrupt' | 'unsupported' | null> {
  try {
    const plain = await unpackText(await decryptText(text, password));
    openProjectText(plain, true);
    return null;
  } catch (e) {
    if (e instanceof DecryptError) return e.code;
    return 'corrupt';
  }
}

/** One dashboard / presentation / app as its own offline page: the whole app, holding only what that item needs, opening on it. */
export async function saveItemHtml(kind: SubsetKind, id: string): Promise<void> {
  if (!canSaveStandalone()) {
    toast('error', tr('standalone.unavailable'), 6000);
    return;
  }
  const s = getState();
  const sub = subsetProject({ name: s.projectName, tables: s.tables, relations: s.relations, queries: s.queries, layout: s.layout, dashboards: s.dashboards, presentations: s.presentations, reports: s.reports, forms: s.forms, apps: s.apps, sheets: s.sheets, themes: s.themes, functions: s.functions }, kind, id);
  if (!sub) return;
  const packed = await packText(serializeProject(sub));
  downloadText(`${safeFileName(sub.name || tr('project.untitled'))}.html`, buildStandaloneHtml(packed, sub.open), 'text/html');
  toast('success', tr('standalone.itemSaved'), 6000);
}

/** Downloads the tables (and saved queries as views) as a .sql script. */
export function saveSqlFile(o: SqlExportOptions, tableNames?: string[]): void {
  const s = getState();
  const name = s.projectName.trim() || tr('project.untitled');
  const tables = tableNames ? s.tables.filter((t) => tableNames.includes(t.name)) : s.tables;
  downloadText(`${safeFileName(name)}.${o.dialect}.sql`, projectToSql(name, tables, s.queries, o), 'application/sql');
  toast('success', tr('sql.saved'));
}

/** Where an offline page starts: on one item, optionally as a full-screen runner (no menus; Shift+click opens the workspace). */
export interface StandaloneStart {
  kind: SubsetKind;
  id: string;
  kiosk: boolean;
  /** the page cannot be opened up with Shift+click / #full */
  lock?: boolean;
  /** keep only the data this item needs (smaller file) */
  only: boolean;
}
let pendingStart: StandaloneStart | undefined;
/** Used by the password prompt: the options chosen in the dialog wait here until the password is typed. */
export function setPendingStandaloneStart(o: StandaloneStart | undefined): void {
  pendingStart = o;
}

function startedProjectJson(name: string, o: StandaloneStart): string {
  const s = getState();
  const full = { name, surveys: s.surveys, decisions: s.decisions, tables: s.tables, relations: s.relations, queries: s.queries, layout: s.layout, dashboards: s.dashboards, presentations: s.presentations, reports: s.reports, forms: s.forms, apps: s.apps, sheets: s.sheets, themes: s.themes, functions: s.functions };
  const snap = o.only ? subsetProject(full, o.kind, o.id) : { ...full, open: { view: o.kind, id: o.id } };
  if (!snap) return currentProjectJson(name);
  const withKiosk = { ...snap, name: o.only ? snap.name : name, open: { view: o.kind, id: o.id, ...(o.kiosk ? { kiosk: true } : {}), ...(o.kiosk && o.lock ? { lock: true } : {}) } };
  return serializeProject(withKiosk);
}

/** Quick save (Ctrl+S, the square next to the name): the standalone page when this is the standalone build, else the project JSON. */
export function quickSave(): void {
  if (getState().protectedProject) {
    openPasswordPrompt({ mode: 'encrypt', as: canSaveStandalone() ? 'html' : 'json' });
    return;
  }
  if (canSaveStandalone() && !(getState().kiosk)) void saveStandaloneHtml();
  else void saveProjectFile();
}

/** Downloads a copy of the whole app with the project embedded as JSON (optionally encrypted): one file, no server. */
export async function saveStandaloneHtml(password?: string, start?: StandaloneStart, asNew = false): Promise<void> {
  start = start ?? pendingStart;
  pendingStart = undefined;
  if (!canSaveStandalone()) {
    toast('error', tr('standalone.unavailable'), 6000);
    return;
  }
  const name = getState().projectName.trim() || tr('project.untitled');
  const json = start ? startedProjectJson(name, start) : currentProjectJson(name);
  const packed = await packText(json);
  const data = password ? await encryptText(packed, password) : packed;
  // the start item is also written next to the data (not for protected files, where it stays inside the encrypted part)
  const at = start && password ? (start.kiosk ? { view: start.kind === 'present' ? 'present' as const : start.kind, id: '', kiosk: true, ...(start.lock ? { lock: true } : {}), login: true } : undefined) : start ? { view: start.kind === 'present' ? 'present' as const : start.kind, id: start.id, ...(start.kiosk ? { kiosk: true } : {}), ...(start.kiosk && start.lock ? { lock: true } : {}) } : undefined;
  // plain full-project saves overwrite the same file each time; protected or start-item copies are separate files
  const sameFile = !password && !start;
  if (!sameFile || asNew) forgetFile('html');
  const html = buildStandaloneHtml(data, at);
  const r = sameFile
    ? await writeToFile('html', `${safeFileName(name)}.dadepira.html`, html, 'text/html', '.html', (n, t) => downloadText(n, t, 'text/html'))
    : (downloadText(`${safeFileName(name)}.dadepira.html`, html, 'text/html'), 'download');
  if (r === null) return;
  if (sameFile || (password && !start)) markFileSaved(r === 'download' ? null : r);
  toast('success', tr(password ? 'standalone.savedEncrypted' : r !== 'download' ? 'standalone.overwritten' : 'standalone.saved', { file: r }));
}

/**
 * New project (empty workspace) or Close project (the same, and the auto-saved copy in this browser is deleted too).
 * The saved file itself is never touched; unsaved changes are named in the question.
 */
export function startNewProject(closing: boolean): void {
  const s = getState();
  const hasData = [s.tables, s.dashboards, s.presentations, s.reports, s.forms, s.apps, s.surveys, s.decisions, s.sheets, s.queries, s.functions].some((a) => a.length > 0);
  const run = async () => {
    newProject();
    forgetFile('json');
    forgetFile('html');
    setState({ protectedProject: false, fileName: null, projectName: '' });
    trackFileDirty(false);
    if (closing) await closeBrowserCopy();
    toast('success', tr(closing ? 'project.closedDone' : 'project.newDone'));
  };
  if (!hasData) {
    void run();
    return;
  }
  askConfirm({
    title: tr(closing ? 'project.closeTitle' : 'project.newTitle'),
    message: tr(s.fileDirty ? 'project.leaveDirty' : 'project.leaveClean'),
    confirmLabel: tr(closing ? 'project.closeGo' : 'project.newGo'),
    danger: true,
    onConfirm: () => {
      closeConfirm();
      void run();
    },
  });
}
