import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../../store/store';

export function seriesColor(i: number): string {
  if (i < 8) return `var(--series-${i + 1})`;
  return generatedColor(i - 8);
}

/**
 * Colour-variety algorithm for more than eight series. The theme's eight hues come first; further colours step
 * round the hue circle by the golden angle (so neighbours never share a hue) and alternate lightness and
 * saturation in three tiers, which keeps them apart even after hue-similar ones wrap around.
 */
export function generatedColor(k: number): string {
  const hue = (k * 137.508 + 23) % 360;
  const tier = k % 3;
  const l = [52, 40, 64][tier];
  const sat = [68, 74, 60][tier];
  return `hsl(${hue.toFixed(1)} ${sat}% ${l}%)`;
}

/** n visually distinct colours: the theme's own eight, then generated ones. */
export function distinctPalette(n: number): string[] {
  return Array.from({ length: n }, (_, i) => seriesColor(i));
}
export const OTHER_COLOR = 'var(--series-other)';

/** Observed pixel size of an element. */
export function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const r = entries[0].contentRect;
      setSize((p) => (p.w === Math.floor(r.width) && p.h === Math.floor(r.height) ? p : { w: Math.floor(r.width), h: Math.floor(r.height) }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

/** Number locale for chart text. Digits follow the interface language. */
export function useNumLocale(): string {
  const lang = useStore((s) => s.lang);
  return lang === 'fa' ? 'fa-IR' : 'en-US';
}

export function useNumberFormats() {
  const locale = useNumLocale();
  return useMemo(() => {
    const full = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
    const compact = new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 });
    return { locale, full: (n: number) => full.format(n), compact: (n: number) => compact.format(n) };
  }, [locale]);
}

/** Rough text width for layout decisions (labels are never clipped; we decide what to show instead). */
export function textWidth(s: string, px = 11): number {
  return s.length * px * 0.58;
}

export function truncate(s: string, max: number): string {
  return s.length > max ? `${s.slice(0, Math.max(1, max - 1))}…` : s;
}

/**
 * Bar with a rounded data end and a square baseline.
 * Vertical: grows from y0 (baseline) to y1. Horizontal: from x0 to x1.
 */
export function barPath(vertical: boolean, a0: number, a1: number, b: number, thickness: number, r: number): string {
  const len = Math.abs(a1 - a0);
  const rr = Math.min(r, thickness / 2, len);
  if (len < 0.5) return '';
  if (vertical) {
    const up = a1 < a0; // value above baseline
    const x = b;
    const x2 = b + thickness;
    if (up) {
      return `M${x},${a0} L${x},${a1 + rr} Q${x},${a1} ${x + rr},${a1} L${x2 - rr},${a1} Q${x2},${a1} ${x2},${a1 + rr} L${x2},${a0} Z`;
    }
    return `M${x},${a0} L${x},${a1 - rr} Q${x},${a1} ${x + rr},${a1} L${x2 - rr},${a1} Q${x2},${a1} ${x2},${a1 - rr} L${x2},${a0} Z`;
  }
  const right = a1 > a0;
  const y = b;
  const y2 = b + thickness;
  if (right) {
    return `M${a0},${y} L${a1 - rr},${y} Q${a1},${y} ${a1},${y + rr} L${a1},${y2 - rr} Q${a1},${y2} ${a1 - rr},${y2} L${a0},${y2} Z`;
  }
  return `M${a0},${y} L${a1 + rr},${y} Q${a1},${y} ${a1},${y + rr} L${a1},${y2 - rr} Q${a1},${y2} ${a1 + rr},${y2} L${a0},${y2} Z`;
}

/** Splits values into runs, breaking at nulls so gaps stay gaps. */
export function runs(values: (number | null)[]): number[][] {
  const out: number[][] = [];
  let cur: number[] = [];
  values.forEach((v, i) => {
    if (v === null) {
      if (cur.length) out.push(cur);
      cur = [];
    } else cur.push(i);
  });
  if (cur.length) out.push(cur);
  return out;
}

/** Donut slice path (outer radius R, inner r) between angles a0..a1 (radians, 0 = 12 o'clock, clockwise). */
export function arcPath(cx: number, cy: number, R: number, r: number, a0: number, a1: number): string {
  const pt = (rad: number, a: number) => [cx + rad * Math.sin(a), cy - rad * Math.cos(a)];
  if (a1 - a0 >= Math.PI * 2 - 1e-6) {
    const [x1, y1] = pt(R, 0);
    const [x2, y2] = pt(R, Math.PI);
    const [x3, y3] = pt(r, 0);
    const [x4, y4] = pt(r, Math.PI);
    return `M${x1},${y1} A${R},${R} 0 1 1 ${x2},${y2} A${R},${R} 0 1 1 ${x1},${y1} Z M${x3},${y3} A${r},${r} 0 1 0 ${x4},${y4} A${r},${r} 0 1 0 ${x3},${y3} Z`;
  }
  const large = a1 - a0 > Math.PI ? 1 : 0;
  const [ox0, oy0] = pt(R, a0);
  const [ox1, oy1] = pt(R, a1);
  const [ix1, iy1] = pt(r, a1);
  const [ix0, iy0] = pt(r, a0);
  return `M${ox0},${oy0} A${R},${R} 0 ${large} 1 ${ox1},${oy1} L${ix1},${iy1} A${r},${r} 0 ${large} 0 ${ix0},${iy0} Z`;
}

/**
 * Pointer position inside an element in the element's own (unscaled) pixels. Charts shown on slides sit inside
 * a CSS-scaled canvas, so the on-screen box is bigger or smaller than the layout box.
 */
export function localPoint(el: HTMLElement, e: { clientX: number; clientY: number }): { x: number; y: number } {
  const box = el.getBoundingClientRect();
  const sx = box.width > 0 ? el.offsetWidth / box.width : 1;
  const sy = box.height > 0 ? el.offsetHeight / box.height : 1;
  return { x: (e.clientX - box.left) * sx, y: (e.clientY - box.top) * sy };
}
