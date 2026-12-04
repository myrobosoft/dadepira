import { useMemo, useState } from 'react';
import { cellName } from '../../core/a1';
import type { Sheet } from '../../core/sheet';
import { buildGraph, chain, roles, sheetLinks } from '../../core/depmap';
import type { Cell, Chain } from '../../core/depmap';
import { Modal } from '../ui';
import { useSx } from './sxText';

const short = (v: string) => (v.length > 40 ? v.slice(0, 40) + '…' : v);

/** Formula dependency map: what the active cell is built from, what depends on it, and how sheets / roles (input · calc · output) are linked. */
export function DepMapDialog({ sheets, si, active, onClose, onGo }: { sheets: Sheet[]; si: number; active: { r: number; c: number }; onClose: () => void; onGo: (c: Cell) => void }) {
  const s = useSx();
  const [tab, setTab] = useState<'cell' | 'book'>('cell');
  const g = useMemo(() => buildGraph(sheets), [sheets]);
  const start: Cell = { s: si, r: active.r, c: active.c };
  const up = useMemo(() => chain(g, start, 'up'), [g, si, active.r, active.c]); // eslint-disable-line react-hooks/exhaustive-deps
  const down = useMemo(() => chain(g, start, 'down'), [g, si, active.r, active.c]); // eslint-disable-line react-hooks/exhaustive-deps
  const book = useMemo(() => ({ ...roles(g), links: sheetLinks(g) }), [g]);
  const label = (x: Cell) => (x.s === si ? '' : sheets[x.s].name + '!') + cellName(x.r, x.c);
  const raw = sheets[si].data[active.r]?.[active.c] ?? '';
  const col = (title: string, ch: Chain, id: string) => (
    <div className="grow" style={{ minWidth: 220 }} data-testid={id}>
      <b>{title}</b> <span className="hint">({ch.total})</span>
      {ch.levels.length === 0 && <p className="hint">{s('None', 'هیچ')}</p>}
      {ch.levels.map((lv) => (
        <div key={lv.depth} style={{ marginTop: 6 }}>
          <div className="hint">{s(`Level ${lv.depth}`, `سطح ${lv.depth}`)}{lv.cut ? ' …' : ''}</div>
          <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
            {lv.cells.map((x) => (
              <button key={`${x.s}:${x.r}:${x.c}`} className="btn sm" dir="ltr" data-testid="dep-cell" title={short(sheets[x.s].data[x.r]?.[x.c] ?? '')} onClick={() => onGo(x)}>{label(x)}</button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
  return (
    <Modal title={s('Formula dependency map', 'نقشهٔ وابستگی فرمول‌ها')} onClose={onClose} wide footer={<button className="btn" onClick={onClose}>{s('Close', 'بستن')}</button>}>
      <div className="row" style={{ gap: 6, marginBottom: 8 }}>
        <button className={'btn sm' + (tab === 'cell' ? ' primary' : '')} data-testid="dep-tab-cell" onClick={() => setTab('cell')}>{s('Active cell', 'سلول فعال')}</button>
        <button className={'btn sm' + (tab === 'book' ? ' primary' : '')} data-testid="dep-tab-book" onClick={() => setTab('book')}>{s('Whole workbook', 'کل کتاب')}</button>
      </div>
      {tab === 'cell' ? (
        <>
          <p dir="ltr"><b>{label(start) || cellName(active.r, active.c)}</b> {raw && <code>{short(raw)}</code>}</p>
          {(up.cycle || down.cycle) && <p className="hint" data-testid="dep-cycle" style={{ color: 'var(--danger, #c0392b)' }}>{s('⚠ This cell is part of a circular reference.', '⚠ این سلول در یک ارجاع دایره‌ای شرکت دارد.')}</p>}
          <div className="row" style={{ gap: 16, alignItems: 'flex-start', flexWrap: 'wrap' }}>
            {col(s('Built from (upstream)', 'ساخته‌شده از (پیشینه‌ها)'), up, 'dep-up')}
            {col(s('Feeds (downstream)', 'تغذیه می‌کند (وابسته‌ها)'), down, 'dep-down')}
          </div>
        </>
      ) : (
        <div data-testid="dep-book">
          <p className="hint">{s('Input = typed values that formulas read · Calculation = formulas other formulas read · Output = formulas nobody reads.', 'ورودی = مقدارهای تایپ‌شده‌ای که فرمول‌ها می‌خوانند · محاسبه = فرمول‌هایی که فرمول‌های دیگر می‌خوانند · خروجی = فرمول‌هایی که کسی نمی‌خواند.')}</p>
          <table className="tbl" style={{ width: '100%' }}>
            <thead><tr><th>{s('Sheet', 'برگه')}</th><th>{s('Inputs', 'ورودی')}</th><th>{s('Calculations', 'محاسبه')}</th><th>{s('Outputs', 'خروجی')}</th><th>{s('Other values', 'سایر')}</th></tr></thead>
            <tbody>
              {book.perSheet.map((x, i) => (
                <tr key={i} data-testid="dep-sheet-row"><td>{x.name}</td><td>{x.inputs}</td><td>{x.calcs}</td><td>{x.outputs}</td><td>{x.constants - x.inputs}</td></tr>
              ))}
            </tbody>
          </table>
          <h4>{s('Links between sheets', 'پیوند میان برگه‌ها')}</h4>
          {book.links.length === 0 && <p className="hint">{s('No formula reads another sheet.', 'هیچ فرمولی از برگهٔ دیگری نمی‌خواند.')}</p>}
          {book.links.map((l, i) => (
            <div key={i} className="rules-item" data-testid="dep-link">
              <b>{sheets[l.from].name}</b><span>←</span><b>{sheets[l.to].name}</b>
              <span className="hint grow">{s(`${l.formulas} formula(s)`, `${l.formulas} فرمول`)}</span>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}
