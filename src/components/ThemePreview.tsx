import { SLIDE_H, SLIDE_W } from '../core/types';
import type { DeckTheme } from '../core/types';
import { fontFamily, themeBackground, themeVars } from '../core/deckThemes';
import { useSize } from './charts/chartUtils';
import { ThemeDecor } from './ThemeDecor';

/** A small sample slide drawn with a theme: heading, text lines and a few chart bars in the theme's palette. */
export function ThemePreview({ theme, title = 'Aa', subtitle = '', fixedWidth }: { theme: DeckTheme; title?: string; subtitle?: string; fixedWidth?: number }) {
  const [ref, { w }] = useSize<HTMLDivElement>();
  const width = fixedWidth ?? w;
  const scale = width / SLIDE_W;
  const bars = [0.55, 0.9, 0.7, 0.4, 0.8, 0.62, 0.35, 0.5];
  return (
    <div ref={ref} className="slide-frame" style={fixedWidth ? { width: fixedWidth, height: (fixedWidth * SLIDE_H) / SLIDE_W } : undefined}>
      {width > 0 && (
        <div className="slide" style={{ ...themeVars(theme), background: themeBackground(theme), color: theme.text, width: SLIDE_W, height: SLIDE_H, transform: `scale(${scale})` }}>
          <ThemeDecor kind={theme.decor} />
          <div style={{ position: 'absolute', left: 130, top: 130, right: 130 }}>
            <div
              className={theme.titleUpper ? 'slide-title-upper' : undefined}
              style={{ fontFamily: fontFamily(theme.fontTitle), fontWeight: theme.titleBold ? 800 : 400, fontSize: 150, lineHeight: 1.05, color: theme.text, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
              dir="auto"
            >
              {title}
            </div>
            {subtitle && <div style={{ fontFamily: fontFamily(theme.fontBody), fontSize: 56, color: theme.text2, marginTop: 14, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} dir="auto">{subtitle}</div>}
            <div style={{ marginTop: 40, height: 18, width: 560, borderRadius: 9, background: theme.text2, opacity: 0.55 }} />
            <div style={{ marginTop: 22, height: 18, width: 420, borderRadius: 9, background: theme.text3, opacity: 0.55 }} />
          </div>
          <div style={{ position: 'absolute', left: 130, right: 130, bottom: 130, height: 330, display: 'flex', alignItems: 'flex-end', gap: 26 }}>
            {bars.map((b, i) => (
              <div key={i} style={{ flex: 1, height: `${b * 100}%`, background: theme.series[i % theme.series.length], borderRadius: '10px 10px 0 0' }} />
            ))}
          </div>
          <div style={{ position: 'absolute', right: 130, top: 140, width: 150, height: 150, borderRadius: '50%', background: theme.accent }} />
        </div>
      )}
    </div>
  );
}
