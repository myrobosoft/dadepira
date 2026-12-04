import { defaultShape } from './shapes';
// The page model of an app: header / body / footer, each a list of blocks (columns hold nested blocks).
// Everything here is pure so it can be tested without a browser.
import { SAMPLE_DIAGRAM } from './diagram';
import type { AppDef, AppMode, AppPage, AppPageStyle, AppRegion, AppSource, Block, BlockProps, BlockType, Lang, QueryDef } from './types';

import { fontFamily, isDark, mix } from './deckThemes';
import type { DeckTheme } from './types';

export const APP_DEFAULT_ACCENT = '#2563eb';

/**
 * The app style that matches a presentation theme: accent, text and surface colours, fonts and the light/dark scheme.
 * On a slide the app background is transparent so the slide's own background and decoration show through.
 */
export function styleFromDeckTheme(base: AppPageStyle, th: DeckTheme, onSlide: boolean, hostDark = false): AppPageStyle {
  const dark = isDark(th.surface);
  const bg = onSlide ? 'transparent' : th.bg.kind === 'solid' ? th.bg.color : mix(th.bg.from, th.bg.to, 0.5);
  return {
    ...base,
    accent: /^#[0-9a-f]{6}$/i.test(th.accent) ? th.accent : base.accent,
    theme: dark ? 'dark' : 'light',
    // inside DadePira the frame must use the host's colour scheme, otherwise the browser paints it opaque
    scheme: onSlide ? (hostDark ? 'dark' : 'light') : dark ? 'dark' : 'light',
    colors: { bg, surface: th.surface, text: th.text, border: mix(th.surface, th.text, dark ? 0.22 : 0.14) },
    fontStack: fontFamily(th.fontBody),
    fontTitle: fontFamily(th.fontTitle),
    headerBg: base.headerBg === 'dark' ? 'surface' : base.headerBg,
    footerBg: base.footerBg === 'dark' ? 'surface' : base.footerBg,
  };
}

/** Palette groups, in display order: [English, Persian, block types]. */
export const BLOCK_GROUPS: [string, string, BlockType[]][] = [
  ['Content', 'محتوا', ['heading', 'text', 'image', 'button', 'nav', 'callout', 'iconbox', 'accordion', 'diagram', 'shape']],
  ['Layout', 'چیدمان', ['columns', 'tabs', 'divider', 'spacer']],
  ['Code', 'کد', ['macro']],
  ['Data', 'داده', ['search', 'filter', 'stats', 'progress', 'chart', 'records', 'kanban', 'detail', 'form']],
];
export const BLOCK_TYPES: BlockType[] = BLOCK_GROUPS.flatMap((g) => g[2]);

/** [English, Persian, glyph] */
export const BLOCK_INFO: Record<BlockType, [string, string, string]> = {
  heading: ['Heading', 'عنوان', 'H'],
  text: ['Text', 'متن', '¶'],
  image: ['Image', 'تصویر', '▣'],
  button: ['Button', 'دکمه', '▭'],
  nav: ['Menu links', 'منوی پیوندها', '☰'],
  divider: ['Divider', 'خط جداکننده', '―'],
  spacer: ['Spacer', 'فاصله', '↕'],
  columns: ['Columns', 'ستون‌ها', '▥'],
  search: ['Search box', 'جستجو', '⌕'],
  filter: ['Filter', 'فیلتر', '▾'],
  stats: ['Number / stat', 'عدد و آمار', '#'],
  records: ['Data list', 'لیست داده', '☷'],
  form: ['Entry form', 'فرم ثبت داده', '✎'],
  tabs: ['Tabs', 'تب‌ها', '⊟'],
  callout: ['Callout', 'هشدار / نکته', '!'],
  iconbox: ['Icon box', 'کارت آیکن‌دار', '★'],
  accordion: ['FAQ / accordion', 'پرسش‌وپاسخ', '≡'],
  diagram: ['Flowchart', 'فلوچارت', '⛓'],
  shape: ['Shape', 'شکل', '◇'],
  macro: ['Macro (code)', 'ماکرو (کد)', 'ƒ'],
  progress: ['Progress bar', 'نوار پیشرفت', '▰'],
  chart: ['Chart', 'نمودار', '▥'],
  kanban: ['Kanban board', 'برد کانبان', '☰'],
  detail: ['Record detail', 'جزئیات رکورد', '▤'],
};

export function bid(): string {
  return 'b' + Math.random().toString(36).slice(2, 9);
}

export function defaultStyle(): AppPageStyle {
  return { accent: APP_DEFAULT_ACCENT, theme: 'auto', font: 'system', radius: 12, width: 'normal', headerBg: 'surface', footerBg: 'surface', css: '' };
}

export function newBlock(type: BlockType, sourceId: string, lang: Lang): Block {
  const fa = lang === 'fa';
  const L = (en: string, faText: string) => (fa ? faText : en);
  const base: BlockProps = { pad: 's', bg: 'none' };
  let p: BlockProps = {};
  let cols: Block[][] | undefined;
  switch (type) {
    case 'heading': p = { text: L('Heading', 'عنوان'), level: 'h2', align: 'start' }; break;
    case 'text': p = { text: L('Write something here.', 'اینجا متن بنویسید.'), align: 'start', size: 'm' }; break;
    case 'image': p = { src: '', alt: '', height: 220, fit: 'cover', round: 0 }; break;
    case 'button': p = { label: L('Button', 'دکمه'), href: '#', variant: 'solid', align: 'start' }; break;
    case 'nav': p = { items: L('Home|#\nContact|#', 'خانه|#\nتماس|#'), align: 'end', auto: false }; break;
    case 'divider': break;
    case 'spacer': p = { h: 24 }; break;
    case 'columns': p = { n: 2, gap: 16 }; cols = [[], []]; break;
    case 'search': p = { source: sourceId, placeholder: L('Search…', 'جستجو…'), cols: [] }; break;
    case 'filter': p = { source: sourceId, col: '', label: '' }; break;
    case 'stats': p = { source: sourceId, op: 'count', col: '', label: L('Records', 'تعداد رکورد'), prefix: '', suffix: '' }; break;
    case 'records': p = { source: sourceId, layout: 'table', cols: [], titleCol: '', subtitleCol: '', imageCol: '', detail: 'fields', detailCols: [], formId: '', sortCol: '', sortDir: 'asc', pageSize: 25, canDelete: false, canExport: false, badgeCols: [], linkSource: '', linkMaster: '', linkCol: '' }; break;
    case 'macro': p = { label: L('Run', 'اجرا'), variant: 'solid', align: 'start', run: 'click', macro: MACRO_SAMPLE }; break;
    case 'shape': { const d = defaultShape('round'); p = { type: d.type, fill: d.fill, stroke: d.stroke, strokeW: d.strokeW, opacity: d.opacity, width: 320, height: 180, align: 'center' }; break; }
    case 'diagram': p = { code: SAMPLE_DIAGRAM, height: 380, title: '' }; break;
    case 'callout': p = { title: L('Note', 'نکته'), text: L('Something worth knowing.', 'نکتهٔ قابل توجه.'), tone: 'info' }; break;
    case 'iconbox': p = { icon: '★', title: L('Feature', 'ویژگی'), text: L('Short description of this feature.', 'توضیح کوتاه دربارهٔ این ویژگی.'), align: 'center' }; break;
    case 'accordion': p = { items: L('What is this?|A short answer.\nHow does it work?|Another answer.', 'این چیست؟|یک پاسخ کوتاه.\nچطور کار می‌کند؟|پاسخ دیگر.') }; break;
    case 'tabs': p = { titles: L('Tab 1\nTab 2', 'تب ۱\nتب ۲') }; cols = [[], []]; break;
    case 'progress': p = { source: sourceId, op: 'count', col: '', label: L('Progress', 'پیشرفت'), target: 100, suffix: '' }; break;
    case 'chart': p = { source: sourceId, kind: 'bar', xCol: '', yCol: '', op: 'count', title: L('Chart', 'نمودار'), top: 10, height: 260, sort: 'value' }; break;
    case 'kanban': p = { source: sourceId, groupCol: '', titleCol: '', subtitleCol: '', cols: [], movable: true }; break;
    case 'detail': p = { source: sourceId, cols: [], title: '', emptyText: L('Select a record to see its details.', 'برای دیدن جزئیات، یک رکورد را انتخاب کنید.') }; break;
    case 'form': p = { source: sourceId, cols: [], title: L('New record', 'ثبت رکورد جدید'), submitLabel: L('Save', 'ذخیره'), successText: L('Saved.', 'ذخیره شد.'), required: [] }; break;
  }
  const b: Block = { id: bid(), type, p: { ...base, ...p } };
  if (cols) b.cols = cols;
  return b;
}

/** A sensible first page for a new app: title, a search box, a count and a table of the first source. */
export function defaultPage(title: string, sourceId: string, lang: Lang, mode: AppMode): AppPage {
  const mk = (t: BlockType, p: BlockProps = {}) => {
    const b = newBlock(t, sourceId, lang);
    b.p = { ...b.p, ...p };
    return b;
  };
  const body: Block[] = sourceId
    ? [mk('search'), mk('stats'), mk('records')]
    : [mk('text', { text: lang === 'fa' ? 'یک منبع داده اضافه کنید و بلوک‌ها را بچینید.' : 'Add a data source and arrange blocks here.' })];
  if (sourceId && mode === 'live') body.push(mk('form'));
  return {
    header: [mk('heading', { text: title, level: 'h1' })],
    body,
    footer: [mk('text', { text: lang === 'fa' ? 'ساخته‌شده با داده‌پیرا' : 'Made with DadePira', align: 'center', size: 's' })],
    style: defaultStyle(),
  };
}

export function emptyApp(id: string, name: string, lang: Lang, mode: AppMode = 'static', source?: AppSource): AppDef {
  return { id, name, lang, mode, sources: source ? [source] : [], page: defaultPage(name, source?.id ?? '', lang, mode) };
}

/** Old (phone-book style) apps become a page: title, search, filters and a list with a detail view. */
export function migrateApp(app: AppDef, queries: QueryDef[] = []): AppDef {
  if (app.page && app.sources) return app;
  const lang = app.lang;
  const q = app.queryId ? queries.find((x) => x.id === app.queryId) : undefined;
  const sources: AppSource[] = app.queryId ? [{ id: 's1', name: q?.name ?? app.name, kind: 'query', ref: app.queryId }] : [];
  const sid = sources[0]?.id ?? '';
  const mk = (t: BlockType, p: BlockProps = {}) => {
    const b = newBlock(t, sid, lang);
    b.p = { ...b.p, ...p };
    return b;
  };
  const body: Block[] = [];
  if (sid) {
    body.push(mk('search', { cols: app.searchCols ?? [] }));
    for (const c of (app.facetCols ?? []).slice(0, 3)) body.push(mk('filter', { col: c }));
    body.push(
      mk('records', {
        layout: 'list',
        titleCol: app.titleCol ?? '',
        subtitleCol: app.subtitleCol ?? '',
        cols: app.metaCols ?? [],
        detail: app.detailMode === 'form' && app.formId ? 'form' : 'fields',
        formId: app.formId ?? '',
        detailCols: app.detailCols ?? [],
        sortCol: app.sortCol ?? '',
      }),
    );
  }
  const header: Block[] = [mk('heading', { text: app.title || app.name, level: 'h1' })];
  if (app.subtitle) header.push(mk('text', { text: app.subtitle, size: 's' }));
  const page: AppPage = { header, body, footer: [], style: { ...defaultStyle(), accent: app.accent ?? APP_DEFAULT_ACCENT, theme: app.theme ?? 'auto' } };
  return { id: app.id, name: app.name, lang, mode: 'static', sources, page };
}

// ---------------------------------------------------------------- tree operations

export type Loc = { region: AppRegion } | { parent: string; col: number };

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

function listAt(page: AppPage, loc: Loc): Block[] | null {
  if ('region' in loc) return page[loc.region];
  const b = getBlock(page, loc.parent);
  return b?.cols?.[loc.col] ?? null;
}

export function getBlock(page: AppPage, id: string): Block | null {
  const walk = (list: Block[]): Block | null => {
    for (const b of list) {
      if (b.id === id) return b;
      for (const c of b.cols ?? []) {
        const f = walk(c);
        if (f) return f;
      }
    }
    return null;
  };
  return walk(page.header) ?? walk(page.body) ?? walk(page.footer);
}

/** Where a block lives: its list and index. */
export function locate(page: AppPage, id: string): { loc: Loc; index: number } | null {
  const walk = (list: Block[], loc: Loc): { loc: Loc; index: number } | null => {
    for (let i = 0; i < list.length; i++) {
      if (list[i].id === id) return { loc, index: i };
      const b = list[i];
      for (let c = 0; c < (b.cols?.length ?? 0); c++) {
        const f = walk(b.cols![c], { parent: b.id, col: c });
        if (f) return f;
      }
    }
    return null;
  };
  for (const r of ['header', 'body', 'footer'] as AppRegion[]) {
    const f = walk(page[r], { region: r });
    if (f) return f;
  }
  return null;
}

function isInside(block: Block, id: string): boolean {
  return (block.cols ?? []).some((c) => c.some((b) => b.id === id || isInside(b, id)));
}

export function insertBlock(page: AppPage, block: Block, loc: Loc, index?: number): AppPage {
  const next = clone(page);
  const list = listAt(next, loc);
  if (!list) return page;
  list.splice(index === undefined ? list.length : Math.max(0, Math.min(index, list.length)), 0, clone(block));
  return next;
}

export function removeBlock(page: AppPage, id: string): AppPage {
  const next = clone(page);
  const at = locate(next, id);
  if (!at) return page;
  listAt(next, at.loc)!.splice(at.index, 1);
  return next;
}

export function moveBlock(page: AppPage, id: string, loc: Loc, index?: number): AppPage {
  const b = getBlock(page, id);
  const from = locate(page, id);
  if (!b || !from) return page;
  if ('parent' in loc && (loc.parent === id || isInside(b, loc.parent))) return page;
  let at = index;
  const sameList = JSON.stringify(from.loc) === JSON.stringify(loc);
  if (sameList && at !== undefined && from.index < at) at -= 1;
  const without = removeBlock(page, id);
  return insertBlock(without, b, loc, at);
}

function reId(b: Block): Block {
  return { ...b, id: bid(), p: { ...b.p }, cols: b.cols?.map((c) => c.map(reId)) };
}

export function duplicateBlock(page: AppPage, id: string): { page: AppPage; id: string } {
  const b = getBlock(page, id);
  const at = locate(page, id);
  if (!b || !at) return { page, id };
  const copy = reId(clone(b));
  return { page: insertBlock(page, copy, at.loc, at.index + 1), id: copy.id };
}

export function updateBlock(page: AppPage, id: string, patch: BlockProps): AppPage {
  const next = clone(page);
  const b = getBlock(next, id);
  if (!b) return page;
  b.p = { ...b.p, ...patch };
  if (b.type === 'columns' && typeof patch.n === 'number') {
    const n = Math.max(1, Math.min(4, Math.round(patch.n)));
    b.p.n = n;
    const cols = b.cols ?? [];
    while (cols.length < n) cols.push([]);
    // blocks of removed columns are kept: they move into the last remaining column
    while (cols.length > n) cols[n - 1].push(...cols.pop()!);
    b.cols = cols;
  }
  if (b.type === 'tabs' && typeof patch.titles === 'string') {
    const n = Math.max(1, Math.min(6, patch.titles.split('\n').filter((x) => x.trim()).length || 1));
    const cols = b.cols ?? [];
    while (cols.length < n) cols.push([]);
    while (cols.length > n) cols[n - 1].push(...cols.pop()!);
    b.cols = cols;
  }
  return next;
}

/** Calls fn for every block, depth first. */
export function eachBlock(page: AppPage, fn: (b: Block) => void): void {
  const walk = (list: Block[]) => list.forEach((b) => { fn(b); (b.cols ?? []).forEach(walk); });
  walk(page.header); walk(page.body); walk(page.footer);
  for (const p of page.pages ?? []) walk(p.body);
}

// ---------------------------------------------------------------- pages

export const HOME = 'home';

/** All pages in order: the first is the one stored in `body`. */
export function pageEntries(page: AppPage, lang: Lang): { id: string; name: string }[] {
  return [{ id: HOME, name: page.homeName?.trim() || (lang === 'fa' ? 'خانه' : 'Home') }, ...(page.pages ?? []).map((p) => ({ id: p.id, name: p.name }))];
}

/** The page the designer edits: header, footer and style plus the body of page `id` (as `body`). */
export function viewPage(page: AppPage, id: string): AppPage {
  const sub = id === HOME ? undefined : page.pages?.find((p) => p.id === id);
  return sub ? { ...page, body: sub.body } : page;
}

/** Writes an edited view of page `id` back into the whole page. */
export function commitPage(full: AppPage, edited: AppPage, id: string): AppPage {
  const sub = id === HOME ? undefined : full.pages?.find((p) => p.id === id);
  if (!sub) return { ...edited, pages: full.pages, homeName: full.homeName };
  return { ...edited, body: full.body, homeName: full.homeName, pages: (full.pages ?? []).map((p) => (p.id === id ? { ...p, body: edited.body } : p)) };
}

export function addPage(page: AppPage, name: string, body: Block[]): { page: AppPage; id: string } {
  const ids = new Set((page.pages ?? []).map((p) => p.id));
  let n = ids.size + 2;
  while (ids.has('p' + n)) n++;
  const id = 'p' + n;
  return { page: { ...page, pages: [...(page.pages ?? []), { id, name, body }] }, id };
}

export function removePage(page: AppPage, id: string): AppPage {
  return { ...page, pages: (page.pages ?? []).filter((p) => p.id !== id) };
}

export function renamePage(page: AppPage, id: string, name: string): AppPage {
  if (id === HOME) return { ...page, homeName: name };
  return { ...page, pages: (page.pages ?? []).map((p) => (p.id === id ? { ...p, name } : p)) };
}

/** Moves a further page one step (the first page stays first). */
export function movePage(page: AppPage, id: string, dir: -1 | 1): AppPage {
  const list = [...(page.pages ?? [])];
  const i = list.findIndex((p) => p.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return page;
  [list[i], list[j]] = [list[j], list[i]];
  return { ...page, pages: list };
}

export function copyBlocks(blocks: Block[]): Block[] {
  return blocks.map((b) => reId(clone(b)));
}

/** Ids of the sources used by at least one block. */
/** Starter code of a new macro block. */
export const MACRO_SAMPLE = "async (app) => {\n  // app.rows('Source') → rows as objects · app.view('Source') → rows after filters/search\n  // app.selected('Source') · app.filter('Source', 'col', value) · app.insert / update / remove (inside DadePira)\n  const rows = app.rows(app.sources()[0].name);\n  return { rows: rows.length };\n}";

/** True when a block runs custom code (a macro block, or a button with a macro). */
export const hasMacro = (b: Block) => (b.type === 'macro' || b.type === 'button') && typeof b.p.macro === 'string' && b.p.macro.trim() !== '';

/** Sources the app needs embedded. Macros may read any source of the app, so they pull in all of `all`. */
export function usedSources(page: AppPage, all: string[] = []): Set<string> {
  const out = new Set<string>();
  eachBlock(page, (b) => {
    if (hasMacro(b)) all.forEach((x) => out.add(x));
    if (typeof b.p.source === 'string' && b.p.source) out.add(b.p.source);
    if (typeof b.p.linkSource === 'string' && b.p.linkSource) out.add(b.p.linkSource);
  });
  return out;
}

/** True when the page has an entry form (only meaningful for live apps). */
export function hasForm(page: AppPage): boolean {
  let f = false;
  eachBlock(page, (b) => { if (b.type === 'form') f = true; });
  return f;
}
