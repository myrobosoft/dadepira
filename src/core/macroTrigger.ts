// "Run when cells change" triggers for sheet macros. Pure helpers; the store runs the macros.
import { parseRangeText, cellName } from './a1';
import type { Rect } from './a1';

export interface CellChange { sheet: string; r: number; c: number; old: string; value: string }
export interface TriggerSpec { sheet: string | null; rect: Rect | null }

/** "Orders!B2:D50", "Orders" (whole sheet), "B2:D50" (any sheet), "'My sheet'!A1". Returns null for an empty / unreadable text. */
export function parseTrigger(text: string): TriggerSpec | null {
  const t = text.trim();
  if (!t) return null;
  const i = t.lastIndexOf('!');
  let sheet: string | null = null;
  let rest = t;
  if (i >= 0) {
    sheet = t.slice(0, i).replace(/^'(.*)'$/, '$1').replace(/''/g, "'");
    rest = t.slice(i + 1);
  }
  if (rest === '') return { sheet, rect: null };
  const rect = parseRangeText(rest);
  if (rect) return { sheet, rect };
  // no "!" and not an address → it is a sheet name
  return i < 0 ? { sheet: t.replace(/^'(.*)'$/, '$1'), rect: null } : null;
}

/** The changes a trigger reacts to. */
export function matchChanges(spec: TriggerSpec, changes: CellChange[]): CellChange[] {
  return changes.filter((x) => (spec.sheet === null || spec.sheet.toLowerCase() === x.sheet.toLowerCase()) && (spec.rect === null || (x.r >= spec.rect.r1 && x.r <= spec.rect.r2 && x.c >= spec.rect.c1 && x.c <= spec.rect.c2)));
}

/** What the macro receives as `ctx` (ctx.cell / ctx.value for the first changed cell, ctx.cells for all of them, at most 200). */
export function triggerCtx(hits: CellChange[]): Record<string, unknown> {
  const cells = hits.slice(0, 200).map((x) => ({ ref: `${x.sheet}!${cellName(x.r, x.c)}`, sheet: x.sheet, row: x.r + 1, col: x.c + 1, old: x.old, value: x.value }));
  return { trigger: 'cell', cell: cells[0].ref, value: cells[0].value, old: cells[0].old, cells, count: hits.length };
}
