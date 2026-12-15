import { useEffect } from 'react';
import { SLIDE_H, SLIDE_W } from '../core/types';
import { setPrintPresentation } from '../store/actions';
import { useStore } from '../store/store';
import { SlideCanvas } from './SlideCanvas';

const PAGE_W = 1280;

/**
 * Print / "Save as PDF" support: every slide is laid out as its own page, then the browser's print dialog opens.
 * Hidden on screen; the print stylesheet hides the app and shows only this.
 */
export function PrintDeck() {
  const id = useStore((s) => s.printPresentationId);
  const pres = useStore((s) => s.presentations.find((p) => p.id === s.printPresentationId));
  const layout = useStore((s) => s.printLayout);
  const lang = useStore((s) => s.lang);

  useEffect(() => {
    if (!id) return;
    const done = () => setPrintPresentation(null);
    window.addEventListener('afterprint', done);
    // Give the live charts a moment to run their queries before the snapshot is taken.
    const timer = setTimeout(() => {
      try {
        window.print();
      } catch {
        done();
      }
    }, 900);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('afterprint', done);
    };
  }, [id]);

  if (!id || !pres) return null;
  if (layout !== 'slides') {
    const n = pres.slides.length;
    const label = lang === 'fa' ? 'اسلاید' : 'Slide';
    const groups = layout === 'lines' ? Array.from({ length: Math.ceil(n / 3) }, (_, g) => pres.slides.slice(g * 3, g * 3 + 3).map((s, k) => ({ s, i: g * 3 + k }))) : pres.slides.map((s, i) => [{ s, i }]);
    return (
      <div className="print-deck print-handout" data-testid="print-deck" data-layout={layout}>
        {groups.map((g, gi) => (
          <section className={`ho-page ho-p-${layout}`} key={gi} data-testid="ho-page">
            <header className="ho-head"><span dir="auto">{pres.name}</span><span>{gi + 1} / {groups.length}</span></header>
            {g.map(({ s, i }) => (
              <div className="ho-row" key={s.id}>
                <div className="ho-slide">
                  <SlideCanvas slide={s} fixedWidth={layout === 'lines' ? 300 : 700} footer={pres.footer} master={pres.master} index={i} total={n} />
                  <div className="ho-n">{label} {i + 1}</div>
                </div>
                {layout === 'notes'
                  ? <div className="ho-notes" dir="auto" data-testid="ho-notes">{s.notes.trim() || ''}</div>
                  : <div className="ho-lines" aria-hidden="true">{Array.from({ length: 9 }, (_, k) => <i key={k} />)}</div>}
              </div>
            ))}
          </section>
        ))}
      </div>
    );
  }
  return (
    <div className="print-deck" data-testid="print-deck" style={{ ['--page-w' as string]: `${PAGE_W}px`, ['--page-h' as string]: `${Math.round((PAGE_W * SLIDE_H) / SLIDE_W)}px` }}>
      {pres.slides.map((s, i) => (
        <div className="print-page" key={s.id}>
          <SlideCanvas slide={s} fixedWidth={PAGE_W} footer={pres.footer} master={pres.master} index={i} total={pres.slides.length} />
        </div>
      ))}
    </div>
  );
}
