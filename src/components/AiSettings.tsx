import { useState } from 'react';
import { useT } from '../i18n';
import { AI_PRESETS, aiConfig, aiLastError, aiTest, clearAiCache, setAiConfig, type AiProvider } from '../core/ai';

/** "AI service" block of the About dialog: the user picks the service, types his own key and decides about privacy. */
export function AiSettings() {
  const t = useT();
  const [c, setC] = useState(aiConfig());
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const upd = (p: Partial<typeof c>) => { setAiConfig(p); setC(aiConfig()); setMsg(''); };
  const preset = AI_PRESETS.find((p) => p.provider === c.provider && p.base === c.base) ?? AI_PRESETS[AI_PRESETS.length - 1];
  const pick = (id: string) => { const p = AI_PRESETS.find((x) => x.id === id)!; upd({ provider: p.provider, base: p.base, model: p.model }); };
  const test = async () => {
    setBusy(true); setMsg('');
    try { setMsg('✓ ' + t('ai.ok') + ': ' + (await aiTest()).slice(0, 80)); } catch (e) { setMsg('✗ ' + (e instanceof Error ? e.message : String(e))); }
    setBusy(false);
  };
  return (
    <details className="about-ai" data-testid="ai-settings" style={{ margin: '8px 0' }}>
      <summary><b>{t('ai.title')}</b></summary>
      <p className="hint">{t('ai.hint')}</p>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <input type="checkbox" data-testid="ai-on" checked={c.on} onChange={(e) => upd({ on: e.target.checked })} /> <span>{t('ai.on')}</span>
      </label>
      <div className="field"><span className="label">{t('ai.service')}</span>
        <select className="input" data-testid="ai-service" value={preset.id} onChange={(e) => pick(e.target.value)}>{AI_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></div>
      {preset.id === 'custom' && (
        <div className="field"><span className="label">{t('ai.format')}</span>
          <select className="input" data-testid="ai-format" value={c.provider} onChange={(e) => upd({ provider: e.target.value as AiProvider })}>
            <option value="openai">OpenAI</option><option value="anthropic">Anthropic</option><option value="gemini">Gemini</option></select></div>
      )}
      <div className="field"><span className="label">{t('ai.base')}</span>
        <input className="input" dir="ltr" data-testid="ai-base" value={c.base} onChange={(e) => upd({ base: e.target.value.trim() })} /></div>
      <div className="field"><span className="label">{t('ai.model')}</span>
        <input className="input" dir="ltr" data-testid="ai-model" value={c.model} onChange={(e) => upd({ model: e.target.value.trim() })} /></div>
      <div className="field"><span className="label">{t('ai.key')}{!preset.needsKey ? ' (' + t('ai.optional') + ')' : ''}</span>
        <input className="input" type="password" dir="ltr" autoComplete="off" data-testid="ai-key" value={c.key} onChange={(e) => upd({ key: e.target.value.trim() })} /></div>
      <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
        <input type="checkbox" data-testid="ai-remember" checked={c.remember} onChange={(e) => upd({ remember: e.target.checked })} /> <span>{t('ai.remember')}</span>
      </label>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '8px 0' }}>
        <button className="btn" data-testid="ai-test" disabled={busy || !c.base || !c.model} onClick={test}>{busy ? t('ai.testing') : t('ai.test')}</button>
        <button className="btn" data-testid="ai-clear" onClick={() => { clearAiCache(); setMsg(t('ai.cleared')); }}>{t('ai.clear')}</button>
      </div>
      {msg && <p className="hint" dir="auto" data-testid="ai-msg">{msg}</p>}
      {!msg && aiLastError() && <p className="hint" dir="auto" data-testid="ai-lasterr">{t('ai.lastError')}: {aiLastError()}</p>}
    </details>
  );
}
