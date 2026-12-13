import { useState } from 'react';
import { Modal } from './ui';
import { useSx } from './sheet/sxText';
import { useStore } from '../store/store';
import { setAccessConfig, setAccessLevel, toast } from '../store/actions';
import { MIN_PIN, makeConfig, unlock } from '../core/access';

/** 🔒 in the top bar: unlock with a PIN, or (admin) set the PINs. */
export function AccessDialog({ onClose }: { onClose: () => void }) {
  const s = useSx();
  const cfg = useStore((x) => x.accessConfig);
  const level = useStore((x) => x.accessLevel);
  const [pin, setPin] = useState('');
  const [adminPin, setAdminPin] = useState('');
  const [entryPin, setEntryPin] = useState('');
  const [busy, setBusy] = useState(false);
  const LV = { viewer: s('Read-only', 'فقط‌خواندنی'), entry: s('Data entry', 'ورود داده'), admin: s('Admin', 'مدیر') };

  const note = (
    <p className="hint" data-testid="ac-note">{s('This guards against accidents and casual changes. It is NOT security: the data is still inside the file and a technical person can get around it. For real secrecy, save the project with a password (encryption).', 'این فقط جلوی اشتباه و دست‌کاری معمولی را می‌گیرد و «امنیت» نیست: داده هنوز داخل فایل است و فرد فنی می‌تواند دورش بزند. برای محرمانگی واقعی پروژه را با رمز (رمزگذاری) ذخیره کن.')}</p>
  );

  const doUnlock = async () => {
    if (!cfg) return;
    setBusy(true);
    const l = await unlock(cfg, pin);
    setBusy(false);
    if (!l) { toast('error', s('Wrong PIN.', 'PIN اشتباه است.')); return; }
    setAccessLevel(l);
    toast('success', `${s('Unlocked', 'باز شد')}: ${LV[l]}`);
    onClose();
  };
  const doSet = async () => {
    setBusy(true);
    const r = await makeConfig(adminPin, entryPin || undefined);
    setBusy(false);
    if ('error' in r) { toast('error', r.error === 'short' ? s(`A PIN needs at least ${MIN_PIN} characters.`, `PIN دست‌کم ${MIN_PIN} نویسه باشد.`) : s('The two PINs must differ.', 'دو PIN باید با هم فرق داشته باشند.')); return; }
    setAccessConfig(r);
    setAccessLevel('admin');
    toast('success', s('PINs saved with the project. It opens read-only from now on.', 'PINها با پروژه ذخیره شد. از این به بعد پروژه فقط‌خواندنی باز می‌شود.'));
    onClose();
  };

  // not protected yet, or admin managing
  if (!cfg || level === 'admin') {
    return (
      <Modal title={s('Access levels', 'سطح‌های دسترسی')} onClose={onClose}
        footer={<><button className="btn" onClick={onClose}>{s('Close', 'بستن')}</button>
          {cfg && <button className="btn" data-testid="ac-lock" onClick={() => { setAccessLevel('viewer'); onClose(); }}>{s('Lock now', 'قفل کن')}</button>}
          <button className="btn primary" data-testid="ac-save" disabled={busy || !adminPin} onClick={() => void doSet()}>{cfg ? s('Change PINs', 'تغییر PINها') : s('Protect', 'محافظت')}</button></>}>
        <div className="col" style={{ gap: 8 }}>
          {note}
          <p className="hint">{s('Read-only is the default when the file opens. The data-entry PIN may change rows but not the structure; the admin PIN may do everything.', 'پیش‌فرض هنگام باز کردن فایل «فقط‌خواندنی» است. PIN ورود داده ردیف‌ها را تغییر می‌دهد ولی ساختار را نه؛ PIN مدیر همه‌چیز را.')}</p>
          <input className="input" type="password" autoComplete="new-password" data-testid="ac-admin" placeholder={s('Admin PIN', 'PIN مدیر')} value={adminPin} onChange={(e) => setAdminPin(e.target.value)} />
          <input className="input" type="password" autoComplete="new-password" data-testid="ac-entry" placeholder={s('Data-entry PIN (optional)', 'PIN ورود داده (اختیاری)')} value={entryPin} onChange={(e) => setEntryPin(e.target.value)} />
          {cfg && <button className="btn sm" data-testid="ac-remove" onClick={() => { setAccessConfig(null); toast('success', s('Protection removed.', 'محافظت برداشته شد.')); onClose(); }}>{s('Remove protection', 'برداشتن محافظت')}</button>}
        </div>
      </Modal>
    );
  }
  return (
    <Modal title={`${s('Unlock', 'باز کردن قفل')} — ${LV[level]}`} onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>{s('Cancel', 'انصراف')}</button><button className="btn primary" data-testid="ac-unlock" disabled={busy || !pin} onClick={() => void doUnlock()}>{s('Unlock', 'باز کن')}</button></>}>
      <div className="col" style={{ gap: 8 }}>
        <input className="input" type="password" autoFocus data-testid="ac-pin" placeholder="PIN" value={pin} onChange={(e) => setPin(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && pin) void doUnlock(); }} />
        {note}
      </div>
    </Modal>
  );
}
