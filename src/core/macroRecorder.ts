// Macro recorder for Sheets: turns the cell edits made while recording into a macro script (DD.setCell / DD.setRange).
// Pure functions; the live state lives in store/macroRecorder.ts.
import type { Sheet } from './sheet';
import { diffCells } from './sheetHistory';
import { cellName, rectName } from './a1';

export interface RecordedEdit { sheet: string; r: number; c: number; raw: string }
/** A formatting change of one cell: only the properties that changed (null = removed). */
export interface RecordedFmt { sheet: string; r: number; c: number; fmt: Record<string, string | number | boolean | null> }
/** Rows / columns inserted (count > 0) or deleted (count < 0) before `index` (0-based). */
export interface RecordedStruct { struct: { sheet: string; axis: 'row' | 'col'; index: number; count: number } }
export type Recorded = RecordedEdit | RecordedFmt | RecordedStruct;
/** Cell format properties a macro can set with DD.setFormat (also what the recorder captures). */
export const FMT_PROPS = ['b', 'i', 'u', 's', 'al', 'va', 'bg', 'fg', 'bd', 'wrap', 'fs', 'ind', 'ff', 'nf', 'dec', 'sep', 'cur', 'code'] as const;

/** Cell edits and formatting changes between two versions of a sheet, or null when there are none / they are not plain edits (rows/columns moved, huge changes). */
export function editsBetween(before: Sheet, after: Sheet): Recorded[] | null | 'skipped' {
  const d = diffCells(before, after, 5000);
  if (d === 'many' || d === 'structure') return 'skipped';
  const out: Recorded[] = (d ?? []).map((x) => ({ sheet: after.name, r: x.r, c: x.c, raw: x.b }));
  if (before.fmt !== after.fmt) {
    if (before.rows !== after.rows || before.cols !== after.cols) return 'skipped';
    const keys = new Set([...Object.keys(before.fmt ?? {}), ...Object.keys(after.fmt ?? {})]);
    let n = 0;
    for (const k of keys) {
      const a = (before.fmt?.[k] ?? {}) as Record<string, unknown>;
      const b = (after.fmt?.[k] ?? {}) as Record<string, unknown>;
      const patch: RecordedFmt['fmt'] = {};
      for (const p of FMT_PROPS) if (JSON.stringify(a[p]) !== JSON.stringify(b[p])) patch[p] = (b[p] === undefined ? null : b[p]) as string | number | boolean;
      if (!Object.keys(patch).length) continue;
      if (++n > 5000) return 'skipped';
      const [r, c] = k.split(',').map(Number);
      out.push({ sheet: after.name, r, c, fmt: patch });
    }
  }
  return out.length ? out : null;
}

const q = (s: string) => JSON.stringify(s);
/** A value as it should appear in code: numbers stay numbers, everything else (text, formulas) is a string. */
export function valueLiteral(raw: string): string {
  const t = raw.trim();
  if (t !== '' && /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t) && Number.isFinite(Number(t))) return String(Number(t));
  return q(raw);
}

/**
 * Macro code replaying the recorded steps. Later edits of the same cell win; neighbouring cells of one row that were
 * written together become one DD.setRange. Addresses are absolute (the macro writes the same cells every time).
 */
export interface RelBase { sheet: string; r: number; c: number }

export function compileRecording(steps: Recorded[][], title = 'Recorded macro', base?: RelBase): string {
  const lines: string[] = [];
  let seg: Recorded[][] = [];
  let n = 0;
  const flush = () => { const r = segmentLines(seg, base); n += r.count; lines.push(...r.lines); seg = []; };
  for (const st of steps) {
    const s = st.find((x): x is RecordedStruct => 'struct' in x);
    if (s) {
      flush();
      const { sheet, axis, index, count } = s.struct;
      n++;
      const name = (axis === 'row' ? (count > 0 ? 'insertRows' : 'deleteRows') : count > 0 ? 'insertCols' : 'deleteCols');
      lines.push(`DD.${name}(${q(sheet)}, ${axis === 'row' ? index + 1 : q(colLetters(index))}, ${Math.abs(count)});`);
    } else seg.push(st);
  }
  flush();
  return `// ${title}: replays ${n} recorded change${n === 1 ? '' : 's'}\n` + lines.join('\n') + (lines.length ? '\n' : '');
}

const colLetters = (c: number) => cellName(0, c).replace(/\d+$/, '');

/** Address argument in code: a literal, or DD.at(rowOffset, colOffset[, rowOffset2, colOffset2]) when recording relative to a start cell on the same sheet. */
function addrArg(sheet: string, rc: { r1: number; c1: number; r2: number; c2: number }, base?: RelBase): string {
  const single = rc.r1 === rc.r2 && rc.c1 === rc.c2;
  if (base && base.sheet === sheet) {
    const a = [rc.r1 - base.r, rc.c1 - base.c];
    return `DD.at(${(single ? a : [...a, rc.r2 - base.r, rc.c2 - base.c]).join(', ')})`;
  }
  return q(`${sheetRef(sheet)}!${single ? cellName(rc.r1, rc.c1) : rectName(rc)}`);
}

function segmentLines(steps: Recorded[][], base?: RelBase): { lines: string[]; count: number } {
  // a Map keeps the position of a cell's first edit while set() replaces its value with the latest one
  const lastOf = new Map<string, RecordedEdit>();
  const fmtOf = new Map<string, RecordedFmt>();
  for (const st of steps) for (const e of st) {
    if ('struct' in e) continue;
    if ('fmt' in e) {
      const k = `${e.sheet}\u0000${e.r},${e.c}`;
      const prev = fmtOf.get(k);
      fmtOf.set(k, prev ? { ...e, fmt: { ...prev.fmt, ...e.fmt } } : e);
    } else lastOf.set(`${e.sheet}\u0000${e.r},${e.c}`, e);
  }
  const list = [...lastOf.values()];
  const lines: string[] = [];
  let i = 0;
  while (i < list.length) {
    let j = i + 1;
    while (j < list.length && list[j].sheet === list[i].sheet && list[j].r === list[i].r && list[j].c === list[j - 1].c + 1) j++;
    const run = list.slice(i, j);
    const sheet = run[0].sheet;
      if (run.length === 1) lines.push(`DD.setCell(${addrArg(sheet, { r1: run[0].r, c1: run[0].c, r2: run[0].r, c2: run[0].c }, base)}, ${valueLiteral(run[0].raw)});`);
    else lines.push(`DD.setRange(${addrArg(sheet, { r1: run[0].r, c1: run[0].c, r2: run[0].r, c2: run[run.length - 1].c }, base)}, [[${run.map((x) => valueLiteral(x.raw)).join(', ')}]]);`);
    i = j;
  }
  const fl = formatLines([...fmtOf.values()], base);
  return { lines: [...lines, ...fl], count: list.length + fmtOf.size };
}

const sheetRef = (s: string) => (/[^\w]/.test(s) ? `'${s}'` : s);

/** Formatting changes → DD.setFormat lines: cells with identical changes that sit side by side become one range. */
function formatLines(list: RecordedFmt[], base?: RelBase): string[] {
  const sig = (e: RecordedFmt) => `${e.sheet}\u0000${JSON.stringify(e.fmt)}`;
  const sorted = [...list].sort((a, b) => (a.sheet === b.sheet ? a.r - b.r || a.c - b.c : a.sheet < b.sheet ? -1 : 1));
  const runs: { e: RecordedFmt; c2: number }[] = [];
  for (const e of sorted) {
    const last = runs[runs.length - 1];
    if (last && sig(last.e) === sig(e) && last.e.r === e.r && last.c2 + 1 === e.c) last.c2 = e.c;
    else runs.push({ e, c2: e.c });
  }
  const blocks: { e: RecordedFmt; r2: number; c2: number }[] = [];
  for (const x of runs) {
    const b = blocks.find((y) => sig(y.e) === sig(x.e) && y.e.c === x.e.c && y.c2 === x.c2 && y.r2 + 1 === x.e.r);
    if (b) b.r2 = x.e.r;
    else blocks.push({ e: x.e, r2: x.e.r, c2: x.c2 });
  }
  return blocks.map((b) => `DD.setFormat(${addrArg(b.e.sheet, { r1: b.e.r, c1: b.e.c, r2: b.r2, c2: b.c2 }, base)}, ${JSON.stringify(b.e.fmt)});`);
}
