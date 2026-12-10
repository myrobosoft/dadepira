import { useRef, useState } from 'react';
import { DEFAULT_BG } from '../core/slideBg';
import { fileToSlideImage, imageTone } from '../core/slideImage';
import type { SlideBg } from '../core/types';
import { useT } from '../i18n';

const hex = (c: string) => (/^#[0-9a-f]{6}$/i.test(c) ? c : '#000000');

/** Background of one slide: the theme's own (default), a colour, a gradient or a picture. */
export function SlideBgEditor({ bg, onChange, onAll }: { bg: SlideBg | undefined; onChange: (b: SlideBg | undefined) => void; onAll: () => void }) {
  const t = useT();
  const file = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState('');
  const kind = bg?.kind ?? 'theme';
  const pick = async (f: File | undefined) => {
    if (!f) return;
    setErr('');
    try {
      const im = await fileToSlideImage(f, 1920);
      onChange({ kind: 'image', src: im.src, fit: 'cover', dim: 25, tone: await imageTone(im.src) });
    } catch { setErr(t('bg.badImage')); }
  };
  return (
    <div className="field" data-testid="slide-bg">
      <span className="label">{t('bg.title')}</span>
      <div className="seg" role="radiogroup" aria-label={t('bg.title')}>
        {(['theme', 'solid', 'gradient', 'image'] as const).map((k) => (
          <button key={k} role="radio" aria-checked={kind === k} className={kind === k ? 'active' : ''} data-testid={`bg-${k}`} onClick={() => {
            if (k === 'theme') onChange(undefined);
            else if (k === 'image') { if (bg?.kind !== 'image') file.current?.click(); }
            else if (bg?.kind !== k) onChange(DEFAULT_BG[k]);
          }}>{t(`bg.${k}` as 'bg.theme')}</button>
        ))}
      </div>
      <input ref={file} type="file" accept="image/*" hidden data-testid="bg-file" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} />
      {bg?.kind === 'solid' && (
        <div className="theme-colors"><label>{t('bg.color')}<input type="color" data-testid="bg-color" value={hex(bg.color)} onChange={(e) => onChange({ kind: 'solid', color: e.target.value })} /></label></div>
      )}
      {bg?.kind === 'gradient' && (
        <div className="theme-colors">
          <label>{t('theme.bgFrom')}<input type="color" data-testid="bg-from" value={hex(bg.from)} onChange={(e) => onChange({ ...bg, from: e.target.value })} /></label>
          <label>{t('theme.bgTo')}<input type="color" data-testid="bg-to" value={hex(bg.to)} onChange={(e) => onChange({ ...bg, to: e.target.value })} /></label>
          <label>{t('theme.angle')} · {Math.round(bg.angle)}°<input type="range" min={0} max={360} value={bg.angle} onChange={(e) => onChange({ ...bg, angle: +e.target.value })} /></label>
        </div>
      )}
      {bg?.kind === 'image' && (
        <div className="col" style={{ gap: 6 }}>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            <button className="btn sm" onClick={() => file.current?.click()}>{t('bg.change')}</button>
            <select className="select" aria-label={t('bg.fit')} data-testid="bg-fit" value={bg.fit} onChange={(e) => onChange({ ...bg, fit: e.target.value as 'cover' | 'contain' })}>
              <option value="cover">{t('bg.cover')}</option>
              <option value="contain">{t('bg.contain')}</option>
            </select>
            <select className="select" aria-label={t('bg.tone')} data-testid="bg-tone" value={bg.tone} onChange={(e) => onChange({ ...bg, tone: e.target.value as 'dark' | 'light' })}>
              <option value="dark">{t('bg.toneDark')}</option>
              <option value="light">{t('bg.toneLight')}</option>
            </select>
          </div>
          <label className="hint">{t('bg.dim')} · {bg.dim}%<input type="range" data-testid="bg-dim" min={0} max={80} value={bg.dim} onChange={(e) => onChange({ ...bg, dim: +e.target.value })} /></label>
        </div>
      )}
      {err && <div className="hint" role="alert" style={{ color: 'var(--danger, #c0392b)' }}>{err}</div>}
      {bg && <button className="btn sm" data-testid="bg-all" onClick={onAll}>{t('bg.applyAll')}</button>}
    </div>
  );
}
