// Ready-made apps and sections. They look at the real columns of the chosen data (names, number columns,
// categories, dates, images, relations) so the result is useful straight away instead of a generic mock-up.
import { defaultStyle, newBlock } from './appPage';
import type { AppData } from './appBuilder';
import type { AppMode, AppPage, AppSource, Block, BlockProps, BlockType, Lang } from './types';

export type TemplateKind = 'browser' | 'dashboard' | 'catalog' | 'kanban' | 'entry' | 'master' | 'landing';

export interface TemplateInfo {
  kind: TemplateKind;
  glyph: string;
  en: [string, string];
  fa: [string, string];
  needsData: boolean;
  live?: boolean;
}

export const TEMPLATES: TemplateInfo[] = [
  { kind: 'browser', glyph: '☷', en: ['Data browser', 'Search, filter and browse a table, export to CSV'], fa: ['مرورگر داده', 'جستجو، فیلتر و مرور جدول با خروجی CSV'], needsData: true },
  { kind: 'dashboard', glyph: '▥', en: ['Dashboard', 'KPI numbers, charts and a table'], fa: ['داشبورد', 'شاخص‌های عددی، نمودار و جدول'], needsData: true },
  { kind: 'catalog', glyph: '▦', en: ['Catalogue', 'Image/gallery cards with filters'], fa: ['کاتالوگ', 'کارت‌های گالری با فیلتر'], needsData: true },
  { kind: 'kanban', glyph: '☰', en: ['Kanban board', 'Cards in lanes by status (movable in live apps)'], fa: ['برد کانبان', 'کارت‌ها در ستون‌های وضعیت (در اپ زنده قابل جابه‌جایی)'], needsData: true },
  { kind: 'entry', glyph: '✎', en: ['Data entry', 'A form that adds rows to a table + latest records'], fa: ['ثبت داده', 'فرم افزودن ردیف به جدول + آخرین رکوردها'], needsData: true, live: true },
  { kind: 'master', glyph: '▤', en: ['Master – detail', 'Pick a record; see its details and related rows'], fa: ['اصلی – جزئیات', 'انتخاب رکورد؛ جزئیات و ردیف‌های مرتبط'], needsData: true },
  { kind: 'landing', glyph: '★', en: ['Landing page', 'Hero, features, FAQ and contact – no data needed'], fa: ['صفحهٔ معرفی', 'هیرو، ویژگی‌ها، پرسش‌وپاسخ و تماس (بدون داده)'], needsData: false },
];

const IDLIKE = /(^|[^a-z])(id|code|no)([^a-z]|$)|شناسه|کد|شماره/i;
const NAMEISH = /(name|title|label|نام|عنوان)/i;
const STATUSISH = /(status|state|stage|phase|وضعیت|مرحله|دسته|نوع|گروه|category)/i;

export interface Shape {
  title: string;
  idCol: string;
  nums: string[];
  cats: string[];
  status: string;
  date: string;
  image: string;
}

/** What the columns of a source look like: headline, numbers, categories, status, date and image columns. */
export function analyze(d: AppData | undefined): Shape {
  const out: Shape = { title: '', idCol: '', nums: [], cats: [], status: '', date: '', image: '' };
  if (!d) return out;
  const n = d.rows.length;
  d.cols.forEach((c, i) => {
    const ty = d.types[i];
    const vals = d.rows.slice(0, 500).map((r) => r[i]).filter((v) => v !== null && v !== undefined && v !== '');
    const distinct = new Set(vals.map(String)).size;
    if (IDLIKE.test(c) && (ty === 'integer' || ty === 'text') && !out.idCol && (distinct === vals.length || ty === 'integer')) out.idCol = c;
    if ((ty === 'date' || ty === 'jdate') && !out.date) out.date = c;
    if (!out.image && vals.length && vals.slice(0, 20).every((v) => /^(data:image\/|https?:\/\/\S+\.(png|jpe?g|webp|gif))/i.test(String(v)))) out.image = c;
    const hasLook = !!d.look?.[c];
    if ((ty === 'integer' || ty === 'real') && !IDLIKE.test(c) && !hasLook && !/(year|month|سال|ماه)/i.test(c)) out.nums.push(c);
    const low = distinct >= 2 && distinct <= 20 && (distinct < n * 0.7 || n <= 12);
    if (low && c !== out.image && (ty === 'text' || hasLook || ((ty === 'integer') && (IDLIKE.test(c) || /(year|month|سال|ماه)/i.test(c)) && !out.cats.includes(c)))) out.cats.push(c);
  });
  const texts = d.cols.filter((c, i) => d.types[i] === 'text' && !IDLIKE.test(c) && c !== out.image && !d.look?.[c]);
  out.title = texts.find((c) => NAMEISH.test(c)) ?? texts.find((c) => !out.cats.includes(c)) ?? texts[0] ?? d.cols[0] ?? '';
  out.cats = out.cats.filter((c) => c !== out.title);
  out.status = out.cats.find((c) => STATUSISH.test(c)) ?? out.cats[0] ?? '';
  return out;
}

export interface RelationLink {
  /** the source holding the foreign key */
  childId: string;
  childCol: string;
  masterId: string;
  masterCol: string;
}

export interface TplCtx {
  kind: TemplateKind;
  lang: Lang;
  title: string;
  mode: AppMode;
  sources: AppSource[];
  data: Record<string, AppData>;
  links?: RelationLink[];
}

class Maker {
  constructor(private lang: Lang, private src: string) {}
  mk(type: BlockType, p: BlockProps = {}, cols?: Block[][]): Block {
    const b = newBlock(type, this.src, this.lang);
    b.p = { ...b.p, ...p };
    if (cols) b.cols = cols;
    return b;
  }
  /** a row of equal columns holding one block each */
  row(items: Block[], gap = 14): Block {
    return this.mk('columns', { n: items.length, gap }, items.map((x) => [x]));
  }
}

const first = <T,>(a: T[], n: number) => a.slice(0, n);

/** A full page for a template, built from the real columns of the sources. */
export function templatePage(ctx: TplCtx): AppPage {
  const { lang, kind } = ctx;
  const fa = lang === 'fa';
  const L = (en: string, f: string) => (fa ? f : en);
  const main = ctx.sources[0];
  const sid = main?.id ?? '';
  const d = main ? ctx.data[main.id] : undefined;
  const sh = analyze(d);
  const m = new Maker(lang, sid);
  const header: Block[] = [m.mk('heading', { text: ctx.title, level: 'h1' })];
  const footer: Block[] = [m.mk('text', { text: L('Made with DadePira', 'ساخته‌شده با داده‌پیرا'), align: 'center', size: 's' })];
  let body: Block[] = [];
  const records = (p: BlockProps = {}) => m.mk('records', { layout: 'table', cols: [], pageSize: 20, sortCol: '', ...p });
  const statCount = (label = L('Records', 'تعداد رکورد')) => m.mk('stats', { op: 'count', label });
  const filters = () => (sh.cats.length ? [m.row(first(sh.cats, 3).map((c) => m.mk('filter', { col: c })))] : []);

  if (kind === 'landing') {
    const hero = m.mk('columns', { n: 1, gap: 0, bg: 'accent', pad: 'l' }, [[
      m.mk('heading', { text: ctx.title, level: 'h1', align: 'center' }),
      m.mk('text', { text: L('A short, clear sentence about what you offer and who it is for.', 'یک جملهٔ کوتاه و روشن دربارهٔ آنچه ارائه می‌دهید و برای چه کسی.'), align: 'center', size: 'l' }),
      m.mk('button', { label: L('Get started', 'شروع کنید'), href: '#contact', align: 'center' }),
    ]]);
    header.push(m.mk('nav', { items: L('Features|#features\nFAQ|#faq\nContact|#contact', 'ویژگی‌ها|#features\nپرسش‌ها|#faq\nتماس|#contact'), align: 'end' }));
    body = [hero, m.mk('spacer', { h: 12 }), m.row([
      m.mk('iconbox', { icon: '⚡', title: L('Fast', 'سریع'), text: L('Explain the first benefit in one line.', 'مزیت اول را در یک خط توضیح دهید.') }),
      m.mk('iconbox', { icon: '🔒', title: L('Private', 'خصوصی'), text: L('Explain the second benefit in one line.', 'مزیت دوم را در یک خط توضیح دهید.') }),
      m.mk('iconbox', { icon: '🎯', title: L('Simple', 'ساده'), text: L('Explain the third benefit in one line.', 'مزیت سوم را در یک خط توضیح دهید.') }),
    ]), m.mk('heading', { text: L('Frequently asked questions', 'پرسش‌های متداول'), level: 'h2', align: 'center' }), m.mk('accordion', {}), m.mk('callout', { title: L('Contact', 'تماس'), text: L('Write your phone number or e-mail here.', 'شماره تلفن یا ایمیل خود را اینجا بنویسید.'), tone: 'info' })];
    if (d) body.splice(2, 0, m.row([statCount(), ...first(sh.nums, 2).map((c) => m.mk('stats', { op: 'sum', col: c, label: c }))]));
    return { header, body, footer, style: { ...defaultStyle(), width: 'normal' } };
  }

  if (!d) return { header, body: [m.mk('text', { text: L('Add a data source in the Data tab.', 'در تب «داده» یک منبع داده اضافه کنید.') })], footer, style: defaultStyle() };

  if (kind === 'browser') {
    body = [m.mk('search'), ...filters(), m.row([statCount(), ...first(sh.nums, 1).map((c) => m.mk('stats', { op: 'sum', col: c, label: L('Total ', 'مجموع ') + c }))]), records({ canExport: true, titleCol: sh.title, detail: 'fields' })];
  } else if (kind === 'dashboard') {
    const kpis = [statCount(), ...first(sh.nums, 3).map((c) => m.mk('stats', { op: 'sum', col: c, label: L('Total ', 'مجموع ') + c }))];
    const charts: Block[] = [];
    if (sh.cats[0]) charts.push(m.mk('chart', { kind: 'hbar', xCol: sh.cats[0], yCol: '', title: L('Records by ', 'تعداد بر اساس ') + sh.cats[0] }));
    if (sh.date && sh.nums[0]) charts.push(m.mk('chart', { kind: 'line', xCol: sh.date, yCol: sh.nums[0], op: 'sum', sort: 'label', top: 30, title: sh.nums[0] + L(' over time', ' در طول زمان') }));
    else if (sh.cats[1] && sh.nums[0]) charts.push(m.mk('chart', { kind: 'bar', xCol: sh.cats[1], yCol: sh.nums[0], op: 'sum', title: sh.nums[0] + L(' by ', ' بر اساس ') + sh.cats[1] }));
    else if (sh.cats[1]) charts.push(m.mk('chart', { kind: 'donut', xCol: sh.cats[1], yCol: '', title: L('Share by ', 'سهم بر اساس ') + sh.cats[1] }));
    body = [...first(sh.cats, 2).map(() => null).length ? [m.row(first(sh.cats, 2).map((c) => m.mk('filter', { col: c })))] : [], m.row(kpis), ...(charts.length ? [m.row(charts)] : []), records({ pageSize: 10, canExport: true, titleCol: sh.title, detail: 'fields' })];
  } else if (kind === 'catalog') {
    body = [m.mk('search'), ...filters(), records({ layout: 'gallery', titleCol: sh.title, subtitleCol: sh.cats[0] ?? '', imageCol: sh.image, cols: first(sh.nums, 2), pageSize: 24, detail: 'fields', badgeCols: [] })];
  } else if (kind === 'kanban') {
    if (!sh.status) body = [m.mk('callout', { tone: 'warn', title: L('No category column', 'ستون دسته‌بندی پیدا نشد'), text: L('Pick the lane column in the block properties.', 'ستون ستون‌ها را در ویژگی‌های بلوک انتخاب کنید.') }), m.mk('kanban', { titleCol: sh.title })];
    else body = [m.mk('search'), m.mk('kanban', { groupCol: sh.status, titleCol: sh.title, subtitleCol: sh.cats.find((c) => c !== sh.status) ?? '', cols: first(sh.nums, 1), movable: ctx.mode === 'live' })];
  } else if (kind === 'entry') {
    const form = m.mk('form', { title: L('New record', 'ثبت رکورد جدید'), cols: [], required: [] });
    const right = [statCount(), records({ pageSize: 10, canDelete: true, titleCol: sh.title, detail: 'fields', sortCol: sh.idCol, sortDir: 'desc' })];
    body = [m.mk('columns', { n: 2, gap: 16 }, [[form], right])];
  } else if (kind === 'master') {
    const link = ctx.links?.find((l) => l.masterId === sid);
    const child = link ? ctx.sources.find((x) => x.id === link.childId) : undefined;
    const left = [m.mk('search'), records({ layout: 'list', titleCol: sh.title, subtitleCol: sh.cats[0] ?? '', cols: first(sh.nums, 1), detail: 'select', pageSize: 12, sortCol: sh.title })];
    const right: Block[] = [m.mk('detail', { title: '' })];
    if (child && link) {
      const cs = analyze(ctx.data[child.id]);
      const mc = new Maker(lang, child.id);
      const linkP = { linkSource: sid, linkMaster: link.masterCol, linkCol: link.childCol };
      right.push(mc.mk('heading', { text: child.name, level: 'h3' }));
      right.push(mc.row([mc.mk('stats', { op: 'count', label: L('Rows', 'تعداد'), ...linkP }), ...first(cs.nums, 1).map((c) => mc.mk('stats', { op: 'sum', col: c, label: L('Total ', 'مجموع ') + c, ...linkP }))]));
      right.push(mc.mk('records', { layout: 'table', cols: [], pageSize: 8, detail: 'fields', canExport: true, ...linkP }));
    }
    body = [m.mk('columns', { n: 2, gap: 18 }, [left, right])];
  }
  return { header, body, footer, style: defaultStyle() };
}

export type SectionKind = 'hero' | 'features' | 'kpis' | 'faq' | 'filters' | 'contact';

export const SECTIONS: { kind: SectionKind; en: string; fa: string; glyph: string }[] = [
  { kind: 'hero', en: 'Hero banner', fa: 'بنر هیرو', glyph: '▀' },
  { kind: 'features', en: '3 feature boxes', fa: 'سه کارت ویژگی', glyph: '★' },
  { kind: 'kpis', en: 'KPI numbers row', fa: 'ردیف شاخص‌ها', glyph: '#' },
  { kind: 'filters', en: 'Search + filters bar', fa: 'نوار جستجو و فیلتر', glyph: '⌕' },
  { kind: 'faq', en: 'FAQ', fa: 'پرسش‌وپاسخ', glyph: '≡' },
  { kind: 'contact', en: 'Contact strip', fa: 'نوار تماس', glyph: '✉' },
];

/** A ready-made group of blocks that can be dropped into any page. */
export function sectionBlocks(kind: SectionKind, sourceId: string, data: AppData | undefined, lang: Lang): Block[] {
  const fa = lang === 'fa';
  const L = (en: string, f: string) => (fa ? f : en);
  const m = new Maker(lang, sourceId);
  const sh = analyze(data);
  switch (kind) {
    case 'hero':
      return [m.mk('columns', { n: 1, gap: 0, bg: 'accent', pad: 'l' }, [[m.mk('heading', { text: L('Your headline', 'تیتر شما'), level: 'h1', align: 'center' }), m.mk('text', { text: L('A short supporting sentence.', 'یک جملهٔ کوتاه توضیحی.'), align: 'center', size: 'l' }), m.mk('button', { label: L('Call to action', 'اقدام کنید'), align: 'center' })]])];
    case 'features':
      return [m.row([m.mk('iconbox', { icon: '⚡', title: L('Fast', 'سریع') }), m.mk('iconbox', { icon: '🔒', title: L('Private', 'خصوصی') }), m.mk('iconbox', { icon: '🎯', title: L('Simple', 'ساده') })])];
    case 'kpis':
      if (!data) return [m.row([m.mk('stats', { label: L('Records', 'تعداد رکورد') }), m.mk('stats', { label: L('Records', 'تعداد رکورد') })])];
      return [m.row([m.mk('stats', { op: 'count', label: L('Records', 'تعداد رکورد') }), ...first(sh.nums, 3).map((c) => m.mk('stats', { op: 'sum', col: c, label: L('Total ', 'مجموع ') + c }))])];
    case 'filters':
      return [m.mk('search'), ...(sh.cats.length ? [m.row(first(sh.cats, 3).map((c) => m.mk('filter', { col: c })))] : [])];
    case 'faq':
      return [m.mk('heading', { text: L('Frequently asked questions', 'پرسش‌های متداول'), level: 'h2' }), m.mk('accordion')];
    case 'contact':
      return [m.mk('columns', { n: 2, gap: 16, bg: 'soft', pad: 'm' }, [[m.mk('heading', { text: L('Get in touch', 'تماس با ما'), level: 'h3' }), m.mk('text', { text: L('Phone, e-mail and address.', 'تلفن، ایمیل و نشانی.'), size: 's' })], [m.mk('button', { label: L('Send e-mail', 'ارسال ایمیل'), href: 'mailto:', align: 'end' })]])];
  }
}
