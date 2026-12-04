import { useState } from 'react';
import type { BorderMode, SheetFmt } from '../../core/sheet';
import { borderSides } from '../../core/sheet';
import { Modal } from '../ui';
import { useSx } from './sxText';

export const FONT_FAMILIES = ['', 'Tahoma', 'Vazirmatn', 'Arial', 'Calibri', 'Times New Roman', 'Courier New', 'Georgia', 'Verdana', 'system-ui'];
const NUMS: { id: NonNullable<SheetFmt['nf']> | 'general'; en: string; fa: string }[] = [
  { id: 'general', en: 'General', fa: 'عمومی' },
  { id: 'number', en: 'Number', fa: 'عدد' },
  { id: 'currency', en: 'Currency', fa: 'ارز' },
  { id: 'percent', en: 'Percentage', fa: 'درصد' },
  { id: 'date', en: 'Date (Gregorian)', fa: 'تاریخ میلادی' },
  { id: 'jdate', en: 'Date (Jalali)', fa: 'تاریخ شمسی' },
  { id: 'time', en: 'Time', fa: 'ساعت' },
  { id: 'sci', en: 'Scientific', fa: 'علمی' },
  { id: 'text', en: 'Text', fa: 'متن' },
  { id: 'custom', en: 'Custom', fa: 'سفارشی' },
];
type Tab = 'num' | 'align' | 'font' | 'border' | 'fill' | 'prot';

/** Excel's Format Cells box (Ctrl+1): number, alignment, font, border and fill in one place. */
export function FormatCellsDialog({ initial, onApply, onClose }: { initial: SheetFmt; onApply: (patch: Partial<SheetFmt>, borders: { mode: BorderMode; w: number; color?: string }[]) => void; onClose: () => void }) {
  const s = useSx();
  const [tab, setTab] = useState<Tab>('num');
  const [f, setF] = useState<SheetFmt>({ ...initial });
  const [bq, setBq] = useState<BorderMode[]>([]);
  const [bw, setBw] = useState(initial.bdw ?? 1);
  const [bc, setBc] = useState(initial.bdc ?? '#444444');
  const up = (p: Partial<SheetFmt>) => setF((x) => ({ ...x, ...p }));
  const tabs: [Tab, string, string][] = [['num', 'Number', 'عدد'], ['align', 'Alignment', 'تراز'], ['font', 'Font', 'قلم'], ['border', 'Border', 'خطوط'], ['fill', 'Fill', 'رنگ'], ['prot', 'Protection', 'حفاظت']];
  const ok = () => {
    const patch: Partial<SheetFmt> = {};
    for (const k of ['nf', 'dec', 'sep', 'cur', 'code', 'al', 'va', 'ind', 'wrap', 'ff', 'fs', 'b', 'i', 'u', 's', 'fg', 'bg', 'lock'] as (keyof SheetFmt)[]) (patch as Record<string, unknown>)[k] = f[k];
    onApply(patch, bq.map((mode) => ({ mode, w: bw, color: bc })));
  };
  const chk = (label: string, key: 'b' | 'i' | 'u' | 's' | 'wrap') => (
    <label className="sx-chk"><input type="checkbox" checked={!!f[key]} onChange={(e) => up({ [key]: e.target.checked || undefined })} data-testid={`fc-${key}`} /> {label}</label>
  );
  const bb = (mode: BorderMode, en: string, fa: string) => (
    <button type="button" className={`btn sm${bq.includes(mode) ? ' primary' : ''}`} data-testid={`fc-bd-${mode}`} onClick={() => setBq((q) => (mode === 'none' ? ['none'] : [...q.filter((m) => m !== 'none'), mode]))}>{s(en, fa)}</button>
  );
  return (
    <Modal title={s('Format cells', 'قالب‌بندی سلول‌ها')} onClose={onClose} footer={<><button className="btn" onClick={onClose}>{s('Cancel', 'انصراف')}</button><button className="btn primary" data-testid="fc-ok" onClick={ok}>{s('OK', 'تأیید')}</button></>}>
      <div className="sx-fc-tabs" role="tablist">
        {tabs.map(([id, en, fa]) => <button key={id} role="tab" aria-selected={tab === id} className={`btn sm${tab === id ? ' primary' : ''}`} data-testid={`fc-tab-${id}`} onClick={() => setTab(id)}>{s(en, fa)}</button>)}
      </div>
      <div className="sx-fc-body">
        {tab === 'num' && (
          <>
            <label className="field"><span className="label">{s('Category', 'دسته')}</span>
              <select className="input" data-testid="fc-nf" value={f.nf ?? 'general'} onChange={(e) => up({ nf: e.target.value === 'general' ? undefined : (e.target.value as SheetFmt['nf']) })}>
                {NUMS.map((n) => <option key={n.id} value={n.id}>{s(n.en, n.fa)}</option>)}
              </select></label>
            {(f.nf === 'number' || f.nf === 'currency' || f.nf === 'percent' || f.nf === 'sci') && (
              <label className="field"><span className="label">{s('Decimal places', 'تعداد اعشار')}</span>
                <input className="input" type="number" min={0} max={15} data-testid="fc-dec" value={f.dec ?? 2} onChange={(e) => up({ dec: Math.max(0, Math.min(15, +e.target.value || 0)) })} /></label>
            )}
            {(f.nf === 'number' || f.nf === 'currency') && <label className="sx-chk"><input type="checkbox" checked={!!f.sep} onChange={(e) => up({ sep: e.target.checked || undefined })} /> {s('Use 1000 separator', 'جداکنندهٔ هزارگان')}</label>}
            {f.nf === 'currency' && <label className="field"><span className="label">{s('Symbol', 'نماد')}</span><input className="input" dir="ltr" value={f.cur ?? '$'} onChange={(e) => up({ cur: e.target.value })} /></label>}
            {f.nf === 'custom' && <label className="field"><span className="label">{s('Format code', 'کد قالب')}</span><input className="input" dir="ltr" data-testid="fc-code" value={f.code ?? ''} placeholder="#,##0.00" onChange={(e) => up({ code: e.target.value })} /></label>}
          </>
        )}
        {tab === 'align' && (
          <>
            <label className="field"><span className="label">{s('Horizontal', 'افقی')}</span>
              <select className="input" data-testid="fc-al" value={f.al ?? ''} onChange={(e) => up({ al: (e.target.value || undefined) as SheetFmt['al'] })}>
                <option value="">{s('General', 'پیش‌فرض')}</option><option value="l">{s('Left', 'چپ')}</option><option value="c">{s('Center', 'وسط')}</option><option value="r">{s('Right', 'راست')}</option>
              </select></label>
            <label className="field"><span className="label">{s('Vertical', 'عمودی')}</span>
              <select className="input" data-testid="fc-va" value={f.va ?? ''} onChange={(e) => up({ va: (e.target.value || undefined) as SheetFmt['va'] })}>
                <option value="">{s('Bottom (default)', 'پایین (پیش‌فرض)')}</option><option value="t">{s('Top', 'بالا')}</option><option value="m">{s('Middle', 'وسط')}</option><option value="b">{s('Bottom', 'پایین')}</option>
              </select></label>
            <label className="field"><span className="label">{s('Indent', 'تورفتگی')}</span>
              <input className="input" type="number" min={0} max={15} data-testid="fc-ind" value={f.ind ?? 0} onChange={(e) => up({ ind: Math.max(0, Math.min(15, +e.target.value || 0)) || undefined })} /></label>
            {chk(s('Wrap text', 'شکستن متن'), 'wrap')}
          </>
        )}
        {tab === 'font' && (
          <>
            <label className="field"><span className="label">{s('Font', 'فونت')}</span>
              <select className="input" data-testid="fc-ff" value={f.ff ?? ''} onChange={(e) => up({ ff: e.target.value || undefined })}>
                {FONT_FAMILIES.map((x) => <option key={x} value={x}>{x || s('Default', 'پیش‌فرض')}</option>)}
              </select></label>
            <label className="field"><span className="label">{s('Size', 'اندازه')}</span>
              <input className="input" type="number" min={4} max={96} data-testid="fc-fs" value={f.fs ?? 13} onChange={(e) => up({ fs: +e.target.value === 13 ? undefined : Math.max(4, Math.min(96, +e.target.value || 13)) })} /></label>
            <div className="sx-dlg-row">{chk(s('Bold', 'پررنگ'), 'b')}{chk(s('Italic', 'مورب'), 'i')}{chk(s('Underline', 'زیرخط'), 'u')}{chk(s('Strikethrough', 'خط‌خورده'), 's')}</div>
            <label className="field"><span className="label">{s('Color', 'رنگ')}</span><input type="color" data-testid="fc-fg" value={f.fg ?? '#000000'} onChange={(e) => up({ fg: e.target.value })} />
              <button type="button" className="btn sm" onClick={() => up({ fg: undefined })}>{s('Automatic', 'خودکار')}</button></label>
          </>
        )}
        {tab === 'border' && (
          <>
            <div className="sx-dlg-row" style={{ flexWrap: 'wrap', gap: 6 }}>
              {bb('none', 'None', 'بدون خط')}{bb('outside', 'Outline', 'دور')}{bb('all', 'All', 'همه')}{bb('inside', 'Inside', 'داخل')}
              {bb('top', 'Top', 'بالا')}{bb('bottom', 'Bottom', 'پایین')}{bb('left', 'Left', 'چپ')}{bb('right', 'Right', 'راست')}
            </div>
            <label className="field"><span className="label">{s('Thickness', 'ضخامت')}</span>
              <select className="input" value={bw} onChange={(e) => setBw(+e.target.value)}><option value={1}>{s('Thin', 'نازک')}</option><option value={2}>{s('Medium', 'متوسط')}</option><option value={3}>{s('Thick', 'ضخیم')}</option></select></label>
            <label className="field"><span className="label">{s('Color', 'رنگ')}</span><input type="color" value={bc} onChange={(e) => setBc(e.target.value)} /></label>
            <p className="hint">{s('Current: ', 'فعلی: ')}{borderSides(initial) || s('none', 'ندارد')}</p>
          </>
        )}
        {tab === 'prot' && (
          <>
            <label className="sx-chk"><input type="checkbox" data-testid="fc-lock" checked={f.lock !== false} onChange={(e) => up({ lock: e.target.checked ? undefined : false })} /> {s('Locked', 'قفل')}</label>
            <p className="hint">{s('Locked cells cannot be changed once the sheet is protected (Review ▸ Protect sheet). Untick to keep these cells editable.', 'پس از حفاظت برگه، سلول‌های قفل قابل تغییر نیستند. برای ویرایش‌پذیر ماندن این سلول‌ها، تیک را بردارید.')}</p>
          </>
        )}
        {tab === 'fill' && (
          <label className="field"><span className="label">{s('Background', 'پس‌زمینه')}</span>
            <input type="color" data-testid="fc-bg" value={f.bg ?? '#ffffff'} onChange={(e) => up({ bg: e.target.value })} />
            <button type="button" className="btn sm" onClick={() => up({ bg: undefined })}>{s('No fill', 'بدون رنگ')}</button></label>
        )}
      </div>
    </Modal>
  );
}
