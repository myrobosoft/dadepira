/**
 * A diagram document can hold several pages. In the text format every page after the first starts with a
 * marker line `%%% page <name>`; the text before the first marker is page 1. Readers that know nothing about
 * pages (slides, reports, the plain parser) only see page 1 — see `firstPage`.
 */
export interface DiagramPage { name: string; code: string }

const MARK = /^\s*%%%\s*page\b[ \t]*(.*)$/;

/** Marker lines never contain `;` (it separates statements) or line breaks. */
const cleanName = (s: string) => s.replace(/[;\r\n]/g, ' ').replace(/\s+/g, ' ').trim();

export const defaultPageName = (i: number, fa = false) => (fa ? `صفحه ${i + 1}` : `Page ${i + 1}`);

export function hasPages(code: string): boolean {
  return /(^|\n)\s*%%%\s*page\b/.test(code);
}

export function splitPages(code: string): DiagramPage[] {
  if (!hasPages(code)) return [{ name: '', code }];
  const pages: DiagramPage[] = [];
  let cur: { name: string; lines: string[] } = { name: '', lines: [] };
  let started = false;
  for (const line of code.split(/\r?\n/)) {
    const m = MARK.exec(line);
    if (m) {
      // A marker on the very first line only names page 1; otherwise it opens the next page.
      if (started || cur.lines.some((l) => l.trim())) pages.push({ name: cur.name, code: cur.lines.join('\n').trim() });
      cur = { name: cleanName(m[1]), lines: [] };
      started = true;
    } else cur.lines.push(line);
  }
  pages.push({ name: cur.name, code: cur.lines.join('\n').trim() });
  return pages;
}

export function joinPages(pages: DiagramPage[]): string {
  if (pages.length <= 1 && !pages[0]?.name) return pages[0]?.code ?? '';
  return pages.map((p, i) => `%%% page ${cleanName(p.name) || defaultPageName(i)}\n${p.code.trim()}`).join('\n');
}

/** Page 1 only — what a reader that does not know about pages should draw. */
export function firstPage(code: string): string {
  return hasPages(code) ? splitPages(code)[0].code : code;
}

export const BLANK_PAGE = 'flowchart TD\n';
