// Pictures that belong to data rows (staff photos, product images) are stored in the cell itself as a base64
// data-URL. They are shrunk on the way in, so a project and an offline app export stay small and self-contained.

export const IMG_MAX_PX = 320;
export const IMG_QUALITY = 0.82;

/** Fits (w,h) inside a max×max box without enlarging. */
export function fitSize(w: number, h: number, max = IMG_MAX_PX): { w: number; h: number } {
  const k = Math.min(1, max / Math.max(w, h, 1));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

/** Reads an image file, scales it down (longest side ≤ max) and returns a JPEG/PNG data-URL; null if it cannot be decoded. */
export async function fileToDataUrl(file: Blob, max = IMG_MAX_PX, quality = IMG_QUALITY): Promise<string | null> {
  try {
    const url = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error('decode'));
      i.src = url;
    });
    URL.revokeObjectURL(url);
    const { w, h } = fitSize(img.naturalWidth, img.naturalHeight, max);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    // Transparent PNG/GIF/WebP keep their alpha (PNG); photos become much smaller JPEGs on a white backdrop.
    const keepAlpha = /png|gif|webp/i.test(file.type);
    if (!keepAlpha) {
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, w, h);
    }
    ctx.drawImage(img, 0, 0, w, h);
    const out = c.toDataURL(keepAlpha ? 'image/png' : 'image/jpeg', quality);
    return /^data:image\/(png|jpeg);base64,/.test(out) ? out : null;
  } catch {
    return null;
  }
}

/** File name without its extension, lower-cased — used to match photo files to rows. */
export function baseName(file: string): string {
  return file.replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '').trim().toLowerCase();
}

/**
 * Picks the column whose values best match the given file base names (e.g. staff code, national id, product code).
 * Returns the column index and how many names it matches, or null when nothing matches.
 */
export function bestKeyColumn(
  columns: { name: string; type: string }[],
  rows: (string | number | null)[][],
  names: string[],
): { col: number; hits: number } | null {
  const set = new Set(names);
  let best: { col: number; hits: number } | null = null;
  columns.forEach((c, ci) => {
    if (c.type === 'image' || c.type === 'file' || c.type === 'boolean') return;
    let hits = 0;
    for (const r of rows) {
      const v = r[ci];
      if (v !== null && set.has(String(v).trim().toLowerCase())) hits++;
    }
    if (hits > 0 && (!best || hits > best.hits)) best = { col: ci, hits };
  });
  return best;
}
