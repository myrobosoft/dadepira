// Shapes inside rich text (reports, forms): an <img> whose picture is the SVG and whose data-shape holds the style, so it can be edited again.
import { defaultShape, isLine, shapeSvgMarkup } from './shapes';
import type { ShapeStyle, ShapeType } from './shapes';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const svgUrl = (st: ShapeStyle, w: number, h: number) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(shapeSvgMarkup(st, w, h))}`;

/** A shape as it is stored in a document: concrete colours (CSS variables do not exist inside an image). */
export function docShape(type: ShapeType): ShapeStyle {
  const line = isLine(type);
  return { ...defaultShape(type), fill: line ? 'none' : '#2a78d6', stroke: line ? '#2a78d6' : 'none' };
}

export function shapeImgHtml(st: ShapeStyle, w?: number, h?: number): string {
  const line = isLine(st.type);
  const W = w ?? (line ? 360 : 240);
  const H = h ?? (line ? 24 : 150);
  return `<img alt="shape" data-shape="${esc(JSON.stringify(st))}" width="${W}" height="${H}" style="max-width:100%" src="${svgUrl(st, W, H)}">`;
}

export function readShape(img: Element): ShapeStyle | null {
  try {
    const st = JSON.parse(img.getAttribute('data-shape') ?? '') as ShapeStyle;
    return st && typeof st.type === 'string' ? st : null;
  } catch {
    return null;
  }
}

/** Re-draws the picture of `img` after its style changed (size taken from the element). */
export function writeShape(img: HTMLImageElement, st: ShapeStyle): void {
  const w = Math.round(img.getAttribute('width') ? +img.getAttribute('width')! : img.width || 240);
  const h = Math.round(img.getAttribute('height') ? +img.getAttribute('height')! : img.height || 150);
  img.setAttribute('data-shape', JSON.stringify(st));
  img.setAttribute('src', svgUrl(st, w, h));
}
