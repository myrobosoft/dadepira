import { uid } from './ids';
import type { DeckFooter, ElFx, SlideImage, SlideRect, SlideTable } from './types';

/** The lines of a list text with their markers ("• " or "1. "); empty lines stay empty. */
export function listItems(text: string, list: 'bullet' | 'number', fa = false): { mark: string; text: string }[] {
  let n = 0;
  return text.split(/\r?\n/).map((ln) => {
    if (!ln.trim()) return { mark: '', text: '' };
    n++;
    const clean = ln.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '');
    return { mark: list === 'bullet' ? '•' : (fa ? n.toLocaleString('fa-IR') : String(n)) + '.', text: clean };
  });
}

/** Tab/comma separated text (pasted from a spreadsheet) → cells; rows are padded to the same length. */
export function parseCells(src: string): string[][] {
  const lines = src.replace(/\r/g, '').split('\n');
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  const tab = lines.some((l) => l.includes('\t'));
  const rows = lines.map((l) => (tab ? l.split('\t') : l.split(',')).map((c) => c.trim()));
  const w = Math.max(1, ...rows.map((r) => r.length));
  return rows.map((r) => [...r, ...Array(w - r.length).fill('')]);
}
export const cellsToText = (cells: string[][]): string => cells.map((r) => r.join('\t')).join('\n');

const cellStr = (v: unknown): string => (v === null || v === undefined ? '' : typeof v === 'number' ? String(Math.round(v * 1e6) / 1e6) : String(v));
/** Header + the first `max` rows of a project table as cells. */
export function cellsFromTable(columns: string[], rows: unknown[][], max: number): string[][] {
  return [columns.map(cellStr), ...rows.slice(0, Math.max(0, max)).map((r) => columns.map((_, i) => cellStr(r[i])))];
}

export function imageEl(rect: SlideRect, src: string, patch: Partial<SlideImage> = {}): SlideImage {
  return { id: uid('el'), kind: 'image', rect, src, fit: 'contain', ...patch };
}
export function tableEl(rect: SlideRect, cells: string[][], patch: Partial<SlideTable> = {}): SlideTable {
  return { id: uid('el'), kind: 'table', rect, cells, header: true, zebra: true, size: 34, ...patch };
}
/** Fit inside the slide's usable area keeping the picture's proportions. */
export function fitRect(imgW: number, imgH: number, maxW = 1400, maxH = 800, slideW = 1920, slideH = 1080): SlideRect {
  const s = Math.min(maxW / Math.max(1, imgW), maxH / Math.max(1, imgH));
  const w = Math.round(imgW * s), h = Math.round(imgH * s);
  return { x: Math.round((slideW - w) / 2), y: Math.round((slideH - h) / 2), w, h };
}

/** CSS for rotation, opacity and shadow of an element. */
export function fxStyle(e: ElFx): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  if (e.rot) out.transform = `rotate(${e.rot}deg)`;
  if (e.opacity !== undefined && e.opacity < 1) out.opacity = Math.max(0.05, e.opacity);
  if (e.shadow) out.filter = 'drop-shadow(0 8px 14px rgba(0,0,0,.35))';
  return out;
}

/** Footer line and number for slide `index` (0-based) of `total`; null when nothing is shown. */
export function footerFor(f: DeckFooter | undefined, index: number, total: number, fa = false): { text: string; num: string } | null {
  if (!f || (!f.text && !f.number)) return null;
  if (f.skipFirst && index === 0) return null;
  const n = index + 1;
  return { text: f.text, num: f.number ? (fa ? `${n.toLocaleString('fa-IR')} / ${total.toLocaleString('fa-IR')}` : `${n} / ${total}`) : '' };
}

/** Only web links, mail links and in-app anchors may be opened from a slide. */
export const safeLink = (u: string | undefined): string => (u && /^(https?:\/\/|mailto:|#)/i.test(u.trim()) ? u.trim() : '');
