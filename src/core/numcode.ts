// Excel-style custom number format codes: "#,##0.00;[Red]-#,##0", "0.0%", "000-0000", "yyyy/mm/dd", "jyyyy/jmm/jdd", …
import { fixedNumber, serialToJalali, serialToParts } from './numfmt';

type Tok = { k: 'lit'; v: string } | { k: 'num'; v: string } | { k: 'date'; v: string } | { k: 'at' };

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const JMONTHS = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];

/** Splits a code at ';' outside quotes. */
export function splitSections(code: string): string[] {
  const out: string[] = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < code.length; i++) {
    const ch = code[i];
    if (ch === '\\') { cur += ch + (code[++i] ?? ''); continue; }
    if (ch === '"') q = !q;
    if (ch === ';' && !q) { out.push(cur); cur = ''; continue; }
    cur += ch;
  }
  out.push(cur);
  return out;
}

interface Section { body: string; cond?: (x: number) => boolean }

function parseSection(raw: string): Section {
  let body = raw;
  let cond: ((x: number) => boolean) | undefined;
  body = body.replace(/\[([^\]]*)\]/g, (_m, g: string) => {
    const m = /^(<=|>=|<>|<|>|=)\s*(-?[\d.]+)$/.exec(g.trim());
    if (m) {
      const n = parseFloat(m[2]);
      cond = { '<': (x: number) => x < n, '>': (x: number) => x > n, '<=': (x: number) => x <= n, '>=': (x: number) => x >= n, '=': (x: number) => x === n, '<>': (x: number) => x !== n }[m[1]]!;
    }
    return ''; // colors, locale tags and conditions are consumed
  });
  return { body, cond };
}

const DATE_RE = /^(?:\\.|"[^"]*"|[^"\\])*$/;
const isDateBody = (b: string) => {
  const plain = b.replace(/"[^"]*"/g, '').replace(/\\./g, '').replace(/E[+-]0+/gi, '');
  return DATE_RE.test(b) && /(?:^|[^a-z])(?:j?y{1,4}|j?d{1,4}|h{1,2}|s{1,2}|j?m{1,5}|am\/pm|a\/p)/i.test(plain) && !/[0#?]/.test(plain.replace(/[hms]\s*[0#?]/gi, ''));
};

function formatDateCode(x: number, body: string): string {
  const p = serialToParts(x);
  const j = /j[ymd]/i.test(body) ? serialToJalali(x) : null;
  const pad = (n: number, w = 2) => String(n).padStart(w, '0');
  const ampm = /am\/pm|a\/p/i.test(body);
  const dow = (((Math.floor(x) + 6) % 7) + 7) % 7; // serial 1 = Sunday 1900-01-01
  const toks: { t: string; lit: boolean }[] = [];
  for (let i = 0; i < body.length; ) {
    const ch = body[i];
    if (ch === '"') { const e = body.indexOf('"', i + 1); const end = e < 0 ? body.length : e; toks.push({ t: body.slice(i + 1, end), lit: true }); i = end + 1; continue; }
    if (ch === '\\') { toks.push({ t: body[i + 1] ?? '', lit: true }); i += 2; continue; }
    if (ch === '_' || ch === '*') { toks.push({ t: ch === '_' ? ' ' : '', lit: true }); i += 2; continue; }
    const m = /^(am\/pm|a\/p|j?y{1,4}|j?m{1,5}|j?d{1,4}|h{1,2}|s{1,2})/i.exec(body.slice(i));
    if (m) { toks.push({ t: m[1], lit: false }); i += m[1].length; } else { toks.push({ t: ch, lit: true }); i++; }
  }
  return toks
    .map((tk, idx) => {
      if (tk.lit) return tk.t;
      const t = tk.t.toLowerCase();
      const jal = t[0] === 'j';
      const u = jal ? t.slice(1) : t;
      const Y = jal ? j!.y : p.y;
      const M = jal ? j!.m : p.m;
      const D = jal ? j!.d : p.d;
      if (u[0] === 'y') return u.length <= 2 ? pad(Y % 100) : String(Y);
      if (u[0] === 'd') return u.length === 1 ? String(D) : u.length === 2 ? pad(D) : jal ? ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'][(dow + 1) % 7] : u.length === 3 ? DAYS[dow].slice(0, 3) : DAYS[dow];
      if (u[0] === 'h') { const h = ampm ? p.hh % 12 || 12 : p.hh; return u.length === 1 ? String(h) : pad(h); }
      if (u[0] === 's') return u.length === 1 ? String(p.ss) : pad(p.ss);
      if (u[0] === 'm') {
        // minutes when next to hours/seconds
        const near = (dir: number) => { for (let k = idx + dir; k >= 0 && k < toks.length; k += dir) { if (!toks[k].lit) return /^[hs]/i.test(toks[k].t); } return false; };
        if (!jal && (near(-1) || near(1))) return u.length === 1 ? String(p.mm) : pad(p.mm);
        if (u.length === 1) return String(M);
        if (u.length === 2) return pad(M);
        const name = jal ? JMONTHS[M - 1] : MONTHS[M - 1];
        return u.length === 3 && !jal ? name.slice(0, 3) : u.length === 5 ? name[0] : name;
      }
      return t === 'a/p' ? (p.hh < 12 ? 'a' : 'p') : p.hh < 12 ? 'AM' : 'PM';
    })
    .join('');
}

function formatNumberCode(x: number, body: string, neg: boolean, sign: boolean): string {
  const toks: Tok[] = [];
  for (let i = 0; i < body.length; ) {
    const ch = body[i];
    if (ch === '"') { const e = body.indexOf('"', i + 1); const end = e < 0 ? body.length : e; toks.push({ k: 'lit', v: body.slice(i + 1, end) }); i = end + 1; continue; }
    if (ch === '\\') { toks.push({ k: 'lit', v: body[i + 1] ?? '' }); i += 2; continue; }
    if (ch === '_') { toks.push({ k: 'lit', v: ' ' }); i += 2; continue; }
    if (ch === '*') { i += 2; continue; }
    if (ch === '@') { toks.push({ k: 'at' }); i++; continue; }
    const e = /^E[+-]0+/i.exec(body.slice(i));
    if (e) { toks.push({ k: 'num', v: e[0] }); i += e[0].length; continue; }
    if ('0#?.,%'.includes(ch)) { toks.push({ k: 'num', v: ch }); i++; continue; }
    toks.push({ k: 'lit', v: ch });
    i++;
  }
  // value scaling
  let v = Math.abs(x);
  const percents = toks.filter((t) => t.k === 'num' && t.v === '%').length;
  v *= 100 ** percents;
  // trailing commas (after the last digit placeholder) scale by 1000
  const lastDigit = (() => { for (let i = toks.length - 1; i >= 0; i--) if (toks[i].k === 'num' && /[0#?]/.test((toks[i] as { v: string }).v)) return i; return -1; })();
  let scale = 0;
  for (let i = lastDigit + 1; i < toks.length && lastDigit >= 0; i++) {
    const t = toks[i];
    if (t.k === 'num' && t.v === ',') scale++;
    else if (!(t.k === 'num' && t.v === '%') && !(t.k === 'lit')) break;
    else if (t.k === 'lit') continue;
  }
  v /= 1000 ** scale;
  const sci = toks.find((t) => t.k === 'num' && /^E/i.test(t.v)) as { v: string } | undefined;
  const dotIdx = toks.findIndex((t) => t.k === 'num' && t.v === '.');
  const slot = (t: Tok) => t.k === 'num' && /^[0#?]$/.test(t.v);
  const fracSlots = dotIdx < 0 ? [] : toks.slice(dotIdx + 1).filter(slot) as { v: string }[];
  const intSlots = (dotIdx < 0 ? toks : toks.slice(0, dotIdx)).filter(slot) as { v: string }[];
  const thousands = toks.some((t, i) => t.k === 'num' && t.v === ',' && i < lastDigit && toks.slice(0, i).some(slot));
  let expText = '';
  if (sci) {
    const ex = v === 0 ? 0 : Math.floor(Math.log10(v));
    v = v / 10 ** ex;
    const ed = sci.v.replace(/[^0]/g, '').length;
    expText = 'E' + (ex < 0 ? '-' : sci.v[1] === '+' ? '+' : ex < 0 ? '-' : '') + String(Math.abs(ex)).padStart(ed, '0');
  }
  const fixed = fixedNumber(v, fracSlots.length, false).replace(/,/g, '');
  let [ip, fp = ''] = fixed.split('.');
  // trailing '#' in the fraction drop zeros; '?' pads with space
  const fchars = fp.split('');
  for (let i = fchars.length - 1; i >= 0; i--) {
    if (fracSlots[i].v === '0') break;
    if (fchars[i] === '0') fchars[i] = fracSlots[i].v === '?' ? ' ' : '';
    else break;
  }
  fp = fchars.join('');
  const minInt = intSlots.filter((s) => s.v === '0').length;
  if (ip === '0' && minInt === 0 && (intSlots.length > 0 || fracSlots.length > 0)) ip = '';
  ip = ip.padStart(minInt, '0');
  // place integer digits into slots from the right
  const slotsOut: string[] = [];
  const digits = ip.split('');
  let di = digits.length - 1;
  for (let i = intSlots.length - 1; i >= 0; i--) {
    if (di >= 0) slotsOut[i] = digits[di--];
    else slotsOut[i] = intSlots[i].v === '0' ? '0' : intSlots[i].v === '?' ? ' ' : '';
  }
  const extra = di >= 0 ? digits.slice(0, di + 1).join('') : '';
  const withSep = (s: string, firstSlotDigits: boolean) => (thousands && firstSlotDigits ? s.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : s);
  let intOut: string[] = slotsOut;
  if (thousands) {
    const all = (extra + slotsOut.join('')).replace(/[ ]/g, '');
    const grouped = withSep(all, /^\d+$/.test(all));
    // rebuild: put grouped string into first slot position, blank others (separators fall between digits)
    intOut = slotsOut.map(() => '');
    intOut[0] = grouped;
    if (!intSlots.length) intOut = [];
  } else if (extra) intOut[0] = extra + (intOut[0] ?? '');
  let ii = 0;
  let fi = 0;
  let afterDot = false;
  let res = '';
  for (const t of toks) {
    if (t.k === 'lit') res += t.v;
    else if (t.k === 'at') res += fixed;
    else if (t.v === '.') { afterDot = true; if (fracSlots.length) res += '.'; }
    else if (t.v === '%') res += '%';
    else if (t.v === ',') continue;
    else if (/^E/i.test(t.v)) res += expText;
    else if (afterDot) res += fp[fi++] ?? '';
    else res += intOut[ii++] ?? '';
  }
  if (!intSlots.length && !fracSlots.length && !sci && !toks.some((t) => t.k === 'at')) return (neg && sign ? '-' : '') + res;
  return (neg && sign ? '-' : '') + res;
}

/** Formats a number under an Excel-style code. Returns null when the code is unusable. */
export function formatCustom(x: number, code: string): string | null {
  const c = code.trim();
  if (c === '' || c.toLowerCase() === 'general') return null;
  const secs = splitSections(c).map(parseSection);
  let pick = secs[0];
  let sign = true;
  const neg = x < 0;
  if (secs.some((s) => s.cond)) {
    const hit = secs.slice(0, 2).findIndex((s) => s.cond?.(x));
    if (hit >= 0) pick = secs[hit];
    else if (secs.length > 1 && secs[0].cond) pick = secs[1].cond ? secs[Math.min(2, secs.length - 1)] : secs[1];
    if (neg && pick !== secs[0] && pick !== secs[2]) sign = false;
    if (neg && pick === secs[1]) sign = false;
  } else if (secs.length >= 2) {
    if (neg) { pick = secs[1]; sign = false; }
    else if (x === 0 && secs.length >= 3) pick = secs[2];
  }
  if (isDateBody(pick.body)) return formatDateCode(x, pick.body);
  return formatNumberCode(x, pick.body, neg, sign);
}

/** Text section ("@" template) of a code, if there is one. */
export function formatTextCode(s: string, code: string): string {
  const secs = splitSections(code);
  const t = secs.length >= 4 ? secs[3] : secs.length === 1 && secs[0].includes('@') ? secs[0] : '';
  if (!t) return s;
  return parseSection(t).body.replace(/"([^"]*)"|\\(.)|@/g, (m, a: string | undefined, b: string | undefined) => (m === '@' ? s : a ?? b ?? ''));
}
