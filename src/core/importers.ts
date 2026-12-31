import { coerce, detectType, looseNumber } from './typeDetect';
import type { Cell, ColType, Table } from './types';

export type ImportErrorCode = 'empty' | 'json_invalid' | 'json_no_records' | 'unsupported' | 'binary' | 'bad_excel' | 'bad_sqlite';

export class ImportError extends Error {
  code: ImportErrorCode;
  constructor(code: ImportErrorCode) {
    super(code);
    this.code = code;
  }
}

export interface CsvOptions {
  /** A single character, or 'auto'. */
  delimiter: string;
  hasHeader: boolean;
  /** Lines before the table (instrument metadata). 'auto' (default) looks for where the numbers start. */
  skipLines?: number | 'auto';
  /** Header rows: names, units… 'auto' (default) counts the text rows right above the numbers. */
  headerRows?: number | 'auto';
}

export interface Layout { skip: number; headerRows: number }

/** A parsed-but-not-yet-committed file. Raw values stay as strings so the user can still change types. */
export interface ImportDraft {
  fileName: string;
  name: string;
  kind: 'csv' | 'json';
  headers: string[];
  raw: (string | null)[][];
  types: ColType[];
  csv?: { text: string; options: CsvOptions; detectedDelimiter: string; layout?: Layout; /** the file as read, so another encoding can be tried */ bytes?: ArrayBuffer; encoding?: string };
  /** Header names before the user renamed them (used by import templates). */
  orig?: string[];
  /** Columns the user does not want to import. */
  skip?: boolean[];
  /** Lines found before the table (instrument metadata), kept so they are not lost. */
  meta?: string[][];
  /** Things the import noticed or changed on its own, shown to the user in plain words. */
  notes?: { en: string; fa: string }[];
  /** Add the rows to this existing table instead of creating a new one. */
  appendTo?: string;
}

// ---------------------------------------------------------------- decoding

/** Decodes file bytes: UTF-8 (with/without BOM), UTF-16 BOMs, then Windows-1256 (common for Persian CSV from Excel). */
/** A file with NUL bytes or many control characters is not text (an image, a zip, an old .xls…). */
export function looksBinary(buf: ArrayBuffer): boolean {
  const b = new Uint8Array(buf, 0, Math.min(buf.byteLength, 4096));
  if (b.length >= 2 && ((b[0] === 0xff && b[1] === 0xfe) || (b[0] === 0xfe && b[1] === 0xff))) return false; // UTF-16 text has NULs
  if (bomlessUtf16(b)) return false;
  let ctrl = 0;
  for (const x of b) { if (x === 0) return true; if (x < 9 || (x > 13 && x < 32)) ctrl++; }
  return b.length > 0 && ctrl / b.length > 0.02;
}

/** UTF-16 without a BOM: the NUL bytes of commas, digits and line ends all fall on the same side of each pair. */
function bomlessUtf16(b: Uint8Array): 'utf-16le' | 'utf-16be' | null {
  const nul = [0, 0];
  const len = Math.min(b.length, 4096) & ~1;
  for (let i = 0; i < len; i++) if (b[i] === 0) nul[i & 1]++;
  const enough = Math.max(2, len / 2 * 0.05);
  const enc = nul[0] === 0 && nul[1] >= enough ? 'utf-16le' : nul[1] === 0 && nul[0] >= enough ? 'utf-16be' : null;
  if (!enc) return null;
  const text = new TextDecoder(enc).decode(b.subarray(0, len));
  // binary data decodes to control characters or broken surrogates; a table does not
  return /[\x00-\x08\x0E-\x1F\uFFFD]/.test(text) || !/[\r\n\t,;]/.test(text) ? null : enc;
}

/** Encodings the import window offers when the automatic choice shows strange characters. */
export const ENCODINGS: { value: string; en: string; fa: string }[] = [
  { value: 'auto', en: 'Automatic', fa: 'خودکار' },
  { value: 'utf-8', en: 'UTF-8', fa: 'UTF-8' },
  { value: 'windows-1256', en: 'Persian / Arabic (Windows-1256)', fa: 'فارسی / عربی (Windows-1256)' },
  { value: 'iso-8859-6', en: 'Arabic (ISO-8859-6)', fa: 'عربی (ISO-8859-6)' },
  { value: 'utf-16le', en: 'UTF-16 (LE)', fa: 'UTF-16 (LE)' },
  { value: 'utf-16be', en: 'UTF-16 (BE)', fa: 'UTF-16 (BE)' },
  { value: 'windows-1252', en: 'Western European (Windows-1252)', fa: 'اروپای غربی (Windows-1252)' },
  { value: 'windows-1254', en: 'Turkish (Windows-1254)', fa: 'ترکی (Windows-1254)' },
  { value: 'windows-1251', en: 'Cyrillic (Windows-1251)', fa: 'سیریلیک (Windows-1251)' },
  { value: 'gb18030', en: 'Chinese (GB18030)', fa: 'چینی (GB18030)' },
];

/** Decodes with the encoding the user picked ('auto' = work it out). */
export function decodeWith(buf: ArrayBuffer, encoding: string): string {
  if (encoding === 'auto') return decodeBytes(buf);
  return new TextDecoder(encoding).decode(buf).replace(/^\uFEFF/, '');
}

export function decodeBytes(buf: ArrayBuffer): string {
  const b = new Uint8Array(buf);
  if (b.length >= 2 && b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf).replace(/^﻿/, '');
  if (b.length >= 2 && b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(buf).replace(/^﻿/, '');
  const wide = bomlessUtf16(b);
  if (wide) return new TextDecoder(wide).decode(buf);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf).replace(/^﻿/, '');
  } catch {
    try {
      return new TextDecoder('windows-1256').decode(buf);
    } catch {
      return new TextDecoder('utf-8').decode(buf);
    }
  }
}

// --------------------------------------------------------------------- CSV

const DELIMS = [',', ';', '\t', '|'];

/** Picks the delimiter that appears a consistent, non-zero number of times across the first lines. */
export function detectDelimiter(text: string): string {
  const lines: string[] = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < text.length && lines.length < 8; i++) {
    const ch = text[i];
    if (ch === '"') inQ = !inQ;
    if (!inQ && (ch === '\n' || ch === '\r')) {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      if (cur.trim() !== '') lines.push(cur);
      cur = '';
    } else cur += ch;
  }
  if (cur.trim() !== '' && lines.length < 8) lines.push(cur);
  if (lines.length === 0) return ',';

  let best = ',';
  let bestScore = -1;
  for (const d of DELIMS) {
    const counts = lines.map((l) => {
      let n = 0;
      let q = false;
      for (const ch of l) {
        if (ch === '"') q = !q;
        else if (!q && ch === d) n++;
      }
      return n;
    });
    const first = counts[0];
    if (first === 0) continue;
    const consistent = counts.filter((c) => c === first).length;
    const score = consistent * 1000 + first;
    if (score > bestScore) {
      bestScore = score;
      best = d;
    }
  }
  if (bestScore < 0 && (whitespaceTable(lines) || whitespaceBlock(text))) return ' ';
  return best;
}

/** Metadata lines first, then rows of numbers aligned with spaces (XRD .chi, .xy …): 6+ numeric lines with the same token count. */
function whitespaceBlock(text: string): boolean {
  const lines = text.split(/\r\n|\r|\n/, 80).map((l) => l.trim()).filter((l) => l !== '');
  const num = lines.map((l) => l.split(/\s+/)).filter((r) => r.length >= 2 && r.every(isNumCell));
  if (num.length < 6) return false;
  const w = num[num.length - 1].length;
  return num.slice(-6).every((r) => r.length === w);
}

/** Columns aligned with runs of spaces (many instruments): the same number (2+) of tokens on every line, mostly numbers. */
function whitespaceTable(lines: string[]): boolean {
  const rows = lines.map((l) => l.trim().split(/\s+/)).filter((r) => r.length > 0);
  if (rows.length < 3) return false;
  const body = rows.slice(1);
  const w = body[0].length;
  if (w < 2 || !body.every((r) => r.length === w)) return false;
  const toks = body.flat();
  return toks.filter(isNumCell).length >= toks.length * 0.6;
}

/** A space delimiter means "any run of whitespace": turn it into tabs so the normal parser can read it. */
function spaceToTabs(text: string): string {
  return text.split(/\r\n|\r|\n/).map((l) => l.trim().split(/\s+/).join('\t')).join('\n');
}

/** Decimal comma: a column whose cells look like 1,5 or 0,0123 (and not like 1,250 grouping) becomes 1.5 / 0.0123. */
export function fixDecimalComma(raw: (string | null)[][], w: number): number {
  let fixed = 0;
  for (let c = 0; c < w; c++) {
    let dec = 0, group = 0, other = 0, n = 0, bad = false;
    for (const r of raw) {
      const v = r[c];
      if (v === null || v === undefined) continue;
      const t = v.trim();
      if (t === '') continue;
      n++;
      if (/^[+-]?\d+,\d+([eE][+-]?\d+)?$/.test(t)) { if (/^[+-]?\d{1,3}(,\d{3})+$/.test(t)) group++; else dec++; }
      else if (/^[+-]?\d+([.]\d+)?([eE][+-]?\d+)?$/.test(t)) other++;
      else bad = true;
    }
    if (dec > 0 && !bad && n > 0 && dec + other + group === n && (group === 0 || dec >= group)) {
      for (const r of raw) { const v = r[c]; if (typeof v === 'string' && /^[+-]?\d+,\d+([eE][+-]?\d+)?$/.test(v.trim())) r[c] = v.trim().replace(',', '.'); }
      fixed++;
    }
  }
  return fixed;
}

/** RFC 4180-style parser: quoted fields, escaped quotes, embedded newlines, CRLF/LF/CR. */
/** Resumable CSV parser: yields the progress (0..1) every ~200k characters so callers can give the UI a breather. */
function* parseCsvGen(text: string, delimiter: string): Generator<number, string[][], void> {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let fieldStarted = false;
  const n = text.length;

  const endField = () => {
    row.push(field);
    field = '';
    fieldStarted = false;
  };
  const endRow = () => {
    endField();
    // Skip fully blank lines.
    if (!(row.length === 1 && row[0].trim() === '')) rows.push(row);
    row = [];
  };

  for (let i = 0; i < n; i++) {
    if ((i & 0x3ffff) === 0 && i > 0) yield i / n;
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += ch;
      continue;
    }
    if (ch === '"' && !fieldStarted) {
      inQuotes = true;
      fieldStarted = true;
    } else if (ch === delimiter) {
      endField();
    } else if (ch === '\n') {
      endRow();
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      endRow();
    } else {
      field += ch;
      fieldStarted = true;
    }
  }
  if (field !== '' || fieldStarted || row.length > 0) endRow();
  return rows;
}

export function parseCsv(text: string, delimiter = ','): string[][] {
  const g = parseCsvGen(text, delimiter);
  for (;;) {
    const r = g.next();
    if (r.done) return r.value;
  }
}

/** Lets the browser paint and handle input between slices of a long job. */
export const breathe = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

export type Progress = (fraction: number) => void;

export async function parseCsvAsync(text: string, delimiter = ',', onProgress?: Progress): Promise<string[][]> {
  const g = parseCsvGen(text, delimiter);
  for (;;) {
    const r = g.next();
    if (r.done) return r.value;
    onProgress?.(r.value);
    await breathe();
  }
}

// ------------------------------------------------------------------- shared

/** Trims, fills blanks (`column_3`) and de-duplicates (`name_2`) header names. */
export function cleanHeaders(headers: string[]): string[] {
  const seen = new Set<string>();
  return headers.map((h, i) => {
    let base = (h ?? '').replace(/^﻿/, '').replace(/[\u0000-\u001f]/g, ' ').trim();
    if (base === '') base = `column_${i + 1}`;
    let name = base;
    let k = 2;
    while (seen.has(name.toLowerCase())) name = `${base}_${k++}`;
    seen.add(name.toLowerCase());
    return name;
  });
}

/** Turns a file name into a table name. */
export function tableNameFromFile(fileName: string): string {
  const base = fileName.replace(/\.[^.]+$/, '').replace(/["\u0000-\u001f]/g, '').trim();
  return base || 'table';
}

function finishDraft(
  fileName: string,
  kind: 'csv' | 'json',
  headers: string[],
  raw: (string | null)[][],
): Omit<ImportDraft, 'csv'> {
  const types = headers.map((_, c) => detectType(raw.map((r) => r[c])));
  return { fileName, name: tableNameFromFile(fileName), kind, headers, raw, types };
}

// ---------------------------------------------------------------- layout

const NUM_RE = /^[+-]?(\d+([.,٫]\d*)?|[.,٫]\d+)([eE][+-]?\d+)?$/;
const isNumCell = (v: string | undefined) => v !== undefined && v.trim() !== '' && NUM_RE.test(v.trim().replace(/[٠-٩۰-۹]/g, (c) => String(c.charCodeAt(0) >= 0x6f0 ? c.charCodeAt(0) - 0x6f0 : c.charCodeAt(0) - 0x660)));

/**
 * Finds where the table starts in an instrument export: metadata lines first, then 0-3 header rows
 * (names, units, sample labels), then rows of numbers. Plain CSV files give { skip: 0, headerRows: 1 }.
 */
/** Title lines above a table (a report heading, a date): rows with far fewer filled cells than the table below them. */
function titleSkip(parsed: string[][], filled: (r: string[]) => number): number {
  const rows = parsed.slice(0, 40).map(filled);
  const counts = new Map<number, number>();
  for (const n of rows) if (n >= 2) counts.set(n, (counts.get(n) ?? 0) + 1);
  let W = 0, best = 0;
  for (const [n, k] of counts) if (k > best || (k === best && n > W)) { W = n; best = k; }
  if (W < 2 || best < 3) return 0;
  const need = Math.max(2, Math.ceil(W * 0.8));
  const i = rows.findIndex((n) => n >= need);
  return i > 0 && i < 6 && rows.slice(0, i).every((n) => n < need) ? i : 0;
}

export function analyzeLayout(parsed: string[][]): Layout {
  const def: Layout = { skip: 0, headerRows: 1 };
  const filled = (r: string[]) => r.filter((x) => x !== undefined && x.trim() !== '').length;
  const numeric = (r: string[]) => { const f = r.filter((x) => x !== undefined && x.trim() !== ''); return f.length >= 2 && f.filter(isNumCell).length >= Math.ceil(f.length * 0.8); };
  // a data row may have gaps (missing values): after the first numeric row, one number is enough
  const dataLike = (r: string[]) => { const f = r.filter((x) => x !== undefined && x.trim() !== ''); return f.length >= 1 && f.filter(isNumCell).length >= Math.ceil(f.length * 0.8); };
  const limit = Math.min(parsed.length - 2, 80);
  let d = -1;
  for (let i = 0; i < limit; i++) if (numeric(parsed[i]) && dataLike(parsed[i + 1]) && dataLike(parsed[i + 2])) { d = i; break; }
  if (d <= 1) { const t = titleSkip(parsed, filled); if (t > 0) return { skip: t, headerRows: 1 }; }
  if (d === 0 && parsed[0].some((x) => /[.eE]/.test(x ?? ''))) return { skip: 0, headerRows: 0 }; // instrument data without any header (.jas, .xy)
  if (d <= 1) return def;
  const width = filled(parsed[d]);
  // header rows: directly above the numbers, with about as many cells as the data has
  let h = 0;
  while (h < 3 && d - h - 1 >= 0 && filled(parsed[d - h - 1]) >= (width <= 2 ? 2 : Math.max(3, Math.ceil(width * 0.5))) && !numeric(parsed[d - h - 1])) h++;
  if (h === 0) return { skip: d, headerRows: 0 };
  // the same column name again and again (Temp, H2O, Temp, H2O…): several blocks side by side. Keep the header rows as
  // they are, so Analysis ▸ "Blocks side by side" can read the sample labels, names and units of every block.
  for (let k = 1; k <= h; k++) {
    const seen = new Map<string, number>();
    for (const x of parsed[d - k]) { const t = (x ?? '').trim().toLowerCase(); if (t) seen.set(t, (seen.get(t) ?? 0) + 1); }
    if ([...seen.values()].some((n) => n >= 2) && filled(parsed[d - k]) >= 4) return { skip: d - h, headerRows: 0 };
  }
  return { skip: d - h, headerRows: h };
}

/** XRD .chi files (Fit2D/pyFAI): line 1 title, line 2 x name, line 3 y name, line 4 the number of points. */
function chiNames(fileName: string, meta: string[][], headers: string[]): string[] {
  if (!/\.chi$/i.test(fileName) || meta.length < 3 || headers.length !== 2) return headers;
  const a = meta[1].join(' ').trim(), b = meta[2].join(' ').trim();
  return a && b ? cleanHeaders([a, b]) : headers;
}

// ---------------------------------------------------------------- tidying what people really have in their files

type Note = { en: string; fa: string };
const toLatinDigits = (v: string) => v.replace(/[٠-٩۰-۹]/g, (c) => String(c.charCodeAt(0) >= 0x6f0 ? c.charCodeAt(0) - 0x6f0 : c.charCodeAt(0) - 0x660)).replace(/[٬،]/g, ',').replace(/٫/g, '.').replace(/٪/g, '%');
const CUR = '(?:[$€£¥]|ریال|تومان|تومن|IRR|USD|EUR)';
const RE_PCT = /^[+-]?\d+(?:[.,]\d+)?\s*%$/;
const RE_CUR = new RegExp(`^(?:${CUR}\\s*[+-]?\\d[\\d,]*(?:\\.\\d+)?|[+-]?\\d[\\d,]*(?:\\.\\d+)?\\s*${CUR})$`, 'i');
const RE_ACC = /^\(\s*\d[\d,]*(?:\.\d+)?\s*\)$|^\d[\d,]*(?:\.\d+)?-$/;
const RE_EU = /^[+-]?\d{1,3}(?:\.\d{3})+(?:,\d+)?$|^[+-]?\d+,\d+$/;
const RE_PLAIN = /^[+-]?\d[\d,]*(?:\.\d+)?$/;

/**
 * Cleans a freshly read table the way a careful person would: Arabic ي/ك become Persian ی/ک (otherwise "كرج" and "کرج" are two
 * different cities), empty rows and nameless empty columns go, and numbers written with a % sign, a currency sign, brackets for
 * negatives (1,200) or the European 1.250,5 are turned into real numbers. Returns what it did so the user can be told.
 */
export function tidyTable(headers: string[], raw: (string | null)[][]): { headers: string[]; raw: (string | null)[][]; notes: Note[] } {
  const notes: Note[] = [];
  const w = headers.length;
  let letters = 0;
  const fixLetters = (v: string) => (/[يك]/.test(v) ? (letters++, v.replace(/ي/g, 'ی').replace(/ك/g, 'ک')) : v);
  headers = headers.map((h) => fixLetters(h));
  for (const r of raw) for (let c = 0; c < w; c++) { const v = r[c]; if (typeof v === 'string' && /[يك]/.test(v)) r[c] = fixLetters(v); }
  if (letters > 0) notes.push({ en: 'Arabic letters ي / ك were changed to the Persian ی / ک so the same word is not counted twice.', fa: 'حروف عربی «ي» و «ك» به «ی» و «ک» فارسی تبدیل شد تا یک کلمه دوبار شمرده نشود.' });

  // marks nobody sees (right-to-left marks, the typographic minus) and "no value" signs must not turn a number column into text
  for (let c = 0; c < w; c++) {
    const numbers: { r: (string | null)[]; t: string }[] = [];
    const blanks: (string | null)[][] = [];
    let other = false, changed = false;
    for (const r of raw) {
      const v = r[c];
      if (typeof v !== 'string' || v.trim() === '') continue;
      const t = v.replace(/[\u200e\u200f\u061c\u202a-\u202e\u2066-\u2069]/g, '').replace(/\u2212/g, '-').trim();
      if (/^(-|–|—|n\/a|na|#n\/a|null|ندارد|نامشخص)$/i.test(t)) blanks.push(r);
      else if (looseNumber(t) !== null) { numbers.push({ r, t }); if (t !== v.trim()) changed = true; }
      else { other = true; break; }
    }
    if (other || numbers.length < 2 || blanks.length >= numbers.length) continue;
    if (changed) for (const x of numbers) x.r[c] = x.t;
    if (blanks.length) {
      for (const r of blanks) r[c] = null;
      notes.push({ en: `Column “${headers[c]}”: ${blanks.length} cell(s) with “-”, N/A or similar were read as empty, so the column stays numeric.`, fa: `ستون «${headers[c]}»: ${blanks.length} خانه با «-»، N/A یا مانند آن خالی خوانده شد تا ستون عددی بماند.` });
    }
  }

  // numbers dressed up as text
  for (let c = 0; c < w; c++) {
    const cells: { r: (string | null)[]; t: string }[] = [];
    for (const r of raw) { const v = r[c]; if (typeof v === 'string' && v.trim() !== '') cells.push({ r, t: toLatinDigits(v.trim()) }); }
    if (cells.length < 2) continue;
    const kind = (t: string) => RE_PCT.test(t) ? 'pct' : RE_CUR.test(t) ? 'cur' : RE_ACC.test(t) ? 'acc' : RE_EU.test(t) && /\./.test(t) ? 'eu' : RE_PLAIN.test(t) || RE_EU.test(t) ? 'plain' : 'bad';
    const kinds = cells.map((x) => kind(x.t));
    if (kinds.includes('bad')) continue;
    const special = new Set(kinds.filter((k) => k !== 'plain'));
    if (special.size !== 1) continue;
    const k = [...special][0];
    if (k === 'pct' && kinds.some((x) => x === 'plain')) continue;
    if (k === 'eu' && !cells.some((x, i) => kinds[i] === 'eu' && /,/.test(x.t))) continue; // "1.250" alone could be a decimal
    for (let i = 0; i < cells.length; i++) {
      let t = cells[i].t;
      if (k === 'pct') t = t.replace(/\s*%$/, '').replace(',', '.');
      else if (k === 'cur') t = t.replace(new RegExp(CUR, 'ig'), '').replace(/\s+/g, '').replace(/,/g, '');
      else if (k === 'acc') t = /^\(/.test(t) ? '-' + t.replace(/[()\s,]/g, '') : '-' + t.replace(/[-,]/g, '');
      else if (k === 'eu') t = t.replace(/\./g, '').replace(',', '.');
      cells[i].r[c] = t;
    }
    if (k === 'pct') headers[c] = `${headers[c]} (%)`;
    notes.push(k === 'pct'
      ? { en: `Column “${headers[c]}”: values written with a % sign were read as plain numbers (12% → 12).`, fa: `ستون «${headers[c]}»: مقدارهای دارای علامت % به عدد ساده تبدیل شد (۱۲٪ ← ۱۲).` }
      : k === 'cur' ? { en: `Column “${headers[c]}”: currency signs were removed so the values are numbers.`, fa: `ستون «${headers[c]}»: علامت پول حذف شد تا مقدارها عدد باشند.` }
      : k === 'acc' ? { en: `Column “${headers[c]}”: (1,200) and 5- were read as negative numbers.`, fa: `ستون «${headers[c]}»: مقدارهای داخل پرانتز یا با علامت منفی آخر، عدد منفی خوانده شد.` }
      : { en: `Column “${headers[c]}”: European notation 1.250,5 was read as 1250.5.`, fa: `ستون «${headers[c]}»: قالب اروپایی ۱.۲۵۰,۵ به ۱۲۵۰٫۵ تبدیل شد.` });
  }

  // empty rows, and nameless columns with nothing in them
  const before = raw.length;
  let rows = raw.filter((r) => r.some((v) => v !== null && v !== undefined && String(v).trim() !== ''));
  if (rows.length !== before) notes.push({ en: `${before - rows.length} empty row(s) were dropped.`, fa: `${before - rows.length} ردیف خالی حذف شد.` });
  const keep = headers.map((h, c) => !(/^column_\d+$/.test(h) && rows.every((r) => r[c] === null || r[c] === undefined || String(r[c]).trim() === '')));
  if (keep.some((k) => !k)) {
    notes.push({ en: `${keep.filter((k) => !k).length} empty column(s) without a name were dropped.`, fa: `${keep.filter((k) => !k).length} ستون خالیِ بی‌نام حذف شد.` });
    headers = headers.filter((_, c) => keep[c]);
    rows = rows.map((r) => r.filter((_, c) => keep[c]));
  }

  // a total row at the bottom would be counted twice in every sum and chart
  const last = rows[rows.length - 1];
  if (last && rows.length > 2) {
    const first = last.find((v) => v !== null && v !== undefined && String(v).trim() !== '');
    if (typeof first === 'string' && /^\s*(جمع|مجموع|جمع\s*کل|جمع\s*کلی|total|grand\s*total|sum|subtotal|sub-total)(?=\s|$|[:：])/i.test(first) && last.filter((v) => v !== null && /\d/.test(String(v))).length >= 1)
      notes.push({ en: `The last row looks like a total (“${first.trim()}”). Delete it before making sums or charts, or it will be counted twice.`, fa: `ردیف آخر شبیه جمع است («${first.trim()}»). قبل از جمع و نمودار آن را حذف کنید وگرنه دوبار شمرده می‌شود.` });
  }
  return { headers, raw: rows, notes };
}

/** Several tables in one file, separated by empty lines: tell the user, because all rows end up in one table. */
function manyTablesNote(text: string): Note | null {
  const blocks = text.split(/\r?\n[ \t]*\r?\n/).map((b) => b.split(/\r?\n/).filter((l) => l.trim() !== '')).filter((b) => b.length >= 3);
  if (blocks.length < 2) return null;
  const head = (b: string[]) => b[0].split(/[,;\t]/).map((x) => x.trim());
  const a = head(blocks[0]), b = head(blocks[1]);
  const hasNum = (r: string[]) => r.some((x) => /^[+-]?[\d.,٠-٩۰-۹]+$/.test(x));
  if (hasNum(b) || (a.length === b.length && a.every((x, i) => x === b[i]))) return null;
  return { en: 'The file seems to hold more than one table (separated by an empty line). Everything was read as one table; split the file or delete the extra header row.', fa: 'به‌نظر می‌رسد فایل چند جدول دارد (با یک خط خالی از هم جدا شده‌اند). همه در یک جدول خوانده شد؛ فایل را جدا کنید یا ردیف سرستون اضافه را پاک کنید.' };
}

/** Applies the layout: returns the rows (header rows merged into one: "name (unit)") and the skipped metadata lines. */
function applyLayout(parsed: string[][], layout: Layout, hasHeader: boolean): { rows: string[][]; meta: string[][] } {
  if (!hasHeader) return { rows: parsed, meta: [] };
  if (layout.skip === 0 && layout.headerRows === 1) return { rows: parsed, meta: [] };
  const meta = parsed.slice(0, layout.skip);
  const head = parsed.slice(layout.skip, layout.skip + layout.headerRows);
  const w = parsed.slice(layout.skip + layout.headerRows).reduce((m, r) => Math.max(m, r.length), 0) || parsed.reduce((m, r) => Math.max(m, r.length), 0);
  const names = Array.from({ length: w }, (_, c) => {
    const parts = head.map((r) => (r[c] ?? '').trim()).filter(Boolean);
    return parts.length > 1 ? `${parts[0]} (${parts.slice(1).join(' ')})` : parts[0] ?? '';
  });
  return { rows: [names, ...parsed.slice(layout.skip + layout.headerRows)], meta };
}

function resolveLayout(parsed: string[][], options: CsvOptions): Layout {
  const auto = analyzeLayout(parsed);
  return { skip: options.skipLines === undefined || options.skipLines === 'auto' ? auto.skip : options.skipLines, headerRows: options.headerRows === undefined || options.headerRows === 'auto' ? auto.headerRows : options.headerRows };
}

// ---------------------------------------------------------------- CSV draft

/** Header names and rows padded to one width, empty cells as null. Reuses the parsed row arrays (no second copy). */
function normaliseCsv(parsed: string[][], hasHeader: boolean): { headers: string[]; raw: (string | null)[][] } {
  const w = parsed.reduce((m, r) => Math.max(m, r.length), 0);
  const headerRow = hasHeader ? parsed[0] : [];
  const headers = cleanHeaders(Array.from({ length: w }, (_, i) => (hasHeader ? headerRow[i] ?? '' : '')));
  const raw = (hasHeader ? parsed.slice(1) : parsed) as (string | null)[][];
  // Repeated text (a city, a category…) is stored once per column instead of once per row: far less memory.
  const pools: (Map<string, string> | null)[] = Array.from({ length: w }, () => new Map());
  for (const r of raw) {
    for (let i = 0; i < w; i++) {
      const v: string | null | undefined = r[i];
      if (v === undefined || v === null || v === '') r[i] = null;
      else {
        const pool = pools[i];
        if (pool && v.length <= 40) {
          const hit = pool.get(v);
          if (hit !== undefined) r[i] = hit;
          else if (pool.size < 4096) pool.set(v, v);
          else pools[i] = null; // too many different values: not worth pooling this column
        }
      }
    }
    r.length = w;
  }
  return { headers, raw };
}

export function buildCsvDraft(
  fileName: string,
  text: string,
  options: CsvOptions = { delimiter: 'auto', hasHeader: true },
): ImportDraft {
  const detectedDelimiter = detectDelimiter(text);
  const delimiter = options.delimiter === 'auto' ? detectedDelimiter : options.delimiter;
  const parsed = delimiter === ' ' ? parseCsv(spaceToTabs(text), '\t') : parseCsv(text, delimiter);
  if (parsed.length === 0) throw new ImportError('empty');

  const layout = resolveLayout(parsed, options);
  const ap = applyLayout(parsed, layout, options.hasHeader);
  if (ap.rows.length === 0) throw new ImportError('empty');
  const norm = normaliseCsv(ap.rows, options.hasHeader);
  fixDecimalComma(norm.raw, norm.headers.length);
  const tidy = tidyTable(chiNames(fileName, ap.meta, norm.headers), norm.raw);
  const many = manyTablesNote(text);
  const notes = many ? [...tidy.notes, many] : tidy.notes;
  const draft = finishDraft(fileName, 'csv', tidy.headers, tidy.raw);
  return { ...draft, csv: { text, options, detectedDelimiter, layout }, ...(ap.meta.length ? { meta: ap.meta } : {}), ...(notes.length ? { notes } : {}) };
}

/** Same result as buildCsvDraft, but in slices (the page stays responsive) and with progress 0..1. */
export async function buildCsvDraftAsync(
  fileName: string,
  text: string,
  options: CsvOptions = { delimiter: 'auto', hasHeader: true },
  onProgress?: Progress,
): Promise<ImportDraft> {
  const detectedDelimiter = detectDelimiter(text);
  const delimiter = options.delimiter === 'auto' ? detectedDelimiter : options.delimiter;
  const parsed = delimiter === ' ' ? await parseCsvAsync(spaceToTabs(text), '\t', (f) => onProgress?.(f * 0.5)) : await parseCsvAsync(text, delimiter, (f) => onProgress?.(f * 0.5));
  if (parsed.length === 0) throw new ImportError('empty');
  onProgress?.(0.5);
  await breathe();
  const layout = resolveLayout(parsed, options);
  const ap = applyLayout(parsed, layout, options.hasHeader);
  if (ap.rows.length === 0) throw new ImportError('empty');
  const norm = normaliseCsv(ap.rows, options.hasHeader);
  fixDecimalComma(norm.raw, norm.headers.length);
  const tidy = tidyTable(chiNames(fileName, ap.meta, norm.headers), norm.raw);
  const many = manyTablesNote(text);
  const notes = many ? [...tidy.notes, many] : tidy.notes;
  const headers = tidy.headers, raw = tidy.raw;
  const types: ColType[] = [];
  for (let c = 0; c < headers.length; c++) {
    onProgress?.(0.6 + (0.4 * c) / Math.max(1, headers.length));
    await breathe();
    types.push(detectType(raw.map((r) => r[c])));
  }
  onProgress?.(1);
  return { fileName, name: tableNameFromFile(fileName), kind: 'csv', headers, raw, types, csv: { text, options, detectedDelimiter, layout }, ...(ap.meta.length ? { meta: ap.meta } : {}), ...(notes.length ? { notes } : {}) };
}

// --------------------------------------------------------------- JSON draft

function rawFromJson(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'string') return v;
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : null;
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  return JSON.stringify(v);
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Flattens nested objects into dotted keys; arrays are kept as JSON text. */
function flatten(obj: Record<string, unknown>, prefix = '', depth = 0, out: Record<string, unknown> = {}) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (isPlainObject(v) && depth < 4 && Object.keys(v).length > 0) flatten(v, key, depth + 1, out);
    else out[key] = v;
  }
  return out;
}

const PREFERRED_KEYS = ['data', 'rows', 'records', 'items', 'results', 'values'];

function extractRecords(data: unknown): unknown[][] | Record<string, unknown>[] {
  if (Array.isArray(data)) {
    if (data.length === 0) throw new ImportError('json_no_records');
    if (data.every(isPlainObject)) return data as Record<string, unknown>[];
    if (data.every(Array.isArray)) return data as unknown[][];
    // list of primitives -> one column
    return data.map((v) => ({ value: v }));
  }
  if (isPlainObject(data)) {
    const entries = Object.entries(data);
    const arrays = entries.filter(([, v]) => Array.isArray(v) && v.length > 0);
    const objArrays = arrays.filter(([, v]) => (v as unknown[]).every(isPlainObject));
    if (objArrays.length > 0) {
      const preferred = objArrays.find(([k]) => PREFERRED_KEYS.includes(k.toLowerCase()));
      return ((preferred ?? objArrays[0])[1] as Record<string, unknown>[]);
    }
    // columnar: { a: [1,2], b: [3,4] }
    if (arrays.length > 0 && arrays.length === entries.length) {
      const len = Math.max(...arrays.map(([, v]) => (v as unknown[]).length));
      return Array.from({ length: len }, (_, i) =>
        Object.fromEntries(arrays.map(([k, v]) => [k, (v as unknown[])[i] ?? null])),
      );
    }
    return [data];
  }
  throw new ImportError('json_no_records');
}

export function buildJsonDraft(fileName: string, text: string): ImportDraft {
  const trimmed = text.trim();
  if (trimmed === '') throw new ImportError('empty');

  let data: unknown;
  try {
    data = JSON.parse(trimmed);
  } catch {
    // Newline-delimited JSON
    const lines = trimmed.split(/\r?\n/).filter((l) => l.trim() !== '');
    try {
      data = lines.map((l) => JSON.parse(l));
    } catch {
      throw new ImportError('json_invalid');
    }
  }

  const records = extractRecords(data);
  let headers: string[];
  let raw: (string | null)[][];

  if (records.length > 0 && Array.isArray(records[0])) {
    // array of arrays: first row is the header
    const rows = records as unknown[][];
    const width = rows.reduce((m, r) => Math.max(m, r.length), 0);
    headers = cleanHeaders(Array.from({ length: width }, (_, i) => String(rows[0][i] ?? '')));
    raw = rows.slice(1).map((r) => Array.from({ length: width }, (_, i) => rawFromJson(r[i])));
  } else {
    const flat = (records as Record<string, unknown>[]).map((r) => flatten(r));
    const keys: string[] = [];
    const seen = new Set<string>();
    for (const r of flat) {
      for (const k of Object.keys(r)) {
        if (!seen.has(k)) {
          seen.add(k);
          keys.push(k);
        }
      }
    }
    headers = cleanHeaders(keys);
    raw = flat.map((r) => keys.map((k) => rawFromJson(r[k])));
  }
  if (headers.length === 0) throw new ImportError('json_no_records');
  return finishDraft(fileName, 'json', headers, raw);
}

// ------------------------------------------------------------ entry points

export function buildDraft(fileName: string, text: string): ImportDraft {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.json') || lower.endsWith('.ndjson') || lower.endsWith('.jsonl')) {
    return buildJsonDraft(fileName, text);
  }
  // Plain-text data files (also instrument formats: XRD .chi/.xy/.xye/.jas/.asc, .dat, .prn …)
  if (/\.(csv|tsv|txt|dat|xy|xye|chi|jas|asc|prn|tab|spc|lst)$/.test(lower)) {
    return buildCsvDraft(fileName, text, {
      delimiter: lower.endsWith('.tsv') ? '\t' : 'auto',
      hasHeader: true,
    });
  }
  // Unknown extension: sniff the content.
  const t = text.trimStart();
  if (t.startsWith('{') || t.startsWith('[')) return buildJsonDraft(fileName, text);
  // Unknown extension but it looks like numbers in text lines → read as a text table.
  const sample = t.split(/\r\n|\r|\n/).slice(0, 40);
  const numeric = sample.filter((l) => /^\s*[-+]?[\d.,]+(?:[eE][-+]?\d+)?(?:[\s,;\t]+[-+]?[\d.,]+(?:[eE][-+]?\d+)?)+\s*$/.test(l)).length;
  if (numeric >= 5) return buildCsvDraft(fileName, text, { delimiter: 'auto', hasHeader: true });
  throw new ImportError('unsupported');
}

export async function buildDraftAsync(fileName: string, text: string, onProgress?: Progress): Promise<ImportDraft> {
  const lower = fileName.toLowerCase();
  // Plain-text data files (also instrument formats: XRD .chi/.xy/.xye/.jas/.asc, .dat, .prn …)
  if (/\.(csv|tsv|txt|dat|xy|xye|chi|jas|asc|prn|tab|spc|lst)$/.test(lower)) {
    return buildCsvDraftAsync(fileName, text, { delimiter: lower.endsWith('.tsv') ? '\t' : 'auto', hasHeader: true }, onProgress);
  }
  await breathe();
  return buildDraft(fileName, text);
}

/** Like draftToTable, in slices of about 12 ms so the page can paint a progress bar. */
/** Indices of the columns that will be imported (not skipped). */
export function keptColumns(draft: ImportDraft): number[] {
  return draft.headers.map((_, i) => i).filter((i) => !draft.skip?.[i]);
}

export async function draftToTableAsync(draft: ImportDraft, name = draft.name, onProgress?: Progress): Promise<Table> {
  const keep = keptColumns(draft);
  const columns = keep.map((i) => ({ name: draft.headers[i], type: draft.types[i] }));
  const rows: Cell[][] = new Array(draft.raw.length);
  let t0 = performance.now();
  for (let i = 0; i < draft.raw.length; i++) {
    const r = draft.raw[i];
    const out: Cell[] = new Array(keep.length);
    for (let k = 0; k < keep.length; k++) {
      const c = keep[k];
      const v = coerce(r[c], draft.types[c]);
      out[k] = v === undefined ? null : v;
    }
    rows[i] = out;
    if ((i & 1023) === 1023 && performance.now() - t0 > 12) {
      onProgress?.(i / draft.raw.length);
      await breathe();
      t0 = performance.now();
    }
  }
  onProgress?.(1);
  return { name, columns, rows };
}

/** Commits a draft: coerces every cell to its column type (unconvertible -> null). */
export function draftToTable(draft: ImportDraft, name = draft.name): Table {
  const keep = keptColumns(draft);
  const columns = keep.map((i) => ({ name: draft.headers[i], type: draft.types[i] }));
  const rows: Cell[][] = draft.raw.map((r) =>
    keep.map((c) => {
      const out = coerce(r[c], draft.types[c]);
      return out === undefined ? null : out;
    }),
  );
  return { name, columns, rows };
}

/** Builds a table from arbitrary result rows (used for "save result as table"). */
export function tableFromResult(name: string, columns: string[], rows: Cell[][]): Table {
  const headers = cleanHeaders(columns);
  const types = headers.map((_, c) => {
    const sample = rows.slice(0, 2000).map((r) => (r[c] === null || r[c] === undefined ? null : String(r[c])));
    return detectType(sample);
  });
  return {
    name,
    columns: headers.map((h, i) => ({ name: h, type: types[i] })),
    rows: rows.map((r) =>
      r.map((v, c) => {
        const out = coerce(v, types[c]);
        return out === undefined ? null : out;
      }),
    ),
  };
}
