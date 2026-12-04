/** Small, dependency-free SVG charts for the Analysis page results (plain strings: testable and insertable into reports). */
export type ChartData =
  | { kind: 'box'; title: string; yLabel: string; names: string[]; arrs: number[][] }
  | { kind: 'scatter'; title: string; xLabel: string; yLabel: string; x: number[]; y: number[]; line?: boolean }
  | { kind: 'hist'; title: string; xLabel: string; yLabel: string; values: number[] };

const W = 560, H = 340, ML = 62, MR = 18, MT = 36, MB = 76;
const INK = '#1f2937', MUTED = '#6b7280', GRID = '#e5e7eb', C1 = '#2563eb', C2 = '#dc2626';
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmt = (v: number) => (Math.abs(v) >= 1000 || (Math.abs(v) < 0.01 && v !== 0) ? v.toPrecision(3) : String(+v.toFixed(2)));

function quantile(sorted: number[], p: number): number {
  const h = (sorted.length - 1) * p, lo = Math.floor(h), hi = Math.ceil(h);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (h - lo);
}
function niceTicks(lo: number, hi: number, n = 5): number[] {
  if (!(hi > lo)) return [lo];
  const raw = (hi - lo) / n, p = 10 ** Math.floor(Math.log10(raw)), f = raw / p;
  const step = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-9; v += step) out.push(+v.toPrecision(12));
  return out;
}
const finite = (a: number[]) => a.filter((v) => Number.isFinite(v));

function frame(title: string, xLabel: string, yLabel: string, yLo: number, yHi: number, xTicks: { v: number; label: string }[] | null, xPos: (v: number) => number, tilt = false) {
  const iw = W - ML - MR, ih = H - MT - MB;
  const yPos = (v: number) => MT + ih - ((v - yLo) / (yHi - yLo || 1)) * ih;
  let s = `<rect width="${W}" height="${H}" fill="#fff"/>`;
  s += `<text x="${W / 2}" y="22" text-anchor="middle" font-size="14" font-weight="600" fill="${INK}">${esc(title)}</text>`;
  for (const t of niceTicks(yLo, yHi)) {
    const y = yPos(t);
    s += `<line x1="${ML}" x2="${W - MR}" y1="${y}" y2="${y}" stroke="${GRID}"/><text x="${ML - 6}" y="${y + 4}" text-anchor="end" font-size="11" fill="${MUTED}">${fmt(t)}</text>`;
  }
  s += `<line x1="${ML}" x2="${W - MR}" y1="${MT + ih}" y2="${MT + ih}" stroke="${MUTED}"/><line x1="${ML}" x2="${ML}" y1="${MT}" y2="${MT + ih}" stroke="${MUTED}"/>`;
  for (const t of xTicks ?? []) {
    const x = xPos(t.v), y = MT + ih + 16;
    s += tilt
      ? `<text transform="translate(${x} ${y - 4}) rotate(-35)" text-anchor="end" font-size="10" fill="${MUTED}">${esc(t.label)}</text>`
      : `<text x="${x}" y="${y}" text-anchor="middle" font-size="11" fill="${MUTED}">${esc(t.label)}</text>`;
  }
  s += `<text x="${ML + iw / 2}" y="${H - 10}" text-anchor="middle" font-size="12" fill="${INK}">${esc(xLabel)}</text>`;
  s += `<text transform="translate(14 ${MT + ih / 2}) rotate(-90)" text-anchor="middle" font-size="12" fill="${INK}">${esc(yLabel)}</text>`;
  return { s, yPos, iw, ih };
}

export function chartSvg(d: ChartData): string {
  const head = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="Tahoma, Arial, sans-serif" direction="ltr">`;
  if (d.kind === 'box') {
    const groups = d.names.map((n, i) => ({ n, a: finite(d.arrs[i]).sort((p, q) => p - q) })).filter((g) => g.a.length > 0);
    if (!groups.length) return '';
    const all = groups.flatMap((g) => g.a);
    let lo = Math.min(...all), hi = Math.max(...all);
    const pad = (hi - lo || 1) * 0.06; lo -= pad; hi += pad;
    const iw = W - ML - MR, band = iw / groups.length;
    const xPos = (i: number) => ML + band * (i + 0.5);
    const tilt = band < 80, lim = tilt ? 16 : 14;
    const f = frame(d.title, '', d.yLabel, lo, hi, groups.map((g, i) => ({ v: i, label: g.n.length > lim ? g.n.slice(0, lim - 1) + '…' : g.n })), xPos, tilt);
    let s = f.s;
    groups.forEach((g, i) => {
      const q1 = quantile(g.a, 0.25), med = quantile(g.a, 0.5), q3 = quantile(g.a, 0.75), iqr = q3 - q1;
      const wl = g.a.find((v) => v >= q1 - 1.5 * iqr) ?? g.a[0], wh = [...g.a].reverse().find((v) => v <= q3 + 1.5 * iqr) ?? g.a[g.a.length - 1];
      const x = xPos(i), bw = Math.min(54, band * 0.5), mean = g.a.reduce((p, q) => p + q, 0) / g.a.length;
      s += `<line x1="${x}" x2="${x}" y1="${f.yPos(wl)}" y2="${f.yPos(wh)}" stroke="${INK}"/>`;
      s += `<line x1="${x - bw / 4}" x2="${x + bw / 4}" y1="${f.yPos(wl)}" y2="${f.yPos(wl)}" stroke="${INK}"/><line x1="${x - bw / 4}" x2="${x + bw / 4}" y1="${f.yPos(wh)}" y2="${f.yPos(wh)}" stroke="${INK}"/>`;
      s += `<rect x="${x - bw / 2}" y="${f.yPos(q3)}" width="${bw}" height="${Math.max(1, f.yPos(q1) - f.yPos(q3))}" fill="${C1}" fill-opacity="0.22" stroke="${C1}" rx="3"/>`;
      s += `<line x1="${x - bw / 2}" x2="${x + bw / 2}" y1="${f.yPos(med)}" y2="${f.yPos(med)}" stroke="${C1}" stroke-width="2.5"/>`;
      s += `<circle cx="${x}" cy="${f.yPos(mean)}" r="4" fill="#fff" stroke="${C2}" stroke-width="2"/>`;
      for (const v of g.a) if (v < wl || v > wh) s += `<circle cx="${x}" cy="${f.yPos(v)}" r="2.5" fill="none" stroke="${MUTED}"/>`;
    });
    return head + s + `</svg>`;
  }
  if (d.kind === 'scatter') {
    const pts = d.x.map((v, i) => [v, d.y[i]] as const).filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
    if (pts.length < 2) return '';
    let xl = Math.min(...pts.map((p) => p[0])), xh = Math.max(...pts.map((p) => p[0]));
    let yl = Math.min(...pts.map((p) => p[1])), yh = Math.max(...pts.map((p) => p[1]));
    const px = (xh - xl || 1) * 0.05, py = (yh - yl || 1) * 0.06; xl -= px; xh += px; yl -= py; yh += py;
    const iw = W - ML - MR, xPos = (v: number) => ML + ((v - xl) / (xh - xl || 1)) * iw;
    const f = frame(d.title, d.xLabel, d.yLabel, yl, yh, niceTicks(xl, xh).map((v) => ({ v, label: fmt(v) })), xPos);
    let s = f.s;
    for (const p of pts) s += `<circle cx="${xPos(p[0])}" cy="${f.yPos(p[1])}" r="3.2" fill="${C1}" fill-opacity="0.55"/>`;
    if (d.line) {
      const n = pts.length, mx = pts.reduce((a, p) => a + p[0], 0) / n, my = pts.reduce((a, p) => a + p[1], 0) / n;
      let sxx = 0, sxy = 0;
      for (const p of pts) { sxx += (p[0] - mx) ** 2; sxy += (p[0] - mx) * (p[1] - my); }
      if (sxx > 0) {
        const b = sxy / sxx, a = my - b * mx, x1 = xl + px, x2 = xh - px;
        s += `<line x1="${xPos(x1)}" y1="${f.yPos(a + b * x1)}" x2="${xPos(x2)}" y2="${f.yPos(a + b * x2)}" stroke="${C2}" stroke-width="2"/>`;
      }
    }
    return head + s + `</svg>`;
  }
  const v = finite(d.values);
  if (v.length < 2) return '';
  const lo = Math.min(...v), hi = Math.max(...v);
  const k = Math.max(4, Math.min(30, Math.ceil(Math.log2(v.length) + 1)));
  const w = (hi - lo) / k || 1, counts = new Array(k).fill(0);
  for (const x of v) counts[Math.min(k - 1, Math.floor((x - lo) / w))]++;
  const top = Math.max(...counts), iw = W - ML - MR;
  const xPos = (x: number) => ML + ((x - lo) / (hi - lo || 1)) * iw;
  const f = frame(d.title, d.xLabel, d.yLabel, 0, top * 1.08, niceTicks(lo, hi).map((t) => ({ v: t, label: fmt(t) })), xPos);
  let s = f.s;
  counts.forEach((c, i) => {
    const x0 = xPos(lo + i * w), x1 = xPos(lo + (i + 1) * w);
    s += `<rect x="${x0 + 0.5}" y="${f.yPos(c)}" width="${Math.max(1, x1 - x0 - 1)}" height="${f.yPos(0) - f.yPos(c)}" fill="${C1}" fill-opacity="0.7"/>`;
  });
  return head + s + `</svg>`;
}

/** An <img> that survives the report sanitiser (SVG inside a data URI is inert). */
export function chartImgHtml(svg: string, alt: string): string {
  const b64 = typeof btoa === 'function' ? btoa(unescape(encodeURIComponent(svg))) : Buffer.from(svg, 'utf8').toString('base64');
  return `<p style="text-align:center"><img alt="${esc(alt)}" style="max-width:100%" src="data:image/svg+xml;base64,${b64}"></p>`;
}
