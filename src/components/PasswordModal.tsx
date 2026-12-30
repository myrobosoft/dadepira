import { useState } from 'react';
import { passwordStrength } from '../core/crypto';
import { useT } from '../i18n';
import type { Key } from '../i18n';
import { closePasswordPrompt } from '../store/actions';
import { useStore } from '../store/store';
import type { PasswordPrompt } from '../store/store';
import { openEncryptedProject, saveEncryptedProject, saveLightHtml, saveStandaloneHtml } from './projectIO';
import { Icon } from './Icon';
import { Modal } from './ui';

export function PasswordModal() {
  const prompt = useStore((s) => s.passwordPrompt);
  if (!prompt || (prompt.mode === 'decrypt' && prompt.login)) return null;
  return <Inner key={prompt.mode + (prompt.mode === 'encrypt' ? prompt.as : '')} prompt={prompt} />;
}

function Inner({ prompt }: { prompt: PasswordPrompt }) {
  const t = useT();
  const encrypt = prompt.mode === 'encrypt';
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const strength = passwordStrength(pw);
  const mismatch = encrypt && pw2.length > 0 && pw !== pw2;
  const ok = encrypt ? pw.length >= 8 && pw === pw2 : pw.length > 0;

  const submit = async () => {
    if (!ok || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (prompt.mode === 'encrypt') {
        if (prompt.light) await saveLightHtml(prompt.light, pw);
        else if (prompt.as === 'html') await saveStandaloneHtml(pw);
        else await saveEncryptedProject(pw);
        closePasswordPrompt();
      } else {
        const err = await openEncryptedProject(prompt.text, pw);
        if (err === null) closePasswordPrompt();
        else setError(t(`crypto.err.${err}` as Key));
      }
    } catch {
      setError(t('crypto.err.corrupt'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={encrypt ? t('crypto.saveTitle') : t('crypto.openTitle')}
      narrow
      onClose={busy ? undefined : closePasswordPrompt}
      footer={
        <>
          <button className="btn" onClick={closePasswordPrompt} disabled={busy}>{t('common.cancel')}</button>
          <button className="btn primary" disabled={!ok || busy} onClick={submit} data-testid="pw-submit">
            {busy ? t('crypto.working') : encrypt ? t('crypto.saveBtn') : t('crypto.openBtn')}
          </button>
        </>
      }
    >
      <form className="col" style={{ gap: 12 }} onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <p className="hint" style={{ margin: 0 }}>{encrypt ? t('crypto.saveIntro') : t('crypto.openIntro')}</p>
        <div className="field">
          <label className="label" htmlFor="pw1">{t('crypto.password')}</label>
          <div className="row" style={{ gap: 6 }}>
            <input id="pw1" className="input grow" type={show ? 'text' : 'password'} dir="ltr" autoFocus autoComplete={encrypt ? 'new-password' : 'current-password'} value={pw} onChange={(e) => { setPw(e.target.value); setError(null); }} />
            <button type="button" className="btn ghost icon-only" aria-label={show ? t('crypto.hide') : t('crypto.show')} aria-pressed={show} onClick={() => setShow((v) => !v)}><Icon name="eye" size={16} /></button>
          </div>
        </div>
        {encrypt && (
          <>
            <div className="strength" aria-live="polite" data-level={strength}>
              <span className="strength-bar"><i style={{ width: `${strength * 25}%` }} /></span>
              <span className="strength-text">{pw ? t(`crypto.strength.${strength}` as Key) : t('crypto.minLength')}</span>
            </div>
            <div className="field">
              <label className="label" htmlFor="pw2">{t('crypto.confirm')}</label>
              <input id="pw2" className="input" type={show ? 'text' : 'password'} dir="ltr" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
              {mismatch && <span className="field-error">{t('crypto.mismatch')}</span>}
            </div>
            <p className="warn-note"><Icon name="alert" size={14} /> {t('crypto.noRecovery')}</p>
          </>
        )}
        {error && <p className="field-error" role="alert" data-testid="pw-error">{error}</p>}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
