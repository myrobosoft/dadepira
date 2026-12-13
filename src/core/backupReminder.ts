// "Save a copy of your project" reminder: the browser keeps an auto-save, but only a FILE protects against
// clearing site data, a new browser or a broken disk. Pure rules here; storage is localStorage (best effort).

export const BACKUP_CHOICES = [0, 1, 3, 7, 30] as const;
export const DEFAULT_BACKUP_DAYS = 7;
const DAY = 86_400_000;

export interface BackupState {
  /** last time the project was saved to a file */
  lastSaved: number | null;
  /** first time changes were seen without any saved file (the clock starts here, not at 0) */
  firstDirty: number | null;
  /** do not remind before this time ("not now") */
  snoozeUntil: number | null;
}
export const emptyBackup = (): BackupState => ({ lastSaved: null, firstDirty: null, snoozeUntil: null });

/** Should the reminder show now? days = 0 means never. */
export function backupDue(st: BackupState, days: number, dirty: boolean, hasData: boolean, now: number): boolean {
  if (days <= 0 || !dirty || !hasData) return false;
  if (st.snoozeUntil !== null && now < st.snoozeUntil) return false;
  const since = st.lastSaved ?? st.firstDirty;
  if (since === null) return false;
  return now - since >= days * DAY;
}

/** Whole days since the last saved file (null when never saved). */
export const daysSince = (st: BackupState, now: number): number | null => (st.lastSaved === null ? null : Math.floor((now - st.lastSaved) / DAY));

// ------------------------------------------------------------------ storage

const KEY = 'dadepira.backup';
const DAYS_KEY = 'dadepira.backupDays';

const read = (): Record<string, BackupState> => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return v && typeof v === 'object' ? v : {};
  } catch { return {}; }
};
const write = (m: Record<string, BackupState>) => { try { localStorage.setItem(KEY, JSON.stringify(m)); } catch { /* storage blocked */ } };

export const getBackup = (project: string): BackupState => ({ ...emptyBackup(), ...(read()[project] ?? {}) });
export function patchBackup(project: string, patch: Partial<BackupState>): BackupState {
  const m = read();
  const next = { ...emptyBackup(), ...(m[project] ?? {}), ...patch };
  m[project] = next;
  write(m);
  return next;
}
export const noteFileSaved = (project: string, now = Date.now()) => patchBackup(project, { lastSaved: now, firstDirty: null, snoozeUntil: null });
export const snoozeBackup = (project: string, now = Date.now(), days = 1) => patchBackup(project, { snoozeUntil: now + days * DAY });

export function getBackupDays(): number {
  try {
    const v = localStorage.getItem(DAYS_KEY);
    if (v === null) return DEFAULT_BACKUP_DAYS;
    const n = Number(v);
    return (BACKUP_CHOICES as readonly number[]).includes(n) ? n : DEFAULT_BACKUP_DAYS;
  } catch { return DEFAULT_BACKUP_DAYS; }
}
export function setBackupDays(n: number): void { try { localStorage.setItem(DAYS_KEY, String(n)); } catch { /* storage blocked */ } }
