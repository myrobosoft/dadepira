import { isTauri, saveBytesNative } from './tauri';
import type { Cell } from './types';

const CSV_SAFE_KEY = 'dadepira.csvSafe';
/** Opt-in: CSV text that Excel could run as a formula (starts with = + - @ tab or CR) gets a leading apostrophe. Off by default (it changes the exported text). */
export function csvSafe(): boolean {
  try { return localStorage.getItem(CSV_SAFE_KEY) === '1'; } catch { return false; }
}
export function setCsvSafe(on: boolean): void {
  try { if (on) localStorage.setItem(CSV_SAFE_KEY, '1'); else localStorage.removeItem(CSV_SAFE_KEY); } catch { /* ignore */ }
}
/** Neutralises a text cell that Excel/Sheets would read as a formula. Plain numbers (-5, +98912…) are left alone. */
export function csvNeutralize(s: string): string {
  if (!/^[=+\-@\t\r]/.test(s)) return s;
  const n = s.replace(/,/g, '');
  if (n.trim() !== '' && isFinite(+n)) return s;
  return `'${s}`;
}

function csvField(v: Cell | undefined, safe = false): string {
  if (v === null || v === undefined) return '';
  const s = safe && typeof v === 'string' ? csvNeutralize(v) : String(v);
  return /[",\r\n]/.test(s) || s !== s.trim() ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV with a UTF-8 BOM by default so Excel opens Persian text correctly. */
export function toCsv(columns: string[], rows: Cell[][], withBom = true, safe = csvSafe()): string {
  const lines = [columns.map((c) => csvField(c, safe)).join(',')];
  for (const r of rows) lines.push(r.map((c) => csvField(c, safe)).join(','));
  return (withBom ? '﻿' : '') + lines.join('\r\n') + '\r\n';
}

/** Array-of-objects JSON, the most portable shape. */
export function toJson(columns: string[], rows: Cell[][], pretty = true): string {
  const objs = rows.map((r) => {
    const o: Record<string, Cell> = {};
    columns.forEach((c, i) => {
      // Keep duplicate column names distinct instead of silently overwriting.
      let key = c;
      let k = 2;
      while (key in o) key = `${c}_${k++}`;
      o[key] = r[i] ?? null;
    });
    return o;
  });
  return JSON.stringify(objs, null, pretty ? 2 : undefined);
}

export function downloadBytes(fileName: string, bytes: Uint8Array, mime: string): void {
  if (isTauri()) {
    void saveBytesNative(fileName, bytes).catch(() => undefined);
    return;
  }
  const blob = new Blob([bytes as unknown as BlobPart], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function downloadText(fileName: string, text: string, mime: string): void {
  if (isTauri()) {
    void saveBytesNative(fileName, new TextEncoder().encode(text)).catch(() => undefined);
    return;
  }
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function safeFileName(name: string): string {
  const n = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/[. ]+$/, '').trim();
  return (n.length > 120 ? n.slice(0, 120).trim() : n) || 'export';
}
