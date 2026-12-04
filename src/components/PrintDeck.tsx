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
