/**
 * Draws a piece of the page into a canvas without any library: the element is copied, every computed style is written into the copy,
 * and the copy is drawn through an SVG <foreignObject>. Inline SVG charts come out as they are. Not captured: web fonts that are not
 * installed on the device (the system font is used), and ::before / ::after decorations.
 */
const SKIP = '.widget-actions, .resize-handle, [data-export-skip]';

export async function domToCanvas(el: HTMLElement, opts: { scale?: number; background?: string; title?: string; fixClone?: (clone: HTMLElement) => void; fullHeight?: (el: HTMLElement) => number } = {}): Promise<HTMLCanvasElement> {
  const w = Math.ceil(el.offsetWidth);
  const titleH = opts.title ? 48 : 0;
  const bodyH = Math.ceil(Math.max(el.offsetHeight, opts.fullHeight?.(el) ?? 0));
  const h = bodyH + titleH;
  const clone = el.cloneNode(true) as HTMLElement;
  const srcAll = [el, ...Array.from(el.querySelectorAll<HTMLElement>('*'))];
  const dstAll = [clone, ...Array.from(clone.querySelectorAll<HTMLElement>('*'))];
  for (let i = 0; i < srcAll.length; i++) {
    const cs = getComputedStyle(srcAll[i]);
    const d = dstAll[i];
    for (const p of Array.from(cs)) d.style.setProperty(p, cs.getPropertyValue(p));
  }
  clone.querySelectorAll(SKIP).forEach((n) => n.remove());
  clone.querySelectorAll('input, select, textarea').forEach((n) => {
    if (n instanceof HTMLInputElement) n.setAttribute('value', n.value);
  });
  clone.style.width = `${w}px`;
  clone.style.height = `${bodyH}px`;
  opts.fixClone?.(clone);
  clone.style.margin = '0';
  clone.style.position = 'relative';
  const bg = opts.background ?? '#ffffff';
  const wrap = document.createElement('div');
  wrap.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
  wrap.style.cssText = `width:${w}px;height:${h}px;background:${bg};direction:${getComputedStyle(el).direction};box-sizing:border-box`;
  if (opts.title) {
    const t = document.createElement('div');
    t.textContent = opts.title;
    t.style.cssText = `height:${titleH}px;line-height:${titleH}px;padding:0 4px;font:700 20px ${getComputedStyle(document.body).fontFamily};color:${getComputedStyle(document.body).color};text-align:start`;
    wrap.appendChild(t);
  }
  wrap.appendChild(clone);
  const html = new XMLSerializer().serializeToString(wrap);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject x="0" y="0" width="100%" height="100%">${html}</foreignObject></svg>`;
  const img = new Image();
  await new Promise<void>((ok, bad) => {
    img.onload = () => ok();
    img.onerror = () => bad(new Error('image'));
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  });
  // phones cannot make huge canvases: keep to ~16 million pixels and 16 384 on a side
  let scale = opts.scale ?? 2;
  scale = Math.min(scale, 16384 / w, 16384 / h, Math.sqrt(16_000_000 / (w * h)));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.floor(w * scale));
  c.height = Math.max(1, Math.floor(h * scale));
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('canvas');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.scale(c.width / w, c.height / h);
  ctx.drawImage(img, 0, 0, w, h);
  return c;
}

export function canvasBytes(c: HTMLCanvasElement, type: 'image/png' | 'image/jpeg'): Promise<Uint8Array> {
  return new Promise((ok, bad) => {
    try {
      c.toBlob(async (b) => { if (!b) return bad(new Error('blob')); ok(new Uint8Array(await b.arrayBuffer())); }, type, 0.92);
    } catch (e) { bad(e); }
  });
}

/** The page's own background colour (so the picture matches light / dark theme), opaque. */
export function pageBackground(): string {
  for (const el of [document.querySelector('.dash'), document.querySelector('main'), document.body, document.documentElement]) {
    if (!el) continue;
    const c = getComputedStyle(el).backgroundColor;
    if (c && c !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(c)) return c;
  }
  return '#ffffff';
}
