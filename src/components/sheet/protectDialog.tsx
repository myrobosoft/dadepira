import { useState } from 'react';
import { parseRangeText, rectName } from '../../core/a1';
import type { Rect } from '../../core/a1';
import type { Sheet } from '../../core/sheet';
import { lockSheet, unlockSheet } from '../../core/sheetLock';
import { Modal } from '../ui';
import { useSx } from './sxText';

/** Protect / unprotect the active sheet: optional password and write-once ranges (fill a cell once, then it is locked). */
export function ProtectDialog({ sheet, sel, onClose, onApply }: { sheet: Sheet; sel: Rect; onClose: () => void; onApply: (next: Sheet) => void }) {
  const s = useSx();
  const [pass, setPass] = useState('');
  const [pass2, setPass2] = useState('');
  const [once, setOnce] = useState(sheet.writeOnce?.map(rectName).join(', ') ?? '');
  const [err, setErr] = useState('');
  const on = !!sheet.protect;

  const protect = () => {
    if (pass !== pass2) return setErr(s('The two passwords differ', 'دو رمز یکی نیستند'));
    const ranges: Rect[] = [];
    for (const part of once.split(/[,;،\s]+/).filter(Boolean)) {
      const rc = parseRangeText(part, sheet.rows, sheet.cols);
      if (!rc) return setErr(s(`Not a valid range: ${part}`, `محدودهٔ نامعتبر: ${part}`));
      ranges.push(rc);
    }
    onApply(lockSheet(sheet, { password: pass || undefined, writeOnce: ranges }));
  };
  const unprotect = () => {
    const next = unlockSheet(sheet, pass);
    if (!next) return setErr(s('Wrong password', 'رمز درست نیست'));
    onApply(next);
  };

  return (
    <Modal title={on ? s('Unprotect sheet', 'برداشتن حفاظت برگه') : s('Protect sheet', 'محافظت از برگه')} onClose={onClose}
      footer={<>
        <button className="btn" onClick={onClose}>{s('Cancel', 'انصراف')}</button>
        <button className="btn primary" data-testid="protect-apply" onClick={on ? unprotect : protect}>{on ? s('Unprotect', 'برداشتن حفاظت') : s('Protect', 'محافظت')}</button>
      </>}>
      {on ? (
        <>
          {sheet.writeOnce?.length ? <p className="hint">{s('Write-once ranges: ', 'محدوده‌های یک‌بار‌نوشتن: ')}{sheet.writeOnce.map(rectName).join(', ')}</p> : null}
          {sheet.protectPass
            ? <label className="field"><span className="label">{s('Password', 'رمز')}</span><input className="input" type="password" dir="ltr" autoFocus data-testid="protect-pass" value={pass} onChange={(e) => { setPass(e.target.value); setErr(''); }} onKeyDown={(e) => e.key === 'Enter' && unprotect()} /></label>
            : <p className="hint">{s('This sheet has no password.', 'این برگه رمز ندارد.')}</p>}
        </>
      ) : (
        <>
          <p className="hint">{s('Locked cells and the layout cannot be changed. Cells formatted “unlocked” stay editable.', 'سلول‌های قفل و چیدمان برگه تغییر نمی‌کنند. سلول‌هایی که «بازشده» فرمت شده‌اند قابل ویرایش می‌مانند.')}</p>
          <label className="field wide">
            <span className="label">{s('Write-once ranges (optional): a cell here can be filled once, then it is locked', 'محدوده‌های یک‌بار‌نوشتن (اختیاری): سلول خالی این محدوده را می‌شود یک‌بار پر کرد، بعد قفل می‌شود')}</span>
            <div className="row" style={{ gap: 6 }}>
              <input className="input grow" dir="ltr" placeholder="B2:B100, D2:D100" data-testid="protect-once" value={once} onChange={(e) => { setOnce(e.target.value); setErr(''); }} />
              <button className="btn sm" onClick={() => setOnce((o) => (o ? o + ', ' : '') + rectName(sel))}>{s('Use selection', 'محدودهٔ انتخابی')}</button>
            </div>
          </label>
          <label className="field"><span className="label">{s('Password (optional)', 'رمز (اختیاری)')}</span><input className="input" type="password" dir="ltr" data-testid="protect-pass" value={pass} onChange={(e) => { setPass(e.target.value); setErr(''); }} /></label>
          <label className="field"><span className="label">{s('Repeat password', 'تکرار رمز')}</span><input className="input" type="password" dir="ltr" value={pass2} onChange={(e) => { setPass2(e.target.value); setErr(''); }} /></label>
          <p className="hint">{s('The password only discourages accidental edits; it is stored in the project file and is not encryption.', 'رمز فقط جلوی ویرایش ناخواسته را می‌گیرد؛ داخل فایل پروژه ذخیره می‌شود و رمزنگاری نیست.')}</p>
        </>
      )}
      {err && <p className="err" role="alert">{err}</p>}
    </Modal>
  );
}
