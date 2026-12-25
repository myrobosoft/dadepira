import { useEffect, useMemo, useRef, useState } from 'react';
import { ShapeView } from './ShapeView';
import type { PointerEvent as RPointerEvent } from 'react';
import { styleFromDeckTheme } from '../core/appPage';
import { isTitle, resolveTheme, themeBackground, themeVars } from '../core/deckThemes';
import { slideBgCss, slideTheme } from '../core/slideBg';
import { DiagramBody } from './DiagramView';
import { clampSlideRect, slideFilters } from '../core/slides';
import { AppFrame } from './appdesigner/AppFrame';
import { useAppData } from '../views/useAppData';
import { SLIDE_H, SLIDE_W } from '../core/types';
import type { AppDef, DashFilter, DeckFooter, DeckTheme, Slide, SlideApp, SlideChart, SlideEl, SlideImage, SlideRect, SlideTable, SlideText } from '../core/types';
import { animState, planAnimations } from '../core/slideAnim';
import { footerFor, fxStyle, listItems, safeLink } from '../core/slideRich';
import { isDeckLink, webLink } from '../core/slideLink';
import { useT } from '../i18n';
import { useStore } from '../store/store';
import { useQueryResults } from '../views/useQueryResults';
import { ThemeDecor } from './ThemeDecor';
import { WidgetBody } from './WidgetBody';
import { useSize } from './charts/chartUtils';

/** Charts are laid out at half size and scaled up so their text stays readable on a 1920-wide slide. */
const CHART_ZOOM = 2.5;

type Drag = { id: string; mode: 'move' | 'resize'; sx: number; sy: number; rect: SlideRect; cur: SlideRect };

export function SlideCanvas({
  slide,
  interactive = false,
  selectedId = null,
  extraIds = [],
  onSelect,
  onChange,
  fixedWidth,
  deckFilters,
  footer,
  index = 0,
  total = 1,
  step,
  animate = false,
  master,
  onLink,
}: {
  slide: Slide;
  interactive?: boolean;
  selectedId?: string | null;
  /** other selected elements (Shift/Ctrl+click) */
  extraIds?: string[];
  onSelect?: (id: string | null, additive?: boolean) => void;
  onChange?: (slide: Slide) => void;
  /** When set the canvas is rendered at exactly this pixel width instead of filling its parent. */
  fixedWidth?: number;
  /** Filters of the whole deck (editable while presenting); slide filters are added on top. */
  deckFilters?: DashFilter[];
  /** deck footer and the position of this slide (for the slide number) */
  footer?: DeckFooter;
  index?: number;
  total?: number;
  /** slide-show only: the click step reached on this slide; elements of later steps are hidden. Omitted = everything shown. */
  step?: number;
  /** play the entrance of the elements that belong to `step` */
  animate?: boolean;
  /** the deck's master items, drawn behind the slide's own elements (unless the slide opts out) */
  master?: SlideEl[];
  /** slide show: an element with a link was clicked (the canvas opens web links itself and reports in-deck jumps) */
  onLink?: (link: string) => void;
}) {
  const [ref, { w }] = useSize<HTMLDivElement>();
  const width = fixedWidth ?? w;
  const scale = width / SLIDE_W;
  const dashboards = useStore((s) => s.dashboards);
  const customThemes = useStore((s) => s.themes);
  const theme = useMemo(() => slideTheme(resolveTheme(slide.theme, customThemes), slide.bg), [slide.theme, slide.bg, customThemes]);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  dragRef.current = drag;
  const [editing, setEditing] = useState<string | null>(null);
  const lang = useStore((s) => s.lang);
  const plan = useMemo(() => planAnimations(slide.elements), [slide.elements]);

  const queryIds = useMemo(() => {
    const ids: string[] = [];
    for (const e of slide.elements) {
      if (e.kind !== 'chart') continue;
      const q = dashboards.find((d) => d.id === e.dashboardId)?.widgets.find((x) => x.id === e.widgetId)?.queryId;
      if (q) ids.push(q);
    }
    return [...new Set(ids)];
  }, [slide.elements, dashboards]);
  const results = useQueryResults(queryIds);

  useEffect(() => {
    if (!interactive) setEditing(null);
  }, [interactive]);

  const patch = (id: string, fn: (e: SlideEl) => SlideEl) => onChange?.({ ...slide, elements: slide.elements.map((e) => (e.id === id ? fn(e) : e)) });

  const start = (e: RPointerEvent, el: SlideEl, mode: Drag['mode']) => {
    if (!interactive || editing === el.id) return;
    e.stopPropagation();
    onSelect?.(el.id, e.shiftKey || e.ctrlKey || e.metaKey);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDrag({ id: el.id, mode, sx: e.clientX, sy: e.clientY, rect: el.rect, cur: el.rect });
  };
  const move = (e: RPointerEvent) => {
    const d = dragRef.current;
    if (!d || scale <= 0) return;
    const dx = (e.clientX - d.sx) / scale;
    const dy = (e.clientY - d.sy) / scale;
    const r = d.rect;
    const cur = clampSlideRect(d.mode === 'move' ? { ...r, x: Math.round(r.x + dx), y: Math.round(r.y + dy) } : { ...r, w: Math.round(r.w + dx), h: Math.round(r.h + dy) });
    setDrag({ ...d, cur: d.mode === 'resize' ? { ...cur, x: r.x, y: r.y, w: Math.min(cur.w, SLIDE_W - r.x), h: Math.min(cur.h, SLIDE_H - r.y) } : cur });
  };
  const end = () => {
    const d = dragRef.current;
    setDrag(null);
    if (d && (d.cur.x !== d.rect.x || d.cur.y !== d.rect.y || d.cur.w !== d.rect.w || d.cur.h !== d.rect.h)) {
      const dx = d.cur.x - d.rect.x, dy = d.cur.y - d.rect.y;
      const group = d.mode === 'move' && extraIds.length > 0 && (d.id === selectedId || extraIds.includes(d.id));
      if (!group) patch(d.id, (e) => ({ ...e, rect: d.cur }));
      else {
        const ids = new Set([...extraIds, ...(selectedId ? [selectedId] : [])]);
        onChange?.({ ...slide, elements: slide.elements.map((e) => (ids.has(e.id) ? { ...e, rect: clampSlideRect({ ...e.rect, x: e.rect.x + dx, y: e.rect.y + dy }) } : e)) });
      }
    }
  };

  return (
    <div
      ref={ref}
      className={`slide-frame${interactive ? ' interactive' : ''}`}
      style={fixedWidth ? { width: fixedWidth, height: (fixedWidth * SLIDE_H) / SLIDE_W } : undefined}
      onPointerDown={() => interactive && onSelect?.(null)}
    >
      {width > 0 && (
        <div
          className={`slide slide-${slide.theme}`}
          style={{ ...themeVars(theme), background: slide.bg ? slideBgCss(slide.bg) : themeBackground(theme), color: theme.text, width: SLIDE_W, height: SLIDE_H, transform: `scale(${scale})` }}
        >
          <ThemeDecor kind={theme.decor} />
          {!slide.noMaster && master?.map((el) => (
            <div key={el.id} className="slide-el master-el" style={{ left: el.rect.x, top: el.rect.y, width: el.rect.w, height: el.rect.h, pointerEvents: 'none', ...fxStyle(el) }}>
              {el.kind === 'text' ? <TextBody el={el} theme={theme} editing={false} onCommit={() => undefined} />
                : el.kind === 'shape' ? <ShapeView st={el.shape} w={el.rect.w} h={el.rect.h} />
                : el.kind === 'image' ? <ImageBody el={el} interactive />
                : el.kind === 'diagram' ? <DiagramBody code={el.code} page={el.page} /> : null}
            </div>
          ))}
          {slide.elements.map((el) => {
            let r = drag?.id === el.id ? drag.cur : el.rect;
            const inSel = selectedId === el.id || extraIds.includes(el.id);
            if (drag && drag.mode === 'move' && drag.id !== el.id && extraIds.length > 0 && inSel && (drag.id === selectedId || extraIds.includes(drag.id))) r = { ...el.rect, x: el.rect.x + drag.cur.x - drag.rect.x, y: el.rect.y + drag.cur.y - drag.rect.y };
            const selected = interactive && inSel;
            const animStyle = (id: string): Record<string, string | number> => {
              if (step === undefined) return {};
              const st = animState(plan, id, step);
              if (st === 'hidden') return { visibility: 'hidden' };
              const a = plan.steps.get(id);
              if (st === 'play' && animate && a) return { animationName: `slide-in-${a.kind}`, animationDuration: `${a.ms}ms`, animationDelay: `${a.delay}ms`, animationFillMode: 'backwards', animationTimingFunction: 'ease-out' };
              return {};
            };
            return (
              <div
                key={el.id}
                className={`slide-el${selected ? ' selected' : ''}${interactive ? ' editable' : ''}`}
                style={{ left: r.x, top: r.y, width: r.w, height: r.h, ...fxStyle(el), ...animStyle(el.id), ...(!interactive && onLink && 'link' in el && safeLink(el.link) ? { cursor: 'pointer' } : {}) }}
                data-anim={step === undefined ? undefined : animState(plan, el.id, step)}
                {...(el.kind !== 'text' && el.kind !== 'image' && el.alt?.trim() ? { role: 'img', 'aria-label': el.alt.trim() } : {})}
                onPointerDown={(e) => start(e, el, 'move')}
                onPointerMove={move}
                onPointerUp={end}
                onPointerCancel={end}
                onDoubleClick={() => interactive && el.kind === 'text' && setEditing(el.id)}
                onClick={!interactive && onLink && 'link' in el && safeLink(el.link) ? (e) => {
                  e.stopPropagation();
                  const l = safeLink(el.link);
                  if (isDeckLink(l)) onLink(l); else window.open(l, /^https?:/i.test(l) ? '_blank' : '_self', 'noopener,noreferrer');
                } : undefined}
              >
                {el.kind === 'text' ? (
                  <TextBody el={el} theme={theme} editing={editing === el.id} onCommit={(text) => { setEditing(null); patch(el.id, (x) => ({ ...(x as SlideText), text })); }} />
                ) : el.kind === 'image' ? (
                  <ImageBody el={el} interactive={interactive} />
                ) : el.kind === 'table' ? (
                  <TableBody el={el} />
                ) : el.kind === 'shape' ? (
                  <ShapeView st={el.shape} w={r.w} h={r.h} />
                ) : el.kind === 'diagram' ? (
                  <DiagramBody code={el.code} page={el.page} />
                ) : el.kind === 'app' ? (
                  <AppBody el={el} rect={r} shield={interactive} theme={theme} />
                ) : (
                  <ChartBody el={el} rect={r} results={results} extra={slideFilters(deckFilters, slide)} />
                )}
                {selected && editing !== el.id && (
                  <div className="slide-handle" onPointerDown={(e) => start(e, el, 'resize')} onPointerMove={move} onPointerUp={end} onPointerCancel={end} />
                )}
              </div>
            );
          })}
          {(() => {
            const f = footerFor(footer, index, total, lang === 'fa');
            return f ? <div className="slide-footer" data-testid="slide-footer"><span dir="auto">{f.text}</span><span dir="ltr">{f.num}</span></div> : null;
          })()}
        </div>
      )}
    </div>
  );
}

function ImageBody({ el, interactive }: { el: SlideImage; interactive: boolean }) {
  const href = webLink(el.link);
  const img = <img src={el.src} alt={el.alt ?? ''} draggable={false} style={{ width: '100%', height: '100%', objectFit: el.fit === 'fill' ? 'fill' : el.fit, borderRadius: el.radius ?? 0, display: 'block' }} />;
  if (href && !interactive) return <a href={href} target={/^https?:/i.test(href) ? '_blank' : undefined} rel="noopener noreferrer" style={{ display: 'block', width: '100%', height: '100%' }} onClick={(e) => e.stopPropagation()}>{img}</a>;
  return img;
}

function TableBody({ el }: { el: SlideTable }) {
  return (
    <table className="slide-table" dir="auto" style={{ fontSize: el.size }}>
      <tbody>
        {el.cells.map((row, i) => (
          <tr key={i} className={el.header && i === 0 ? 'hd' : el.zebra && (i - (el.header ? 1 : 0)) % 2 === 1 ? 'zb' : ''}>
            {row.map((c, j) => (el.header && i === 0 ? <th key={j}>{c}</th> : <td key={j}>{c}</td>))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function TextBody({ el, theme, editing, onCommit }: { el: SlideText; theme: DeckTheme; editing: boolean; onCommit: (t: string) => void }) {
  const title = isTitle(el);
  const style = {
    fontSize: el.size,
    fontFamily: title ? 'var(--slide-title-font)' : 'var(--slide-font)',
    fontWeight: el.bold ? (title && !theme.titleBold ? 400 : 700) : 400,
    fontStyle: el.italic ? 'italic' : 'normal',
    textAlign: el.align,
    color: el.colorHex ? el.colorHex : el.color === 'text' ? 'var(--text)' : el.color === 'muted' ? 'var(--text-3)' : 'var(--accent)',
  } as const;
  if (editing) {
    return (
      <textarea
        className="slide-textarea"
        autoFocus
        dir="auto"
        style={style}
        defaultValue={el.text}
        onFocus={(e) => e.currentTarget.select()}
        onPointerDown={(e) => e.stopPropagation()}
        onBlur={(e) => onCommit(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') (e.currentTarget as HTMLTextAreaElement).blur();
          e.stopPropagation();
        }}
      />
    );
  }
  const href = webLink(el.link);
  if (el.list) {
    const items = listItems(el.text, el.list, document.documentElement.lang === 'fa');
    return (
      <div className={`slide-text slide-list${title && theme.titleUpper ? ' slide-title-upper' : ''}`} dir="auto" style={style}>
        {items.map((it, i) => (it.text || it.mark ? <div key={i} className="slide-li"><span className="slide-mark">{it.mark}</span><span>{it.text}</span></div> : <div key={i} style={{ height: '0.5em' }} />))}
      </div>
    );
  }
  const body = <div className={`slide-text${title && theme.titleUpper ? ' slide-title-upper' : ''}`} dir="auto" style={style}>{el.text}</div>;
  return href ? <a href={href} target={/^https?:/i.test(href) ? '_blank' : undefined} rel="noopener noreferrer" style={{ color: 'inherit', textDecoration: 'underline', display: 'block', width: '100%', height: '100%' }} onClick={(e) => e.stopPropagation()}>{body}</a> : body;
}

function ChartBody({ el, rect, results, extra }: { el: SlideChart; rect: SlideRect; results: ReturnType<typeof useQueryResults>; extra: DashFilter[] }) {
  const t = useT();
  const dashboards = useStore((s) => s.dashboards);
  const dash = dashboards.find((d) => d.id === el.dashboardId);
  const widget = dash?.widgets.find((x) => x.id === el.widgetId);
  if (!dash || !widget) return <div className="slide-empty">{t('slide.pickChart')}</div>;
  return (
    <div className="slide-chart" style={{ width: rect.w / CHART_ZOOM, height: rect.h / CHART_ZOOM, transform: `scale(${CHART_ZOOM})` }}>
      <WidgetBody widget={widget} state={widget.queryId ? results.get(widget.queryId) : undefined} filters={[...dash.filters, ...extra]} asTable={false} />
    </div>
  );
}

/** Apps are laid out at half size and scaled up like charts. While editing, a shield lets the element be dragged. */
const APP_ZOOM = 2;

function AppBody({ el, rect, shield, theme }: { el: SlideApp; rect: SlideRect; shield: boolean; theme: DeckTheme }) {
  const t = useT();
  const apps = useStore((s) => s.apps);
  const forms = useStore((s) => s.forms);
  const lang = useStore((s) => s.lang);
  const base: AppDef | undefined = apps.find((a) => a.id === el.appId);
  const follow = el.look !== 'own';
  const clear = el.transparent ?? follow;
  const app: AppDef | undefined = useMemo(() => {
    if (!base) return base;
    if (follow) return { ...base, page: { ...base.page, style: styleFromDeckTheme(base.page.style, theme, clear, hostIsDark()) } };
    if (clear) return { ...base, page: { ...base.page, style: { ...base.page.style, scheme: hostIsDark() ? 'dark' as const : 'light' as const, colors: { ...base.page.style.colors, bg: 'transparent' } } } };
    return base;
  }, [base, follow, clear, theme]);
  const data = useAppData(app?.sources ?? NO_SOURCES);
  if (!app) return <div className="slide-empty">{t('slide.pickApp')}</div>;
  return (
    <div className="slide-app" style={{ background: clear ? 'transparent' : undefined, width: rect.w / APP_ZOOM, height: rect.h / APP_ZOOM, transform: `scale(${APP_ZOOM})` }}>
      <AppFrame input={{ app, data, forms, live: app.mode === 'live', slide: true }} frameKey={`${app.id}:slide:${lang}:${follow ? 'f' : 'o'}${clear ? 't' : 's'}`} selected="" phone={false} onSelect={() => undefined} />
      {shield && <div className="slide-app-shield" />}
    </div>
  );
}
function hostIsDark(): boolean {
  const a = document.documentElement.getAttribute('data-theme');
  return a === 'dark' || (a !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
}
const NO_SOURCES: AppDef['sources'] = [];
