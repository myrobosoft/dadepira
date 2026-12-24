// Fourth batch: functions that talk to the internet (WEBSERVICE, FILTERXML, TRANSLATE, STOCKHISTORY), plus DETECTLANGUAGE,
// EUROCONVERT, INFO and BAHTTEXT. Registered after formulaExtra4.
import { checkId, isIranNationalId } from './idCheck';
import type { Res, Val } from './formula';
import type { H } from './formulaExtra';
import { onlineOn, onlineText } from './online';
import { XlError } from './a1';

type Reg = Record<string, [number, number, (a: Res[], env: never) => Res]>;

/** Fixed euro conversion rates (1 EUR = n units) and the number of decimals each currency is rounded to. */
export const EURO: Record<string, [number, number]> = {
  EUR: [1, 2], ATS: [13.7603, 2], BEF: [40.3399, 0], DEM: [1.95583, 2], ESP: [166.386, 0], FIM: [5.94573, 2], FRF: [6.55957, 2], GRD: [340.75, 0],
  IEP: [0.787564, 2], ITL: [1936.27, 0], LUF: [40.3399, 0], NLG: [2.20371, 2], PTE: [200.482, 0], SIT: [239.64, 2], MTL: [0.4293, 2], CYP: [0.585274, 2],
  SKK: [30.126, 2], EEK: [15.6466, 2], LVL: [0.702804, 2], LTL: [3.4528, 2], HRK: [7.5345, 2],
};

const TH = ['ศูนย์', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'];
const POS = ['', 'สิบ', 'ร้อย', 'พัน', 'หมื่น', 'แสน'];
/** Thai reading of a whole number below one million; `follows` = something non-zero comes before this group. */
const thaiGroup = (n: number, follows: boolean): string => {
  const d = String(n).padStart(6, '0').split('').map(Number); let out = '';
  for (let i = 0; i < 6; i++) {
    const v = d[i], p = 5 - i;
    if (!v) continue;
    if (p === 1) out += v === 1 ? 'สิบ' : v === 2 ? 'ยี่สิบ' : TH[v] + 'สิบ';
    else if (p === 0) out += v === 1 && (follows || n > 1) ? 'เอ็ด' : TH[v];
    else out += TH[v] + POS[p];
  }
  return out;
};
export const thaiNumber = (n: number): string => {
  if (n === 0) return TH[0];
  const parts: number[] = []; let x = n;
  while (x > 0) { parts.unshift(x % 1_000_000); x = Math.floor(x / 1_000_000); }
  let out = '';
  parts.forEach((g, i) => {
    if (g > 0) out += thaiGroup(g, out !== '');
    if (i < parts.length - 1 && (g > 0 || out !== '')) out += 'ล้าน';
  });
  return out;
};
export const bahtText = (v: number): string => {
  const neg = v < 0; const t = Math.round(Math.abs(v) * 100);
  const baht = Math.floor(t / 100), sat = t % 100;
  return (neg ? 'ลบ' : '') + thaiNumber(baht) + 'บาท' + (sat ? thaiNumber(sat) + 'สตางค์' : 'ถ้วน');
};

/** Script-based language guess (offline). Returns an ISO 639-1 code. */
export function detectLanguage(s: string): string {
  const cnt = (re: RegExp) => (s.match(re) ?? []).length;
  if (cnt(/[぀-ヿ]/g)) return 'ja';
  if (cnt(/[가-힯]/g)) return 'ko';
  if (cnt(/[一-鿿]/g)) return 'zh';
  if (cnt(/[֐-׿]/g)) return 'he';
  if (cnt(/[฀-๿]/g)) return 'th';
  if (cnt(/[ऀ-ॿ]/g)) return 'hi';
  if (cnt(/[Ͱ-Ͽ]/g)) return 'el';
  if (cnt(/[Ѐ-ӿ]/g)) return 'ru';
  if (cnt(/[؀-ۿ]/g)) return cnt(/[پچژگکی]/g) ? 'fa' : 'ar';
  const w = s.toLowerCase().match(/[a-zà-ÿğışöüç]+/g) ?? [];
  const stop: Record<string, string[]> = {
    en: ['the', 'and', 'is', 'of', 'to', 'in', 'that', 'it', 'for', 'with'], fr: ['le', 'la', 'les', 'et', 'est', 'des', 'une', 'que', 'pour', 'dans'],
    de: ['der', 'die', 'das', 'und', 'ist', 'nicht', 'ein', 'mit', 'für', 'ich'], es: ['el', 'los', 'las', 'y', 'es', 'que', 'una', 'por', 'con', 'para'],
    it: ['il', 'di', 'che', 'è', 'per', 'una', 'con', 'non', 'sono', 'della'], pt: ['o', 'os', 'e', 'que', 'não', 'uma', 'para', 'com', 'são', 'em'],
    tr: ['ve', 'bir', 'bu', 'için', 'ile', 'da', 'de', 'ne', 'çok', 'ben'],
  };
  let best = 'en', bn = 0;
  for (const [l, ws] of Object.entries(stop)) { const c = w.filter((x) => ws.includes(x)).length; if (c > bn) { bn = c; best = l; } }
  return best;
}

export function installExtra5(F: Reg, h: H): void {
  const { E, toNum, toStr, scalar } = h;
  const def = (name: string, min: number, max: number, fn: (a: Res[]) => Res) => { F[name] = [min, max, fn as never]; };
  const opt = (a: Res[], i: number, d: number) => (a.length > i && scalar(a[i]) !== null ? toNum(scalar(a[i])) : d);

  def('WEBSERVICE', 1, 1, (a) => { const t = onlineText(toStr(scalar(a[0])).trim()); if (t.length > 32767) throw E.value(); return t; });
  // IMAGE(url, [alt]): a picture in the cell. The value is the address (the grid draws the picture); with Internet functions off, a web
  // address shows the alt text (or #OFFLINE!), so nothing is ever fetched without the user's say-so. Embedded pictures (data:image/...) need no network.
  def('IMAGE', 1, 2, (a) => {
    const u = toStr(scalar(a[0])).trim();
    if (/^data:image\/(png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=]+$/i.test(u)) return u;
    if (!/^https?:\/\//i.test(u)) throw E.value();
    if (!onlineOn()) { if (a.length > 1 && scalar(a[1]) !== null) return toStr(scalar(a[1])); throw new XlError('#OFFLINE!'); }
    return u;
  });
  // IRNATIONALID(code): TRUE when the text is a valid Iranian national ID (10 digits, check digit correct). Persian digits are accepted.
  // A number loses leading zeros, so for IDs that start with 0 keep the column as text (or use the zero-padded text).
  def('IRNATIONALID', 1, 1, (a) => {
    const v = scalar(a[0]);
    if (v === null || v === '') return false;
    if (typeof v === 'number') return isIranNationalId(String(Math.trunc(v)).padStart(10, '0'));
    return isIranNationalId(toStr(v));
  });
  // TRKIMLIK(code) / USSSN(code): the same kind of check for the Turkish ID number and the US Social Security number.
  for (const [name, code] of [['TRKIMLIK', 'tr-kimlik'], ['USSSN', 'us-ssn'], ['INAADHAAR', 'in-aadhaar'], ['BRCPF', 'br-cpf']] as const) {
    def(name, 1, 1, (a) => {
      const v = scalar(a[0]);
      return v === null || v === '' ? false : checkId(code, typeof v === 'number' ? v : toStr(v));
    });
  }
  def('FILTERXML', 2, 2, (a) => {
    const xml = toStr(scalar(a[0])), xp = toStr(scalar(a[1]));
    if (typeof DOMParser === 'undefined') throw E.value();
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw E.value();
    let snap: XPathResult;
    try { snap = doc.evaluate(xp, doc, null, 7 /* ORDERED_NODE_SNAPSHOT_TYPE */, null); } catch { throw E.value(); }
    if (!snap.snapshotLength) throw E.na();
    const out: Val[] = [];
    for (let i = 0; i < snap.snapshotLength; i++) { const t = (snap.snapshotItem(i)?.textContent ?? '').trim(); out.push(t !== '' && isFinite(+t) ? +t : t); }
    return out.length === 1 ? out[0] : out.map((v) => [v]);
  });
  def('TRANSLATE', 1, 3, (a) => {
    const text = toStr(scalar(a[0]));
    if (!text) return '';
    if (text.length > 500) throw E.value();
    const dl = typeof document !== 'undefined' ? document.documentElement.lang : '';
    const src = a.length > 1 && scalar(a[1]) !== null ? toStr(scalar(a[1])).trim() : detectLanguage(text);
    const dst = a.length > 2 && scalar(a[2]) !== null ? toStr(scalar(a[2])).trim() : (dl || 'en').slice(0, 2);
    if (!/^[A-Za-z-]{2,8}$/.test(src) || !/^[A-Za-z-]{2,8}$/.test(dst)) throw E.value();
    if (src.toLowerCase() === dst.toLowerCase()) return text;
    const j = onlineText(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${encodeURIComponent(src + '|' + dst)}`);
    try { const r = JSON.parse(j) as { responseStatus?: number | string; responseData?: { translatedText?: string } }; if (Number(r.responseStatus) !== 200 || !r.responseData?.translatedText) throw 0; return r.responseData.translatedText; } catch { throw E.value(); }
  });
  def('DETECTLANGUAGE', 1, 1, (a) => detectLanguage(toStr(scalar(a[0]))));

  def('STOCKHISTORY', 2, 11, (a) => {
    const sym = toStr(scalar(a[0])).trim().toLowerCase();
    if (!/^[a-z0-9.^_-]{1,20}$/.test(sym)) throw E.value();
    const s = Math.floor(h.dateArg(scalar(a[1]))), e = a.length > 2 && scalar(a[2]) !== null ? Math.floor(h.dateArg(scalar(a[2]))) : s;
    if (e < s) throw E.value();
    const interval = Math.trunc(opt(a, 3, 0)), headers = Math.trunc(opt(a, 4, 1));
    if (interval < 0 || interval > 2 || headers < 0 || headers > 2) throw E.value();
    const props = a.length > 5 ? a.slice(5).map((x) => Math.trunc(toNum(scalar(x)))) : [0, 1];
    if (props.some((p) => p < 0 || p > 5)) throw E.value();
    const ymd = (ser: number) => { const p = h.serialToParts(ser); return `${p.y}${String(p.m).padStart(2, '0')}${String(p.d).padStart(2, '0')}`; };
    const code = sym.includes('.') || sym.startsWith('^') ? sym : sym + '.us';
    const csv = onlineText(`https://stooq.com/q/d/l/?s=${encodeURIComponent(code)}&d1=${ymd(s)}&d2=${ymd(e)}&i=${'dwm'[interval]}`);
    const lines = csv.trim().split(/\r?\n/);
    if (lines.length < 2 || !/^date,/i.test(lines[0])) throw E.na();
    const names = ['Date', 'Close', 'Open', 'High', 'Low', 'Volume'];
    const col = [0, 4, 1, 2, 3, 5];
    const rows: Val[][] = lines.slice(1).map((l) => l.split(',')).filter((c) => c.length >= 6).map((c) => {
      const [y, m, d] = c[0].split('-').map(Number);
      return props.map((p) => (p === 0 ? h.serialFromUtc(y, m, d) : +c[col[p]]));
    });
    if (!rows.length) throw E.na();
    const out: Val[][] = [];
    if (headers === 2) out.push([sym.toUpperCase(), ...new Array<Val>(props.length - 1).fill('')].slice(0, props.length));
    if (headers >= 1) out.push(props.map((p) => names[p]));
    return [...out, ...rows];
  });

  def('EUROCONVERT', 3, 5, (a) => {
    const v = toNum(scalar(a[0])); const src = toStr(scalar(a[1])).trim().toUpperCase(), dst = toStr(scalar(a[2])).trim().toUpperCase();
    const full = a.length > 3 && scalar(a[3]) !== null ? h.toBool(scalar(a[3])) : false;
    const tri = a.length > 4 && scalar(a[4]) !== null ? Math.trunc(toNum(scalar(a[4]))) : 0;
    if (!EURO[src] || !EURO[dst]) throw E.value();
    if (tri && tri < 3) throw E.num();
    if (src === dst) return v;
    let eur = v / EURO[src][0];
    if (src !== 'EUR' && dst !== 'EUR' && tri) { const f = 10 ** (tri - 1 - Math.floor(Math.log10(Math.abs(eur) || 1))); eur = Math.round(eur * f) / f; }
    const r = eur * EURO[dst][0];
    if (full) return r;
    const f = 10 ** EURO[dst][1];
    return Math.round(r * f) / f;
  });
  def('INFO', 1, 1, (a) => {
    const t = toStr(scalar(a[0])).trim().toLowerCase();
    const nav = typeof navigator !== 'undefined' ? navigator.platform || '' : '';
    switch (t) {
      case 'directory': return '';
      case 'origin': return '$A:$A1';
      case 'osversion': return nav || 'unknown';
      case 'recalc': return 'Automatic';
      case 'release': return '16.0';
      case 'system': return /mac|iphone|ipad/i.test(nav) ? 'mac' : 'pcdos';
      default: throw E.na();
    }
  });
  def('BAHTTEXT', 1, 1, (a) => bahtText(toNum(scalar(a[0]))));
}
