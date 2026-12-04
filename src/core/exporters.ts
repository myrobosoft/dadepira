import { isTauri, saveBytesNative } from './tauri';
import type { Cell } from './types';

function csvField(v: Cell | undefined): string {
  if (v === null || v === undefined) return '';
  const s = String(v);
  return /[",\r\n]/.test(s) || s !== s.trim() ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV with a UTF-8 BOM by default so Excel opens Persian text correctly. */
export function toCsv(columns: string[], rows: Cell[][], withBom = true): string {
  const lines = [columns.map(csvField).join(',')];
  for (const r of rows) lines.push(r.map(csvField).join(','));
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
  return name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim() || 'export';
}
