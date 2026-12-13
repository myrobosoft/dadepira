// Extra SQL functions SQLite does not have: statistics (MEDIAN, STDDEV…, PERCENTILE) and Jalali dates.
// Statistics are rewritten to DD_STAT(kind, GROUP_CONCAT(values), p), so they work with GROUP BY like any aggregate
// (not with OVER (…)). Jalali functions are plain scalar functions registered on the engine.
import { jalaliToSerial, serialFromUtc, serialToJalali, serialToParts } from './numfmt';
import { looseNumber, normalizeJdate } from './typeDetect';

const STATS: Record<string, string> = { MEDIAN: 'median', STDDEV: 'sd', STDEV: 'sd', STDDEV_SAMP: 'sd', STDDEV_POP: 'sdp', VARIANCE: 'var', VAR_SAMP: 'var', VAR_POP: 'varp' };
export const SQL_STAT_NAMES = [...Object.keys(STATS), 'PERCENTILE'];
export const SQL_JALALI_FUNCS = ['JALALI', 'GREGORIAN', 'JYEAR', 'JMONTH', 'JDAY'] as const;

export const needsStat = (sql: string): boolean => /\bDD_STAT\s*\(/.test(sql);
export const needsJalali = (sql: string): boolean => /\b(JALALI|GREGORIAN|JYEAR|JMONTH|JDAY)\s*\(/i.test(sql);

/** list "1;2;3" → statistic. Text that is not a number is skipped; too few values give NULL. */
export function ddStat(kind: unknown, list: unknown, p?: unknown): number | null {
  const xs = String(list ?? '').split(';').map((s) => (s.trim() === '' ? NaN : looseNumber(s.trim()) ?? NaN)).filter((x) => Number.isFinite(x));
  const n = xs.length;
  if (!n) return null;
  const k = String(kind);
  if (k === 'median' || k === 'pct') {
    const q = k === 'median' ? 0.5 : Number(p);
    if (!(q >= 0 && q <= 1)) return null;
    xs.sort((a, b) => a - b);
    const pos = (n - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
    return xs[lo] + (xs[hi] - xs[lo]) * (pos - lo);
  }
  const mean = xs.reduce((a, b) => a + b, 0) / n;
  const ss = xs.reduce((a, b) => a + (b - mean) ** 2, 0);
  if (k === 'varp') return ss / n;
  if (k === 'sdp') return Math.sqrt(ss / n);
  if (n < 2) return null;
  return k === 'var' ? ss / (n - 1) : k === 'sd' ? Math.sqrt(ss / (n - 1)) : null;
}

/** Rewrites MEDIAN(x), STDDEV(x), VARIANCE(x), PERCENTILE(x, p) (p between 0 and 1) outside strings and comments. */
export function expandSqlStats(sql: string): string {
  if (!new RegExp(`\\b(${SQL_STAT_NAMES.join('|')})\\s*\\(`, 'i').test(sql)) return sql;
  let out = '';
  const n = sql.length;
  for (let i = 0; i < n; ) {
    const c = sql[i];
    if (c === "'" || c === '"' || c === '`') {
      let j = i + 1;
      while (j < n && (sql[j] !== c || sql[j + 1] === c)) j += sql[j] === c ? 2 : 1;
      out += sql.slice(i, j + 1); i = j + 1;
    } else if (c === '-' && sql[i + 1] === '-') {
      let j = sql.indexOf('\n', i); if (j < 0) j = n;
      out += sql.slice(i, j); i = j;
    } else if (c === '/' && sql[i + 1] === '*') {
      let j = sql.indexOf('*/', i + 2); j = j < 0 ? n : j + 2;
      out += sql.slice(i, j); i = j;
    } else if (/[A-Za-z_]/.test(c)) {
      let j = i + 1;
      while (j < n && /[A-Za-z0-9_]/.test(sql[j])) j++;
      const word = sql.slice(i, j), up = word.toUpperCase();
      let k = j; while (k < n && /\s/.test(sql[k])) k++;
      const stat = up === 'PERCENTILE' ? 'pct' : STATS[up];
      if (stat && sql[k] === '(' && !out.trimEnd().endsWith('.')) {
        let depth = 0, close = -1;
        for (let q = k; q < n && close < 0; q++) {
          const ch = sql[q];
          if (ch === "'" || ch === '"' || ch === '`') { q++; while (q < n && (sql[q] !== ch || sql[q + 1] === ch)) q += sql[q] === ch ? 2 : 1; }
          else if (ch === '(') depth++;
          else if (ch === ')' && --depth === 0) close = q;
        }
        if (close > 0) {
          const args = splitTop(sql.slice(k + 1, close)).map(expandSqlStats);
          const want = stat === 'pct' ? 2 : 1;
          const tail = sql.slice(close + 1).trimStart();
          if (args.length === want && !/^OVER\b/i.test(tail)) {
            out += `DD_STAT('${stat}', GROUP_CONCAT(${args[0]}, ';')${stat === 'pct' ? `, ${args[1]}` : ''})`;
            i = close + 1; continue;
          }
        }
      }
      out += word; i = j;
    } else { out += c; i++; }
  }
  return out;
}

function splitTop(body: string): string[] {
  const out: string[] = []; let depth = 0, cur = '';
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c === "'" || c === '"' || c === '`') { let j = i + 1; while (j < body.length && (body[j] !== c || body[j + 1] === c)) j += body[j] === c ? 2 : 1; cur += body.slice(i, j + 1); i = j; continue; }
    if (c === '(') depth++; else if (c === ')') depth--;
    if (c === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += c;
  }
  if (cur.trim() !== '' || out.length) out.push(cur.trim());
  return out;
}

/** Gregorian "2026-03-12" (time part ignored) or Jalali "1405/01/15" (any digits / separators) → Excel serial; else null. */
export function dateToSerial(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  const s = String(v).trim().replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  const m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T].*)?$/.exec(s);
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  if (y < 1700) { const j = normalizeJdate(`${y}/${mo}/${d}`); if (!j) return null; const [jy, jm, jd] = j.split('/').map(Number); return jalaliToSerial(jy, jm, jd); }
  const t = new Date(Date.UTC(y, mo - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return null;
  return serialFromUtc(y, mo, d);
}

const p2 = (n: number) => String(n).padStart(2, '0');
export const sqlJalaliFunctions: Record<string, (v: unknown) => string | number | null> = {
  JALALI: (v) => { const s = dateToSerial(v); if (s === null) return null; const j = serialToJalali(s); return `${j.y}/${p2(j.m)}/${p2(j.d)}`; },
  GREGORIAN: (v) => { const s = dateToSerial(v); if (s === null) return null; const g = serialToParts(s); return `${g.y}-${p2(g.m)}-${p2(g.d)}`; },
  JYEAR: (v) => { const s = dateToSerial(v); return s === null ? null : serialToJalali(s).y; },
  JMONTH: (v) => { const s = dateToSerial(v); return s === null ? null : serialToJalali(s).m; },
  JDAY: (v) => { const s = dateToSerial(v); return s === null ? null : serialToJalali(s).d; },
};
