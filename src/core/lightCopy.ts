// A "light copy" is a second single-file page made from the full one: the chosen pages in the menu and, to save size,
// without the document editor and/or the data-analysis assistant. The data is always complete and the original is not touched.
import type { View } from '../store/store';

export const LIGHT_GROUPS = [
  { id: 'sheets', views: ['sheets'], en: 'Sheets (like Excel)', fa: 'برگه‌ها (مانند اکسل)' },
  { id: 'data', views: ['data', 'relations', 'query', 'forms', 'apps'], en: 'Tables, queries, forms and apps (like Access)', fa: 'جدول، پرسمان، فرم و اپ (مانند اکسس)' },
  { id: 'dashboard', views: ['dashboard'], en: 'Dashboards', fa: 'داشبورد' },
  { id: 'present', views: ['present'], en: 'Presentations', fa: 'ارائه' },
  { id: 'report', views: ['report'], en: 'Reports and documents (needs the editor)', fa: 'گزارش و سند (ویرایشگر لازم دارد)' },
  { id: 'analysis', views: ['surveys', 'analysis', 'decision'], en: 'Surveys, analysis and decisions', fa: 'نظرسنجی، تحلیل و تصمیم' },
] as const satisfies readonly { id: string; views: readonly View[]; en: string; fa: string }[];

export interface LightOptions {
  views: View[];
  editor: boolean;
  analyst: boolean;
}

const ID = 'dd-light';
const ANALYST = 'wd.data-analyst';

export function parseLight(text: string | null | undefined): LightOptions | null {
  try {
    const o = JSON.parse(text ?? '') as LightOptions;
    return Array.isArray(o.views) && o.views.length > 0 ? { views: o.views, editor: o.editor !== false, analyst: o.analyst !== false } : null;
  } catch {
    return null;
  }
}

/** The options of the page that is running, or null for a full copy. */
export function readLight(): LightOptions | null {
  return typeof document === 'undefined' ? null : parseLight(document.getElementById(ID)?.textContent);
}

// the tag names are put together at run time, so these patterns never match the app's own inlined code
const block = (id: string) => new RegExp(`(<script id="${id}"[^>]*>)([\\s\\S]*?)(</script>)`);

/** The page template with the unwanted parts removed and the choice recorded in it (so saving from the copy keeps it light). */
export function trimTemplate(template: string, o: LightOptions): string {
  let html = template.replace(block(ID), '');
  // the editor's small style sheet stays: filled forms use it for display and printing
  if (!o.editor) html = html.replace(block('dd-wd-js'), '').replace(block('dd-wd-plugins'), '');
  else if (!o.analyst) {
    html = html.replace(block('dd-wd-plugins'), (all, open: string, json: string, close: string) => {
      try {
        const left = (JSON.parse(json) as { id?: string }[]).filter((p) => p.id !== ANALYST);
        return open + JSON.stringify(left).replace(/</g, '\\u003c') + close;
      } catch {
        return all;
      }
    });
  }
  const marker = '<div id="root"></div>';
  const tag = `<script id="${ID}" type="application/json">${JSON.stringify({ ...o, analyst: o.editor && o.analyst })}</script>`;
  return html.replace(marker, () => tag + marker);
}
