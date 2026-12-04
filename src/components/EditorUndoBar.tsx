import { useEffect, useState } from 'react';
import type { WdEditor } from '../core/wordEditor';
import { useSx } from './sheet/sxText';

/** Undo/Redo buttons (same look as the other sections') wired to the Word editor's own history. */
export function EditorUndoBar({ ed }: { ed: WdEditor | null }) {
  const s = useSx();
  const [d, setD] = useState({ undo: 0, redo: 0 });
  useEffect(() => {
    const h = ed?.history;
    if (!h) { setD({ undo: 0, redo: 0 }); return; }
    const upd = () => setD(h.depth());
    upd();
    return h.on('history', upd);
  }, [ed]);
  return (
    <span className="undobar" role="group" aria-label={s('Undo and redo', 'واگرد و ازنو')}>
      <button className="btn sm" data-testid="ed-undo" disabled={d.undo === 0} title="Ctrl+Z" aria-label={s('Undo', 'واگرد')} onClick={() => ed?.history.undo()}>↶ {s('Undo', 'واگرد')}</button>
      <button className="btn sm" data-testid="ed-redo" disabled={d.redo === 0} title="Ctrl+Y" aria-label={s('Redo', 'ازنو')} onClick={() => ed?.history.redo()}>↷</button>
    </span>
  );
}
