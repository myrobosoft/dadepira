import { isTauri, saveBytesNative } from '../core/tauri';
import type { Table } from '../core/types';
import { diagramPrintHtml, pageSvgs } from '../core/diagramExport';

export function saveBlob(blob: Blob, name: string) {
  if (isTauri()) {
    void blob.arrayBuffer().then((b) => saveBytesNative(name, new Uint8Array(b))).catch(() => undefined);
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 200);
}

const stem = (_n: string, i: number, many: boolean) => 'flowchart' + (many ? `-${i + 1}` : '');

/** One SVG file per page (a single page → `flowchart.svg`). */
export function exportSvgPages(code: string, fa = false, tables?: Table[]) {
  const ps = pageSvgs(code, fa, tables);
  ps.forEach((p, i) => saveBlob(new Blob([p.svg], { type: 'image/svg+xml' }), stem(p.name, i, ps.length > 1) + '.svg'));
}

/** One 2× PNG per page. */
export function exportPngPages(code: string, fa = false, tables?: Table[]) {
  const ps = pageSvgs(code, fa, tables);
  ps.forEach((p, i) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = (p.w || 800) * 2; c.height = (p.h || 600) * 2;
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      c.toBlob((b) => b && saveBlob(b, stem(p.name, i, ps.length > 1) + '.png'), 'image/png');
    };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(p.svg);
  });
}

/** Print dialog for all pages (choose "Save as PDF"), through a hidden frame so the app stays untouched. */
export function printPages(code: string, fa = false, tables?: Table[]) {
  const f = document.createElement('iframe');
  f.setAttribute('aria-hidden', 'true');
  f.style.cssText = 'position:fixed;left:-20000px;top:0;width:1200px;height:800px;border:0';
  f.srcdoc = diagramPrintHtml(code, { fa, tables });
  f.onload = () => {
    try { f.contentWindow?.focus(); f.contentWindow?.print(); } catch { /* ignore */ }
    setTimeout(() => f.remove(), 60000);
  };
  document.body.appendChild(f);
}
