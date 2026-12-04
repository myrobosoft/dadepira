// Live state of the Sheets macro recorder (one recording at a time).
import type { Sheet } from '../core/sheet';
import { compileRecording, editsBetween } from '../core/macroRecorder';
import type { Recorded, RelBase } from '../core/macroRecorder';

let on = false;
let steps: Recorded[][] = [];
let skipped = 0;
/** true between a recorded row/column operation and the end of its commit: the commit's own cell changes (shifted formulas) are not edits */
let swallow = false;
let base: RelBase | undefined;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export const macroRecorder = {
  isOn: () => on,
  count: () => steps.reduce((n, s) => n + s.length, 0),
  skipped: () => skipped,
  subscribe(f: () => void): () => void { subs.add(f); return () => { subs.delete(f); }; },
  /** `relativeTo`: record addresses on that sheet relative to this start cell; the macro then works from whichever cell is active when it runs */
  start(relativeTo?: RelBase): void { on = true; steps = []; skipped = 0; swallow = false; base = relativeTo; emit(); },
  isRelative(): boolean { return on && !!base; },
  /** a committed edit: called with each changed sheet's old and new version */
  note(before: Sheet, after: Sheet): void {
    if (!on || swallow) return;
    const e = editsBetween(before, after);
    if (e === null) return;
    if (e === 'skipped') skipped++;
    else if (e.length) steps.push(e);
    emit();
  },
  /** rows/columns inserted (count > 0) or deleted (count < 0) before `index`; call right before committing the change */
  struct(sheet: string, axis: 'row' | 'col', index: number, count: number): void {
    if (!on) return;
    steps.push([{ struct: { sheet, axis, index, count } }]);
    swallow = true;
    emit();
  },
  endCommit(): void { swallow = false; },
  /** the last step was undone with Ctrl+Z */
  undoOne(): void { if (on && steps.length) { steps.pop(); emit(); } },
  /** stop and return the macro code (empty string when nothing was recorded) */
  stop(title?: string): string {
    const code = steps.length ? compileRecording(steps, title, base) : '';
    on = false; steps = []; base = undefined; emit();
    return code;
  },
  cancel(): void { on = false; steps = []; skipped = 0; base = undefined; emit(); },
};
