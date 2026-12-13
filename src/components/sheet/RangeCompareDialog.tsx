import { useState } from 'react';
import { Modal } from '../ui';
import { useSx } from './sxText';
import { RangeInput } from './rangePick';
import { compareRanges } from '../../core/rangeCompare';
import type { CompareRun, CompareSpec } from '../../core/rangeCompare';
import type { Sheet } from '../../core/sheet';
import { colName } from '../../core/a1';

/** Compare two ranges (same or different sheets): preview the differences, colour them, or write a report sheet. */
export function RangeCompareDialog({ initial, sheets, si, onHighlight, onReport, onSave, onClose }: {
  initial: CompareSpec;
  sheets: Sheet[];
  si: number;
  onHighlight: (run: Extract<CompareRun, { ok: true }>) => void;
  onReport: (run: Extract<CompareRun, { ok: true }>) => void;
  onSave: (spec: CompareSpec) => void;
  onClose: () => void;
}) {
  const s = useSx();
  const [o, setO] = useState<CompareSpec>(initial);
  const [run, setRun] = useState<CompareRun | null>(null);
  const up = (p: Partial<CompareSpec>) => { setO((x) => ({ ...x, ...p })); setRun(null); };
  const go = () => { onSave(o); setRun(compareRanges(sheets, si, o)); };
  const good: Extract<CompareRun, { ok: true }> | null = run && run.ok ? run : null;
  const kind = { changed: s('Changed', 'تغییر'), onlyA: s('Only A', 'فقط A'), onlyB: s('Only B', 'فقط B') };
  const at = (l: { si: number; r: number; c: number }) => `${l.si === si ? '' : `${sheets[l.si]?.name}!`}${colName(l.c)}${l.r + 1}`;
  return (
    <Modal title={s('Compare ranges', 'مقایسهٔ دو محدوده')} onClose={onClose} narrow
      footer={<><button className="btn" onClick={onClose}>{s('Close', 'بستن')}</button>
        {good && good.diffs.length > 0 && <button className="btn" data-testid="rc-highlight" onClick={() => onHighlight(good)}>{s('Colour differences', 'رنگ کردن تفاوت‌ها')}</button>}
        {good && good.diffs.length > 0 && <button className="btn" data-testid="rc-report" onClick={() => onReport(good)}>{s('Report to a new sheet', 'گزارش در برگهٔ تازه')}</button>}
        <button className="btn primary" data-testid="rc-run" disabled={!o.a.trim() || !o.b.trim()} onClick={go}>{s('Compare', 'مقایسه')}</button></>}>
      <div className="sx-fc-body" style={{ maxHeight: '68vh', overflow: 'auto' }}>
        <label className="field"><span className="label">{s('Range A (may start with a sheet name, e.g. Old!A1:D20)', 'محدودهٔ A (می‌تواند با نام برگه شروع شود، مثل Old!A1:D20)')}</span><RangeInput testId="rc-a" value={o.a} onChange={(v) => up({ a: v })} /></label>
        <label className="field"><span className="label">{s('Range B', 'محدودهٔ B')}</span><RangeInput testId="rc-b" value={o.b} onChange={(v) => up({ b: v })} /></label>
        <div className="sx-dlg-row">
          <span className="sx-dlg-lab">{s('Match', 'تطبیق')}</span>
          <select className="input" data-testid="rc-mode" value={o.mode} onChange={(e) => up({ mode: e.target.value as CompareSpec['mode'] })}>
            <option value="position">{s('Cell by cell (same position)', 'سلول به سلول (هم‌جایگاه)')}</option>
            <option value="key">{s('Rows by a key column', 'ردیف‌ها با ستون کلید')}</option>
          </select>
        </div>
        {o.mode === 'key' && (
          <div className="sx-dlg-row">
            <label className="sx-check"><input type="checkbox" data-testid="rc-header" checked={o.header} onChange={(e) => up({ header: e.target.checked })} /> {s('First row is a header (columns matched by name)', 'ردیف اول عنوان است (ستون‌ها با نام تطبیق می‌شوند)')}</label>
            <span className="sx-dlg-lab">{s('Key column #', 'شمارهٔ ستون کلید')}</span>
            <input className="input" type="number" min={1} data-testid="rc-key" value={o.keyCol + 1} onChange={(e) => up({ keyCol: Math.max(0, (Number(e.target.value) || 1) - 1) })} style={{ width: 64 }} />
          </div>
        )}
        <label className="sx-check"><input type="checkbox" data-testid="rc-case" checked={o.ignoreCase} onChange={(e) => up({ ignoreCase: e.target.checked })} /> {s('Ignore upper/lower case', 'تفاوت حروف بزرگ و کوچک نادیده')}</label>
        <label className="sx-check"><input type="checkbox" data-testid="rc-trim" checked={o.trim} onChange={(e) => up({ trim: e.target.checked })} /> {s('Ignore spaces around text', 'فاصله‌های اول و آخر متن نادیده')}</label>
        <div className="sx-dlg-row"><span className="sx-dlg-lab">{s('Numbers equal within', 'اعداد برابرند اگر اختلاف ≤')}</span><input className="input" dir="ltr" data-testid="rc-tol" value={o.tol} onChange={(e) => up({ tol: Math.max(0, Number(e.target.value) || 0) })} style={{ width: 90 }} /></div>
        {run && !run.ok && <p className="hint" data-testid="rc-msg" style={{ color: 'var(--danger, #b91c1c)' }}>{s(run.error.en, run.error.fa)}</p>}
        {good && (
          <div data-testid="rc-result">
            <p data-testid="rc-summary"><b>{good.diffs.length}</b> {s('differences', 'تفاوت')}{good.truncated ? s(' (first 5000 shown)', ' (۵۰۰۰ مورد اول)') : ''} · {good.same} {s('equal', 'برابر')} · {good.compared} {s('compared', 'مقایسه‌شده')}</p>
            {good.diffs.length === 0 && <p className="hint">{s('The ranges are identical.', 'دو محدوده یکسان‌اند.')}</p>}
            <div style={{ maxHeight: 220, overflow: 'auto' }}>
              <table className="mini" dir="auto">
                <tbody>
                  {good.diffs.slice(0, 200).map((d, i) => (
                    <tr key={i} data-testid="rc-row">
                      <td>{kind[d.kind]}</td>
                      <td dir="ltr">{d.kind !== 'onlyB' ? at(d.a) : ''}</td><td>{d.kind !== 'onlyB' ? d.va : ''}</td>
                      <td dir="ltr">{d.kind !== 'onlyA' ? at(d.b) : ''}</td><td>{d.kind !== 'onlyA' ? d.vb : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
