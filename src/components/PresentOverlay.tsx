import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { advance, planAnimations } from '../core/slideAnim';
import { deckQueryIds } from '../core/slides';
import { SLIDE_H, SLIDE_W } from '../core/types';
import type { DashFilter, Presentation } from '../core/types';
import { useT } from '../i18n';
import { useStore } from '../store/store';
import { DeckFilters } from './DeckFilters';
import { useSx } from './sheet/sxText';
import { SlideCanvas } from './SlideCanvas';

/** Full-window slide show. Arrows / space / click navigate, Esc leaves. */
export function PresentOverlay({ presentation, start, onExit }: { presentation: Presentation; start: number; onExit: () => void }) {
  const t = useT();
  const s = useSx();
  const [pos, setPos] = useState<{ i: number; step: number; fwd: boolean; moved: boolean }>({ i: Math.min(start, presentation.slides.length - 1), step: 0, fwd: true, moved: false });
  const i = pos.i;
  const plans = useMemo(() => presentation.slides.map((x) => planAnimations(x.elements)), [presentation.slides]);
  const plansRef = useRef(plans);
  plansRef.current = plans;
  const [vp, setVp] = useState({ w: window.innerWidth, h: window.innerHeight });
  const dashboards = useStore((x) => x.dashboards);
  const [filters, setFilters] = useState<DashFilter[]>(presentation.filters ?? []);
  const [fOpen, setFOpen] = useState(false);
  const n = presentation.slides.length;
  const [presenter, setPresenter] = useState(false);
  const [secs, setSecs] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (!presenter || paused) return;
    const h = setInterval(() => setSecs((x) => x + 1), 1000);
    return () => clearInterval(h);
  }, [presenter, paused]);
  const go = useCallback((d: number) => setPos((p) => {
    const [ni, ns] = advance(p.i, p.step, plansRef.current, d > 0 ? 1 : -1);
    if (ni === p.i && ns === p.step) return p;
    // going back into a slide shows it complete; going forward plays the new step
    return { i: ni, step: ns, fwd: d > 0, moved: true };
  }), []);
  const setI = (x: number) => setPos((p) => ({ i: x, step: 0, fwd: x >= p.i, moved: true }));

  useEffect(() => {
    const r = () => setVp({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', r);
    return () => window.removeEventListener('resize', r);
  }, []);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || document.querySelector('.backdrop')) return;
      if (e.key === 'Escape') onExit();
      else if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(e.key)) go(1);
      else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(e.key)) go(-1);
      else if (e.key === 'p' || e.key === 'P') setPresenter((v) => !v);
      else if (e.key === 'Home') setI(0);
      else if (e.key === 'End') setI(n - 1);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [go, n, onExit]);

  useEffect(() => {
    document.documentElement.requestFullscreen?.().catch(() => undefined);
    const f = () => {
      if (!document.fullscreenElement) onExit();
    };
    document.addEventListener('fullscreenchange', f);
    return () => {
      document.removeEventListener('fullscreenchange', f);
      if (document.fullscreenElement) document.exitFullscreen?.().catch(() => undefined);
    };
  }, [onExit]);

  const width = Math.floor(Math.min(vp.w, (vp.h * SLIDE_W) / SLIDE_H));
  const slide = presentation.slides[i];
  if (!slide) return null;
  const mmss = (x: number) => `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`;
  if (presenter) {
    const next = presentation.slides[i + 1];
    const mainW = Math.floor(Math.min(vp.w * 0.6, ((vp.h - 40) * SLIDE_W) / SLIDE_H));
    const sideW = Math.floor(Math.min(vp.w * 0.32, 420));
    const clicks = plans[i]?.clicks ?? 0;
    return (
      <div className="present-overlay presenter" role="dialog" aria-modal="true" aria-label={presentation.name} data-testid="presenter-view">
        <div className="presenter-main">
          <SlideCanvas slide={slide} fixedWidth={mainW} deckFilters={filters} footer={presentation.footer} master={presentation.master} index={i} total={n} step={pos.step} animate={false} />
          <div className="presenter-bar">
            <button className="btn sm" data-testid="presenter-prev" onClick={() => go(-1)}>◀ {s('Back', 'قبلی')}</button>
            <span data-testid="present-counter">{t('slide.counter', { n: i + 1, total: n })}{clicks > 0 ? ` · ${s('click', 'کلیک')} ${pos.step}/${clicks}` : ''}</span>
            <button className="btn sm primary" data-testid="presenter-next" onClick={() => go(1)}>{s('Next', 'بعدی')} ▶</button>
          </div>
        </div>
        <div className="presenter-side" style={{ width: sideW }}>
          <div className="presenter-timer" data-testid="presenter-timer">
            <b>{mmss(secs)}</b>
            <button className="btn sm" onClick={() => setPaused((v) => !v)}>{paused ? s('Resume', 'ادامه') : s('Pause', 'توقف')}</button>
            <button className="btn sm" onClick={() => { setSecs(0); setPaused(false); }}>{s('Reset', 'صفر')}</button>
            <span className="hint">{new Date().toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}</span>
          </div>
          <div className="presenter-label">{s('Next slide', 'اسلاید بعدی')}</div>
          {next ? <SlideCanvas slide={next} fixedWidth={sideW} footer={presentation.footer} master={presentation.master} index={i + 1} total={n} /> : <div className="presenter-end">{s('End of the show', 'پایان نمایش')}</div>}
          <div className="presenter-label">{s('Notes', 'یادداشت‌ها')}</div>
          <div className="presenter-notes" dir="auto" data-testid="presenter-notes">{slide.notes?.trim() || s('(no notes for this slide)', '(برای این اسلاید یادداشتی نیست)')}</div>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn sm" onClick={() => setPresenter(false)}>{s('Audience view (P)', 'نمای حضار (P)')}</button>
            <button className="btn sm" onClick={onExit}>{t('slide.exit')}</button>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="present-overlay" role="dialog" aria-modal="true" aria-label={presentation.name} data-testid="present-overlay">
      <div
        className="present-stage"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const left = e.clientX - r.left < r.width / 3;
          // In RTL the "back" zone is on the right.
          const rtl = document.documentElement.dir === 'rtl';
          go(left !== rtl ? -1 : 1);
        }}
      >
        {(() => {
          const tk = slide.transition?.kind ?? 'none';
          const kind = !pos.fwd ? (tk === 'slideL' ? 'slideR' : tk === 'slideR' ? 'slideL' : tk) : tk;
          const stepChanged = pos.moved && tk !== 'none' && pos.step === 0;
          return (
            <div key={i} className={stepChanged ? `present-trans trans-${kind}` : 'present-trans'} style={stepChanged ? { animationDuration: `${slide.transition?.ms ?? 500}ms` } : undefined} data-testid="present-slide">
              <SlideCanvas slide={slide} fixedWidth={width} deckFilters={filters} footer={presentation.footer} master={presentation.master} index={i} total={presentation.slides.length} step={pos.step} animate={pos.fwd} />
            </div>
          );
        })()}
      </div>
      {fOpen && (
        <div className="present-filters">
          <DeckFilters filters={filters} onChange={setFilters} queryIds={deckQueryIds(presentation, dashboards)} testid="present-filters" />
        </div>
      )}
      <div className="present-hud">
        <button className="btn sm" data-testid="present-filter" aria-expanded={fOpen} onClick={() => setFOpen((v) => !v)}>⏷ {s('Filters', 'فیلترها')}{filters.length > 0 ? ` (${filters.length})` : ''}</button>
        <span data-testid="present-counter">{t('slide.counter', { n: i + 1, total: n })}</span>
        <button className="btn sm" data-testid="present-presenter" onClick={() => setPresenter(true)}>{s('Presenter view (P)', 'نمای سخنران (P)')}</button>
        <button className="btn sm" onClick={onExit}>{t('slide.exit')}</button>
      </div>
    </div>
  );
}
