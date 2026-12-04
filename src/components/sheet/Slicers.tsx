import { useRef } from 'react';
import { slicerClick } from '../../core/slicer';
import type { SheetSlicer } from '../../core/slicer';
import { useSx } from './sxText';

/** Floating slicer panels. `values(col)` lists the distinct values of a column; `hidden(col)` the currently hidden ones. */
export function Slicers({ list, values, hidden, onFilter, onMove, onRemove }: {
  list: SheetSlicer[];
  values: (col: number) => { value: string; count: number }[];
  hidden: (col: number) => string[];
  onFilter: (col: number, hidden: string[]) => void;
  onMove: (id: string, x: number, y: number) => void;
  onRemove: (id: string) => void;
}) {
  const s = useSx();
  const drag = useRef<{ id: string; dx: number; dy: number } | null>(null);
  return (
    <>
      {list.map((sl) => {
        const vals = values(sl.col);
        const hid = new Set(hidden(sl.col));
        const all = vals.map((v) => v.value);
        return (
          <div key={sl.id} className="sx-slicer" data-testid={`slicer-${sl.id}`} style={{ left: sl.x, top: sl.y }}>
            <div
              className="sx-slicer-h"
              onPointerDown={(e) => { if ((e.target as HTMLElement).closest('button')) return; drag.current = { id: sl.id, dx: e.clientX - sl.x, dy: e.clientY - sl.y }; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); }}
              onPointerMove={(e) => { const d = drag.current; if (d) onMove(d.id, Math.max(0, e.clientX - d.dx), Math.max(0, e.clientY - d.dy)); }}
              onPointerUp={() => { drag.current = null; }}
            >
              <strong>{sl.title}</strong>
              <button type="button" className="sx-slicer-b" title={s('Clear filter', 'پاک کردن فیلتر')} aria-label={s('Clear filter', 'پاک کردن فیلتر')} data-testid={`slicer-clear-${sl.id}`} onClick={() => onFilter(sl.col, [])}>⟲</button>
              <button type="button" className="sx-slicer-b" title={s('Remove slicer', 'حذف برش‌دهنده')} aria-label={s('Remove slicer', 'حذف برش‌دهنده')} data-testid={`slicer-del-${sl.id}`} onClick={() => onRemove(sl.id)}>✕</button>
            </div>
            <div className="sx-slicer-list">
              {vals.map((v) => (
                <button key={v.value} type="button" className={`sx-slicer-i${hid.has(v.value) ? '' : ' on'}`} data-testid={`slicer-item-${sl.id}`} onClick={(e) => onFilter(sl.col, slicerClick(all, [...hid], v.value, e.ctrlKey || e.metaKey || e.shiftKey))}>
                  {v.value === '' ? s('(blank)', '(خالی)') : v.value}
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </>
  );
}
