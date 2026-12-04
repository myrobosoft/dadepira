import { useState } from 'react';
import type { DragEvent } from 'react';
import { BLOCK_INFO, duplicateBlock, getBlock, insertBlock, locate, moveBlock, newBlock, removeBlock } from '../../core/appPage';
import type { Loc } from '../../core/appPage';
import type { AppPage, AppRegion, Block, BlockType, Lang } from '../../core/types';
import { useSx } from '../sheet/sxText';

export const DRAG_NEW = 'application/x-dd-new';
export const DRAG_MOVE = 'application/x-dd-move';

function blockSummary(b: Block): string {
  const t = b.p.text ?? b.p.label ?? b.p.title ?? '';
  return typeof t === 'string' ? t.slice(0, 28) : '';
}

/** Tree of the page (header / body / footer, columns inside) where blocks are reordered by drag and drop. */
export function Layers({
  page,
  selected,
  lang,
  defaultSource,
  onChange,
  onSelect,
}: {
  page: AppPage;
  selected: string;
  lang: Lang;
  defaultSource: string;
  onChange: (page: AppPage, select?: string) => void;
  onSelect: (id: string) => void;
}) {
  const s = useSx();
  const [over, setOver] = useState<string>('');
  const info = (t: BlockType) => (lang === 'fa' ? BLOCK_INFO[t][1] : BLOCK_INFO[t][0]);

  const drop = (e: DragEvent, loc: Loc, index?: number) => {
    e.preventDefault();
    e.stopPropagation();
    setOver('');
    const nt = e.dataTransfer.getData(DRAG_NEW) as BlockType;
    const mv = e.dataTransfer.getData(DRAG_MOVE);
    if (nt && BLOCK_INFO[nt]) {
      const b = newBlock(nt, defaultSource, lang);
      onChange(insertBlock(page, b, loc, index), b.id);
    } else if (mv) onChange(moveBlock(page, mv, loc, index), mv);
  };
  const dragOver = (e: DragEvent, key: string) => {
    e.preventDefault();
    e.stopPropagation();
    if (over !== key) setOver(key);
  };

  const rowDrop = (e: DragEvent, id: string) => {
    const at = locate(page, id);
    if (!at) return;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const after = e.clientY > r.top + r.height / 2;
    drop(e, at.loc, at.index + (after ? 1 : 0));
  };

  const act = (fn: () => void) => (e: { stopPropagation(): void }) => {
    e.stopPropagation();
    fn();
  };

  const renderList = (list: Block[], depth: number) =>
    list.map((b) => {
      const at = locate(page, b.id)!;
      const sel = b.id === selected;
      return (
        <div key={b.id}>
          <div
            className={`ly-row${sel ? ' sel' : ''}${over === b.id ? ' over' : ''}`}
            style={{ paddingInlineStart: 6 + depth * 14 }}
            draggable
            data-testid="layer-row"
            onDragStart={(e) => {
              e.dataTransfer.setData(DRAG_MOVE, b.id);
              e.dataTransfer.effectAllowed = 'move';
            }}
            onDragOver={(e) => dragOver(e, b.id)}
            onDragLeave={() => setOver('')}
            onDrop={(e) => rowDrop(e, b.id)}
            onClick={() => onSelect(b.id)}
          >
            <span className="ly-glyph">{BLOCK_INFO[b.type][2]}</span>
            <span className="ly-name">{info(b.type)}</span>
            <span className="ly-sum">{blockSummary(b)}</span>
            {sel && (
              <span className="ly-acts">
                <button aria-label={s('Move up', 'بالا')} disabled={at.index === 0} onClick={act(() => onChange(moveBlock(page, b.id, at.loc, at.index - 1), b.id))}>↑</button>
                <button aria-label={s('Move down', 'پایین')} onClick={act(() => onChange(moveBlock(page, b.id, at.loc, at.index + 2), b.id))}>↓</button>
                <button aria-label={s('Duplicate', 'کپی')} onClick={act(() => { const r = duplicateBlock(page, b.id); onChange(r.page, r.id); })}>⧉</button>
                <button aria-label={s('Delete', 'حذف')} data-testid="layer-delete" onClick={act(() => onChange(removeBlock(page, b.id), ''))}>×</button>
              </span>
            )}
          </div>
          {b.type === 'columns' &&
            (b.cols ?? []).map((c, ci) => {
              const key = `${b.id}:${ci}`;
              return (
                <div key={ci}>
                  <div
                    className={`ly-col${over === key ? ' over' : ''}`}
                    style={{ paddingInlineStart: 6 + (depth + 1) * 14 }}
                    onDragOver={(e) => dragOver(e, key)}
                    onDragLeave={() => setOver('')}
                    onDrop={(e) => drop(e, { parent: b.id, col: ci })}
                  >
                    {s(`Column ${ci + 1}`, `ستون ${ci + 1}`)}
                  </div>
                  {renderList(c, depth + 2)}
                </div>
              );
            })}
        </div>
      );
    });

  const region = (r: AppRegion, label: string) => (
    <div className="ly-region" key={r}>
      <div className={`ly-rh${over === r ? ' over' : ''}`} onDragOver={(e) => dragOver(e, r)} onDragLeave={() => setOver('')} onDrop={(e) => drop(e, { region: r })}>
        {label}
      </div>
      {page[r].length === 0 && <div className="ly-empty" onDragOver={(e) => dragOver(e, r)} onDrop={(e) => drop(e, { region: r })}>{s('Drop blocks here', 'بلوک را اینجا رها کنید')}</div>}
      {renderList(page[r], 0)}
    </div>
  );

  void getBlock;
  return (
    <div className="ly" data-testid="layers">
      {region('header', s('Header', 'هدر'))}
      {region('body', s('Body', 'بدنه'))}
      {region('footer', s('Footer', 'فوتر'))}
    </div>
  );
}
