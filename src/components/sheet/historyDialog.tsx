import { useMemo, useState } from 'react';
import { cellName } from '../../core/a1';
import type { Rect } from '../../core/a1';
import type { Sheet } from '../../core/sheet';
import { recentChanges, restoreEdits, structureSince } from '../../core/sheetHistory';
import { Modal } from '../ui';
import { useSx } from './sxText';

const fmtT = (t: number, fa: boolean) => new Date(t).toLocaleString(fa ? 'fa-IR' : undefined, { dateStyle: 'short', timeStyle: 'medium' });
const show = (v: string) => (v === '' ? '∅' : v.length > 60 ? v.slice(0, 60) + '…' : v);

/** Change log of a sheet: per-cell old → new values, undo one change, or put the selection / sheet back to an earlier moment. */
export function HistoryDialog({ sheet, sel, active, fa, onClose, onRestore }: { sheet: Sheet; sel: Rect; active: { r: number; c: number }; fa: boolean; onClose: () => void; onRestore: (edits: { r: number; c: number; raw: string }[]) => void }) {
  const s = useSx();
  const [scope, setScope] = useState<'cell' | 'sel' | 'all'>('cell');
  const rect = scope === 'cell' ? { r1: active.r, c1: active.c, r2: active.r, c2: active.c } : scope === 'sel' ? sel : undefined;
  const list = useMemo(() => recentChanges(sheet, 300, rect), [sheet, scope, active.r, active.c, sel.r1, sel.c1, sel.r2, sel.c2]); // eslint-disable-line react-hooks/exhaustive-deps
  const [toT, setToT] = useState('');
  const times = useMemo(() => [...new Set(list.filter((x) => !x.why).map((x) => x.t))].slice(0, 100), [list]);
  const t = Number(toT);
  const preview = toT ? restoreEdits(sheet, t - 1, rect) : [];
  return (
    <Modal title={s('Change history', 'تاریخچهٔ تغییرات')} onClose={onClose} wide footer={<button className="btn" onClick={onClose}>{s('Close', 'بستن')}</button>}>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <label className="field"><span className="label">{s('Show', 'نمایش')}</span>
          <select className="select" data-testid="hist-scope" value={scope} onChange={(e) => { setScope(e.target.value as 'cell' | 'sel' | 'all'); setToT(''); }}>
            <option value="cell">{s('Active cell', 'سلول فعال')} ({cellName(active.r, active.c)})</option>
            <option value="sel">{s('Selection', 'محدودهٔ انتخابی')}</option>
            <option value="all">{s('Whole sheet', 'کل برگه')}</option>
          </select>
        </label>
      </div>
      {list.length === 0 && <p className="hint">{s('No recorded changes here yet. Changes are recorded from now on.', 'هنوز تغییری ثبت نشده است. تغییرها از اکنون ثبت می‌شوند.')}</p>}
      <div className="rules-list" data-testid="hist-list" style={{ maxHeight: 320, overflow: 'auto' }}>
        {list.map((x, i) => (
          <div className="rules-item" key={i} data-testid="hist-item">
            <span className="hint" dir="ltr" style={{ minWidth: 130 }}>{fmtT(x.t, fa)}</span>
            {x.why ? (
              <span className="grow" dir="auto">{x.why === 'structure' ? s('Rows / columns inserted or deleted', 'درج یا حذف ردیف/ستون') : s('Many cells changed at once', 'تغییر هم‌زمان تعداد زیادی سلول')}</span>
            ) : (
              <>
                <b dir="ltr">{cellName(x.r, x.c)}</b>
                <span className="grow" dir="auto">{show(x.a)} → {show(x.b)}</span>
                <button className="btn sm" data-testid="hist-undo" disabled={(sheet.data[x.r]?.[x.c] ?? '') === x.a} title={s('Put the old value back', 'برگرداندن مقدار قبلی')} onClick={() => onRestore([{ r: x.r, c: x.c, raw: x.a }])}>↶</button>
              </>
            )}
          </div>
        ))}
      </div>
      {times.length > 0 && (
        <div className="rules-form" style={{ marginTop: 10 }}>
          <label className="field wide"><span className="label">{s('Put the chosen range back as it was before…', 'برگرداندن محدودهٔ انتخاب‌شده به پیش از…')}</span>
            <select className="select" data-testid="hist-time" value={toT} onChange={(e) => setToT(e.target.value)}>
              <option value="">—</option>
              {times.map((x) => <option key={x} value={x}>{fmtT(x, fa)}</option>)}
            </select>
          </label>
          {toT && (
            <p className="hint">
              {s(`${preview.length} cell(s) will change.`, `${preview.length} سلول تغییر می‌کند.`)}
              {structureSince(sheet, t - 1) && ' ' + s('Rows or columns were inserted/deleted since then, so addresses may not line up.', 'از آن زمان ردیف یا ستون درج/حذف شده؛ ممکن است نشانی‌ها یکی نباشند.')}
            </p>
          )}
          <button className="btn primary" data-testid="hist-restore" disabled={!toT || preview.length === 0} onClick={() => onRestore(preview)}>{s('Restore', 'بازگردانی')}</button>
        </div>
      )}
    </Modal>
  );
}
