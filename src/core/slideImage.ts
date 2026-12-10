/** Reads a picture file and scales it down (longest side 1600 px) so the project file stays small. */
export async function fileToSlideImage(file: File, max = 1600): Promise<{ src: string; w: number; h: number }> {
  const url = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(file); });
  const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('image')); i.src = url; });
  const w0 = img.naturalWidth || img.width, h0 = img.naturalHeight || img.height;
  if (!w0 || !h0) throw new Error('image');
  const k = Math.min(1, max / Math.max(w0, h0));
  // small pictures and vector files are kept as they are
  if (k === 1 || /svg/i.test(file.type)) return { src: url, w: w0, h: h0 };
  const w = Math.round(w0 * k), h = Math.round(h0 * k);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  c.getContext('2d')!.drawImage(img, 0, 0, w, h);
  const keepAlpha = /png|gif|webp/i.test(file.type);
  return { src: c.toDataURL(keepAlpha ? 'image/png' : 'image/jpeg', 0.88), w, h };
}

/** Is a picture mostly dark or mostly light? (average brightness of a 24×24 sample; 'light' if it cannot be read) */
export async function imageTone(src: string): Promise<'dark' | 'light'> {
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('image')); i.src = src; });
    const c = document.createElement('canvas');
    c.width = 24; c.height = 24;
    const g = c.getContext('2d');
    if (!g) return 'light';
    g.drawImage(img, 0, 0, 24, 24);
    const d = g.getImageData(0, 0, 24, 24).data;
    let s = 0;
    for (let i = 0; i < d.length; i += 4) s += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    return s / (d.length / 4) < 120 ? 'dark' : 'light';
  } catch { return 'light'; }
}
