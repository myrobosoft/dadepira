// "Open PowerPoint": pick a .pptx, turn it into a new presentation and say what could not be brought over.
import { useRef } from 'react';
import { importPptx, type Skipped } from '../core/pptxImport';
import { fileToDataUrl } from '../core/imageData';
import { newPresentationFromDeck, toast } from '../store/actions';
import { getState } from '../store/store';
import type { Slide } from '../core/types';

const MAX_BYTES = 80 * 1024 * 1024;
const WHAT: Record<keyof Skipped, [string, string]> = { chart: ['charts', 'نمودار'], smartart: ['SmartArt', 'SmartArt'], picture: ['pictures', 'تصویر'], media: ['video/audio', 'ویدیو/صدا'], background: ['backgrounds', 'پس‌زمینه'], other: ['other objects', 'شیء دیگر'] };

/** Big pictures are scaled down like pictures added by hand, so the project stays small enough to save. */
async function shrink(slides: Slide[]): Promise<void> {
  for (const s of slides) for (const el of s.elements) {
    if (el.kind !== 'image' || el.src.length < 400_000) continue;
    const [head, body] = el.src.split(',');
    const bytes = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
    const small = await fileToDataUrl(new Blob([bytes], { type: head.slice(5, head.indexOf(';')) }));
    if (small && small.length < el.src.length) el.src = small;
  }
}

async function open(file: File): Promise<boolean> {
  const fa = getState().lang === 'fa';
  if (file.size > MAX_BYTES) { toast('error', fa ? 'این فایل بزرگ‌تر از ۸۰ مگابایت است.' : 'This file is larger than 80 MB.'); return false; }
  try {
    const { slides, skipped } = await importPptx(await file.arrayBuffer());
    await shrink(slides);
    newPresentationFromDeck(file.name.replace(/\.pptx$/i, ''), { slides, master: [] });
    const left = (Object.keys(skipped) as (keyof Skipped)[]).map((k) => `${skipped[k]} ${WHAT[k][fa ? 1 : 0]}`);
    toast(left.length ? 'info' : 'success', (fa ? `${slides.length} اسلاید باز شد.` : `${slides.length} slides opened.`) + (left.length ? (fa ? ` منتقل نشد: ${left.join('، ')}.` : ` Not brought over: ${left.join(', ')}.`) : ''), left.length ? 9000 : 4000);
    return true;
  } catch {
    toast('error', fa ? 'این فایل PowerPoint (.pptx) باز نشد. فایل‌های قدیمی .ppt یا رمزدار پشتیبانی نمی‌شوند.' : 'Could not open this PowerPoint (.pptx) file. Old .ppt and password-protected files are not supported.', 9000);
    return false;
  }
}

/** `input` must be rendered somewhere; `pick` opens the file chooser. */
export function usePptxOpen(onOpened: () => void) {
  const ref = useRef<HTMLInputElement>(null);
  const input = (
    <input ref={ref} type="file" accept=".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation" hidden data-testid="pptx-file"
      onChange={(e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (file) void open(file).then((ok) => { if (ok) onOpened(); });
      }} />
  );
  return { input, pick: () => ref.current?.click() };
}
