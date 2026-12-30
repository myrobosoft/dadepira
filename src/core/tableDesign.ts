// Table design in the style of Access: primary key, autonumber, default values, required / unique, limits, allowed list,
// lookup into another table. The design lives on the columns (Column.spec) and on the table (Table.pk), so it is saved with
// the project, follows renames and travels with shared projects.
import { foldLetters } from './persianLetters';
import { serialFromUtc, serialToJalali } from './numfmt';
import { checkId, type IdCheck } from './idCheck';
import { maskComplete, maskExample } from './inputMask';
import { ruleColumns, ruleHolds, tableRuleHolds } from './designRule';
import { coerce } from './typeDetect';
import type { Cell, Column, Table } from './types';

export interface ColumnSpec {
  required?: boolean;
  unique?: boolean;
  /** Autonumber: an integer column that fills itself with max + 1 and cannot be typed over. */
  auto?: boolean;
  /** Value for a new row when the cell is left empty: a literal, "=today" or "=now". */
  default?: string;
  min?: number;
  max?: number;
  minLen?: number;
  maxLen?: number;
  /** Input mask like Access: `(000) 000-0000`. Dashes and brackets are put in while typing; see inputMask.ts for the characters. */
  mask?: string;
  /** Built-in check beyond the pattern (there is no worldwide national ID: one named rule per country). */
  check?: IdCheck;
  /** Validation rule as an expression that may use the other columns of the row: `[End] >= [Start]`, `>0`, `AND([Age]>=0,[Age]<=120)`. */
  rule?: string;
  /** Regular expression the whole text must match. */
  pattern?: string;
  /** Allowed values (one per entry). */
  list?: string[];
  /** The value must exist in this column of another table (like a foreign key / lookup field). */
  lookup?: { table: string; column: string };
  /** Build a search index on this column: faster filters, sorting and joins on big tables. */
  indexed?: boolean;
  /** The limits (min / max / length / pattern / allowed values) only warn: the value is accepted (the entry form of an app asks "save anyway?"), and the project check lists it. Required, unique, autonumber and lookup always refuse. */
  soft?: boolean;
  /** Message shown instead of the standard one when a value is refused. */
  message?: string;
  /** Free description of the column. */
  note?: string;
}

export type DesignCode =
  | 'required' | 'unique' | 'auto' | 'min' | 'max' | 'minLen' | 'maxLen' | 'pattern' | 'list' | 'lookup' | 'check' | 'mask' | 'rule' | 'tableRule' | 'pk' | 'pkEmpty';
export interface DesignError { code: DesignCode; col: number; arg?: string | number; custom?: string; /** a limit of a column marked "only warn" */ soft?: boolean }

/** The problems that refuse a value (the "only warn" ones are left out). */
export const hardErrors = (e: DesignError[]): DesignError[] => e.filter((x) => !x.soft);
const SOFT_CODES: DesignCode[] = ['min', 'max', 'minLen', 'maxLen', 'pattern', 'list', 'check', 'mask', 'rule'];

const empty = (v: Cell | undefined): boolean => v === null || v === undefined || v === '';
const key = (v: Cell): string => (typeof v === 'string' ? foldLetters(v.trim()) : String(v));

export const hasDesign = (t: Table): boolean => !!t.pk?.length || !!t.rules?.length || t.columns.some((c) => c.spec && Object.keys(c.spec).length > 0);

/** Ready-made patterns for the table design dialog (the "input mask" of Access): pick one instead of writing a regular expression. */
export interface PatternPreset { id: string; check?: IdCheck; en: string; fa: string; pattern: string; msgEn: string; msgFa: string; example: string }
export const PATTERN_PRESETS: PatternPreset[] = [
  { id: 'email', en: 'Email address', fa: 'نشانی ایمیل', pattern: '[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}', msgEn: 'Enter a valid email address, like name@example.com.', msgFa: 'یک نشانی ایمیل معتبر وارد کنید، مثل name@example.com.', example: 'name@example.com' },
  { id: 'mobile-ir', en: 'Iranian mobile number', fa: 'شمارهٔ موبایل ایران', pattern: '09\\d{9}', msgEn: 'Mobile numbers look like 09121234567.', msgFa: 'شمارهٔ موبایل مثل 09121234567 است.', example: '09121234567' },
  { id: 'national-id', check: 'ir-national-id', en: 'Iranian national ID (with check digit)', fa: 'کد ملی ایران (با رقم کنترل)', pattern: '\\d{10}', msgEn: 'Enter a valid Iranian national ID: 10 digits with a correct check digit.', msgFa: 'یک کد ملی معتبر ایران وارد کنید: ۱۰ رقم با رقم کنترل درست.', example: '0499370899' },
  { id: 'tr-kimlik', check: 'tr-kimlik', en: 'Turkish ID number (TC Kimlik, 11 digits)', fa: 'شمارهٔ ملی ترکیه (TC Kimlik، ۱۱ رقم)', pattern: '[1-9]\\d{10}', msgEn: 'Enter a valid Turkish ID number: 11 digits, not starting with 0, with correct check digits.', msgFa: 'یک شمارهٔ ملی معتبر ترکیه وارد کنید: ۱۱ رقم، نه با صفر شروع شود، با ارقام کنترل درست.', example: '10000000146' },
  { id: 'us-ssn', check: 'us-ssn', en: 'US Social Security number (SSN)', fa: 'شمارهٔ تأمین اجتماعی آمریکا (SSN)', pattern: '\\d{3}-?\\d{2}-?\\d{4}', msgEn: 'Use the form 123-45-6789 (area not 000, 666 or 9xx; group not 00; serial not 0000).', msgFa: 'به شکل 123-45-6789 بنویسید (بخش اول نه ۰۰۰ و ۶۶۶ و ۹xx، بخش دوم نه ۰۰، بخش سوم نه ۰۰۰۰).', example: '123-45-6789' },
  { id: 'in-aadhaar', check: 'in-aadhaar', en: 'Indian Aadhaar number (12 digits)', fa: 'شمارهٔ آدهار هند (۱۲ رقم)', pattern: '[2-9]\\d{3}\\s?\\d{4}\\s?\\d{4}', msgEn: 'Enter a valid Aadhaar number: 12 digits (not starting with 0 or 1), like 2341 2341 2346, with the right check digit.', msgFa: 'یک شمارهٔ آدهار معتبر وارد کنید: ۱۲ رقم (نه با ۰ یا ۱ شروع شود)، مثل 2341 2341 2346، با رقم کنترل درست.', example: '2341 2341 2346' },
  { id: 'br-cpf', check: 'br-cpf', en: 'Brazilian CPF (11 digits)', fa: 'CPF برزیل (۱۱ رقم)', pattern: '\\d{3}\\.?\\d{3}\\.?\\d{3}-?\\d{2}', msgEn: 'Enter a valid CPF like 529.982.247-25 (11 digits, two correct check digits, not all the same).', msgFa: 'یک CPF معتبر مثل 529.982.247-25 وارد کنید (۱۱ رقم، دو رقم کنترل درست، همهٔ ارقام یکی نباشد).', example: '529.982.247-25' },
  { id: 'postal-ir', en: 'Iranian postal code (10 digits)', fa: 'کد پستی (۱۰ رقم)', pattern: '\\d{10}', msgEn: 'A postal code has exactly 10 digits.', msgFa: 'کد پستی دقیقاً ۱۰ رقم است.', example: '1234567890' },
  { id: 'phone', en: 'Phone number (digits, + - space)', fa: 'شمارهٔ تلفن (رقم، + - فاصله)', pattern: '\\+?[0-9][0-9\\- ]{4,18}[0-9]', msgEn: 'Use digits, and + - or spaces between them.', msgFa: 'رقم بنویسید؛ + - یا فاصله بین آن‌ها مجاز است.', example: '+98 21 1234 5678' },
  { id: 'url', en: 'Web address', fa: 'نشانی وب', pattern: 'https?://[^\\s/$.?#][^\\s]*', msgEn: 'A web address starts with http:// or https://.', msgFa: 'نشانی وب با http:// یا https:// شروع می‌شود.', example: 'https://example.com' },
  { id: 'ipv4', en: 'IPv4 address', fa: 'نشانی IPv4', pattern: '(?:(?:25[0-5]|2[0-4]\\d|1?\\d?\\d)\\.){3}(?:25[0-5]|2[0-4]\\d|1?\\d?\\d)', msgEn: 'Four numbers 0–255 separated by dots.', msgFa: 'چهار عدد ۰ تا ۲۵۵ با نقطه جدا شده.', example: '192.168.1.10' },
  { id: 'digits', en: 'Digits only', fa: 'فقط رقم', pattern: '\\d+', msgEn: 'Digits only, please.', msgFa: 'فقط رقم وارد کنید.', example: '12345' },
  { id: 'letters', en: 'Letters and spaces only', fa: 'فقط حروف و فاصله', pattern: '[A-Za-z\\u0600-\\u06FF ]+', msgEn: 'Letters and spaces only.', msgFa: 'فقط حروف و فاصله.', example: 'Ali Reza' },
];

/** The preset matching the pattern (and built-in check) of a column, to show it as selected. */
export const presetOf = (pattern: string | undefined, check?: string): PatternPreset | undefined => PATTERN_PRESETS.find((x) => x.pattern === pattern && (x.check ?? '') === (check ?? ''));

/** The text of the pattern that a user typed, or null when it is not a valid expression. */
export function patternOf(src: string): RegExp | null {
  try { return new RegExp(`^(?:${src})$`); } catch { return null; }
}

function todayText(type: Column['type'], now: Date): string {
  if (type === 'jdate') {
    const j = serialToJalali(serialFromUtc(now.getFullYear(), now.getMonth() + 1, now.getDate()));
    return `${j.y}/${String(j.m).padStart(2, '0')}/${String(j.d).padStart(2, '0')}`;
  }
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

/** The default of a column as a stored cell (null when none or when it cannot be converted). */
export function defaultCell(c: Column, now = new Date()): Cell {
  const d = c.spec?.default;
  if (d === undefined || d === '') return null;
  let raw: string = d;
  if (d === '=today') raw = todayText(c.type, now);
  else if (d === '=now') raw = c.type === 'date' || c.type === 'jdate' ? todayText(c.type, now) : `${todayText('date', now)} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const v = coerce(raw, c.type);
  return v === undefined ? null : v;
}

/** Next autonumber of a column: the largest value + 1 (1 for an empty column). */
export function nextAuto(t: Table, col: number): number {
  let m = 0;
  for (const r of t.rows) { const v = r[col]; if (typeof v === 'number' && Number.isFinite(v) && v > m) m = v; }
  return Math.floor(m) + 1;
}

/** A new row from the given cells (missing ones null): defaults for empty cells and autonumbers filled in. */
export function fillRow(t: Table, cells: Cell[], now = new Date(), extra: Cell[][] = []): Cell[] {
  const used = [...extra];
  return t.columns.map((c, i) => {
    const v = cells[i] ?? null;
    if (c.spec?.auto) {
      if (typeof v === 'number' && !t.rows.some((r) => r[i] === v) && !used.some((r) => r[i] === v)) return v; // a given, free number is kept
      let m = nextAuto(t, i);
      for (const r of used) { const u = r[i]; if (typeof u === 'number' && u >= m) m = Math.floor(u) + 1; }
      return m;
    }
    return empty(v) ? defaultCell(c, now) : v;
  });
}

/**
 * Problems with putting `value` into column `col` of row `row` (row = null for a new row).
 * `others` = the rows that count for uniqueness (default: the table's rows).
 */
export function checkValue(t: Table, col: number, value: Cell, row: number | null, tables: Table[] = [], others: Cell[][] = t.rows, skip: number | null = row, cells?: Cell[]): DesignError[] {
  const c = t.columns[col], s = c.spec;
  const out: DesignError[] = [];
  const err = (code: DesignCode, arg?: string | number) => out.push({ code, col, arg, custom: s?.message, ...(s?.soft && SOFT_CODES.includes(code) ? { soft: true } : {}) });
  const inPk = !!t.pk?.includes(c.name);
  if (empty(value)) {
    if (s?.required) err('required');
    else if (inPk) err('pkEmpty');
    return out;
  }
  if (!s) { if (inPk && dupPk(t, col, value, others, skip)) err('pk'); return out; }
  const txt = String(value);
  if (typeof value === 'number') {
    if (s.min !== undefined && value < s.min) err('min', s.min);
    if (s.max !== undefined && value > s.max) err('max', s.max);
  }
  if (s.minLen !== undefined && txt.length < s.minLen) err('minLen', s.minLen);
  if (s.maxLen !== undefined && txt.length > s.maxLen) err('maxLen', s.maxLen);
  if (s.pattern) { const re = patternOf(s.pattern); if (re && !re.test(txt)) err('pattern', s.pattern); }
  if (s.mask && !maskComplete(s.mask, txt)) err('mask', s.mask);
  if (s.check && !checkId(s.check, typeof value === 'number' ? value : txt)) err('check', s.check);
  if (s.rule?.trim()) {
    const full = cells ?? (row !== null && others[row] ? others[row] : undefined);
    if (full) { const now = full.slice(); now[col] = value; if (!ruleHolds(t, col, s.rule, now)) err('rule', s.rule.trim()); }
  }
  if (s.list?.length && !s.list.some((x) => key(x) === key(value))) err('list', s.list.join(', '));
  if (s.lookup) {
    const lt = tables.find((x) => x.name === s.lookup!.table);
    const lc = lt?.columns.findIndex((x) => x.name === s.lookup!.column) ?? -1;
    if (lt && lc >= 0 && !lt.rows.some((r) => !empty(r[lc]) && key(r[lc]) === key(value))) err('lookup', `${lt.name}.${s.lookup.column}`);
  }
  if (s.unique || s.auto) { if (others.some((r, i) => i !== skip && !empty(r[col]) && key(r[col]) === key(value))) err('unique'); }
  if (inPk && !s.unique && !s.auto && dupPk(t, col, value, others, skip)) err('pk');
  return out;
}

/** Only for single-column keys here; composite keys are checked by checkRow. */
function dupPk(t: Table, col: number, value: Cell, others: Cell[][], skip: number | null): boolean {
  if ((t.pk?.length ?? 0) !== 1) return false;
  return others.some((r, i) => i !== skip && !empty(r[col]) && key(r[col]) === key(value));
}

/** The table's row rules that a row breaks; with `col` only the rules that read that column (for editing one cell). */
export function checkTableRules(t: Table, cells: Cell[], col?: number): DesignError[] {
  const out: DesignError[] = [];
  for (const r of t.rules ?? []) {
    if (!r.rule.trim() || (col !== undefined && !ruleColumns(t, r.rule).includes(col))) continue;
    if (!tableRuleHolds(t, r.rule, cells)) out.push({ code: 'tableRule', col: -1, arg: r.rule.trim(), ...(r.message?.trim() ? { custom: r.message.trim() } : {}) });
  }
  return out;
}

/** All problems of one whole row (cell rules plus a composite primary key). */
export function checkRow(t: Table, cells: Cell[], row: number | null, tables: Table[] = [], others: Cell[][] = t.rows): DesignError[] {
  const out: DesignError[] = [];
  t.columns.forEach((_c, i) => out.push(...checkValue(t, i, cells[i] ?? null, row, tables, others, row, cells)));
  out.push(...checkTableRules(t, cells));
  if ((t.pk?.length ?? 0) > 1) {
    const idx = t.pk!.map((n) => t.columns.findIndex((c) => c.name === n));
    if (idx.every((i) => i >= 0)) {
      const k = idx.map((i) => key(cells[i] ?? null)).join('\u0001');
      if (!idx.some((i) => empty(cells[i])) && others.some((r, i) => i !== row && idx.map((j) => key(r[j] ?? null)).join('\u0001') === k)) out.push({ code: 'pk', col: idx[0] });
    }
  }
  return out;
}

export interface DesignViolation extends DesignError { row: number; value: Cell }
/** Audit of the data already in a table against its design (nothing is changed). */
export function auditTable(t: Table, tables: Table[] = []): DesignViolation[] {
  const out: DesignViolation[] = [];
  t.rows.forEach((r, i) => { for (const e of checkRow(t, r, i, tables)) out.push({ ...e, row: i, value: r[e.col] ?? null }); });
  return out;
}

/** Human-readable message (English / Persian). */
export function describeError(t: Table, e: DesignError, fa: boolean): string {
  if (e.custom) return e.custom;
  const n = t.columns[e.col]?.name ?? '';
  const L = (en: string, p: string) => (fa ? p : en);
  switch (e.code) {
    case 'required': return L(`"${n}" is required.`, `«${n}» الزامی است.`);
    case 'unique': return L(`"${n}" must be unique: this value already exists.`, `«${n}» باید یکتا باشد: این مقدار از قبل هست.`);
    case 'auto': return L(`"${n}" is an autonumber and fills itself.`, `«${n}» خودشماره است و خودش پر می‌شود.`);
    case 'min': return L(`"${n}" must be at least ${e.arg}.`, `«${n}» باید دست‌کم ${e.arg} باشد.`);
    case 'max': return L(`"${n}" must be at most ${e.arg}.`, `«${n}» باید حداکثر ${e.arg} باشد.`);
    case 'minLen': return L(`"${n}" needs at least ${e.arg} characters.`, `«${n}» دست‌کم ${e.arg} نویسه می‌خواهد.`);
    case 'maxLen': return L(`"${n}" allows at most ${e.arg} characters.`, `«${n}» حداکثر ${e.arg} نویسه می‌پذیرد.`);
    case 'pattern': return L(`"${n}" does not match the required pattern ${e.arg}.`, `«${n}» با الگوی لازم ${e.arg} نمی‌خواند.`);
    case 'list': return L(`"${n}" must be one of: ${e.arg}.`, `«${n}» باید یکی از این‌ها باشد: ${e.arg}.`);
    case 'mask': return L(`"${n}" must look like ${maskExample(String(e.arg))}.`, `«${n}» باید به شکل ${maskExample(String(e.arg))} باشد.`);
    case 'check':
      if (e.arg === 'tr-kimlik') return L(`"${n}" is not a valid Turkish ID number (11 digits, correct check digits).`, `«${n}» شمارهٔ ملی معتبر ترکیه نیست (۱۱ رقم با ارقام کنترل درست).`);
      if (e.arg === 'in-aadhaar') return L(`"${n}" is not a valid Aadhaar number (12 digits with the right check digit).`, `«${n}» شمارهٔ آدهار معتبر نیست (۱۲ رقم با رقم کنترل درست).`);
      if (e.arg === 'br-cpf') return L(`"${n}" is not a valid Brazilian CPF (11 digits, correct check digits).`, `«${n}» CPF معتبر برزیل نیست (۱۱ رقم با ارقام کنترل درست).`);
      if (e.arg === 'us-ssn') return L(`"${n}" is not a valid US Social Security number (like 123-45-6789).`, `«${n}» شمارهٔ تأمین اجتماعی معتبر آمریکا نیست (مثل 123-45-6789).`);
      return L(`"${n}" is not a valid Iranian national ID (10 digits with a correct check digit).`, `«${n}» کد ملی معتبر ایران نیست (۱۰ رقم با رقم کنترل درست).`);
    case 'tableRule': return L(`The row breaks the rule: ${e.arg}`, `سطر قانون را نقض می‌کند: ${e.arg}`);
    case 'rule': return L(`"${n}" breaks the rule: ${e.arg}`, `«${n}» قانون را نقض می‌کند: ${e.arg}`);
    case 'lookup': return L(`"${n}" must exist in ${e.arg}.`, `«${n}» باید در ${e.arg} وجود داشته باشد.`);
    case 'pk': return L(`The primary key (${t.pk?.join(', ')}) already exists in another row.`, `کلید اصلی (${t.pk?.join('، ')}) در سطر دیگری هست.`);
    case 'pkEmpty': return L(`"${n}" is part of the primary key and cannot be empty.`, `«${n}» جزو کلید اصلی است و نباید خالی باشد.`);
  }
}

/** Keeps the design consistent after a column was renamed (primary key and lookups of every table). */
export function renameColumnInDesign(tables: Table[], table: string, from: string, to: string): Table[] {
  return tables.map((t) => {
    let changed = false;
    const columns = t.columns.map((c) => {
      let spec = c.spec;
      const lk = spec?.lookup;
      if (lk && lk.table === table && lk.column === from) { changed = true; spec = { ...spec, lookup: { ...lk, column: to } }; }
      if (t.name === table && spec?.rule) {
        const rule = spec.rule.replace(/\[([^\]]+)\]/g, (m, n: string) => (n.trim().toLowerCase() === from.trim().toLowerCase() ? `[${to}]` : m));
        if (rule !== spec.rule) { changed = true; spec = { ...spec, rule }; }
      }
      return spec === c.spec ? c : { ...c, spec };
    });
    let rules = t.rules;
    if (t.name === table && rules?.length) {
      const nr = rules.map((x) => { const rule = x.rule.replace(/\[([^\]]+)\]/g, (m, n: string) => (n.trim().toLowerCase() === from.trim().toLowerCase() ? `[${to}]` : m)); return rule === x.rule ? x : { ...x, rule }; });
      if (nr.some((x, i) => x !== rules![i])) { rules = nr; changed = true; }
    }
    const pk = t.name === table && t.pk?.includes(from) ? t.pk.map((n) => (n === from ? to : n)) : t.pk;
    if (pk !== t.pk) changed = true;
    return changed ? { ...t, columns, ...(pk ? { pk } : {}), ...(rules ? { rules } : {}) } : t;
  });
}

/** Keeps lookups right after a table was renamed. */
export function renameTableInDesign(tables: Table[], from: string, to: string): Table[] {
  return tables.map((t) => {
    if (!t.columns.some((c) => c.spec?.lookup?.table === from)) return t;
    return { ...t, columns: t.columns.map((c) => (c.spec?.lookup?.table === from ? { ...c, spec: { ...c.spec, lookup: { ...c.spec.lookup!, table: to } } } : c)) };
  });
}

/** Removes design that points at a deleted column or table. */
export function dropFromDesign(tables: Table[], table: string, column?: string): Table[] {
  return tables.map((t) => {
    let changed = false;
    const columns = t.columns.map((c) => {
      const lk = c.spec?.lookup;
      if (lk && lk.table === table && (column === undefined || lk.column === column)) {
        changed = true;
        const { lookup: _l, ...rest } = c.spec!;
        return { ...c, spec: rest };
      }
      return c;
    });
    let pk = t.pk;
    if (column !== undefined && t.name === table && pk?.includes(column)) { pk = pk.filter((n) => n !== column); changed = true; }
    if (!changed) return t;
    const out: Table = { ...t, columns };
    if (pk?.length) out.pk = pk; else delete out.pk;
    return out;
  });
}

/** Makes the design consistent with the column types: autonumber only on integers, a primary key only of existing columns. */
export function normalizeDesign(t: Table): Table {
  const columns = t.columns.map((c) => {
    if (!c.spec) return c;
    const s = { ...c.spec };
    if (s.auto && c.type !== 'integer') { delete s.auto; }
    for (const k of Object.keys(s) as (keyof ColumnSpec)[]) if (s[k] === undefined || s[k] === '' || (Array.isArray(s[k]) && (s[k] as unknown[]).length === 0) || s[k] === false) delete s[k];
    return Object.keys(s).length ? { ...c, spec: s } : (({ spec: _s, ...rest }) => rest)(c);
  });
  const names = new Set(columns.map((c) => c.name));
  const pk = t.pk?.filter((n) => names.has(n));
  const out: Table = { ...t, columns };
  if (pk?.length) out.pk = pk; else delete out.pk;
  const rules = (t.rules ?? []).filter((r) => r.rule?.trim()).map((r) => ({ rule: r.rule.trim(), ...(r.message?.trim() ? { message: r.message.trim() } : {}) }));
  if (rules.length) out.rules = rules; else delete out.rules;
  return out;
}

export interface AdmitResult { rows: Cell[][]; refused: { index: number; errors: DesignError[] }[] }
/**
 * New rows for a table with a design: defaults and autonumbers are filled in and every row is checked against the
 * rows already there and against the rows accepted before it. Rows that break the design are refused (never changed silently).
 */
export function admitRows(t: Table, incoming: Cell[][], tables: Table[] = [], now = new Date()): AdmitResult {
  if (!hasDesign(t)) return { rows: incoming.map((r) => t.columns.map((_, i) => r[i] ?? null)), refused: [] };
  const rows: Cell[][] = [];
  const refused: AdmitResult['refused'] = [];
  incoming.forEach((r, index) => {
    const filled = fillRow(t, r, now, rows);
    const errors = hardErrors(checkRow(t, filled, null, tables, [...t.rows, ...rows]));
    if (errors.length) refused.push({ index, errors }); else rows.push(filled);
  });
  return { rows, refused };
}

/** A short summary of why rows were refused, for a toast. */
export function summarizeRefused(t: Table, refused: AdmitResult['refused'], fa: boolean): string {
  if (!refused.length) return '';
  const first = describeError(t, refused[0].errors[0], fa);
  return fa ? `${refused.length} سطر رد شد (سطر ${refused[0].index + 1}: ${first})` : `${refused.length} row(s) refused (row ${refused[0].index + 1}: ${first})`;
}

/** Column lists to index when the table is loaded into the SQL engine: the primary key (as a whole) and every column marked "indexed". */
export function indexColumns(t: Table): string[][] {
  const out: string[][] = [];
  const names = new Set(t.columns.map((c) => c.name));
  if (t.pk?.length && t.pk.every((n) => names.has(n))) out.push([...t.pk]);
  for (const c of t.columns) {
    if (!c.spec?.indexed) continue;
    if (out.some((o) => o.length === 1 && o[0] === c.name)) continue;
    out.push([c.name]);
  }
  return out;
}
