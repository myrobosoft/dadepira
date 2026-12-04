// Pulls the page pictures out of a scanned PDF. Scanners (and phone scan apps) write each page as one embedded picture,
// usually a JPEG; those are cut out as they are, and uncompressed/Flate RGB or grey pictures are rebuilt as pixels.
// Not a PDF renderer: PDFs made from text or vector drawings, and CCITT / JBIG2 black-and-white scans, are not supported.

export type PdfImage =
  | { kind: 'jpeg'; bytes: Uint8Array; width: number; height: number }
  | { kind: 'raw'; rgba: Uint8ClampedArray; width: number; height: number };

const td = new TextDecoder('latin1');
const num = (dict: string, key: string): number | null => { const m = new RegExp('/' + key + '\\s+(\\d+)(?!\\s+\\d+\\s+R)').exec(dict); return m ? Number(m[1]) : null; };

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream('deflate');
  const w = ds.writable.getWriter();
  void w.write(data as unknown as BufferSource); void w.close();
  return new Uint8Array(await new Response(ds.readable).arrayBuffer());
}

function unpredict(data: Uint8Array, columns: number, colors: number): Uint8Array {
  const bpp = colors, stride = columns * colors, rows = Math.floor(data.length / (stride + 1));
  const out = new Uint8Array(rows * stride);
  for (let y = 0; y < rows; y++) {
    const f = data[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const v = data[y * (stride + 1) + 1 + x];
      const a = x >= bpp ? out[y * stride + x - bpp] : 0, b = y ? out[(y - 1) * stride + x] : 0, c = x >= bpp && y ? out[(y - 1) * stride + x - bpp] : 0;
      let p = 0;
      if (f === 1) p = a; else if (f === 2) p = b; else if (f === 3) p = (a + b) >> 1;
      else if (f === 4) { const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c); p = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      out[y * stride + x] = (v + p) & 255;
    }
  }
  return out;
}

export async function pdfImages(bytes: Uint8Array): Promise<PdfImage[]> {
  const text = td.decode(bytes); // latin1: one char per byte, offsets match
  const masks = new Set<string>();
  for (const m of text.matchAll(/\/SMask\s+(\d+)\s+\d+\s+R/g)) masks.add(m[1]);
  const out: PdfImage[] = [];
  const re = /(\d+)\s+\d+\s+obj\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const start = m.index + m[0].length;
    const sIdx = text.indexOf('stream', start);
    if (sIdx < 0) break;
    const dict = text.slice(start, sIdx);
    if (dict.includes('endobj') || !/\/Subtype\s*\/Image/.test(dict) || dict.length > 4000 || masks.has(m[1])) continue;
    re.lastIndex = sIdx + 6;
    let ds = sIdx + 6;
    if (text[ds] === '\r') ds++;
    if (text[ds] === '\n') ds++;
    const len = num(dict, 'Length');
    let end = len !== null && text.startsWith('endstream', ds + len + (text[ds + len] === '\r' ? 2 : text[ds + len] === '\n' ? 1 : 0)) ? ds + len : text.indexOf('endstream', ds);
    if (end < 0) continue;
    re.lastIndex = Math.max(re.lastIndex, end);
    while (len === null && end > ds && (text[end - 1] === '\n' || text[end - 1] === '\r')) end--;
    const width = num(dict, 'Width'), height = num(dict, 'Height');
    if (!width || !height) continue;
    const body = bytes.subarray(ds, end);
    const filter = /\/Filter\s*(\[[^\]]*\]|\/\w+)/.exec(dict)?.[1] ?? '';
    if (/DCTDecode/.test(filter) && !/FlateDecode/.test(filter)) { out.push({ kind: 'jpeg', bytes: body.slice(), width, height }); continue; }
    if (/FlateDecode/.test(filter) && !/DCT|CCITT|JBIG2|JPX|LZW/.test(filter) && (num(dict, 'BitsPerComponent') ?? 8) === 8) {
      const gray = /DeviceGray/.test(dict), rgb = /DeviceRGB/.test(dict);
      if (!gray && !rgb) continue;
      const colors = gray ? 1 : 3;
      let raw = await inflate(body);
      const pred = num(dict, 'Predictor');
      if (pred && pred >= 10) raw = unpredict(raw, num(dict, 'Columns') ?? width, num(dict, 'Colors') ?? colors);
      if (raw.length < width * height * colors) continue;
      const rgba = new Uint8ClampedArray(width * height * 4);
      for (let i = 0; i < width * height; i++) {
        const r = raw[i * colors], g = colors === 3 ? raw[i * colors + 1] : r, b = colors === 3 ? raw[i * colors + 2] : r;
        rgba[i * 4] = r; rgba[i * 4 + 1] = g; rgba[i * 4 + 2] = b; rgba[i * 4 + 3] = 255;
      }
      out.push({ kind: 'raw', rgba, width, height });
    }
  }
  return out;
}
