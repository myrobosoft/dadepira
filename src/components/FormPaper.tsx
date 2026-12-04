import { useMemo } from 'react';
import { sanitizeHtml } from '../core/sanitizeHtml';



/** Page setup as saved by the word editor (millimetres / points). Missing values fall back to A4. */
export interface PageSetup {
  w: number;
  h: number;
  margin: number;
  font: string;
  fontSize: number;
  lineHeight: number;
  dir: 'rtl' | 'ltr';
}

export function pageSetup(page: unknown, fallbackDir: 'rtl' | 'ltr'): PageSetup {
  const p = (page && typeof page === 'object' ? page : {}) as Record<string, unknown>;
  const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : d);
  return {
    w: num(p.w, 210),
    h: num(p.h, 297),
    margin: num(p.margin, 25),
    font: typeof p.font === 'string' && p.font ? p.font : 'Vazirmatn',
    fontSize: num(p.fontSize, 12),
    lineHeight: num(p.lineHeight, 1.9),
    dir: p.dir === 'ltr' || p.dir === 'rtl' ? p.dir : fallbackDir,
  };
}

/** One filled record laid out like the page it was designed on. */
export function FormPaper({ html, setup, print = false }: { html: string; setup: PageSetup; print?: boolean }) {
  const safeHtml = useMemo(() => sanitizeHtml(html), [html]);
  return (
    <div
      className={print ? 'form-paper print' : 'form-paper'}
      dir={setup.dir}
      style={{
        width: `${setup.w}mm`,
        minHeight: `${setup.h}mm`,
        padding: `${setup.margin}mm`,
        fontFamily: `'${setup.font}', Vazirmatn, Inter, sans-serif`,
        fontSize: `${setup.fontSize}pt`,
        lineHeight: setup.lineHeight,
      }}
      // Templates can come from imported project files, so the markup is sanitised first.
      dangerouslySetInnerHTML={{ __html: safeHtml }}
    />
  );
}
