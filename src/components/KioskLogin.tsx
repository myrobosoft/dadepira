import { useState } from 'react';
import { useT } from '../i18n';
import type { Key } from '../i18n';
import { closePasswordPrompt } from '../store/actions';
import { useStore } from '../store/store';
import { Icon } from './Icon';
import { openEncryptedProject } from './projectIO';
import { useSx } from './sheet/sxText';

/** Full-screen sign-in shown by a password-protected file that opens in kiosk mode. Without the password nothing else is reachable. */
export function KioskLogin({ text }: { text: string }) {
  const t = useT();
  const s = useSx();
  const lang = useStore((x) => x.lang);
  const [pw, setPw] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const submit = async () => {
    if (!pw || busy) return;
    setBusy(true);
    setErr(null);
    const e = await openEncryptedProject(text, pw);
    setBusy(false);
    if (e === null) closePasswordPrompt();
    else setErr(t(`crypto.err.${e}` as Key));
  };

  return (
    <div className="kiosk kiosk-login" data-testid="kiosk-login" dir={lang === 'fa' ? 'rtl' : 'ltr'}>
      <form className="kl-card" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <div className="kl-icon"><Icon name="lock" size={28} /></div>
        <h1 className="kl-title">{s('Sign in', 'ورود')}</h1>
        <p className="kl-hint">{s('This page is protected. Enter the password to continue.', 'این صفحه محافظت شده است. برای ادامه گذرواژه را وارد کنید.')}</p>
        <div className="row" style={{ gap: 6 }}>
          <input className="input grow" data-testid="kl-pw" type={show ? 'text' : 'password'} dir="ltr" autoFocus autoComplete="current-password" aria-label={t('crypto.password')} placeholder={t('crypto.password')} value={pw} onChange={(e) => { setPw(e.target.value); setErr(null); }} />
          <button type="button" className="btn ghost icon-only" aria-label={show ? t('crypto.hide') : t('crypto.show')} aria-pressed={show} onClick={() => setShow((v) => !v)}><Icon name="eye" size={16} /></button>
        </div>
        {err && <div className="kl-err" role="alert" data-testid="kl-err">{err}</div>}
        <button className="btn primary" type="submit" disabled={!pw || busy} data-testid="kl-submit">{busy ? t('crypto.working') : s('Sign in', 'ورود')}</button>
      </form>
    </div>
  );
}
