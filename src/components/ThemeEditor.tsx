import { useState } from 'react';
import { COLOR_VARIANTS, DECORS, FONT_IDS, FONT_PAIRS, PALETTE_PRESETS, themeVariant, normalizeTheme, themeTextContrast } from '../core/deckThemes';
import type { DeckTheme, DecorKind } from '../core/types';
import { useT } from '../i18n';
import type { Key } from '../i18n';
import { Modal } from './ui';
import { ThemePreview } from './ThemePreview';

const hex = (c: string) => (/^#[0-9a-f]{6}$/i.test(c) ? c : '#000000');

/** Designer for a custom presentation theme: background, text colours, accent, chart palette, fonts and decoration. */
export function ThemeEditor({ initial, onSave, onClose }: { initial: DeckTheme; onSave: (t: DeckTheme) => void; onClose: () => void }) {
  const t = useT();
  const [th, setTh] = useState<DeckTheme>(initial);
  const set = (patch: Partial<DeckTheme>) => setTh((p) => normalizeTheme({ ...p, ...patch }));
  const bg = th.bg;
  const low = themeTextContrast(th, th.text) < 4.5 || themeTextContrast(th, th.text2) < 3;

  const color = (label: Key, value: string, onChange: (v: string) => void, id: string) => (
    <label htmlFor={id}>
      {t(label)}
      <input id={id} type="color" value={hex(value)} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
  const fontSelect = (value: string, onChange: (v: string) => void, id: string) => {
    const known = FONT_IDS.includes(value);
    return (
      <div className="col" style={{ gap: 6 }}>
        <select id={id} className="select" value={known ? value : '__custom'} onChange={(e) => onChange(e.target.value === '__custom' ? (known ? '' : value) : e.target.value)}>
          {FONT_IDS.map((f) => <option key={f} value={f}>{t(`font.${f}` as Key)}</option>)}
          <option value="__custom">{t('font.custom')}</option>
        </select>
        {!known && <input className="input" dir="ltr" placeholder={t('font.customHint')} aria-label={t('font.custom')} value={value} onChange={(e) => onChange(e.target.value)} />}
      </div>
    );
  };

  return (
    <Modal
      title={t('theme.editor')}
      onClose={onClose}
      wide
      footer={
        <>
          <button className="btn" onClick={onClose}>{t('common.cancel')}</button>
          <button className="btn primary" data-testid="theme-save" disabled={!th.name.trim()} onClick={() => onSave(normalizeTheme({ ...th, name: th.name.trim(), custom: true }))}>{t('common.save')}</button>
        </>
      }
    >
      <div className="theme-editor-grid">
        <div className="col" style={{ gap: 14 }}>
          <div className="field">
            <label className="label" htmlFor="th-name">{t('theme.name')}</label>
            <input id="th-name" className="input" dir="auto" data-testid="theme-name" value={th.name} onChange={(e) => setTh({ ...th, name: e.target.value })} />
          </div>

          <div className="field">
            <span className="label">{t('theme.background')}</span>
            <div className="seg" role="radiogroup">
              <button role="radio" aria-checked={bg.kind === 'solid'} className={bg.kind === 'solid' ? 'active' : ''} onClick={() => set({ bg: { kind: 'solid', color: bg.kind === 'solid' ? bg.color : bg.from } })}>{t('theme.solid')}</button>
              <button role="radio" aria-checked={bg.kind === 'gradient'} className={bg.kind === 'gradient' ? 'active' : ''} onClick={() => set({ bg: { kind: 'gradient', from: bg.kind === 'solid' ? bg.color : bg.from, to: bg.kind === 'solid' ? '#1f2a44' : bg.to, angle: bg.kind === 'gradient' ? bg.angle : 135 } })}>{t('theme.gradient')}</button>
            </div>
            <div className="theme-colors">
              {bg.kind === 'solid'
                ? color('theme.bgColor', bg.color, (v) => set({ bg: { kind: 'solid', color: v } }), 'th-bg')
                : (
                  <>
                    {color('theme.bgFrom', bg.from, (v) => set({ bg: { ...bg, from: v } }), 'th-bg1')}
                    {color('theme.bgTo', bg.to, (v) => set({ bg: { ...bg, to: v } }), 'th-bg2')}
                    <label htmlFor="th-angle">{t('theme.angle')} · {Math.round(bg.angle)}°<input id="th-angle" type="range" min={0} max={360} value={bg.angle} onChange={(e) => set({ bg: { ...bg, angle: Number(e.target.value) } })} /></label>
                  </>
                )}
            </div>
          </div>

          <div className="field">
            <span className="label">{t('theme.colors')}</span>
            <div className="theme-colors">
              {color('theme.text', th.text, (v) => set({ text: v }), 'th-text')}
              {color('theme.text2', th.text2, (v) => set({ text2: v }), 'th-text2')}
              {color('theme.text3', th.text3, (v) => set({ text3: v }), 'th-text3')}
              {color('theme.accent', th.accent, (v) => set({ accent: v }), 'th-accent')}
            </div>
            {low && <span className="form-warn" data-testid="theme-lowcontrast">{t('theme.lowContrast')}</span>}
          </div>

          <div className="field">
            <span className="label">{t('theme.palette')}</span>
            <div className="theme-palette">
              {th.series.map((c, i) => (
                <input key={i} type="color" aria-label={`${t('theme.palette')} ${i + 1}`} value={hex(c)} onChange={(e) => set({ series: th.series.map((x, k) => (k === i ? e.target.value : x)) })} />
              ))}
            </div>
            <div className="chip-pick">
              {Object.keys(PALETTE_PRESETS).map((k) => (
                <button key={k} className="pick" onClick={() => set({ series: PALETTE_PRESETS[k].slice() })}>{t(`palette.${k}` as Key)}</button>
              ))}
            </div>
          </div>

          <div className="theme-colors">
            <div className="field"><span className="label">{t('theme.fontPairs')}</span>
              <div className="row" style={{ gap: 6, flexWrap: 'wrap' }} data-testid="font-pairs">
                {FONT_PAIRS.map((p) => (
                  <button key={p.id} className={`btn sm${th.fontTitle === p.title && th.fontBody === p.body ? ' primary' : ''}`} data-testid={`fontpair-${p.id}`} onClick={() => set({ fontTitle: p.title, fontBody: p.body })}>{t(`fontpair.${p.id}` as Key)}</button>
                ))}
              </div></div>
            <div className="field"><span className="label">{t('theme.variants')}</span>
              <div className="row" style={{ gap: 6, flexWrap: 'wrap' }} data-testid="color-variants">
                {COLOR_VARIANTS.map((v) => (
                  <button key={v.id} className="btn sm" data-testid={`variant-${v.id}`} title={t(`variant.${v.id}` as Key)} aria-label={t(`variant.${v.id}` as Key)} onClick={() => { const x = themeVariant(th, v.id); set({ accent: x.accent, series: x.series, decorColor: undefined }); }}><span style={{ width: 14, height: 14, borderRadius: 7, background: v.accent, display: 'inline-block', border: '1px solid #0003' }} /> {t(`variant.${v.id}` as Key)}</button>
                ))}
              </div></div>
            <div className="field"><label className="label" htmlFor="th-ft">{t('theme.fontTitle')}</label>{fontSelect(th.fontTitle, (v) => set({ fontTitle: v }), 'th-ft')}</div>
            <div className="field"><label className="label" htmlFor="th-fb">{t('theme.fontBody')}</label>{fontSelect(th.fontBody, (v) => set({ fontBody: v }), 'th-fb')}</div>
          </div>
          <div className="row" style={{ gap: 16, flexWrap: 'wrap' }}>
            <label className="check"><input type="checkbox" checked={th.titleBold} onChange={(e) => set({ titleBold: e.target.checked })} /> {t('theme.titleBold')}</label>
            <label className="check"><input type="checkbox" checked={th.titleUpper} onChange={(e) => set({ titleUpper: e.target.checked })} /> {t('theme.titleUpper')}</label>
          </div>

          <div className="theme-colors">
            <div className="field">
              <label className="label" htmlFor="th-decor">{t('theme.decor')}</label>
              <select id="th-decor" className="select" value={th.decor} onChange={(e) => set({ decor: e.target.value as DecorKind })}>
                {DECORS.map((d) => <option key={d} value={d}>{t(`decor.${d}` as Key)}</option>)}
              </select>
            </div>
            {th.decor !== 'none' && color('theme.decorColor', th.decorColor || th.accent, (v) => set({ decorColor: v }), 'th-decorc')}
          </div>
        </div>

        <div className="col" style={{ gap: 8 }}>
          <span className="label">{t('widget.preview')}</span>
          <div className="theme-preview-slide"><ThemePreview theme={th} title={th.name || 'Aa'} subtitle="DadePira" /></div>
        </div>
      </div>
    </Modal>
  );
}
