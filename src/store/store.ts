import type { LightOptions } from '../core/lightCopy';
import type { Survey } from '../core/survey';
import type { DecisionDef } from '../core/mcdm/decision';
import { useSyncExternalStore } from 'react';
import { guardPatch } from '../core/access';
import type { AccessConfig, Level } from '../core/access';
import type { ImportDraft } from '../core/importers';
import type { CustomFn } from '../core/udf';
import type { Sheet } from '../core/sheet';
import type { AppDef, DeckTheme, Dashboard, Form, Lang, Presentation, Report, QueryDef, Relation, Table, TablePos, ThemeId } from '../core/types';

export type View = 'data' | 'relations' | 'query' | 'dashboard' | 'present' | 'report' | 'forms' | 'apps' | 'sheets' | 'surveys' | 'analysis' | 'decision';

export interface Toast {
  id: number;
  kind: 'info' | 'success' | 'error';
  text: string;
  /** shows an Undo button that reverts the last data change (phones have no Ctrl+Z) */
  undo?: boolean;
  /** shows a Reload button (a new version of the web app is ready) */
  reload?: boolean;
}

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export interface ConfirmRequest {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void;
}

/** Asks for a password: to protect a file being saved, or to open a protected one (whose text is kept here). */
export type PasswordPrompt = { mode: 'encrypt'; as: 'json' | 'html'; /** save a light copy with these options instead of the full page */ light?: LightOptions } | { mode: 'decrypt'; text: string; /** show the full-screen sign-in page instead of the dialog */ login?: boolean };

export interface AppState {
  lang: Lang;
  theme: ThemeId;
  /** the side menu lists only the everyday pages (kept in this browser, not in the project) */
  simple: boolean;
  /** Pages listed in the menu of a light copy; null in the full app. */
  lightViews: View[] | null;
  view: View;
  hydrated: boolean;
  /** Full-screen runner of a standalone page: only the opened item, no menus (Shift+click opens the workspace). Never saved. */
  kiosk: boolean;
  /** the runner cannot be left (set by the maker of the file) */
  kioskLock: boolean;
  saveStatus: SaveStatus;
  /** changes not yet written to a saved file (JSON / standalone page) */
  /** auto-save to this browser is on (off = nothing of this project is kept in the browser) */
  autosaveOn: boolean;
  /** opened from a password-protected file: saving must ask for a password again, never write plain data over it */
  protectedProject: boolean;
  /** PIN check stored with the project (null = no access levels); accessLevel is what this session may do (core/access.ts) */
  accessConfig: AccessConfig | null;
  accessLevel: Level;
  fileDirty: boolean;
  /** name of the file last written, shown in the tooltip */
  fileName: string | null;

  projectName: string;
  tables: Table[];
  /** Bumped whenever table data changes so the SQL engine knows to reload. */
  tablesVersion: number;
  relations: Relation[];
  queries: QueryDef[];
  activeQueryId: string | null;
  layout: Record<string, TablePos>;
  dashboards: Dashboard[];
  presentations: Presentation[];
  activePresentationId: string | null;
  reports: Report[];
  activeReportId: string | null;
  forms: Form[];
  activeFormId: string | null;
  apps: AppDef[];
  activeAppId: string | null;
  surveys: Survey[];
  activeSurveyId: string | null;
  decisions: DecisionDef[];
  activeDecisionId: string | null;
  sheets: Sheet[];
  activeSheetId: string | null;
  /** Custom presentation themes. */
  themes: DeckTheme[];
  /** Custom JavaScript functions (see core/udf.ts). */
  functions: CustomFn[];
  activeDashboardId: string | null;

  selectedTable: string | null;
  pendingImports: ImportDraft[];
  /** A long job in progress (import, …): shown as a bar at the bottom of the window. */
  progress: { label: string; pct: number } | null;
  toasts: Toast[];
  confirm: ConfirmRequest | null;
  passwordPrompt: PasswordPrompt | null;
  /** Presentation being printed / saved as PDF. */
  printPresentationId: string | null;
  /** slides: one slide per page; notes: slide with its speaker notes below; lines: three slides per page with ruled lines for notes. */
  printLayout: 'slides' | 'notes' | 'lines';
  /** Form records being printed / saved as PDF (indices into the query rows). */
  printForm: { formId: string; rows: number[] } | null;
}

export const initialState: AppState = {
  lang: 'fa',
  theme: 'light',
  simple: false,
  lightViews: null,
  view: 'data',
  hydrated: false,
  kiosk: false,
  kioskLock: false,
  saveStatus: 'idle',
  autosaveOn: true,
  protectedProject: false,
  accessConfig: null,
  accessLevel: 'admin',
  fileDirty: false,
  fileName: null,
  projectName: '',
  tables: [],
  tablesVersion: 0,
  relations: [],
  queries: [],
  activeQueryId: null,
  layout: {},
  dashboards: [],
  presentations: [],
  activePresentationId: null,
  reports: [],
  activeReportId: null,
  forms: [],
  activeFormId: null,
  apps: [],
  activeAppId: null,
  surveys: [],
  activeSurveyId: null,
  decisions: [],
  activeDecisionId: null,
  sheets: [],
  activeSheetId: null,
  themes: [],
  functions: [],
  activeDashboardId: null,
  selectedTable: null,
  pendingImports: [],
  progress: null,
  toasts: [],
  confirm: null,
  passwordPrompt: null,
  printPresentationId: null,
  printLayout: 'slides',
  printForm: null,
};

type Listener = () => void;

let state: AppState = initialState;
const listeners = new Set<Listener>();

export function getState(): AppState {
  return state;
}

let blockedHandler: ((level: Level) => void) | null = null;
/** Called (by the toast layer) whenever the access guard drops part of a change. */
export function onAccessBlocked(fn: (level: Level) => void): void {
  blockedHandler = fn;
}

export function setState(patch: Partial<AppState> | ((s: AppState) => Partial<AppState>)): void {
  let next = typeof patch === 'function' ? patch(state) : patch;
  if (state.accessLevel !== 'admin') {
    const g = guardPatch(state.accessLevel, state as unknown as { tables: Table[] }, next as Partial<{ tables: Table[] }>);
    next = g.patch as Partial<AppState>;
    if (g.blocked) blockedHandler?.(state.accessLevel);
  }
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

export function subscribe(l: Listener): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** Subscribe to a slice. The selector must return a stable reference (no fresh objects/arrays). */
export function useStore<T>(selector: (s: AppState) => T): T {
  return useSyncExternalStore(
    subscribe,
    () => selector(state),
    () => selector(initialState),
  );
}
