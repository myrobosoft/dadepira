import { useState } from 'react';
import { useT } from '../i18n';
import { askConfirm, closeConfirm, toast } from '../store/actions';
import { clearBrowserCopy, setAutosave } from '../store/persistence';
import { useStore } from '../store/store';
import { BACKUP_CHOICES, getBackupDays, setBackupDays } from '../core/backupReminder';
import { Modal } from './ui';

/** What this browser keeps of the open project, and how to remove it. */
export function PrivacyDialog({ onClose }: { onClose: () => void }) {
  const t = useT();
  const on = useStore((s) => s.autosaveOn);
  const protectedFile = useStore((s) => s.passwordPrompt !== null);
  const [busy, setBusy] = useState(false);
  const fa = useStore((s) => s.lang) === 'fa';
  const [days, setDays] = useState(getBackupDays());
  const clear = () =>
    askConfirm({
      title: t('privacy.clearTitle'),
      message: t('privacy.clearMsg'),
      confirmLabel: t('privacy.clearGo'),
      danger: true,
      onConfirm: async () => {
        closeConfirm();
        setBusy(true);
        const ok = await clearBrowserCopy();
        setBusy(false);
        toast(ok ? 'success' : 'error', t(ok ? 'privacy.cleared' : 'privacy.clearFail'));
      },
    });
  return (
    <Modal title={t('privacy.title')} narrow onClose={onClose} footer={<button className="btn" onClick={onClose}>{t('about.close')}</button>}>
      <div className="privacy" data-testid="privacy">
        <p>{t('privacy.desc')}</p>
        <p><a href="https://myrobosoft.github.io/dadepira/privacy.html" target="_blank" rel="noopener noreferrer" data-testid="privacy-policy">{fa ? 'متن کامل سیاست حریم خصوصی' : 'Full privacy policy'}</a></p>
        <label className="check-row">
          <input type="checkbox" data-testid="privacy-autosave" checked={on} disabled={protectedFile} onChange={(e) => void setAutosave(e.target.checked)} />
          <span>{t('privacy.autosave')}</span>
        </label>
        <p className="muted small">{t(on ? 'privacy.autosaveOn' : 'privacy.autosaveOff')}</p>
        {protectedFile && <p className="muted small">{t('privacy.protected')}</p>}
        <label className="check-row" style={{ gap: 8 }}>
          <span>{fa ? 'یادآوری ذخیره در فایل:' : 'Remind me to save a file:'}</span>
          <select className="select" data-testid="privacy-backup-days" value={days} onChange={(e) => { const n = Number(e.target.value); setDays(n); setBackupDays(n); }}>
            {BACKUP_CHOICES.map((n) => <option key={n} value={n}>{n === 0 ? (fa ? 'هرگز' : 'Never') : fa ? `بعد از ${n} روز` : `after ${n} day(s)`}</option>)}
          </select>
        </label>
        <button className="btn danger" data-testid="privacy-clear" disabled={busy} onClick={clear}>{t('privacy.clear')}</button>
        <p className="muted small">{t('privacy.clearNote')}</p>
      </div>
    </Modal>
  );
}
