// Undo / redo of whole-workbook sheet states, shared by the Sheets screen and by macros that write cells.
import type { Sheet } from '../core/sheet';

let undo: Sheet[][] = [];
let redo: Sheet[][] = [];
let last: Sheet[] | null = null;

export const sheetUndo = {
  /** remember `cur` as an undo step (call before replacing it) */
  push(cur: Sheet[]): void {
    undo.push(cur);
    if (undo.length > 100) undo.shift();
    redo = [];
  },
  /** the state this module itself wrote last: any other change comes from outside (new project, open file) */
  mark(next: Sheet[]): void { last = next; },
  /** forget the history when the sheets were replaced from outside */
  resetIfForeign(sheets: Sheet[]): void {
    if (sheets !== last) { undo = []; redo = []; }
  },
  popUndo: (): Sheet[] | undefined => undo.pop(),
  popRedo: (): Sheet[] | undefined => redo.pop(),
  pushUndoRaw: (s: Sheet[]): void => { undo.push(s); },
  pushRedoRaw: (s: Sheet[]): void => { redo.push(s); },
  canUndo: (): boolean => undo.length > 0,
  canRedo: (): boolean => redo.length > 0,
  clear(): void { undo = []; redo = []; last = null; },
};
