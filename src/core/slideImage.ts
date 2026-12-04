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
