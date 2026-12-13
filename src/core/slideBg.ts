// A slide's own background (colour, gradient or picture) on top of the deck theme.
import type { DeckTheme, Slide, SlideBg } from './types';
import { contrastRatio, isDark, mix, themeTextContrast } from './deckThemes';

const LIGHT = { text: '#ffffff', text2: '#e3e8f2', text3: '#b9c2d3' };
const DARK = { text: '#14171c', text2: '#3f4753', text3: '#566070' };

/** CSS `background` of a slide background; `dim` darkens (dark picture) or fades (light picture) a picture. */
export function slideBgCss(bg: SlideBg): string {
  if (bg.kind === 'solid') return bg.color;
  if (bg.kind === 'gradient') return `linear-gradient(${Math.round(bg.angle)}deg, ${bg.from}, ${bg.to})`;
  const veil = Math.max(0, Math.min(80, bg.dim)) / 100;
  const tint = bg.tone === 'dark' ? `rgba(0,0,0,${veil})` : `rgba(255,255,255,${veil})`;
  const url = `url("${bg.src.replace(/["\\\n]/g, '')}")`;
  return `linear-gradient(${tint}, ${tint}), ${url} center / ${bg.fit} no-repeat, ${bg.tone === 'dark' ? '#101216' : '#f4f5f7'}`;
}

/** Colours the text needs against this background (the picture's tone is chosen by the user / detected). */
function standIn(bg: SlideBg): string[] {
  if (bg.kind === 'solid') return [bg.color];
  if (bg.kind === 'gradient') return [bg.from, bg.to];
  return [bg.tone === 'dark' ? '#101216' : '#f4f5f7'];
}

/** The theme as it applies to a slide with its own background: text colours switch when the theme's would be unreadable. */
export function slideTheme(theme: DeckTheme, bg: SlideBg | undefined): DeckTheme {
  if (!bg) return theme;
  const ends = standIn(bg);
  const surface = ends.length === 1 ? ends[0] : mix(ends[0], ends[1], 0.5);
  const base: DeckTheme = { ...theme, bg: ends.length === 1 ? { kind: 'solid', color: ends[0] } : { kind: 'gradient', from: ends[0], to: ends[1], angle: bg.kind === 'gradient' ? bg.angle : 0 }, surface, decor: bg.kind === 'image' ? 'none' : theme.decor };
  base.border = isDark(surface) ? '#ffffff33' : '#0000001f';
  if (themeTextContrast(base, theme.text) >= 4.5) return base; // the theme's own colours still read well
  // whichever of the two palettes reads better on the worst (least suitable) end of the background
  const worst = (c: string) => Math.min(...ends.map((e) => contrastRatio(c, e)));
  const pal = worst(LIGHT.text) >= worst(DARK.text) ? LIGHT : DARK;
  const accentOk = themeTextContrast(base, theme.accent) >= 3;
  return { ...base, ...pal, accent: accentOk ? theme.accent : pal.text, series: theme.series.map((c) => (contrastRatio(c, surface) >= 2 ? c : mix(c, pal.text, 0.45))) };
}

export function slideBgOf(slide: Slide): SlideBg | undefined { return slide.bg; }

export const DEFAULT_BG: Record<'solid' | 'gradient', SlideBg> = {
  solid: { kind: 'solid', color: '#0f3d6e' },
  gradient: { kind: 'gradient', from: '#0f3d6e', to: '#1b7fa8', angle: 135 },
};

/** The look of one slide (theme, background, transition, master on/off) copied to every other slide; content stays. */
export function applySlideStyle<T extends { id: string; theme: string; bg?: unknown; transition?: unknown; noMaster?: boolean }>(slides: T[], from: T, parts: { theme?: boolean; bg?: boolean; transition?: boolean; master?: boolean } = { theme: true, bg: true, transition: true, master: true }): T[] {
  return slides.map((s) => {
    if (s.id === from.id) return s;
    const n = { ...s };
    if (parts.theme) n.theme = from.theme;
    if (parts.bg) n.bg = from.bg === undefined ? undefined : JSON.parse(JSON.stringify(from.bg));
    if (parts.transition) n.transition = from.transition === undefined ? undefined : { ...(from.transition as object) };
    if (parts.master) n.noMaster = from.noMaster || undefined;
    return n;
  });
}
