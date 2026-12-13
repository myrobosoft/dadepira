import { getState, setState, subscribe } from './store';
import { getBackup, noteFileSaved, patchBackup } from '../core/backupReminder';
import { backupProject } from './backupKey';

/**
 * Tracks whether the project has changes that are not yet in a FILE the user saved (the browser's own auto-save does not count).
 * The little square next to the project name is yellow while there are such changes and green after saving.
 */
let started = false;
export function trackFileDirty(startDirty: boolean): void {
  setState({ fileDirty: startDirty });
  if (started) return;
  started = true;
  let last = getState();
  subscribe(() => {
    const s = getState();
    const changed =
      s.tables !== last.tables || s.relations !== last.relations || s.queries !== last.queries || s.layout !== last.layout ||
      s.dashboards !== last.dashboards || s.presentations !== last.presentations || s.reports !== last.reports || s.forms !== last.forms ||
      s.apps !== last.apps || s.surveys !== last.surveys || s.decisions !== last.decisions || s.sheets !== last.sheets || s.themes !== last.themes ||
      s.functions !== last.functions || s.projectName !== last.projectName;
    last = s;
    if (changed && !s.fileDirty) setState({ fileDirty: true });
    if (changed) {
      const k = backupProject();
      if (getBackup(k).lastSaved === null && getBackup(k).firstDirty === null) patchBackup(k, { firstDirty: Date.now() });
    }
  });
}

export function markFileSaved(name: string | null): void {
  setState({ fileDirty: false, ...(name ? { fileName: name } : {}) });
  noteFileSaved(backupProject());
}
