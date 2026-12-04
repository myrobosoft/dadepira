import { DIAGRAM_PRINT_COLORS, diagramSvgFile } from './diagram';
import { defaultPageName, splitPages } from './diagramPages';
import type { Table } from './types';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** One standalone SVG per page (empty pages are skipped). */
export function pageSvgs(code: string, fa = false, tables?: Table[]): { name: string; svg: string; w: number; h: number }[] {
  return splitPages(code).map((p, i) => {
    const svg = diagramSvgFile(p.code, DIAGRAM_PRINT_COLORS, tables);
    const m = /width="(\d+)" height="(\d+)"/.exec(svg);
    return { name: p.name || defaultPageName(i, fa), svg, w: m ? +m[1] : 0, h: m ? +m[2] : 0 };
  }).filter((p) => p.svg);
}

/** A printable HTML document, one diagram page per sheet (landscape for wide charts) — open it and print / "Save as PDF". */
export function diagramPrintHtml(code: string, opts: { title?: string; fa?: boolean; tables?: Table[] } = {}): string {
  const fa = !!opts.fa;
  const pages = pageSvgs(code, fa, opts.tables);
  const body = pages.map((p, i) => `<section class="pg${i === pages.length - 1 ? ' last' : ''}"><h2>${esc(p.name)}</h2><div class="fig">${p.svg.replace(/ width="\d+" height="\d+"/, ' style="max-width:100%;max-height:170mm;width:auto;height:auto"')}</div></section>`).join('');
  return `<!doctype html><html lang="${fa ? 'fa' : 'en'}" dir="${fa ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><title>${esc(opts.title || (fa ? 'نمودار' : 'Diagram'))}</title><style>@page{size:A4 landscape;margin:12mm}html,body{margin:0;font-family:Vazirmatn,Tahoma,Arial,sans-serif;color:#0f172a}.pg{page-break-after:always;break-after:page}.pg.last{page-break-after:auto;break-after:auto}h2{font-size:14px;margin:0 0 8px;color:#475569}.fig{text-align:center}</style></head><body>${body}</body></html>`;
}
