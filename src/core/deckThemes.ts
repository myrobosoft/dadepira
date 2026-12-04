// Presentation themes (background, colours, chart palette, fonts, decoration) - inspired by the classic Office themes.
import type { DeckTheme, DecorKind, FontChoice, SlideText } from './types';

export const FONT_STACKS: Record<string, string> = {
  sans: "'Inter Variable', 'Vazirmatn Variable', 'Vazirmatn', 'Segoe UI', system-ui, sans-serif",
  persian: "'Vazirmatn Variable', 'Vazirmatn', 'Inter Variable', Tahoma, sans-serif",
  serif: "Georgia, Cambria, 'Times New Roman', 'Noto Serif', 'Vazirmatn Variable', serif",
  humanist: "'Trebuchet MS', 'Segoe UI', Verdana, 'Vazirmatn Variable', sans-serif",
  condensed: "'Arial Narrow', 'Franklin Gothic Medium', 'Roboto Condensed', 'Vazirmatn Variable', sans-serif",
  mono: "ui-monospace, 'SF Mono', Menlo, Consolas, 'Vazirmatn Variable', monospace",
};
export const FONT_IDS = Object.keys(FONT_STACKS);

/** A theme font is one of the stacks above, or the name of any font installed on the computer. */
export function fontFamily(f: FontChoice): string {
  if (FONT_STACKS[f]) return FONT_STACKS[f];
  const name = String(f).replace(/['"\;{}<>]/g, '').trim();
  return name ? `'${name}', 'Vazirmatn Variable', 'Inter Variable', sans-serif` : FONT_STACKS.sans;
}

export const DECORS: DecorKind[] = ['none', 'left-bar', 'top-bar', 'top-line', 'bottom-bar', 'facets', 'wisp', 'frame', 'matte', 'diagonal', 'grid', 'blobs', 'double-border', 'accent-tick'];

const LIGHT_SERIES = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6', '#e34948'];
const SOFT_SERIES = ['#2a78d6', '#eb6834', '#1baf7a', '#d48f00', '#e87ba4', '#008300', '#6250d6', '#e34948'];
const DARK_SERIES = ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#4caf50', '#9085e9', '#e66767'];

function t(id: string, name: string, o: Partial<DeckTheme> & Pick<DeckTheme, 'bg' | 'text' | 'text2' | 'text3' | 'accent' | 'series' | 'decor'>): DeckTheme {
  const surface = o.surface ?? (o.bg.kind === 'solid' ? o.bg.color : mix(o.bg.from, o.bg.to, 0.5));
  return {
    id, name, surface, border: o.border ?? (isDark(surface) ? '#ffffff33' : '#0000001f'),
    fontTitle: 'sans', fontBody: 'sans', titleBold: true, titleUpper: false, ...o,
  } as DeckTheme;
}

export const BUILTIN_THEMES: DeckTheme[] = [
  t('plain', 'Office', { bg: { kind: 'solid', color: '#ffffff' }, text: '#171a1f', text2: '#4d5560', text3: '#626b78', accent: '#2563eb', series: LIGHT_SERIES, decor: 'none' }),
  t('soft', 'Soft', { bg: { kind: 'solid', color: '#eef1f5' }, text: '#171a1f', text2: '#444c57', text3: '#59636f', accent: '#2563eb', series: SOFT_SERIES, decor: 'none' }),
  t('dark', 'Dark', { bg: { kind: 'solid', color: '#12141b' }, text: '#f1f3f9', text2: '#b6bccb', text3: '#8f98ad', accent: '#8b95ff', series: DARK_SERIES, decor: 'none' }),
  t('ion', 'Ion', { bg: { kind: 'gradient', from: '#0b2a3a', to: '#17495c', angle: 135 }, text: '#ffffff', text2: '#d3e8ef', text3: '#a5c8d4', accent: '#ffcb47', series: ['#ffcb47', '#4fd1c5', '#ff7a59', '#b794f4', '#68d391', '#63b3ed', '#f687b3', '#b7c4cc'], decor: 'left-bar', fontBody: 'humanist', fontTitle: 'humanist' }),
  t('facet', 'Facet', { bg: { kind: 'solid', color: '#ffffff' }, text: '#1e2a22', text2: '#46544b', text3: '#5c6b61', accent: '#2e9d57', series: ['#2e9d57', '#e8742c', '#3b82c4', '#c49a12', '#8a5ccf', '#c94f6d', '#1f8a8a', '#7a8a3a'], decor: 'facets', fontBody: 'humanist', fontTitle: 'humanist' }),
  t('retrospect', 'Retrospect', { bg: { kind: 'solid', color: '#fbf6ef' }, text: '#2b2118', text2: '#5a4a3a', text3: '#6f5f4d', accent: '#e3622b', series: ['#e3622b', '#2f6f8f', '#e0a526', '#5b8c5a', '#b24a6a', '#7a5ea8', '#3a9d9d', '#a1583a'], decor: 'bottom-bar' }),
  t('slate', 'Slate', { bg: { kind: 'gradient', from: '#2f3a47', to: '#1d242d', angle: 160 }, text: '#f2f5f8', text2: '#c6cfd9', text3: '#9eaab7', accent: '#6fb1fc', series: ['#6fb1fc', '#f2994a', '#56cfa0', '#f2c94c', '#e27ba0', '#9b8afb', '#5ed0e0', '#ef6b6b'], decor: 'top-line' }),
  t('wisp', 'Wisp', { bg: { kind: 'solid', color: '#fdfaf5' }, text: '#3b3228', text2: '#665a4c', text3: '#7a6d5e', accent: '#b8672a', series: ['#b8672a', '#4f8a74', '#c99a2e', '#7d6bb0', '#c4566b', '#4f86a8', '#7f9a3f', '#a85d3a'], decor: 'wisp', fontTitle: 'serif', fontBody: 'serif' }),
  t('dividend', 'Dividend', { bg: { kind: 'solid', color: '#0f1b33' }, text: '#f4efe3', text2: '#d0c9b6', text3: '#a8a18d', accent: '#d4a73f', series: ['#d4a73f', '#5aa9e6', '#e0705a', '#6cc4a1', '#b58be0', '#e6c98a', '#7fb0c9', '#cf6f9a'], decor: 'frame', fontTitle: 'serif' }),
  t('gallery', 'Gallery', { bg: { kind: 'solid', color: '#e6e7e9' }, surface: '#ffffff', text: '#222426', text2: '#4a4d52', text3: '#5f636a', accent: '#b5651d', border: '#0000001f', series: ['#b5651d', '#3f7ca3', '#5f8f4a', '#b8901f', '#a8527a', '#5b5ea6', '#2f8f83', '#c0504d'], decor: 'matte', fontTitle: 'serif' }),
  t('berlin', 'Berlin', { bg: { kind: 'solid', color: '#2d2d2d' }, text: '#ffffff', text2: '#e4e4e4', text3: '#b9b9b9', accent: '#f26a21', series: ['#f26a21', '#4fb3bf', '#f2c94c', '#7bc67b', '#c874b2', '#6d9eeb', '#e57373', '#a8a8a8'], decor: 'diagonal', fontTitle: 'condensed', titleUpper: true }),
  t('circuit', 'Circuit', { bg: { kind: 'gradient', from: '#0a1f3d', to: '#0d2f5a', angle: 150 }, text: '#e8f4ff', text2: '#b9d5ec', text3: '#8aaec9', accent: '#3de0ff', series: ['#3de0ff', '#ffb347', '#7cf29a', '#ff6b9a', '#b39dff', '#ffe066', '#5ab0ff', '#ff8a65'], decor: 'grid', fontTitle: 'mono' }),
  t('aurora', 'Aurora', { bg: { kind: 'gradient', from: '#1a1040', to: '#0f2a4a', angle: 160 }, text: '#ffffff', text2: '#d8d4f2', text3: '#aaa6cf', accent: '#a99dff', series: ['#a99dff', '#ff7eb6', '#4de1c1', '#ffd166', '#5ab0ff', '#ff9f6e', '#b6f0a0', '#e08cff'], decor: 'blobs' }),
  t('paper', 'Paper', { bg: { kind: 'solid', color: '#f7f1e3' }, text: '#2d2418', text2: '#58493a', text3: '#6c5d4c', accent: '#8c2f39', series: ['#8c2f39', '#2f6b8c', '#b57f1d', '#4f7a4a', '#7a5a96', '#b5593a', '#2f8a82', '#6b6b6b'], decor: 'double-border', fontTitle: 'serif', fontBody: 'serif' }),
  t('minimal', 'Minimal', { bg: { kind: 'solid', color: '#ffffff' }, text: '#0d0d0d', text2: '#3d3d3d', text3: '#595959', accent: '#e11d48', series: ['#e11d48', '#111827', '#2563eb', '#d97706', '#059669', '#7c3aed', '#0891b2', '#6b7280'], decor: 'accent-tick', fontTitle: 'sans', titleBold: false }),
];

export function resolveTheme(id: string, custom: DeckTheme[] = []): DeckTheme {
  return custom.find((x) => x.id === id) ?? BUILTIN_THEMES.find((x) => x.id === id) ?? BUILTIN_THEMES[0];
}

export function allThemes(custom: DeckTheme[] = []): DeckTheme[] {
  return [...BUILTIN_THEMES, ...custom];
}

/** CSS background of a theme. */
export function themeBackground(th: DeckTheme): string {
  return th.bg.kind === 'solid' ? th.bg.color : `linear-gradient(${Math.round(th.bg.angle)}deg, ${th.bg.from}, ${th.bg.to})`;
}

/** The CSS variables the charts and texts inside a slide read. */
export function themeVars(th: DeckTheme): Record<string, string> {
  const v: Record<string, string> = {
    '--surface': th.surface,
    '--surface-2': mix(th.surface, th.text, 0.06),
    '--surface-3': mix(th.surface, th.text, 0.1),
    '--border': th.border,
    '--border-strong': mix(th.surface, th.text, 0.3),
    '--text': th.text,
    '--text-2': th.text2,
    '--text-3': th.text3,
    '--accent': th.accent,
    '--decor': th.decorColor || th.accent,
    '--series-other': mix(th.surface, th.text, 0.5),
    '--slide-font': fontFamily(th.fontBody),
    '--slide-title-font': fontFamily(th.fontTitle),
  };
  th.series.slice(0, 8).forEach((c, i) => (v[`--series-${i + 1}`] = c));
  return v;
}

/** Whether a text element is a title (explicit role, or - for older slides - big and bold). */
export function isTitle(el: Pick<SlideText, 'role' | 'size' | 'bold'>): boolean {
  return el.role ? el.role === 'title' : el.bold && el.size >= 60;
}

// ------------------------------------------------------------------ colour helpers

export function parseHex(hex: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(hex.trim());
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

export function mix(a: string, b: string, t: number): string {
  const x = parseHex(a);
  const y = parseHex(b);
  if (!x || !y) return a;
  const c = x.map((v, i) => Math.round(v + (y[i] - v) * t));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

function lum([r, g, b]: [number, number, number]): number {
  const f = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

export function isDark(hex: string): boolean {
  const c = parseHex(hex);
  return c ? lum(c) < 0.18 : false;
}

/** WCAG contrast ratio between two colours (1..21); 21 when a colour cannot be parsed. */
export function contrastRatio(a: string, b: string): number {
  const x = parseHex(a);
  const y = parseHex(b);
  if (!x || !y) return 21;
  const [hi, lo] = [lum(x), lum(y)].sort((p, q) => q - p);
  return (hi + 0.05) / (lo + 0.05);
}

/** Lowest contrast of the text colour against the theme's background (both gradient ends). */
export function themeTextContrast(th: DeckTheme, color: string): number {
  const ends = th.bg.kind === 'solid' ? [th.bg.color] : [th.bg.from, th.bg.to];
  return Math.min(...ends.map((e) => contrastRatio(color, e)));
}

/** Keeps the derived fields (surface) consistent after the user edits a theme. */
export function normalizeTheme(th: DeckTheme): DeckTheme {
  const surface = th.decor === 'matte' ? th.surface : th.bg.kind === 'solid' ? th.bg.color : mix(th.bg.from, th.bg.to, 0.5);
  return { ...th, surface, border: isDark(surface) ? '#ffffff33' : '#0000001f' };
}

export const PALETTE_PRESETS: Record<string, string[]> = {
  vivid: LIGHT_SERIES,
  vividDark: DARK_SERIES,
  pastel: ['#7aa7e8', '#f2a384', '#7cd0ae', '#f2cd72', '#ee9fbd', '#8cc88c', '#a89ce8', '#ee8f8f'],
  warm: ['#c0392b', '#e67e22', '#f1c40f', '#a04000', '#d35400', '#b7950b', '#cb4335', '#7e5109'],
  cool: ['#1f77b4', '#17a2b8', '#2ca58d', '#5b6abf', '#3d9970', '#2980b9', '#8e44ad', '#16a085'],
  mono: ['#1f2937', '#4b5563', '#6b7280', '#9ca3af', '#374151', '#7c8794', '#111827', '#b6bdc8'],
};

export function newCustomTheme(id: string, name: string, from: DeckTheme): DeckTheme {
  return { ...from, id, name, custom: true, series: from.series.slice(), bg: { ...from.bg } };
}
