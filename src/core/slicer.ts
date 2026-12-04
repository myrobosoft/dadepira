// Slicers: button panels that drive the sheet filter of one column.
export interface SheetSlicer { id: string; col: number; title: string; x: number; y: number }

/**
 * New list of hidden values after clicking `value` in a slicer.
 * Plain click: show only that value (clicking the only shown value again shows everything).
 * Ctrl / Shift click: toggle the value in the current selection.
 */
export function slicerClick(all: string[], hidden: string[], value: string, multi: boolean): string[] {
  const hid = new Set(hidden);
  const shown = all.filter((v) => !hid.has(v));
  if (multi) {
    if (hid.has(value)) hid.delete(value); else hid.add(value);
    return all.every((v) => hid.has(v)) ? [] : [...hid];
  }
  if (shown.length === 1 && shown[0] === value) return [];
  return all.filter((v) => v !== value);
}
