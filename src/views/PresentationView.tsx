import { UndoBar } from '../components/UndoBar';
import { saveItemHtml } from '../components/projectIO';
import { ShapeArrange, ShapeGallery, ShapeProps } from '../components/ShapeView';
import { alignBoxes, arrange, breakApart, isLine, mergeCandidates, mergeShapes } from '../core/shapes';
import type { AlignOp, ArrangeOp, MergeOp, ShapeType } from '../core/shapes';
import { keyOf } from '../core/keys';
import { useEffect, useRef, useState } from 'react';
import { PanelToggle, usePanel, usePanelClasses } from '../components/PanelToggle';
import { SlideStrip, useNarrow } from '../components/SlideStrip';
import { COLOR_VARIANTS, allThemes, newCustomTheme, resolveTheme, themeVariant } from '../core/deckThemes';
import { uid } from '../core/ids';
import { DiagramEditor } from '../components/DiagramView';
import { SAMPLE_DIAGRAM } from '../core/diagram';
import { splitPages } from '../core/diagramPages';
import { appEl, chartEl, diagramEl, shapeEl, cloneSlide, deckQueryIds, makeSlide, moveItem, textEl } from '../core/slides';
import { DeckFilters } from '../components/DeckFilters';
import { useSx } from '../components/sheet/sxText';
import { OutlineView } from '../components/OutlineView';
import { SlideCheckPanel, useDeckIssues } from '../components/SlideCheckPanel';
import type { SlideLayout } from '../core/slides';
import { LAYOUT_LABELS, SLIDE_LAYOUTS } from '../core/slides';
import { applySlideStyle } from '../core/slideBg';
import { SMART_KINDS, agendaElements, smartArt, smartItems } from '../core/smartArt';
import type { SmartKind } from '../core/smartArt';
import type { DeckTheme, Presentation, Slide, SlideEl, SlideImage, SlideRect, SlideShape, SlideTable, SlideText } from '../core/types';
import { cellsFromTable, cellsToText, fitRect, imageEl, parseCells, tableEl } from '../core/slideRich';
import { fileToSlideImage } from '../core/slideImage';
import { SlideBgEditor } from '../components/SlideBgEditor';
import { exportPptx } from '../components/pptxExport';
import { usePptxOpen } from '../components/pptxOpen';
import { DECK_TEMPLATES, buildDeck } from '../core/deckTemplates';
import { Modal } from '../components/ui';
import { SlideLinkField } from '../components/SlideLinkField';
import { ANIM_KINDS, TRANS_KINDS, planAnimations } from '../core/slideAnim';
import type { AnimKind, TransKind } from '../core/types';
import { Icon } from '../components/Icon';
import { RibbonAside, RibbonBtn, RibbonGroup, RibbonTab } from '../components/AppRibbon';
import { PresentOverlay } from '../components/PresentOverlay';
import { SlideCanvas } from '../components/SlideCanvas';
import { ThemeEditor } from '../components/ThemeEditor';
import { ThemePreview } from '../components/ThemePreview';
import { useT } from '../i18n';
import type { Key } from '../i18n';
import { askConfirm, deletePresentation, deleteTheme, saveTheme, newPresentation, newPresentationFromDeck, setActivePresentation, setPrintPresentation, updatePresentation } from '../store/actions';
import { useStore } from '../store/store';

function placeholders(t: ReturnType<typeof useT>) {
  return { title: t('slide.phTitle'), subtitle: t('slide.phSubtitle'), body: t('slide.phBody') };
}

export function PresentationView() {
  const pc = usePanelClasses(['thumbs', 'pprops']);
  const phone = useNarrow();
  const [thumbsHidden, toggleThumbs] = usePanel('thumbs');
  const lang = useStore((s) => s.lang);
  const t = useT();
  const sx = useSx();
  const apps = useStore((x) => x.apps);
  const presentations = useStore((s) => s.presentations);
  const activeId = useStore((s) => s.activePresentationId);
  const dashboards = useStore((s) => s.dashboards);
  const pres = presentations.find((p) => p.id === activeId) ?? presentations[0] ?? null;
  const [shapeMenu, setShapeMenu] = useState(false);
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [extra, setExtra] = useState<string[]>([]);
  const [showing, setShowing] = useState<number | null>(null);
  const [layoutMenu, setLayoutMenu] = useState(false);
  const [editMaster, setEditMaster] = useState(false);
  const [sorter, setSorter] = useState(false);
  const [tplOpen, setTplOpen] = useState(false);
  const [smartOpen, setSmartOpen] = useState(false);
  const [smartKind, setSmartKind] = useState<SmartKind>('process');
  const [smartText, setSmartText] = useState('');
  const customThemes = useStore((s) => s.themes);
  const [themeEd, setThemeEd] = useState<DeckTheme | null>(null);

  const issues = useDeckIssues(pres, customThemes);
  const [checkOpen, setCheckOpen] = useState(false);
  const [handoutOpen, setHandoutOpen] = useState(false);
  const [outline, setOutline] = useState(false);
  const warnCount = issues.filter((i) => i.level === 'warn').length;

  const count = pres?.slides.length ?? 0;
  const cur = Math.min(index, Math.max(0, count - 1));
  const realSlide = pres?.slides[cur];
  const slide = realSlide && editMaster && pres ? { ...realSlide, id: '__master__', elements: pres.master ?? [], notes: '', noMaster: true, transition: undefined } : realSlide;

  useEffect(() => { setSelected(null); setExtra([]); }, [cur, pres?.id]);
  const dupRef = useRef<() => void>(() => {});
  const moveRef = useRef<(d: number) => void>(() => {});
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);

  // Delete / Backspace removes the selected element (unless typing in a field).
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT') return;
      if (pres && slide && (e.ctrlKey || e.metaKey) && keyOf(e) === 'd') {
        e.preventDefault();
        dupRef.current();
        return;
      }
      if (pres && slide && e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        e.preventDefault();
        moveRef.current(e.key === 'ArrowUp' ? -1 : 1);
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selected && pres && slide) {
        e.preventDefault();
        const gone = new Set([selected, ...extra]);
        setSlide({ ...slide, elements: slide.elements.filter((x) => !gone.has(x.id)) });
        setSelected(null); setExtra([]);
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  const pickTemplate = (id: string | null) => {
    setTplOpen(false);
    const name = t('slide.defaultName', { n: presentations.length + 1 });
    if (!id) { newPresentation(name, makeSlide('title', placeholders(t))); return; }
    const w = dashboards.flatMap((d) => d.widgets.map((x) => ({ dashboardId: d.id, widgetId: x.id })));
    const deck = buildDeck(id, lang === 'fa', w);
    newPresentationFromDeck(`${sx(DECK_TEMPLATES.find((q) => q.id === id)!.en, DECK_TEMPLATES.find((q) => q.id === id)!.fa)} ${presentations.length + 1}`, deck);
    setIndex(0);
  };
  const tplModal = (
    tplOpen ? (
        <Modal title={sx('New presentation', 'ارائهٔ تازه')} onClose={() => setTplOpen(false)}>
          <div className="tpl-grid" data-testid="tpl-picker">
            <button className="tpl-card" data-testid="tpl-blank" onClick={() => pickTemplate(null)}><b>{sx('Blank', 'خالی')}</b><span>{sx('One title slide', 'فقط یک اسلاید عنوان')}</span></button>
            {DECK_TEMPLATES.map((q) => (
              <button key={q.id} className="tpl-card" data-testid={`tpl-${q.id}`} onClick={() => pickTemplate(q.id)}><b>{sx(q.en, q.fa)}</b><span>{sx(q.descEn, q.descFa)}</span></button>
            ))}
          </div>
          <p className="hint">{sx('Charts in the templates use the first widgets of your dashboards; pick other charts afterwards.', 'نمودارهای قالب‌ها از اولین ابزارک‌های داشبوردهای شما برداشته می‌شوند؛ بعداً نمودار دلخواه را انتخاب کنید.')}</p>
        </Modal>
    ) : null
  );

  // hooks must run in the same order on every render: keep them above the early return below
  // (they used to sit below it, so creating the first presentation crashed the whole app)
  const imgInput = useRef<HTMLInputElement>(null);
  const allTables = useStore((x) => x.tables);
  const pptx = usePptxOpen(() => setIndex(0));

  if (!pres || !slide) {
    return (
      <div className="empty-state">
        {tplModal}
        <Icon name="present" size={40} />
        <h2>{t('slide.emptyTitle')}</h2>
        <p>{t('slide.emptyText')}</p>
        <button className="btn primary" data-testid="new-presentation" onClick={() => setTplOpen(true)}>
          <Icon name="plus" size={16} /> {t('slide.new')}
        </button>
        {pptx.input}
        <button className="btn" data-testid="open-pptx-empty" onClick={pptx.pick}>
          <Icon name="upload" size={16} /> {sx('Open a PowerPoint file', 'باز کردن فایل PowerPoint')}
        </button>
      </div>
    );
  }

  const upd = (fn: (p: Presentation) => Presentation) => updatePresentation(pres.id, fn);
  const setSlide = (s: Slide) => (editMaster ? upd((p) => ({ ...p, master: s.elements.length ? s.elements : undefined })) : upd((p) => ({ ...p, slides: p.slides.map((x) => (x.id === s.id ? s : x)) })));
  const addSlide = (layout: SlideLayout) => {
    setLayoutMenu(false);
    const s = makeSlide(layout, placeholders(t), slide.theme);
    upd((p) => ({ ...p, slides: [...p.slides.slice(0, cur + 1), s, ...p.slides.slice(cur + 1)] }));
    setIndex(cur + 1);
  };
  const addAgenda = () => {
    setLayoutMenu(false);
    const s = makeSlide('titleOnly', placeholders(t), slide.theme);
    s.elements = agendaElements(pres?.slides ?? [], new Set(), sx('Agenda', 'فهرست مطالب'), sx('Slide', 'اسلاید'), lang === 'fa', 1);
    upd((q) => ({ ...q, slides: [s, ...q.slides] }));
    setIndex(0);
  };
  const addText = () => {
    const el = textEl({ x: 360, y: 400, w: 1200, h: 120 }, t('slide.phText'), { size: 52 });
    setSlide({ ...slide, elements: [...slide.elements, el] });
    setSelected(el.id);
  };
  const addChart = () => {
    const el = chartEl({ x: 360, y: 240, w: 1200, h: 640 }, dashboards[0]?.id ?? null, dashboards[0]?.widgets[0]?.id ?? null);
    setSlide({ ...slide, elements: [...slide.elements, el] });
    setSelected(el.id);
  };
  const addApp = () => {
    const el = appEl({ x: 160, y: 160, w: 1600, h: 800 }, apps[0]?.id ?? null);
    setSlide({ ...slide, elements: [...slide.elements, el] });
    setSelected(el.id);
  };
  const addShape = (type: ShapeType) => {
    const line = type === 'line' || type === 'arrowLine' || type === 'dblArrowLine';
    const el = shapeEl(line ? { x: 560, y: 480, w: 800, h: 60 } : { x: 660, y: 340, w: 600, h: 400 }, type);
    setSlide({ ...slide, elements: [...slide.elements, el] });
    setSelected(el.id);
    setShapeMenu(false);
  };
  const addImageFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      const im = await fileToSlideImage(f);
      const el = imageEl(fitRect(im.w, im.h), im.src, { alt: '' });
      setSlide({ ...slide!, elements: [...slide!.elements, el] });
      setSelected(el.id);
    } catch { askConfirm({ title: sx('Image', 'تصویر'), message: sx('This file could not be read as a picture.', 'این فایل به‌عنوان تصویر خوانده نشد.'), confirmLabel: 'OK', onConfirm: () => undefined }); }
    if (imgInput.current) imgInput.current.value = '';
  };
  const addTable = () => {
    const t0 = allTables[0];
    const cells = t0 ? cellsFromTable(t0.columns.map((c) => c.name), t0.rows as unknown[][], 6) : [['A', 'B', 'C'], ['1', '2', '3'], ['4', '5', '6']];
    const el = tableEl({ x: 260, y: 240, w: 1400, h: 500 }, cells, t0 ? { source: { tableId: t0.name, rows: 6 } } : {});
    setSlide({ ...slide!, elements: [...slide!.elements, el] });
    setSelected(el.id);
  };
  const addButton = () => {
    const el = shapeEl({ x: 760, y: 840, w: 400, h: 110 }, 'round');
    el.shape = { ...el.shape, fill: 'var(--accent)', stroke: 'none', strokeW: 0, text: sx('Next ▶', 'بعدی ◀'), textColor: '#ffffff', textSize: 44, bold: true };
    el.link = '#next';
    setSlide({ ...slide, elements: [...slide.elements, el] });
    setSelected(el.id);
  };
  const addDiagram = () => {
    const el = diagramEl({ x: 260, y: 160, w: 1400, h: 800 }, SAMPLE_DIAGRAM);
    setSlide({ ...slide, elements: [...slide.elements, el] });
    setSelected(el.id);
  };
  const insertSmart = () => {
    const kind = SMART_KINDS.find((k) => k.id === smartKind)!;
    const items = smartItems(smartText, kind.max);
    if (items.length < kind.min) return;
    const accent = resolveTheme(slide.theme, customThemes).accent;
    const els = smartArt(smartKind, items, { x: 160, y: 260, w: 1600, h: 700 }, { rtl: lang === 'fa', accent });
    setSlide({ ...slide, elements: [...slide.elements, ...els] });
    setSelected(null);
    setSmartOpen(false);
    setSmartText('');
  };
  const delSlide = () =>
    askConfirm({
      title: t('slide.delete'),
      message: t('slide.deleteConfirm'),
      confirmLabel: t('common.delete'),
      danger: true,
      onConfirm: () => {
        upd((p) => ({ ...p, slides: p.slides.filter((x) => x.id !== slide.id) }));
        setIndex(Math.max(0, cur - 1));
      },
    });
  const dupSlide = (i = cur) => {
    const src = pres.slides[i];
    if (!src) return;
    upd((p) => ({ ...p, slides: [...p.slides.slice(0, i + 1), cloneSlide(src), ...p.slides.slice(i + 1)] }));
    setIndex(i + 1);
  };
  const moveSlide = (from: number, to: number) => {
    if (to < 0 || to >= count || from === to) return;
    upd((p) => ({ ...p, slides: moveItem(p.slides, from, to) }));
    setIndex(to);
  };
  dupRef.current = () => dupSlide();
  moveRef.current = (d) => moveSlide(cur, cur + d);
  const delPres = () =>
    askConfirm({
      title: t('slide.deletePres'),
      message: t('slide.deletePresConfirm', { name: pres.name }),
      confirmLabel: t('common.delete'),
      danger: true,
      onConfirm: () => deletePresentation(pres.id),
    });

  const sel = slide.elements.find((e) => e.id === selected) ?? null;
  const patchEl = (fn: (e: SlideEl) => SlideEl) => setSlide({ ...slide, elements: slide.elements.map((e) => (e.id === selected ? fn(e) : e)) });

  return (
    <div className="pres">
    {tplModal}
    {pptx.input}
    {smartOpen && (() => {
      const kind = SMART_KINDS.find((k) => k.id === smartKind)!;
      const n = smartItems(smartText, 99).length;
      return (
        <Modal title={sx('Diagram from text', 'نمودار از متن')} onClose={() => setSmartOpen(false)}>
          <div data-testid="smart-dialog" style={{ display: 'grid', gap: 10 }}>
            <select className="input" value={smartKind} onChange={(e) => setSmartKind(e.target.value as SmartKind)} data-testid="smart-kind">
              {SMART_KINDS.map((k) => <option key={k.id} value={k.id}>{sx(k.en, k.fa)}</option>)}
            </select>
            <textarea className="input" rows={8} value={smartText} onChange={(e) => setSmartText(e.target.value)} data-testid="smart-text" placeholder={sx('One item per line', 'هر مورد در یک خط')} />
            <p className="hint">{sx(`${kind.min}–${kind.max} items`, `${kind.min} تا ${kind.max} مورد`)}{n > kind.max ? sx(` — only the first ${kind.max} are used`, ` — فقط ${kind.max} مورد اول استفاده می‌شود`) : ''}</p>
            <button className="btn primary" disabled={n < kind.min} onClick={insertSmart} data-testid="smart-insert">{sx('Insert', 'درج')}</button>
          </div>
        </Modal>
      );
    })()}
      <input ref={imgInput} type="file" accept="image/*" hidden data-testid="add-image-file" onChange={(e) => void addImageFile(e.target.files?.[0])} />
      {shapeMenu && (
        <Modal title={sx('Shapes', 'شکل‌ها')} onClose={() => setShapeMenu(false)} footer={<button className="btn" onClick={() => setShapeMenu(false)}>{sx('Close', 'بستن')}</button>}>
          <ShapeGallery onPick={(ty) => { setShapeMenu(false); addShape(ty); }} />
        </Modal>
      )}

      <RibbonAside><UndoBar section="presentations" /></RibbonAside>
      <RibbonTab id="pres-home" label={sx('Presentation', 'ارائه')} order={5}>
        <RibbonGroup label={sx('Current presentation', 'ارائهٔ جاری')}>
          <div className="rb-fields">
            <select className="select" aria-label={t('slide.select')} data-testid="pres-select" dir="auto" value={pres.id} onChange={(e) => { setActivePresentation(e.target.value); setIndex(0); }}>
              {presentations.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <input className="input" dir="auto" aria-label={t('slide.name')} data-testid="pres-name" value={pres.name} onChange={(e) => upd((p) => ({ ...p, name: e.target.value }))} />
          </div>
          <RibbonBtn icon="plus" label={t('slide.new')} data-testid="pres-new" onClick={() => setTplOpen(true)} />
          <RibbonBtn icon="upload" label={sx('Open PowerPoint', 'باز کردن PowerPoint')} data-testid="pres-open-pptx" title={sx('Open a .pptx file as a new presentation', 'باز کردن فایل ‎.pptx‎ به‌صورت ارائهٔ تازه')} onClick={pptx.pick} />
          <RibbonBtn icon="trash" label={t('slide.deletePres')} data-testid="pres-del" onClick={delPres} />
        </RibbonGroup>
        <RibbonGroup label={sx('Show', 'نمایش')}>
          <RibbonBtn icon="play" label={t('slide.present')} className="primary" data-testid="present-btn" onClick={() => setShowing(cur)} />
        </RibbonGroup>
      </RibbonTab>
      <RibbonTab id="pres-insert" label={sx('Insert', 'درج')} order={10}>
        <RibbonGroup label={sx('Content', 'محتوا')}>
          <RibbonBtn icon="edit" label={t('slide.addText')} data-testid="add-text" onClick={addText} />
          <RibbonBtn icon="table" label={sx('Table', 'جدول')} data-testid="add-table-el" onClick={addTable} />
          <RibbonBtn icon="chartColumn" label={t('slide.addChart')} data-testid="add-chart" disabled={dashboards.length === 0} title={dashboards.length === 0 ? t('slide.noDashboards') : undefined} onClick={addChart} />
          <RibbonBtn icon="app" label={sx('Add app', 'افزودن اپ')} data-testid="add-app-el" disabled={apps.length === 0} title={apps.length === 0 ? sx('Create an app first (Apps page)', 'ابتدا در صفحهٔ اپ‌ها یک اپ بسازید') : undefined} onClick={addApp} />
          {dashboards.length === 0 && <span className="sv-note rb-note" data-testid="nodash-note">{lang === 'fa' ? 'نمودارها از داشبورد می‌آیند. برای داده‌های نظرسنجی: نظرسنجی ← انتشار ← «ساخت داشبورد».' : 'Charts come from dashboards. For survey data: Surveys → Publish → “Create dashboard”.'}</span>}
        </RibbonGroup>
        <RibbonGroup label={sx('Graphics', 'تصویر و شکل')}>
          <RibbonBtn icon="edit" label={sx('Shapes', 'شکل‌ها')} data-testid="add-shape" aria-expanded={shapeMenu} onClick={() => setShapeMenu(true)} />
          <RibbonBtn icon="upload" label={sx('Picture', 'تصویر')} data-testid="add-image" onClick={() => imgInput.current?.click()} />
          <RibbonBtn icon="relations" label={sx('Flowchart', 'فلوچارت')} data-testid="add-diagram" onClick={addDiagram} />
          <RibbonBtn icon="relations" label={sx('Diagram from text', 'نمودار از متن')} data-testid="add-smartart" onClick={() => setSmartOpen(true)} />
          <RibbonBtn glyph="▭" label={sx('Button', 'دکمه')} data-testid="add-button" onClick={addButton} />
        </RibbonGroup>
      </RibbonTab>
      <RibbonTab id="pres-review" label={sx('Review', 'بازبینی')} order={20}>
        <RibbonGroup label={sx('Check', 'بررسی')}>
          <RibbonBtn icon="alert" label={sx('Check', 'بررسی')} data-testid="pres-check" title={sx('Check readability: small text, too many words, low contrast, missing titles', 'بررسی خوانایی: متن ریز، کلمهٔ زیاد، کنتراست کم، عنوان نبودن')} onClick={() => setCheckOpen(true)}>
            {issues.length > 0 && <span className="badge" data-testid="check-count" data-warn={warnCount}>{issues.length}</span>}
          </RibbonBtn>
        </RibbonGroup>
        <RibbonGroup label={sx('View', 'نمایش')}>
          <RibbonBtn icon="note" label={sx('Outline', 'طرح‌کلی')} data-testid="pres-outline" aria-pressed={outline} className={outline ? 'on' : ''} title={sx('Write and re-order the whole story as text', 'نوشتن و جابه‌جایی کل روایت به‌صورت متن')} onClick={() => { setOutline((v) => !v); setSorter(false); }} />
          <RibbonBtn icon="layers" label={sx('Slide sorter', 'مرتب‌ساز اسلاید')} data-testid="pres-sorter" aria-pressed={sorter} className={sorter ? 'on' : ''} onClick={() => { setSorter((v) => !v); setOutline(false); }} />
        </RibbonGroup>
      </RibbonTab>
      <RibbonTab id="pres-output" label={sx('Output', 'خروجی')} order={30}>
        <RibbonGroup label={sx('Print and share', 'چاپ و اشتراک')}>
          <RibbonBtn icon="download" label={t('slide.pdf')} data-testid="export-pdf" title={t('slide.pdfHint')} onClick={() => setPrintPresentation(pres.id)} />
          <RibbonBtn icon="download" label={sx('Handout', 'جزوه')} data-testid="pres-handout" title={sx('Print or save a handout: slides with your speaker notes, or with ruled lines for the audience', 'چاپ یا ذخیرهٔ جزوه: اسلاید همراه یادداشت‌های سخنران، یا همراه خط‌های یادداشت‌برداری برای حضار')} onClick={() => setHandoutOpen(true)} />
          <RibbonBtn icon="download" label="PowerPoint" data-testid="pres-pptx" title={sx('Text, shapes, pictures, tables, notes and transitions become real PowerPoint objects; charts and apps are left as marked boxes', 'متن، شکل، تصویر، جدول، یادداشت و انتقال‌ها اشیای واقعی PowerPoint می‌شوند؛ نمودار و اپ به‌صورت کادر علامت‌دار می‌مانند')} onClick={() => void exportPptx(pres, customThemes, lang === 'fa')} />
          <RibbonBtn icon="globe" label={t('export.html')} data-testid="pres-html" title={t('export.htmlHint')} onClick={() => saveItemHtml('present', pres.id)} />
        </RibbonGroup>
      </RibbonTab>

      {/* on a phone everything is one column: slide on top, element buttons, then the settings */}
      <div className={`pres-body ${phone ? `phone${thumbsHidden ? ' no-thumbs' : ''}` : pc}`}>
        {phone ? (
          <div className="phone-nav">
            <button type="button" className="btn sm" data-testid="phone-slides" aria-expanded={!thumbsHidden} onClick={toggleThumbs}>☰ {sx('Slides', 'اسلایدها')}</button>
            <span className="spacer" />
            <button type="button" className="btn sm" data-testid="phone-prev" disabled={cur === 0} aria-label={sx('Previous slide', 'اسلاید قبلی')} onClick={() => setIndex(cur - 1)}>{lang === 'fa' ? '›' : '‹'}</button>
            <b dir="ltr">{cur + 1} / {count}</b>
            <button type="button" className="btn sm" data-testid="phone-next" disabled={cur >= count - 1} aria-label={sx('Next slide', 'اسلاید بعدی')} onClick={() => setIndex(cur + 1)}>{lang === 'fa' ? '‹' : '›'}</button>
          </div>
        ) : (
          <>
            <PanelToggle id="thumbs" side="start" label={lang === 'fa' ? 'جمع/باز کردن لیست اسلایدها' : 'Toggle slide list'} />
            <PanelToggle id="pprops" side="end" label={lang === 'fa' ? 'جمع/باز کردن ویژگی‌ها' : 'Toggle properties'} />
          </>
        )}
        <aside className="pres-thumbs" aria-label={t('slide.slides')}>
          <div className="thumb-tools" role="toolbar" aria-label={t('slide.slides')}>
            <button className="btn sm icon-only" disabled={cur === 0} title={`${t('slide.moveUp')} (Alt+↑)`} aria-label={t('slide.moveUp')} data-testid="slide-up" onClick={() => moveSlide(cur, cur - 1)}><Icon name="chevronUp" size={14} /></button>
            <button className="btn sm icon-only" disabled={cur >= count - 1} title={`${t('slide.moveDown')} (Alt+↓)`} aria-label={t('slide.moveDown')} data-testid="slide-down" onClick={() => moveSlide(cur, cur + 1)}><Icon name="chevronDown" size={14} /></button>
            <button className="btn sm icon-only" title={`${t('dash.duplicate')} (Ctrl+D)`} aria-label={t('dash.duplicate')} data-testid="slide-dup" onClick={() => dupSlide()}><Icon name="copy" size={14} /></button>
            <button className="btn sm icon-only danger" disabled={count <= 1} title={t('slide.delete')} aria-label={t('slide.delete')} data-testid="slide-del" onClick={delSlide}><Icon name="trash" size={14} /></button>
          </div>
          {pres.slides.map((s, i) => (
            <div
              key={s.id}
              className={`thumb-wrap${dragOver === i && dragFrom !== null && dragFrom !== i ? (dragFrom < i ? ' drop-after' : ' drop-before') : ''}`}
              draggable
              onDragStart={(e) => { setDragFrom(i); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(i)); }}
              onDragOver={(e) => { if (dragFrom !== null) { e.preventDefault(); setDragOver(i); } }}
              onDrop={(e) => { e.preventDefault(); if (dragFrom !== null) moveSlide(dragFrom, i); setDragFrom(null); setDragOver(null); }}
              onDragEnd={() => { setDragFrom(null); setDragOver(null); }}
            >
              <button className={`thumb${i === cur ? ' active' : ''}`} onClick={() => setIndex(i)} aria-label={t('slide.goto', { n: i + 1 })} aria-current={i === cur} data-testid="thumb">
                <span className="thumb-n">{i + 1}</span>
                <SlideCanvas slide={s} fixedWidth={150} footer={pres.footer} master={pres.master} index={i} total={count} />
                {issues.some((x) => x.slide === i && x.level === 'warn') && <span className="thumb-flag" data-testid="thumb-flag" aria-hidden="true">!</span>}
              </button>
            </div>
          ))}
          <div className="thumb-add">
            <button className="btn sm" onClick={() => setLayoutMenu((v) => !v)} aria-expanded={layoutMenu} data-testid="add-slide"><Icon name="plus" size={14} /> {t('slide.add')}</button>
            {layoutMenu && (
              <div className="layout-menu" role="menu">
                <button role="menuitem" className="menu-item" onClick={addAgenda} data-testid="layout-agendaAuto">{sx('Agenda from slide titles (linked)', 'فهرست مطالب از عنوان اسلایدها (با لینک)')}</button>
                {SLIDE_LAYOUTS.map((l) => (
                  <button key={l} role="menuitem" className="menu-item" onClick={() => addSlide(l)} data-testid={`layout-${l}`}>{LAYOUT_LABELS[l] ? sx(...LAYOUT_LABELS[l]!) : t(`slide.layout.${l}` as Key)}</button>
                ))}
              </div>
            )}
          </div>
        </aside>

        {outline ? (
          <OutlineView pres={pres} current={cur} onChange={upd} onOpen={(i) => { setIndex(i); setOutline(false); }} />
        ) : sorter ? (
          <div className="pres-sorter" data-testid="slide-sorter">
            {pres.slides.map((sl, i) => (
              <div
                key={sl.id}
                className={`sorter-card${i === cur ? ' current' : ''}${dragOver === i && dragFrom !== null && dragFrom !== i ? (dragFrom < i ? ' drop-after' : ' drop-before') : ''}`}
                draggable
                onDragStart={(e) => { setDragFrom(i); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(i)); }}
                onDragOver={(e) => { if (dragFrom !== null) { e.preventDefault(); setDragOver(i); } }}
                onDrop={(e) => { e.preventDefault(); if (dragFrom !== null) moveSlide(dragFrom, i); setDragFrom(null); setDragOver(null); }}
                onDragEnd={() => { setDragFrom(null); setDragOver(null); }}
              >
                <button className="sorter-thumb" data-testid={`sorter-${i}`} onClick={() => { setIndex(i); setSorter(false); }} aria-label={`${i + 1}`}>
                  <SlideCanvas slide={sl} fixedWidth={250} footer={pres.footer} master={pres.master} index={i} total={count} />
                </button>
                <div className="sorter-meta">
                  <b>{i + 1}</b>
                  <span className="hint">{[sl.transition ? sx('transition', 'انتقال') : '', sl.elements.some((x) => x.anim) ? sx('animation', 'انیمیشن') : '', sl.notes?.trim() ? sx('notes', 'یادداشت') : ''].filter(Boolean).join(' · ')}</span>
                  <span className="spacer" />
                  <button className="btn ghost sm icon-only" aria-label={t('dash.duplicate')} onClick={() => dupSlide(i)}><Icon name="copy" size={14} /></button>
                </div>
              </div>
            ))}
          </div>
        ) : (
        <div className="pres-stage">
          <div className="pres-stage-inner">
            <SlideCanvas slide={slide} interactive selectedId={selected} extraIds={extra} onChange={setSlide} deckFilters={pres.filters} footer={pres.footer} master={editMaster ? undefined : pres.master} index={cur} total={count}
              onSelect={(id, add) => {
                if (add && id && selected && id !== selected) setExtra((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id]));
                else if (add && id && !selected) setSelected(id);
                else if (!add && id && extra.length > 0 && (id === selected || extra.includes(id))) return; // dragging one of several selected elements
                else { setSelected(id); setExtra([]); }
              }} />
            {phone && <SlideStrip elements={slide.elements} selected={selected} fa={lang === 'fa'} onSelect={(id) => { setSelected(id); setExtra([]); }} onAddText={addText} />}
          </div>
          <div className="pres-notes">
            <label className="label" htmlFor="notes">{t('slide.notes')}</label>
            <textarea id="notes" className="input" dir="auto" rows={2} value={slide.notes} placeholder={t('slide.notesHint')} onChange={(e) => setSlide({ ...slide, notes: e.target.value })} />
          </div>
        </div>
        )}

        <aside className={`pres-props${sel ? '' : ' split'}`}>
          {sel && extra.length > 0 ? (
            <MultiProps
              els={slide.elements.filter((x) => x.id === sel.id || extra.includes(x.id))}
              onApply={(boxes) => setSlide({ ...slide, elements: slide.elements.map((x) => (boxes[x.id] ? { ...x, rect: boxes[x.id] } : x)) })}
              onMerge={(op) => {
                const items = slide.elements.filter((x): x is SlideShape => x.kind === 'shape' && (x.id === sel.id || extra.includes(x.id)));
                const ordered = [...items.filter((x) => x.id === sel.id), ...items.filter((x) => x.id !== sel.id)];
                const m = mergeShapes(ordered.map((x) => ({ rect: x.rect, shape: x.shape })), op);
                if (!m) return;
                const drop = new Set(ordered.slice(1).map((x) => x.id));
                setSlide({ ...slide, elements: slide.elements.filter((x) => !drop.has(x.id)).map((x) => (x.id === sel.id && x.kind === 'shape' ? { ...x, rect: m.rect, shape: m.shape } : x)) });
                setExtra([]);
              }}
              onDelete={() => { const gone = new Set([sel.id, ...extra]); setSlide({ ...slide, elements: slide.elements.filter((x) => !gone.has(x.id)) }); setSelected(null); setExtra([]); }}
              onClear={() => setExtra([])}
            />
          ) : sel ? (
            <ElementProps count={count}
              el={sel}
              onChange={patchEl}
              onDelete={() => { setSlide({ ...slide, elements: slide.elements.filter((x) => x.id !== sel.id) }); setSelected(null); }}
              onFront={() => setSlide({ ...slide, elements: [...slide.elements.filter((x) => x.id !== sel.id), sel] })}
              onArrange={(op) => setSlide({ ...slide, elements: arrange(slide.elements, sel.id, op) })}
              mergeIds={sel.kind === 'shape' ? mergeCandidates(slide.elements.filter((x): x is SlideShape => x.kind === 'shape').map((x) => ({ id: x.id, rect: x.rect, shape: x.shape })), sel.id).map((x) => x.id) : []}
              onMerge={(op) => {
                if (sel.kind !== 'shape') return;
                const shapes = slide.elements.filter((x): x is SlideShape => x.kind === 'shape').map((x) => ({ id: x.id, rect: x.rect, shape: x.shape }));
                const others = mergeCandidates(shapes, sel.id);
                const m = mergeShapes([{ rect: sel.rect, shape: sel.shape }, ...others], op);
                if (!m) return;
                const drop = new Set(others.map((x) => x.id));
                setSlide({ ...slide, elements: slide.elements.filter((x) => !drop.has(x.id)).map((x) => (x.id === sel.id ? { ...sel, rect: m.rect, shape: m.shape } : x)) });
              }}
              onBreak={() => {
                if (sel.kind !== 'shape' || !sel.shape.parts) return;
                const pieces = breakApart({ rect: sel.rect, shape: sel.shape }).map((q) => ({ id: uid('el'), kind: 'shape' as const, rect: q.rect, shape: q.shape }));
                const i = slide.elements.findIndex((x) => x.id === sel.id);
                const els = slide.elements.slice(); els.splice(i, 1, ...pieces);
                setSlide({ ...slide, elements: els });
                setSelected(pieces[0].id);
              }}
            />
          ) : (
            <div className="pres-props-split">
              <div className="col" style={{ gap: 10 }}>
                <div className="props-title">{t('slide.slideProps')}</div>
                <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                <button className="btn sm" disabled={cur === 0} onClick={() => { upd((p) => ({ ...p, slides: moveItem(p.slides, cur, cur - 1) })); setIndex(cur - 1); }}><Icon name="chevronLeft" size={14} /> {t('slide.moveUp')}</button>
                <button className="btn sm" disabled={cur >= count - 1} onClick={() => { upd((p) => ({ ...p, slides: moveItem(p.slides, cur, cur + 1) })); setIndex(cur + 1); }}>{t('slide.moveDown')} <Icon name="chevronRight" size={14} /></button>
                <button className="btn sm" onClick={() => { upd((p) => ({ ...p, slides: [...p.slides.slice(0, cur + 1), cloneSlide(slide), ...p.slides.slice(cur + 1)] })); setIndex(cur + 1); }}><Icon name="copy" size={14} /> {t('dash.duplicate')}</button>
                <button className="btn sm danger" onClick={delSlide} disabled={count <= 1}><Icon name="trash" size={14} /> {t('common.delete')}</button>
              </div>
                <div className="field">
                  <span className="label">{t('slide.theme')}</span>
                <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 0 }}>
                    <button className="btn sm" data-testid="theme-all" onClick={() => upd((p) => ({ ...p, slides: p.slides.map((x) => ({ ...x, theme: slide.theme })) }))}>{t('theme.applyAll')}</button>
                    <button className="btn sm" data-testid="style-all" title={sx('Theme, background and transition of this slide → every slide (content stays)', 'تم، پس‌زمینه و انتقال این اسلاید ← همهٔ اسلایدها (محتوا دست نمی‌خورد)')} onClick={() => upd((p) => ({ ...p, slides: applySlideStyle(p.slides, realSlide ?? slide) }))}>{sx('Whole style → all slides', 'کل استایل ← همهٔ اسلایدها')}</button>
                    <button className="btn sm" data-testid="theme-customize" onClick={() => {
                      const cur = resolveTheme(slide.theme, customThemes);
                      setThemeEd(cur.custom ? cur : newCustomTheme(uid('th'), t('theme.copyName', { name: t(`dtheme.${cur.id}` as Key) }), cur));
                    }}>{t('theme.customize')}</button>
                    {resolveTheme(slide.theme, customThemes).custom && (
                      <button className="btn sm danger" onClick={() => deleteTheme(slide.theme)}><Icon name="trash" size={14} /> {t('theme.delete')}</button>
                    )}
                  </div>
                  <div className="row" style={{ gap: 4, flexWrap: 'wrap', alignItems: 'center' }} data-testid="slide-variants">
                    <span className="hint">{t('theme.variants')}</span>
                    {COLOR_VARIANTS.map((v) => (
                      <button key={v.id} className="btn ghost icon-only" data-testid={`slide-variant-${v.id}`} title={t(`variant.${v.id}` as Key)} aria-label={t(`variant.${v.id}` as Key)} onClick={() => {
                        const base = resolveTheme(slide.theme, customThemes);
                        const x = themeVariant(base, v.id);
                        const out = base.custom ? { ...base, accent: x.accent, series: x.series, decorColor: undefined } : { ...newCustomTheme(uid('th'), `${t(`dtheme.${base.id}` as Key)} · ${t(`variant.${v.id}` as Key)}`, base), accent: x.accent, series: x.series, decorColor: undefined };
                        saveTheme(out);
                        setSlide({ ...slide, theme: out.id });
                      }}><span style={{ width: 16, height: 16, borderRadius: 8, background: v.accent, display: 'inline-block', border: '1px solid #0004' }} /></button>
                    ))}
                  </div>
                  <div className="pres-themes-scroll">
                    <div className="theme-grid" role="radiogroup" aria-label={t('slide.theme')} data-testid="theme-grid">
                      {allThemes(customThemes).map((th) => (
                        <button key={th.id} role="radio" aria-checked={slide.theme === th.id} aria-pressed={slide.theme === th.id} className="theme-tile" data-testid={`theme-${th.id}`} title={th.custom ? th.name : t(`dtheme.${th.id}` as Key)} onClick={() => setSlide({ ...slide, theme: th.id })}>
                          <ThemePreview theme={th} />
                          <span dir="auto">{th.custom ? th.name : t(`dtheme.${th.id}` as Key)}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                <SlideBgEditor bg={slide.bg} onChange={(b) => setSlide({ ...slide, bg: b })} onAll={() => slide.bg && upd((p) => ({ ...p, slides: p.slides.map((x) => ({ ...x, bg: slide.bg })) }))} />
                <div className="field">
                  <span className="label">{sx('Filters for the whole deck', 'فیلتر کل ارائه')}</span>
                  <DeckFilters testid="deck-filters" filters={pres.filters ?? []} queryIds={deckQueryIds(pres, dashboards)} onChange={(f) => upd((p) => ({ ...p, filters: f }))} />
                </div>
                <div className="field">
                  <span className="label">{sx('Filters for this slide only', 'فیلتر فقط این اسلاید')}</span>
                  <DeckFilters testid="slide-filters" filters={slide.filters ?? []} queryIds={deckQueryIds(pres, dashboards, slide)} onChange={(f) => setSlide({ ...slide, filters: f })} />
                </div>
                <div className="field" data-testid="master-box">
                  <span className="label">{sx('Master slide', 'اسلاید مستر')}</span>
                  <button className={`btn sm${editMaster ? ' primary' : ''}`} data-testid="edit-master" onClick={() => { setEditMaster((v) => !v); setSelected(null); setExtra([]); }}>{editMaster ? sx('Back to the slides', 'بازگشت به اسلایدها') : sx('Edit the master (logo, lines… on every slide)', 'ویرایش مستر (لوگو، خط… روی همهٔ اسلایدها)')}</button>
                  {editMaster && <p className="hint">{sx('Whatever you put here appears behind every slide. Text, shapes, pictures and flowcharts work here.', 'هر چه اینجا بگذارید پشت همهٔ اسلایدها دیده می‌شود. متن، شکل، تصویر و فلوچارت پشتیبانی می‌شود.')}</p>}
                  {!editMaster && pres.master?.length ? <label className="check"><input type="checkbox" data-testid="no-master" checked={!!realSlide?.noMaster} onChange={(e) => upd((p) => ({ ...p, slides: p.slides.map((x) => (x.id === realSlide!.id ? { ...x, noMaster: e.target.checked || undefined } : x)) }))} /> {sx('Hide master items on this slide', 'نمایش ندادن مستر در این اسلاید')}</label> : null}
                </div>
                {!editMaster && <div className="field" data-testid="slide-transition">
                  <span className="label">{sx('Transition to this slide', 'انتقال به این اسلاید')}</span>
                  <button className="btn sm" data-testid="trans-all" style={{ marginBottom: 4 }} onClick={() => upd((p) => ({ ...p, slides: applySlideStyle(p.slides, realSlide ?? slide, { transition: true }) }))}>{sx('Use this transition on all slides', 'این انتقال برای همهٔ اسلایدها')}</button>
                  <select className="select" data-testid="p-trans-kind" value={slide.transition?.kind ?? 'none'} onChange={(e) => setSlide({ ...slide, transition: e.target.value === 'none' ? undefined : { kind: e.target.value as TransKind, ms: slide.transition?.ms } })}>
                    {TRANS_KINDS.map(([k, en, fa]) => <option key={k} value={k}>{sx(en, fa)}</option>)}
                  </select>
                  {slide.transition && (
                    <div className="row" style={{ gap: 6, alignItems: 'center' }}>
                      <span className="hint">{sx('Length (ms)', 'مدت (میلی‌ثانیه)')}</span>
                      <input type="number" className="input sm" dir="ltr" min={100} step={100} value={slide.transition.ms ?? 500} onChange={(e) => setSlide({ ...slide, transition: { ...slide.transition!, ms: Math.max(100, Number(e.target.value) || 500) } })} />
                      <button className="btn sm" data-testid="trans-all" onClick={() => upd((p) => ({ ...p, slides: p.slides.map((x) => ({ ...x, transition: slide.transition })) }))}>{sx('Apply to all', 'برای همه')}</button>
                    </div>
                  )}
                </div>}
                {!editMaster && slide.elements.some((x) => x.anim) && (
                  <div className="field" data-testid="anim-order">
                    <span className="label">{sx('Animation order', 'ترتیب انیمیشن‌ها')}</span>
                    {(() => {
                      const plan = planAnimations(slide.elements);
                      const names: Record<string, [string, string]> = { text: ['Text', 'متن'], chart: ['Chart', 'نمودار'], app: ['App', 'اپ'], diagram: ['Flowchart', 'فلوچارت'], shape: ['Shape', 'شکل'], image: ['Picture', 'تصویر'], table: ['Table', 'جدول'] };
                      const list = slide.elements.map((x, ix) => ({ x, ix })).filter((q) => q.x.anim);
                      const mv = (ix: number, d: number) => { const j = ix + d; if (j < 0 || j >= slide.elements.length) return; const els = slide.elements.slice(); [els[ix], els[j]] = [els[j], els[ix]]; setSlide({ ...slide, elements: els }); };
                      return list.map(({ x, ix }) => (
                        <div key={x.id} className="row" style={{ gap: 4, alignItems: 'center' }}>
                          <button className={`btn ghost sm${selected === x.id ? ' active' : ''}`} onClick={() => setSelected(x.id)} style={{ flex: 1, textAlign: 'start' }}>
                            {(plan.steps.get(x.id)?.group ?? 0) === 0 ? sx('Auto', 'خودکار') : `${sx('Click', 'کلیک')} ${plan.steps.get(x.id)!.group}`} · {x.kind === 'text' ? (x.text.slice(0, 18) || '…') : sx(...names[x.kind])}
                          </button>
                          <button className="btn ghost sm" aria-label="up" onClick={() => mv(ix, -1)}>↑</button>
                          <button className="btn ghost sm" aria-label="down" onClick={() => mv(ix, 1)}>↓</button>
                        </div>
                      ));
                    })()}
                  </div>
                )}
                <div className="field" data-testid="deck-footer">
                  <span className="label">{sx('Footer and slide numbers', 'پاورقی و شماره اسلاید')}</span>
                  <input className="input" dir="auto" data-testid="footer-text" placeholder={sx('Footer text (company, date…)', 'متن پاورقی (نام سازمان، تاریخ…)')} value={pres.footer?.text ?? ''} onChange={(e) => upd((p) => ({ ...p, footer: { text: e.target.value, number: p.footer?.number ?? false, skipFirst: p.footer?.skipFirst ?? true } }))} />
                  <label className="check"><input type="checkbox" data-testid="footer-number" checked={pres.footer?.number ?? false} onChange={(e) => upd((p) => ({ ...p, footer: { text: p.footer?.text ?? '', number: e.target.checked, skipFirst: p.footer?.skipFirst ?? true } }))} /> {sx('Slide number', 'شمارهٔ اسلاید')}</label>
                  <label className="check"><input type="checkbox" checked={pres.footer?.skipFirst ?? true} onChange={(e) => upd((p) => ({ ...p, footer: { text: p.footer?.text ?? '', number: p.footer?.number ?? false, skipFirst: e.target.checked } }))} /> {sx('Not on the first slide', 'روی اسلاید اول نباشد')}</label>
                </div>
                <p className="hint">{t('slide.hint')}</p>

              </div>
            </div>
          )}
        </aside>
      </div>

      {handoutOpen && (
        <Modal title={sx('Handout', 'جزوه')} onClose={() => setHandoutOpen(false)} narrow>
          <div className="col" style={{ gap: 10 }} data-testid="handout-dialog">
            <p className="hint">{sx('Opens the print window; choose “Save as PDF” there to get a file. Paper size is A4.', 'پنجرهٔ چاپ باز می‌شود؛ برای گرفتن فایل در آن «ذخیره به‌صورت PDF» را انتخاب کنید. اندازهٔ کاغذ A4 است.')}</p>
            <button className="btn" data-testid="ho-notes-btn" onClick={() => { setHandoutOpen(false); setPrintPresentation(pres.id, 'notes'); }}>
              {sx('One slide per page, with my speaker notes below', 'هر اسلاید در یک صفحه، با یادداشت‌های من زیرش')}
            </button>
            <button className="btn" data-testid="ho-lines-btn" onClick={() => { setHandoutOpen(false); setPrintPresentation(pres.id, 'lines'); }}>
              {sx('Three slides per page, with ruled lines for the audience', 'سه اسلاید در هر صفحه، با خط‌های یادداشت‌برداری برای حضار')}
            </button>
          </div>
        </Modal>
      )}
      {checkOpen && <SlideCheckPanel issues={issues} onClose={() => setCheckOpen(false)} onGo={(sl, el) => { setCheckOpen(false); setEditMaster(false); setSorter(false); setIndex(sl); setTimeout(() => setSelected(el), 0); }} />}
      {themeEd && (
        <ThemeEditor
          key={themeEd.id}
          initial={themeEd}
          onClose={() => setThemeEd(null)}
          onSave={(th) => {
            saveTheme(th);
            setThemeEd(null);
            if (slide) setSlide({ ...slide, theme: th.id });
          }}
        />
      )}
      {showing !== null && <PresentOverlay presentation={pres} start={showing} onExit={() => setShowing(null)} />}
    </div>
  );
}

function ElementProps({ count, el, onChange, onDelete, onFront, onArrange, mergeIds, onMerge, onBreak }: { count: number; el: SlideEl; onChange: (fn: (e: SlideEl) => SlideEl) => void; onDelete: () => void; onFront: () => void; onArrange: (op: ArrangeOp) => void; mergeIds: string[]; onMerge: (op: MergeOp) => void; onBreak: () => void }) {
  const t = useT();
  const dashboards = useStore((s) => s.dashboards);
  const sx = useSx();
  const apps = useStore((x) => x.apps);
  const text = el.kind === 'text' ? (el as SlideText) : null;
  const setText = (p: Partial<SlideText>) => onChange((e) => ({ ...(e as SlideText), ...p }));
  const dash = el.kind === 'chart' ? dashboards.find((d) => d.id === el.dashboardId) : undefined;

  return (
    <div className="col" style={{ gap: 12 }}>
      <div className="props-title">{text ? t('slide.textProps') : el.kind === 'shape' ? sx('Shape', 'شکل') : el.kind === 'app' ? sx('App', 'اپ') : el.kind === 'diagram' ? sx('Flowchart', 'فلوچارت') : el.kind === 'image' ? sx('Picture', 'تصویر') : el.kind === 'table' ? sx('Table', 'جدول') : t('slide.chartProps')}</div>
      {text && (
        <>
          <div className="field">
            <label className="label" htmlFor="p-size">{t('slide.size')}</label>
            <input id="p-size" className="input" type="number" min={12} max={300} dir="ltr" value={text.size} onChange={(e) => setText({ size: Math.max(12, Math.min(300, Number(e.target.value) || 12)) })} />
          </div>
          <div className="row" style={{ gap: 6 }}>
            <button className={`btn sm${text.bold ? ' primary' : ''}`} aria-pressed={text.bold} onClick={() => setText({ bold: !text.bold })} aria-label={t('slide.bold')}><b>B</b></button>
            <button className={`btn sm${text.italic ? ' primary' : ''}`} aria-pressed={text.italic} onClick={() => setText({ italic: !text.italic })} aria-label={t('slide.italic')}><i>I</i></button>
            <span className="seg" role="radiogroup" aria-label={t('slide.align')}>
              {(['start', 'center', 'end'] as const).map((a) => (
                <button key={a} role="radio" aria-checked={text.align === a} className={text.align === a ? 'active' : ''} onClick={() => setText({ align: a })}>{t(`slide.align.${a}` as Key)}</button>
              ))}
            </span>
          </div>
          <div className="field">
            <span className="label">{t('slide.color')}</span>
            <span className="seg" role="radiogroup">
              {(['text', 'muted', 'accent'] as const).map((c) => (
                <button key={c} role="radio" aria-checked={!text.colorHex && text.color === c} className={!text.colorHex && text.color === c ? 'active' : ''} onClick={() => setText({ color: c, colorHex: undefined })}>{t(`slide.color.${c}` as Key)}</button>
              ))}
            </span>
            <input type="color" data-testid="text-color" aria-label={t('slide.color')} value={text.colorHex ?? '#000000'} onChange={(e) => setText({ colorHex: e.target.value })} />
          </div>
          <div className="field">
            <span className="label">{sx('List', 'فهرست')}</span>
            <span className="seg" role="radiogroup">
              {([['', 'None', 'ندارد'], ['bullet', 'Bullets', 'نقطه‌ای'], ['number', 'Numbered', 'شماره‌دار']] as const).map(([k, en, fa]) => (
                <button key={k} role="radio" aria-checked={(text.list ?? '') === k} data-testid={`p-list-${k || 'none'}`} className={(text.list ?? '') === k ? 'active' : ''} onClick={() => setText({ list: k || undefined })}>{sx(en, fa)}</button>
              ))}
            </span>
          </div>
          <SlideLinkField id="p-link" value={text.link} count={count} onChange={(link) => setText({ link })} />
          <p className="hint">{t('slide.editHint')}</p>
        </>
      )}
      {el.kind === 'shape' && <ShapeArrange onArrange={onArrange} canMergeNow={mergeIds.length > 0 && !el.shape.parts} onMerge={onMerge} onBreak={onBreak} merged={!!el.shape.parts} />}
      {el.kind === 'shape' && <SlideLinkField id="p-slink" value={el.link} count={count} onChange={(link) => onChange((x) => ({ ...(x as typeof el), link }))} />}
      {el.kind === 'shape' && <ShapeProps st={el.shape} onChange={(p) => onChange((x) => ({ ...(x as typeof el), shape: { ...(x as typeof el).shape, ...p } }))} />}
      {(el.kind === 'chart' || el.kind === 'diagram' || el.kind === 'table') && (
        <div className="field">
          <label className="label" htmlFor="p-alt2">{sx('Description (alt text)', 'توضیح (متن جایگزین)')}</label>
          <input id="p-alt2" data-testid="p-alt2" className="input" dir="auto" value={el.alt ?? ''} placeholder={sx('What this shows, in one sentence', 'این چه چیزی را نشان می‌دهد، در یک جمله')} onChange={(e) => onChange((x) => ({ ...(x as typeof el), alt: e.target.value || undefined }))} />
        </div>
      )}
      {el.kind === 'diagram' && splitPages(el.code).length > 1 && (
        <label className="label" style={{ display: 'grid', gap: 2 }}>{sx('Page shown on this slide', 'صفحهٔ نمایش‌داده‌شده در این اسلاید')}
          <select className="select sm" data-testid="dg-slide-page" value={Math.min(el.page ?? 0, splitPages(el.code).length - 1)} onChange={(e) => onChange((x) => ({ ...(x as typeof el), page: Number(e.target.value) }))}>
            {splitPages(el.code).map((p, i) => <option key={i} value={i}>{p.name || `${sx('Page', 'صفحه')} ${i + 1}`}</option>)}
          </select>
        </label>
      )}
      {el.kind === 'diagram' && <DiagramEditor code={el.code} onCode={(code) => onChange((x) => ({ ...(x as typeof el), code }))} />}
      {el.kind === 'chart' && (
        <>
          <div className="field">
            <label className="label" htmlFor="p-dash">{t('slide.dashboard')}</label>
            <select id="p-dash" className="select" dir="auto" value={el.dashboardId ?? ''} onChange={(e) => {
              const d = dashboards.find((x) => x.id === e.target.value);
              onChange((x) => ({ ...(x as typeof el), dashboardId: d?.id ?? null, widgetId: d?.widgets[0]?.id ?? null }));
            }}>
              <option value="">—</option>
              {dashboards.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </div>
          <div className="field">
            <label className="label" htmlFor="p-widget">{t('slide.widget')}</label>
            <select id="p-widget" className="select" dir="auto" value={el.widgetId ?? ''} onChange={(e) => onChange((x) => ({ ...(x as typeof el), widgetId: e.target.value || null }))}>
              <option value="">—</option>
              {dash?.widgets.map((w) => <option key={w.id} value={w.id}>{w.title || t(`wtype.${w.type}` as Key)}</option>)}
            </select>
          </div>
        </>
      )}
      {el.kind === 'app' && (
        <div className="field">
          <label className="label" htmlFor="p-app">{sx('App', 'اپ')}</label>
          <select id="p-app" className="select" dir="auto" data-testid="p-app" value={el.appId ?? ''} onChange={(e) => onChange((x) => ({ ...(x as typeof el), appId: e.target.value || null }))}>
            <option value="">—</option>
            {apps.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
          <label className="check" style={{ marginTop: 6 }}><input type="checkbox" data-testid="p-app-follow" checked={el.look !== 'own'} onChange={(e) => onChange((x) => ({ ...(x as typeof el), look: e.target.checked ? 'slide' : 'own' }))} /> {sx('Follow the slide theme (colours, fonts, background)', 'هماهنگ با تم اسلاید (رنگ، فونت، پس‌زمینه)')}</label>
          <label className="check" style={{ marginTop: 6 }}><input type="checkbox" data-testid="p-app-transparent" checked={el.transparent ?? el.look !== 'own'} onChange={(e) => onChange((x) => ({ ...(x as typeof el), transparent: e.target.checked }))} /> {sx('Transparent background (the slide shows through)', 'پس‌زمینهٔ شفاف (اسلاید از پشت دیده شود)')}</label>
          <p className="hint">{sx('Click the app while presenting to search, filter or enter data.', 'هنگام نمایش روی اپ کلیک کنید تا جستجو، فیلتر یا ثبت داده کنید.')}</p>
        </div>
      )}
      {el.kind === 'image' && (
        <>
          <div className="field">
            <span className="label">{sx('Fit', 'جاگیری')}</span>
            <span className="seg" role="radiogroup">
              {([['contain', 'Whole', 'کامل'], ['cover', 'Fill (crop)', 'پر کردن (برش)'], ['fill', 'Stretch', 'کشیده']] as const).map(([k, en, fa]) => (
                <button key={k} role="radio" aria-checked={el.fit === k} data-testid={`p-fit-${k}`} className={el.fit === k ? 'active' : ''} onClick={() => onChange((x) => ({ ...(x as SlideImage), fit: k }))}>{sx(en, fa)}</button>
              ))}
            </span>
          </div>
          <div className="field">
            <label className="label" htmlFor="p-radius">{sx('Rounded corners', 'گوشهٔ گرد')}</label>
            <input id="p-radius" className="input" type="number" min={0} max={400} dir="ltr" value={el.radius ?? 0} onChange={(e) => onChange((x) => ({ ...(x as SlideImage), radius: Math.max(0, Number(e.target.value) || 0) || undefined }))} />
          </div>
          <div className="field">
            <label className="label" htmlFor="p-alt">{sx('Description (alt text)', 'توضیح تصویر (متن جایگزین)')}</label>
            <input id="p-alt" className="input" dir="auto" value={el.alt ?? ''} onChange={(e) => onChange((x) => ({ ...(x as SlideImage), alt: e.target.value || undefined }))} />
          </div>
            <SlideLinkField id="p-ilink" value={el.link} count={count} onChange={(link) => onChange((x) => ({ ...(x as SlideImage), link }))} />
        </>
      )}
      {el.kind === 'table' && <TableProps el={el} onChange={onChange} />}
      <div className="field" data-testid="p-anim">
        <span className="label">{sx('Animation (slide show)', 'انیمیشن (هنگام نمایش)')}</span>
        <select className="select" data-testid="p-anim-kind" value={el.anim?.kind ?? ''} onChange={(e) => onChange((x) => ({ ...x, anim: e.target.value ? { kind: e.target.value as AnimKind, on: x.anim?.on ?? 'click', delay: x.anim?.delay, ms: x.anim?.ms } : undefined }))}>
          <option value="">{sx('None', 'بدون انیمیشن')}</option>
          {ANIM_KINDS.map(([k, en, fa]) => <option key={k} value={k}>{sx(en, fa)}</option>)}
        </select>
        {el.anim && (
          <>
            <select className="select" data-testid="p-anim-on" value={el.anim.on} onChange={(e) => onChange((x) => ({ ...x, anim: { ...x.anim!, on: e.target.value as 'click' | 'with' | 'after' } }))}>
              <option value="click">{sx('On click', 'با کلیک')}</option><option value="with">{sx('With previous', 'همراه قبلی')}</option><option value="after">{sx('After previous', 'بعد از قبلی')}</option>
            </select>
            <div className="row" style={{ gap: 6, alignItems: 'center' }}>
              <label className="row" style={{ gap: 4, alignItems: 'center' }}><span className="hint">{sx('Wait (ms)', 'تأخیر (میلی‌ثانیه)')}</span><input type="number" className="input sm" dir="ltr" min={0} step={100} value={el.anim.delay ?? 0} onChange={(e) => onChange((x) => ({ ...x, anim: { ...x.anim!, delay: Math.max(0, Number(e.target.value) || 0) || undefined } }))} /></label>
              <label className="row" style={{ gap: 4, alignItems: 'center' }}><span className="hint">{sx('Length (ms)', 'مدت (میلی‌ثانیه)')}</span><input type="number" className="input sm" dir="ltr" min={100} step={100} value={el.anim.ms ?? 600} onChange={(e) => onChange((x) => ({ ...x, anim: { ...x.anim!, ms: Math.max(100, Number(e.target.value) || 600) } }))} /></label>
            </div>
          </>
        )}
      </div>
      {el.kind !== 'shape' && (
        <div className="field" data-testid="p-fx">
          <span className="label">{sx('Look', 'ظاهر')}</span>
          <label className="row" style={{ gap: 6, alignItems: 'center' }}><span className="hint">{sx('Rotate', 'چرخش')}</span>
            <input type="number" className="input sm" dir="ltr" min={-180} max={180} data-testid="p-rot" value={el.rot ?? 0} onChange={(e) => onChange((x) => ({ ...x, rot: Number(e.target.value) || undefined }))} /></label>
          <label className="row" style={{ gap: 6, alignItems: 'center' }}><span className="hint">{sx('Opacity', 'شفافیت')}</span>
            <input type="range" min={10} max={100} data-testid="p-opacity" value={Math.round((el.opacity ?? 1) * 100)} onChange={(e) => onChange((x) => ({ ...x, opacity: Number(e.target.value) >= 100 ? undefined : Number(e.target.value) / 100 }))} /></label>
          <label className="check"><input type="checkbox" data-testid="p-shadow" checked={!!el.shadow} onChange={(e) => onChange((x) => ({ ...x, shadow: e.target.checked || undefined }))} /> {sx('Shadow', 'سایه')}</label>
        </div>
      )}
      <div className="row" style={{ gap: 6 }}>
        {el.kind !== 'shape' && <button className="btn sm" onClick={onFront}>{t('slide.front')}</button>}
        <button className="btn sm danger" onClick={onDelete} data-testid="del-el"><Icon name="trash" size={14} /> {t('common.delete')}</button>
      </div>
    </div>
  );
}

function TableProps({ el, onChange }: { el: SlideTable; onChange: (fn: (e: SlideEl) => SlideEl) => void }) {
  const sx = useSx();
  const tables = useStore((x) => x.tables);
  const [draft, setDraft] = useState<string | null>(null);
  const set = (p: Partial<SlideTable>) => onChange((x) => ({ ...(x as SlideTable), ...p }));
  const fromTable = (name: string, rows: number) => {
    const t0 = tables.find((q) => q.name === name);
    if (t0) set({ cells: cellsFromTable(t0.columns.map((c) => c.name), t0.rows as unknown[][], rows), source: { tableId: name, rows } });
  };
  return (
    <>
      <div className="field">
        <label className="label" htmlFor="p-tsrc">{sx('Copy from a data table', 'کپی از جدول داده')}</label>
        <select id="p-tsrc" className="select" data-testid="p-table-source" value={el.source?.tableId ?? ''} onChange={(e) => e.target.value && fromTable(e.target.value, el.source?.rows ?? 6)}>
          <option value="">—</option>
          {tables.map((q) => <option key={q.name} value={q.name}>{q.name}</option>)}
        </select>
        {el.source && (
          <div className="row" style={{ gap: 6, alignItems: 'center' }}>
            <span className="hint">{sx('Rows', 'تعداد ردیف')}</span>
            <input type="number" className="input sm" dir="ltr" min={1} max={40} value={el.source.rows} onChange={(e) => fromTable(el.source!.tableId, Math.max(1, Math.min(40, Number(e.target.value) || 1)))} />
            <button className="btn sm" data-testid="p-table-refresh" onClick={() => fromTable(el.source!.tableId, el.source!.rows)}>{sx('Refresh', 'به‌روزرسانی')}</button>
          </div>
        )}
      </div>
      <div className="field">
        <label className="label" htmlFor="p-cells">{sx('Cells (paste from a spreadsheet)', 'سلول‌ها (از اکسل بچسبانید)')}</label>
        <textarea id="p-cells" className="input" dir="auto" rows={6} data-testid="p-cells" value={draft ?? cellsToText(el.cells)} onChange={(e) => { setDraft(e.target.value); const c = parseCells(e.target.value); if (c.length) set({ cells: c, source: undefined }); }} onBlur={() => setDraft(null)} />
      </div>
      <label className="check"><input type="checkbox" checked={el.header} onChange={(e) => set({ header: e.target.checked })} /> {sx('First row is a header', 'ردیف اول سرستون است')}</label>
      <label className="check"><input type="checkbox" checked={el.zebra} onChange={(e) => set({ zebra: e.target.checked })} /> {sx('Striped rows', 'ردیف‌های راه‌راه')}</label>
      <div className="field">
        <label className="label" htmlFor="p-tsize">{sx('Font size', 'اندازهٔ قلم')}</label>
        <input id="p-tsize" className="input" type="number" min={14} max={100} dir="ltr" value={el.size} onChange={(e) => set({ size: Math.max(14, Math.min(100, Number(e.target.value) || 14)) })} />
      </div>
    </>
  );
}

function MultiProps({ els, onApply, onMerge, onDelete, onClear }: { els: SlideEl[]; onApply: (b: Record<string, SlideRect>) => void; onMerge: (op: MergeOp) => void; onDelete: () => void; onClear: () => void }) {
  const sx = useSx();
  const al = (op: AlignOp) => onApply(alignBoxes(els.map((e) => ({ id: e.id, rect: e.rect })), op));
  const canMerge = els.filter((e) => e.kind === 'shape' && !isLine(e.shape.type) && !e.shape.parts).length === els.length;
  const B = (op: AlignOp, en: string, fa: string) => <button key={op} className="btn sm" data-testid={`al-${op}`} onClick={() => al(op)}>{sx(en, fa)}</button>;
  return (
    <div className="col" style={{ gap: 10 }} data-testid="multi-props">
      <div className="props-title">{sx(`${els.length} elements selected`, `${els.length} عنصر انتخاب شده`)}</div>
      <span className="label">{sx('Align', 'تراز')}</span>
      <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
        {B('left', 'Left', 'چپ')}{B('center', 'Center', 'وسط')}{B('right', 'Right', 'راست')}{B('top', 'Top', 'بالا')}{B('middle', 'Middle', 'میانه')}{B('bottom', 'Bottom', 'پایین')}
      </div>
      <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
        {B('hdist', 'Distribute horizontally', 'توزیع افقی')}{B('vdist', 'Distribute vertically', 'توزیع عمودی')}
      </div>
      {canMerge && (
        <>
          <span className="label">{sx('Merge shapes', 'ادغام شکل‌ها')}</span>
          <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
            {(['union', 'combine', 'intersect', 'subtract'] as MergeOp[]).map((op) => <button key={op} className="btn sm" data-testid={`multi-merge-${op}`} onClick={() => onMerge(op)}>{op === 'union' ? sx('Union', 'اجتماع') : op === 'combine' ? sx('Combine', 'ترکیب') : op === 'intersect' ? sx('Intersect', 'اشتراک') : sx('Subtract', 'تفریق')}</button>)}
          </div>
        </>
      )}
      <div className="row" style={{ gap: 6 }}>
        <button className="btn sm" onClick={onClear}>{sx('Select one', 'انتخاب تکی')}</button>
        <button className="btn sm danger" data-testid="multi-del" onClick={onDelete}>{sx('Delete all', 'حذف همه')}</button>
      </div>
      <p className="hint">{sx('Shift/Ctrl+click adds or removes elements. Dragging moves them together.', 'Shift/Ctrl+کلیک عنصر اضافه یا کم می‌کند. کشیدن همه را با هم جابه‌جا می‌کند.')}</p>
    </div>
  );
}
