import { useEffect } from 'react';
import { redoSection, undoSection, useSectionHistory } from '../store/history';
import type { Section } from '../store/history';
import { useSx } from './sheet/sxText';

/** Ctrl+Z / Ctrl+Y for one section; ignored while typing in a field. Uses the physical key so it works on the Persian layout. */
export function useUndoKeys(section: Section): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el?.isContentEditable) return;
      if (e.code === 'KeyZ' && !e.shiftKey) { e.preventDefault(); undoSection(section); }
      else if (e.code === 'KeyY' || (e.code === 'KeyZ' && e.shiftKey)) { e.preventDefault(); redoSection(section); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [section]);
}

export function UndoBar({ section }: { section: Section }) {
  const s = useSx();
  const h = useSectionHistory(section);
  useUndoKeys(section);
  return (
    <span className="undobar" role="group" aria-label={s('Undo and redo', 'واگرد و ازنو')}>
      <button className="btn sm" data-testid="sec-undo" disabled={h.undo === 0} title="Ctrl+Z" aria-label={s('Undo', 'واگرد')} onClick={() => undoSection(section)}>↶ {s('Undo', 'واگرد')}</button>
      <button className="btn sm" data-testid="sec-redo" disabled={h.redo === 0} title="Ctrl+Y" aria-label={s('Redo', 'ازنو')} onClick={() => redoSection(section)}>↷</button>
    </span>
  );
}
