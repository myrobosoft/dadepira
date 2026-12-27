import { UndoBar } from '../components/UndoBar';
import { useEffect, useMemo, useState } from 'react';
import { AppFrame } from '../components/appdesigner/AppFrame';
import { Inspector } from '../components/appdesigner/Inspector';
import { DRAG_NEW, Layers } from '../components/appdesigner/Layers';
import { Icon } from '../components/Icon';
import { RibbonAside, RibbonBtn, RibbonGroup, RibbonTab } from '../components/AppRibbon';
import { PanelToggle, usePanelClasses } from '../components/PanelToggle';
import { useSx } from '../components/sheet/sxText';
import { estimateAppBytes, buildAppHtml } from '../core/appBuilder';
import { SECTIONS, sectionBlocks } from '../core/appTemplates';
import type { SectionKind } from '../core/appTemplates';
import { BLOCK_GROUPS, BLOCK_INFO, HOME, addPage, commitPage, copyBlocks, getBlock, insertBlock, locate, moveBlock, movePage, pageEntries, removeBlock, removePage, renamePage, newBlock, styleFromDeckTheme, updateBlock, viewPage } from '../core/appPage';
import { dashboardBlocks, presentationBlocks } from '../core/appFromProject';
import { downloadText, safeFileName } from '../core/exporters';
import { allThemes } from '../core/deckThemes';
import type { AppDef, AppMode, AppPage, AppPageStyle, AppSource, BlockProps, BlockType } from '../core/types';
import { askConfirm, deleteApp, setActiveApp, takeRunApp, toast, updateApp } from '../store/actions';
import { useStore } from '../store/store';
import { pickableTables } from '../core/surveyIo';
import { useT } from '../i18n';
import { NewAppDialog } from './NewAppDialog';
import { useAppData } from './useAppData';

const ACCENTS = ['#2563eb', '#0d9488', '#7c3aed', '#db2777', '#ea580c', '#16a34a', '#475569', '#b45309'];

const EMPTY_SRC: AppSource[] = [];

function mb(n: number): string {
  return n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
}

export function AppView() {
  const pc = usePanelClasses(['abl', 'abr']);
  const t = useT();
  const s = useSx();
  const lang = useStore((x) => x.lang);
  const apps = useStore((x) => x.apps);
  const activeId = useStore((x) => x.activeAppId);
  const deckThemes = useStore((x) => x.themes);
  const tables = useStore((x) => x.tables);
  const surveys = useStore((x) => x.surveys);
  const queries = useStore((x) => x.queries);
  const forms = useStore((x) => x.forms);
  const dashboards = useStore((x) => x.dashboards);
  const presentations = useStore((x) => x.presentations);
  const appFull = apps.find((a) => a.id === activeId) ?? apps[0] ?? null;
  const [pageId, setPageId] = useState(HOME);
  const curPageId = appFull && (pageId === HOME || appFull.page.pages?.some((p) => p.id === pageId)) ? pageId : HOME;
  // The designer edits ONE page at a time: `app` is the whole app with that page's body swapped in.
  const app = useMemo(() => (appFull ? { ...appFull, page: viewPage(appFull.page, curPageId) } : null), [appFull, curPageId]);
  const [tab, setTab] = useState<'blocks' | 'data' | 'style'>('blocks');
  const [sel, setSel] = useState('');
  const [run, setRun] = useState(false);
  const [phone, setPhone] = useState(false);

  const data = useAppData(app?.sources ?? EMPTY_SRC);
  const [dlg, setDlg] = useState<AppMode | null>(null);

  const create = (mode: AppMode) => setDlg(mode);
  useEffect(() => { if (app && takeRunApp(app.id)) { setRun(true); setSel(''); } }, [app?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const created = () => { setDlg(null); setSel(''); setRun(false); setTab('blocks'); };
  const dialog = dlg ? <NewAppDialog initialMode={dlg} onClose={() => setDlg(null)} onCreated={created} /> : null;

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key !== 'Delete' || !sel || !app || run) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return;
      updateApp(app.id, { page: commitPage(appFull!.page, removeBlock(app.page, sel), curPageId) });
      setSel('');
    };
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [sel, app, run]);

  if (!app) {
    return (
      <div className="empty-state">
        {dialog}
        <Icon name="app" size={40} />
        <h2>{s('Build an app from your data', 'از دادهٔ خود اپ بسازید')}</h2>
        <p>{s('Design the header, body and footer with blocks (search, filters, numbers, tables, entry forms). Offline apps are one HTML file with the data inside; live apps run in DadePira and add rows straight into your tables.', 'هدر، بدنه و فوتر را با بلوک‌ها (جستجو، فیلتر، آمار، جدول، فرم ثبت داده) طراحی کنید. اپ آفلاین یک فایل HTML با دادهٔ داخلش است؛ اپ زنده داخل داده‌پیرا اجرا می‌شود و ردیف را مستقیم در جدول‌ها ثبت می‌کند.')}</p>
        <div className="row" style={{ gap: 8, justifyContent: 'center' }}>
          <button className="btn primary" data-testid="new-app" onClick={() => create('static')}><Icon name="plus" size={16} /> {s('New offline app', 'اپ آفلاین جدید')}</button>
          <button className="btn" data-testid="new-app-live" onClick={() => create('live')}><Icon name="plus" size={16} /> {s('New live app', 'اپ زنده جدید')}</button>
        </div>
      </div>
    );
  }

  const live = app.mode === 'live';
  const defaultSource = app.sources[0]?.id ?? '';
  const setPage = (page: AppPage, select?: string) => {
    updateApp(app.id, { page: commitPage(appFull!.page, page, curPageId) });
    if (select !== undefined) setSel(select);
  };
  const setStyle = (p: Partial<AppPageStyle>) => setPage({ ...app.page, style: { ...app.page.style, ...p } });
  const selected = sel ? getBlock(app.page, sel) : null;

  const addBlock = (type: BlockType) => {
    const b = newBlock(type, defaultSource, lang);
    const at = sel ? locate(app.page, sel) : null;
    setPage(at ? insertBlock(app.page, b, at.loc, at.index + 1) : insertBlock(app.page, b, { region: 'body' }), b.id);
  };
  const addSection = (kind: SectionKind) => {
    const blocks = sectionBlocks(kind, defaultSource, data[defaultSource], lang);
    let page = app.page;
    const at = sel ? locate(page, sel) : null;
    let idx = at ? at.index + 1 : -1;
    for (const b of blocks) {
      page = at ? insertBlock(page, b, at.loc, idx++) : insertBlock(page, b, { region: 'body' });
    }
    setPage(page, blocks[0]?.id);
  };
  const deleteSelected = () => { if (selected) setPage(removeBlock(app.page, selected.id), ''); };
  const patchBlock = (patch: BlockProps) => selected && setPage(updateBlock(app.page, selected.id, patch));

  const setSources = (sources: AppSource[]) => updateApp(app.id, { sources });
  const addSource = (value: string) => {
    if (!value) return;
    const [kind, ref] = [value.slice(0, value.indexOf(':')) as 'table' | 'query', value.slice(value.indexOf(':') + 1)];
    const name = kind === 'table' ? ref : (queries.find((q) => q.id === ref)?.name ?? ref);
    let n = app.sources.length + 1;
    while (app.sources.some((x) => x.id === `s${n}`)) n++;
    setSources([...app.sources, { id: `s${n}`, name, kind, ref }]);
  };

  const askDelete = () => askConfirm({ title: t('app.delete'), message: t('app.deleteConfirm', { name: app.name }), confirmLabel: t('common.delete'), danger: true, onConfirm: () => { deleteApp(app.id); setSel(''); } });
  const size = estimateAppBytes(appFull!, data);
  const download = () => {
    downloadText(`${safeFileName(app.name)}.html`, buildAppHtml({ app: appFull!, data, forms }), 'text/html');
    toast('success', t('app.downloaded'), 6000);
  };
  const entries = pageEntries(appFull!.page, app.lang);
  const curIdx = entries.findIndex((e) => e.id === curPageId);
  const addPageFrom = (value: string) => {
    if (!value) return;
    const [kind, id] = [value.slice(0, value.indexOf(':')), value.slice(value.indexOf(':') + 1)];
    let name = s('New page', 'صفحهٔ جدید');
    let body = [] as ReturnType<typeof copyBlocks>;
    let sources = appFull!.sources;
    if (kind === 'dash') {
      const d = dashboards.find((x) => x.id === id);
      if (!d) return;
      const r = dashboardBlocks(d, queries, appFull!.sources, app.lang);
      name = d.name; body = r.blocks; sources = r.sources;
    } else if (kind === 'pres') {
      const pr = presentations.find((x) => x.id === id);
      if (!pr) return;
      const r = presentationBlocks(pr, dashboards, queries, appFull!.sources, app.lang);
      name = pr.name; body = r.blocks; sources = r.sources;
    } else if (kind === 'copy') {
      body = copyBlocks(viewPage(appFull!.page, curPageId).body);
      name = `${entries[curIdx]?.name ?? ''} ${s('copy', 'کپی')}`.trim();
    } else {
      const b = newBlock('heading', defaultSource, lang);
      b.p = { ...b.p, text: name, level: 'h2' };
      body = [b];
    }
    const r = addPage(appFull!.page, name, body);
    updateApp(app.id, { sources, page: r.page });
    setPageId(r.id);
    setSel('');
  };
  const askDeletePage = () => askConfirm({ title: s('Delete this page', 'حذف این صفحه'), message: s(`Delete the page "${entries[curIdx]?.name}"?`, `صفحهٔ «${entries[curIdx]?.name}» حذف شود؟`), confirmLabel: t('common.delete'), danger: true, onConfirm: () => { updateApp(app.id, { page: removePage(appFull!.page, curPageId) }); setPageId(HOME); setSel(''); } });
  const st = app.page.style;
  const tabBtn = (id: typeof tab, en: string, fa: string) => (
    <button className={tab === id ? 'on' : ''} data-testid={`ab-tab-${id}`} onClick={() => setTab(id)}>{s(en, fa)}</button>
  );

  return (
    <div className="app-view">
      {dialog}
      <RibbonAside><UndoBar section="apps" /></RibbonAside>
      <RibbonTab id="ab-home" label={s('App', 'برنامه')} order={10}>
        <RibbonGroup label={s('Current app', 'برنامهٔ جاری')}>
          <div className="rb-fields">
            <select className="select" dir="auto" aria-label={t('app.title')} data-testid="app-select" value={app.id} onChange={(e) => { setActiveApp(e.target.value); setSel(''); }}>
              {apps.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
            <input className="input" dir="auto" value={app.name} aria-label={t('app.name')} onChange={(e) => updateApp(app.id, { name: e.target.value })} />
          </div>
        </RibbonGroup>
        <RibbonGroup label={s('Apps', 'برنامه‌ها')}>
          <RibbonBtn icon="plus" label={s('Offline app', 'اپ آفلاین')} data-testid="new-app" onClick={() => create('static')} />
          <RibbonBtn icon="plus" label={s('Live app', 'اپ زنده')} data-testid="new-app-live" onClick={() => create('live')} />
          <RibbonBtn icon="trash" label={s('Delete', 'حذف')} title={t('app.delete')} onClick={askDelete} />
        </RibbonGroup>
        <RibbonGroup label={s('Device', 'دستگاه')}>
          <RibbonBtn glyph="🖥" label={t('app.desktop')} aria-pressed={!phone} onClick={() => setPhone(false)} />
          <RibbonBtn glyph="📱" label={t('app.phone')} data-testid="app-phone" aria-pressed={phone} onClick={() => setPhone(true)} />
        </RibbonGroup>
        <RibbonGroup label={s('Mode', 'حالت')}>
          <RibbonBtn glyph="✎" label={s('Design', 'طراحی')} data-testid="ab-edit" aria-pressed={!run} onClick={() => setRun(false)} />
          <RibbonBtn glyph="▶" label={live ? s('Run (real data)', 'اجرا (دادهٔ واقعی)') : s('Preview', 'پیش‌نمایش')} data-testid="ab-run" aria-pressed={run} onClick={() => { setRun(true); setSel(''); }} />
        </RibbonGroup>
        <RibbonGroup label={s('Export', 'خروجی')}>
          <RibbonBtn icon="download" label={t('app.download')} className="primary" data-testid="app-download" disabled={live} title={live ? s('Live apps run inside DadePira. Switch to an offline app to export a file.', 'اپ زنده داخل داده‌پیرا اجرا می‌شود. برای خروجی فایل، نوع اپ را «آفلاین» کنید.') : `${mb(size)}`} onClick={download} />
        </RibbonGroup>
      </RibbonTab>
      <RibbonTab id="ab-page" label={s('Page', 'صفحه')} order={20}>
        <RibbonGroup label={s('Pages', 'صفحه‌ها')}>
          <select className="select sm" style={{ alignSelf: 'center', maxWidth: 190 }} dir="auto" data-testid="add-page" aria-label={s('Add a page', 'افزودن صفحه')} value="" onChange={(e) => { addPageFrom(e.target.value); e.target.value = ''; }}>
            <option value="">{s('+ Add page…', '+ افزودن صفحه…')}</option>
            <option value="blank:">{s('Blank page', 'صفحهٔ خالی')}</option>
            <option value="copy:">{s('Copy of this page', 'کپی این صفحه')}</option>
            {dashboards.length > 0 && <optgroup label={s('From a dashboard', 'از روی داشبورد')}>{dashboards.map((d) => <option key={d.id} value={`dash:${d.id}`}>{d.name}</option>)}</optgroup>}
            {presentations.length > 0 && <optgroup label={s('From a presentation', 'از روی ارائه')}>{presentations.map((x) => <option key={x.id} value={`pres:${x.id}`}>{x.name}</option>)}</optgroup>}
          </select>
          <input className="input sm" style={{ alignSelf: 'center', width: 150 }} dir="auto" data-testid="page-name" aria-label={s('Page name', 'نام صفحه')} value={entries[curIdx]?.name ?? ''} onChange={(e) => updateApp(app.id, { page: renamePage(appFull!.page, curPageId, e.target.value) })} />
        </RibbonGroup>
        <RibbonGroup label={s('Order', 'ترتیب')}>
          <RibbonBtn glyph="◀" label={s('Earlier', 'قبل')} title={s('Move page earlier', 'جابه‌جایی به قبل')} disabled={curIdx < 2} onClick={() => updateApp(app.id, { page: movePage(appFull!.page, curPageId, -1) })} />
          <RibbonBtn glyph="▶" label={s('Later', 'بعد')} title={s('Move page later', 'جابه‌جایی به بعد')} disabled={curIdx < 1 || curIdx >= entries.length - 1} onClick={() => updateApp(app.id, { page: movePage(appFull!.page, curPageId, 1) })} />
          <RibbonBtn icon="trash" label={s('Delete page', 'حذف صفحه')} data-testid="page-delete" disabled={curPageId === HOME} onClick={askDeletePage} />
        </RibbonGroup>
      </RibbonTab>
      <div className="ab-pages" data-testid="ab-pages" role="tablist" aria-label={s('Pages', 'صفحه‌ها')}>
        {entries.map((e) => (
          <button key={e.id} role="tab" aria-selected={e.id === curPageId} className={e.id === curPageId ? 'on' : ''} data-testid={`pg-${e.id}`} onClick={() => { setPageId(e.id); setSel(''); }} dir="auto">{e.name}</button>
        ))}
      </div>

      <div className={`ab-layout ${pc}${run ? ' run' : ''}`}>
        <PanelToggle id="abl" side="start" label={s('Toggle blocks panel', 'جمع/باز کردن پنل بلوک‌ها')} />
        <PanelToggle id="abr" side="end" label={s('Toggle properties', 'جمع/باز کردن ویژگی‌ها')} />

        <aside className="ab-left">
          <div className="ab-tabs" role="tablist">
            {tabBtn('blocks', 'Blocks', 'بلوک‌ها')}
            {tabBtn('data', 'Data', 'داده')}
            {tabBtn('style', 'Style', 'ظاهر')}
          </div>
          {tab === 'blocks' && (
            <div className="ab-scroll">
              <p className="ab-hint">{s('Click a block to add it after the selected one, or drag it into the preview or the page structure. Blocks in the preview can be dragged to a new place too.', 'برای افزودن روی بلوک کلیک کنید (بعد از بلوک انتخاب‌شده) یا آن را به پیش‌نمایش یا ساختار صفحه بکشید. بلوک‌های داخل پیش‌نمایش را هم می‌توان برای جابه‌جایی کشید.')}</p>
              {BLOCK_GROUPS.map(([ge, gf, types]) => (
                <div key={ge}>
                  <div className="ab-pal-group">{s(ge, gf)}</div>
                  <div className="ab-pal">
                    {types.map((bt) => (
                      <button key={bt} data-testid={`add-${bt}`} draggable onDragStart={(e) => { e.dataTransfer.setData(DRAG_NEW, bt); e.dataTransfer.effectAllowed = 'copy'; }} onClick={() => addBlock(bt)} disabled={bt === 'form' && !live} title={bt === 'form' && !live ? s('Only in live apps', 'فقط در اپ زنده') : undefined}>
                        <span className="g">{BLOCK_INFO[bt][2]}</span>
                        {s(BLOCK_INFO[bt][0], BLOCK_INFO[bt][1])}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              <div className="ab-pal-group">{s('Ready-made sections', 'بخش‌های آماده')}</div>
              <div className="ab-pal">
                {SECTIONS.map((x) => (
                  <button key={x.kind} data-testid={`sec-${x.kind}`} onClick={() => addSection(x.kind)}>
                    <span className="g">{x.glyph}</span>
                    {s(x.en, x.fa)}
                  </button>
                ))}
              </div>
              <div className="label" style={{ marginTop: 8 }}>{s('Page structure', 'ساختار صفحه')}</div>
              <Layers page={app.page} selected={sel} lang={lang} defaultSource={defaultSource} onChange={setPage} onSelect={setSel} />
            </div>
          )}
          {tab === 'data' && (
            <div className="ab-scroll">
              <div className="ins-field">
                <span className="label">{s('App type', 'نوع اپ')}</span>
                <div className="seg" role="radiogroup" aria-label={s('App type', 'نوع اپ')}>
                  <button role="radio" aria-checked={!live} className={!live ? 'active' : ''} data-testid="mode-static" onClick={() => updateApp(app.id, { mode: 'static' })}>{s('Offline file', 'فایل آفلاین')}</button>
                  <button role="radio" aria-checked={live} className={live ? 'active' : ''} data-testid="mode-live" onClick={() => updateApp(app.id, { mode: 'live' })}>{s('Live', 'زنده')}</button>
                </div>
                <p className="ab-hint">{live ? s('Runs inside DadePira. Entry forms add rows directly to the project tables.', 'داخل داده‌پیرا اجرا می‌شود. فرم‌های ثبت، ردیف را مستقیم به جدول‌های پروژه اضافه می‌کنند.') : s('Exports ONE html file with the data inside. Works offline on any device; search, filters and numbers run in the file.', 'یک فایل HTML با دادهٔ داخلش می‌سازد؛ روی هر دستگاهی آفلاین کار می‌کند و جستجو، فیلتر و آمار داخل خود فایل اجرا می‌شود.')}</p>
                {!live && <p className="ab-hint">{s('Size', 'حجم')}: {mb(size)}</p>}
              </div>
              <div className="ins-field">
                <span className="label">{s('Data sources', 'منابع داده')}</span>
                {app.sources.map((src) => (
                  <div className="ab-src" key={src.id}>
                    <span className="tag">{src.kind === 'table' ? s('Table', 'جدول') : s('Query', 'کوئری')}</span>
                    <span className="grow truncate" dir="auto">{src.name}</span>
                    <span className="ab-hint">{data[src.id] ? `${data[src.id].rows.length}×${data[src.id].cols.length}` : '…'}</span>
                    <button className="btn ghost sm icon-only" aria-label={s('Remove source', 'حذف منبع')} onClick={() => setSources(app.sources.filter((x) => x.id !== src.id))}>×</button>
                  </div>
                ))}
                <select className="select" dir="auto" data-testid="add-source" aria-label={s('Add a source', 'افزودن منبع')} value="" onChange={(e) => addSource(e.target.value)}>
                  <option value="">{s('+ Add a table or query…', '+ افزودن جدول یا کوئری…')}</option>
                  <optgroup label={s('Tables', 'جدول‌ها')}>{pickableTables(tables, surveys).map((x) => <option key={x.name} value={`table:${x.name}`}>{x.name}</option>)}</optgroup>
                  <optgroup label={s('Queries', 'کوئری‌ها')}>{queries.map((q) => <option key={q.id} value={`query:${q.id}`}>{q.name}</option>)}</optgroup>
                </select>
              </div>
            </div>
          )}
          {tab === 'style' && (
            <div className="ab-scroll">
              <div className="ins-field"><span className="label">{s('Accent color', 'رنگ اصلی')}</span>
                <div className="swatches">
                  {ACCENTS.map((c) => <button key={c} style={{ background: c }} className={st.accent === c ? 'on' : ''} aria-label={c} onClick={() => setStyle({ accent: c })} />)}
                  <input type="color" value={st.accent} aria-label={s('Custom color', 'رنگ دلخواه')} onChange={(e) => setStyle({ accent: e.target.value })} />
                </div>
              </div>
              <div className="ins-field"><label className="label" htmlFor="ab-preset">{s('Match a presentation theme', 'هماهنگی با تم ارائه')}</label>
                <select id="ab-preset" className="select" data-testid="ab-preset" value="" onChange={(e) => { const th = allThemes(deckThemes).find((x) => x.id === e.target.value); if (th) setStyle(styleFromDeckTheme(app.page.style, th, false)); }}>
                  <option value="">—</option>
                  {allThemes(deckThemes).map((th) => <option key={th.id} value={th.id}>{th.name}</option>)}
                </select>
                <button className="btn sm ghost" data-testid="ab-reset-look" onClick={() => setStyle({ colors: undefined, fontStack: undefined, fontTitle: undefined, scheme: undefined, density: undefined, shadow: undefined, fontScale: undefined })}>{s('Reset custom look', 'بازنشانی ظاهر سفارشی')}</button>
              </div>
              <SegField label={s('Theme', 'تم')} value={st.theme} options={[['auto', s('Auto', 'خودکار')], ['light', s('Light', 'روشن')], ['dark', s('Dark', 'تیره')]]} onChange={(v) => setStyle({ theme: v as AppPageStyle['theme'] })} />
              <SegField label={s('Font', 'فونت')} value={st.font} options={[['system', s('Sans', 'ساده')], ['serif', s('Serif', 'سریف')], ['rounded', s('Round', 'گرد')], ['mono', s('Mono', 'مونو')]]} onChange={(v) => setStyle({ font: v as AppPageStyle['font'] })} />
              <div className="ins-field"><span className="label">{s('Colours', 'رنگ‌ها')}</span>
                {(['bg', 'surface', 'text', 'border'] as const).map((k) => {
                  const lab = { bg: s('Background', 'پس‌زمینه'), surface: s('Cards', 'کارت‌ها'), text: s('Text', 'متن'), border: s('Borders', 'خطوط') }[k];
                  const v = st.colors?.[k];
                  return (
                    <div className="row" key={k} style={{ gap: 8, alignItems: 'center' }}>
                      <input type="color" data-testid={`ab-color-${k}`} aria-label={lab} value={v && /^#[0-9a-f]{6}$/i.test(v) ? v : '#ffffff'} onChange={(e) => setStyle({ colors: { ...st.colors, [k]: e.target.value } })} />
                      <span className="grow">{lab}</span>
                      {k === 'bg' && <button className={`btn sm ghost${v === 'transparent' ? ' on' : ''}`} onClick={() => setStyle({ colors: { ...st.colors, bg: v === 'transparent' ? undefined : 'transparent' } })}>{s('Transparent', 'شفاف')}</button>}
                      {v && <button className="btn sm ghost icon-only" aria-label={s('Reset', 'بازنشانی')} onClick={() => { const c = { ...st.colors }; delete c[k]; setStyle({ colors: Object.keys(c).length ? c : undefined }); }}>×</button>}
                    </div>
                  );
                })}
              </div>
              <SegField label={s('Density', 'تراکم')} value={st.density ?? 'normal'} options={[['compact', s('Compact', 'فشرده')], ['normal', s('Normal', 'عادی')], ['roomy', s('Roomy', 'باز')]]} onChange={(v) => setStyle({ density: v as AppPageStyle['density'] })} />
              <div className="ins-field"><span className="label">{s('Text size', 'اندازهٔ نوشته')}: {st.fontScale ?? 100}%</span><input type="range" min={80} max={150} step={5} data-testid="ab-fscale" value={st.fontScale ?? 100} aria-label={s('Text size', 'اندازهٔ نوشته')} onChange={(e) => setStyle({ fontScale: +e.target.value })} /></div>
              <label className="check"><input type="checkbox" data-testid="ab-printbtn" checked={st.printBtn !== false} onChange={(e) => setStyle({ printBtn: e.target.checked })} /><span>{s('Print button in the app', 'دکمهٔ چاپ در اپ')}</span></label>
              <SegField label={s('Shadows', 'سایه')} value={st.shadow ?? 'soft'} options={[['none', s('None', 'بدون')], ['soft', s('Soft', 'ملایم')], ['strong', s('Strong', 'پررنگ')]]} onChange={(v) => setStyle({ shadow: v as AppPageStyle['shadow'] })} />
              <div className="ins-field"><label className="label" htmlFor="ab-hfont">{s('Heading font (CSS family)', 'فونت عنوان‌ها (نام فونت)')}</label><input id="ab-hfont" className="input" dir="ltr" placeholder="Georgia, serif" value={st.fontTitle ?? ''} onChange={(e) => setStyle({ fontTitle: e.target.value.replace(/[^\w\s,'"\-]/g, '') || undefined })} /></div>
              <SegField label={s('Page width', 'عرض صفحه')} value={st.width} options={[['narrow', s('Narrow', 'باریک')], ['normal', s('Normal', 'عادی')], ['wide', s('Wide', 'پهن')], ['full', s('Full', 'کامل')]]} onChange={(v) => setStyle({ width: v as AppPageStyle['width'] })} />
              <div className="ins-field"><span className="label">{s('Corners', 'گوشه‌ها')}: {st.radius}px</span><input type="range" min={0} max={28} value={st.radius} aria-label={s('Corners', 'گوشه‌ها')} onChange={(e) => setStyle({ radius: +e.target.value })} /></div>
              {entries.length > 1 && <SegField label={s('Page tabs', 'تب‌های صفحه')} value={st.pageNav ?? 'auto'} options={[['auto', s('Show', 'نمایش')], ['off', s('Hide', 'پنهان')]]} onChange={(v) => setStyle({ pageNav: v as AppPageStyle['pageNav'] })} />}
              <SegField label={s('Header', 'هدر')} value={st.headerBg} options={[['surface', s('Plain', 'ساده')], ['accent', s('Accent', 'رنگی')], ['dark', s('Dark', 'تیره')]]} onChange={(v) => setStyle({ headerBg: v as AppPageStyle['headerBg'] })} />
              <SegField label={s('Footer', 'فوتر')} value={st.footerBg} options={[['surface', s('Plain', 'ساده')], ['accent', s('Accent', 'رنگی')], ['dark', s('Dark', 'تیره')]]} onChange={(v) => setStyle({ footerBg: v as AppPageStyle['footerBg'] })} />
              <div className="ins-field"><label className="label" htmlFor="ab-css">{s('Custom CSS', 'CSS دلخواه')}</label><textarea id="ab-css" className="input" dir="ltr" rows={5} spellCheck={false} placeholder=".k-stats .v { color: #c00; }" value={st.css} onChange={(e) => setStyle({ css: e.target.value })} /></div>
            </div>
          )}
        </aside>

        <section className="ab-center">
          {Object.keys(data).length === 0 && app.sources.length > 0 && <p className="ab-hint" style={{ padding: 8 }}>{s('Loading data…', 'در حال بارگذاری داده…')}</p>}
          <AppFrame
            input={{ app: run ? appFull! : app, data, forms, edit: !run, live: live, curPage: curPageId }}
            frameKey={`${app.id}:${run ? 'run' : 'edit'}:${lang}`}
            selected={run ? '' : sel}
            phone={phone}
            onSelect={(id) => { if (!run) { setSel(id); } }}
            onAdd={(a) => {
              if (run || !(a.type in BLOCK_INFO)) return;
              const b = newBlock(a.type as BlockType, defaultSource, lang);
              const loc = a.parent !== undefined && typeof a.col === 'number' ? { parent: a.parent, col: a.col } : { region: (a.region === 'header' || a.region === 'footer' ? a.region : 'body') as 'header' | 'body' | 'footer' };
              setPage(insertBlock(app.page, b, loc, typeof a.index === 'number' ? a.index : undefined), b.id);
            }}
            onMove={(a) => {
              if (run) return;
              const loc = a.parent !== undefined && typeof a.col === 'number' ? { parent: a.parent, col: a.col } : { region: (a.region === 'header' || a.region === 'footer' ? a.region : 'body') as 'header' | 'body' | 'footer' };
              setPage(moveBlock(app.page, a.id, loc, typeof a.index === 'number' ? a.index : undefined), a.id);
            }}
            onPage={(id) => { if (entries.some((e) => e.id === id)) { setPageId(id); setSel(''); } }}
          />
        </section>

        <aside className="ab-right">
          <div className="ab-tabs"><button className="on">{s('Properties', 'ویژگی‌ها')}</button></div>
          {selected ? (
            <>
            <div className="ab-delbar">
              <button className="btn danger sm" data-testid="block-delete" onClick={deleteSelected}>🗑 {s('Delete this block (Del)', 'حذف این بلوک (Del)')}</button>
            </div>
            <Inspector block={selected} app={app as AppDef} data={data} forms={forms} onPatch={patchBlock} />
            </>
          ) : (
            <div className="ab-scroll"><p className="ab-hint">{s('Click any block in the preview (or in the Layers tab) to edit its properties.', 'روی هر بلوک در پیش‌نمایش (یا در تب «لایه‌ها») کلیک کنید تا ویژگی‌هایش را ویرایش کنید.')}</p></div>
          )}
        </aside>
      </div>
    </div>
  );
}

function SegField({ label, value, options, onChange }: { label: string; value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return (
    <div className="ins-field">
      <span className="label">{label}</span>
      <div className="seg" role="radiogroup" aria-label={label}>
        {options.map(([v, l]) => <button key={v} role="radio" aria-checked={value === v} className={value === v ? 'active' : ''} onClick={() => onChange(v)}>{l}</button>)}
      </div>
    </div>
  );
}
