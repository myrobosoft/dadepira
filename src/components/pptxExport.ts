import { diagramSvgFile } from '../core/diagram';
import { splitPages } from '../core/diagramPages';
import { resolveTheme } from '../core/deckThemes';
import { downloadBytes } from '../core/exporters';
import { presentationToPptx } from '../core/pptx';
import { getState } from '../store/store';
import type { DeckTheme, Presentation } from '../core/types';

/** SVG text → PNG bytes (2× size) using the browser's canvas. */
async function svgToPng(svg: string, w: number, h: number): Promise<Uint8Array | null> {
  try {
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('svg')); i.src = url; });
    const k = 2;
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    const g = c.getContext('2d')!;
    g.scale(k, k);
    g.drawImage(img, 0, 0, w, h);
    URL.revokeObjectURL(url);
    const blob = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/png'));
    return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
  } catch { return null; }
}

/** Saves the deck as a PowerPoint file. Flowcharts are drawn as pictures; charts and apps stay as marked empty boxes. */
export async function exportPptx(pres: Presentation, customThemes: DeckTheme[], fa: boolean): Promise<void> {
  const th = resolveTheme(pres.slides[0]?.theme ?? 'plain', customThemes);
  const pictures = new Map<string, Uint8Array>();
  for (const s of pres.slides) {
    const t = resolveTheme(s.theme, customThemes);
    for (const el of s.elements) {
      if (el.kind !== 'diagram') continue;
      const svg = diagramSvgFile((splitPages(el.code)[el.page ?? 0] ?? splitPages(el.code)[0]).code, { node: t.surface, stroke: t.border, text: t.text, line: t.text3, accent: t.accent, bg: t.surface }, getState().tables);
      const m = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg);
      const png = m ? await svgToPng(svg, Number(m[1]), Number(m[2])) : null;
      if (png) pictures.set(el.id, png);
    }
  }
  const bytes = presentationToPptx(pres, { theme: th, pictures, fa });
  downloadBytes(`${pres.name.replace(/[\\/:*?"<>|]+/g, '_') || 'presentation'}.pptx`, bytes, 'application/vnd.openxmlformats-officedocument.presentationml.presentation');
}
