// Formula auditing: Error Checking and Evaluate Formula.
import { formulaRefs } from './trace';
import { isErr, cellName, parseCellRef } from './a1';
import { Workbook, setCells } from './sheet';
import type { Sheet } from './sheet';
import { parseTyped } from './numfmt';
import { shiftFormula } from './formula';
import { MAX_COLS } from './a1';

export interface Issue { r: number; c: number; kind: 'error' | 'textnum' | 'formulaText' | 'inconsistent' | 'hardcoded' | 'brokenref'; text: string; fix?: string }

/** Cells with error values, numbers stored as text, and formulas that were entered as text. */
export function findIssues(wb: Workbook, si: number, cap = 500): Issue[] {
  const sh = wb.sheets[si];
  const out: Issue[] = [];
  const names = new Set(wb.sheets.map((x) => x.name.toLowerCase()));
  for (let r = 0; r < sh.data.length && out.length < cap; r++) {
    const row = sh.data[r];
    for (let c = 0; c < row.length && out.length < cap; c++) {
      const raw = row[c];
      if (raw === '') continue;
      if (raw[0] === '=') {
        const broken = brokenRef(raw, names);
        if (broken) { out.push({ r, c, kind: 'brokenref', text: broken }); continue; }
        const v = wb.get(si, r, c);
        if (isErr(v)) out.push({ r, c, kind: 'error', text: String(v) });
      } else if (raw[0] === "'") {
        const rest = raw.slice(1);
        if (/^-?[\d.,]+%?$/.test(rest) && /\d/.test(rest) && parseTyped(rest) !== null) out.push({ r, c, kind: 'textnum', text: rest, fix: rest });
        else if (rest[0] === '=') out.push({ r, c, kind: 'formulaText', text: rest, fix: rest });
      }
    }
  }
  if (out.length < cap) consistencyIssues(sh, out, cap);
  return out;
}

/** A formula that points at a deleted cell (#REF! written in it) or at a sheet that no longer exists. */
export function brokenRef(raw: string, sheetNames: Set<string>): string | null {
  const src = raw.replace(/"(?:[^"]|"")*"/g, '""');
  if (/#REF!/i.test(src)) return '#REF!';
  for (const h of formulaRefs(raw)) if (h.sheet !== null && !sheetNames.has(h.sheet.toLowerCase())) return h.sheet + '!';
  return null;
}

/** The formula as seen from a fixed cell, so formulas copied down or across give the same text. */
export function canonical(raw: string, r: number, c: number): string {
  if (raw[0] !== '=') return raw;
  const out = shiftFormula(raw, 50_000 - r, Math.floor(MAX_COLS / 2) - c);
  return out.includes('#REF!') ? raw : out;
}

/**
 * Formulas that break a pattern: a cell whose formula differs from two neighbours (above and below, or left and right)
 * that agree with each other ("inconsistent"), or a typed number sitting between two such formulas ("hardcoded").
 */
function consistencyIssues(sh: Sheet, out: Issue[], cap: number): void {
  const at = (r: number, c: number) => sh.data[r]?.[c] ?? '';
  const seen = new Set(out.map((x) => `${x.r},${x.c}`));
  for (let r = 0; r < sh.data.length && out.length < cap; r++) {
    const row = sh.data[r];
    for (let c = 0; c < row.length && out.length < cap; c++) {
      for (const [dr, dc] of [[1, 0], [0, 1]] as const) {
        if (r - dr < 0 || c - dc < 0) continue;
        const a = at(r - dr, c - dc);
        const b = at(r + dr, c + dc);
        const x = at(r, c);
        if (a[0] !== '=' || b[0] !== '=' || x === '' || seen.has(`${r},${c}`)) continue;
        if (canonical(a, r - dr, c - dc) !== canonical(b, r + dr, c + dc)) continue;
        const fix = shiftFormula(a, dr, dc);
        if (x[0] === '=') {
          if (canonical(x, r, c) === canonical(a, r - dr, c - dc)) continue;
          out.push({ r, c, kind: 'inconsistent', text: x, fix });
        } else if (x[0] !== "'") {
          out.push({ r, c, kind: 'hardcoded', text: x, fix });
        } else continue;
        seen.add(`${r},${c}`);
      }
    }
  }
}

/** Plain-language meaning of an error value with the usual causes and what to try. */
export function explainError(code: string, fa: boolean): { what: string; fixes: string[] } {
  const L = (e: string, f: string) => (fa ? f : e);
  switch (code) {
    case '#DIV/0!': return { what: L('A formula divides by zero or by an empty cell.', 'فرمول بر صفر یا بر یک سلول خالی تقسیم می‌کند.'), fixes: [L('Check the divisor cell is filled in.', 'مطمئن شوید سلول مقسوم‌علیه پر است.'), L('Wrap it: =IF(B2=0,"",A2/B2) or =IFERROR(A2/B2,"").', 'محافظ بگذارید: =IF(B2=0,"",A2/B2) یا =IFERROR(A2/B2,"").')] };
    case '#VALUE!': return { what: L('A value has the wrong type, e.g. text where a number is needed.', 'نوع یک مقدار درست نیست؛ مثلاً متن به‌جای عدد.'), fixes: [L('Look for text, spaces or a number stored as text in the cells used.', 'دنبال متن، فاصله یا عدد ذخیره‌شده به‌صورت متن در سلول‌های استفاده‌شده بگردید.'), L('Use Error checking ▸ Convert to number, or VALUE() / TRIM().', 'از «بررسی خطاها ◂ تبدیل به عدد» یا VALUE() و TRIM() استفاده کنید.')] };
    case '#REF!': return { what: L('A cell or sheet the formula points to was deleted or does not exist.', 'سلول یا برگه‌ای که فرمول به آن اشاره می‌کرد حذف شده یا وجود ندارد.'), fixes: [L('Undo the delete (Ctrl+Z) or the cell history, or retype the reference.', 'حذف را برگردانید (Ctrl+Z) یا از تاریخچهٔ سلول استفاده کنید، یا ارجاع را دوباره بنویسید.')] };
    case '#NAME?': return { what: L('A function or name is not recognised.', 'نام تابع یا نام تعریف‌شده شناخته نمی‌شود.'), fixes: [L('Check the spelling of the function name and that the name or custom function exists.', 'املای نام تابع را بررسی کنید و ببینید نام یا تابع سفارشی وجود دارد.'), L('Text must be inside double quotes.', 'متن باید داخل گیومه باشد.')] };
    case '#N/A': return { what: L('A lookup did not find the value.', 'جست‌وجو مقدار را پیدا نکرد.'), fixes: [L('Check spelling and extra spaces in the lookup value and the table.', 'املا و فاصلهٔ اضافی را در مقدار جست‌وجو و جدول بررسی کنید.'), L('Use exact match (0 / FALSE) and =IFNA(…,"not found") if a miss is normal.', 'تطابق دقیق (0 / FALSE) بگذارید و اگر نبودن عادی است =IFNA(…,"یافت نشد") بنویسید.')] };
    case '#NUM!': return { what: L('A number is invalid for the function (too big, or e.g. the square root of a negative).', 'عدد برای تابع معتبر نیست (خیلی بزرگ، یا مثلاً جذر عدد منفی).'), fixes: [L('Check the inputs are in the allowed range; iterative functions (IRR, RATE) may need a starting guess.', 'ورودی‌ها را در بازهٔ مجاز بگذارید؛ توابع تکراری (IRR، RATE) شاید حدس اولیه بخواهند.')] };
    case '#CALC!': return { what: L('The calculation could not finish (for example an empty result).', 'محاسبه کامل نشد (مثلاً نتیجهٔ خالی).'), fixes: [L('Check the filter / array arguments return at least one value.', 'بررسی کنید آرگومان‌های فیلتر/آرایه دست‌کم یک مقدار برگردانند.')] };
    case '#ERROR!': return { what: L('The formula could not be read.', 'فرمول خوانده نشد.'), fixes: [L('Check parentheses, quotes and separators (comma vs semicolon).', 'پرانتزها، گیومه‌ها و جداکننده‌ها (ویرگول یا نقطه‌ویرگول) را بررسی کنید.')] };
    default: return { what: L('The formula returned an error.', 'فرمول خطا برگرداند.'), fixes: [] };
  }
}

export const issueLabel = (i: Issue) => cellName(i.r, i.c);

/** Applies the suggested fix (convert to number / make it a formula). */
export const fixIssue = (sh: Sheet, i: Issue): Sheet => (i.fix === undefined ? sh : setCells(sh, [{ r: i.r, c: i.c, raw: i.fix }]));

const fmtVal = (v: unknown): string => (typeof v === 'string' ? `"${v.replace(/"/g, '""')}"` : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : v === null || v === undefined ? '""' : String(v));

/** Successive forms of the formula in (r, c): the innermost parenthesised part is replaced by its value at every step. */
export function evalSteps(sheets: Sheet[], si: number, r: number, c: number, maxSteps = 40): string[] {
  const raw = sheets[si].data[r]?.[c] ?? '';
  if (raw[0] !== '=') return [];
  const probe = (expr: string): unknown => {
    const row = Math.max(sheets[si].data.length + 2, r + 2);
    const tmp = setCells(sheets[si], [{ r: row, c, raw: '=' + expr }]);
    return new Workbook(sheets.map((x, i) => (i === si ? tmp : x))).get(si, row, c);
  };
  const steps = [raw];
  let cur = raw.slice(1);
  {
    // first step: single cell references become their values
    const wb0 = new Workbook(sheets);
    const lits: string[] = [];
    const masked = cur.replace(/"(?:[^"]|"")*"/g, (m) => { lits.push(m); return `\u0001${lits.length - 1}\u0001`; });
    const replaced = masked.replace(/(?<![\w.!:$'])(\$?[A-Z]{1,3}\$?\d+)(?![\w(:!])/g, (m) => {
      const a = parseCellRef(m);
      return a ? fmtVal(wb0.get(si, a.r, a.c)) : m;
    });
    if (replaced !== masked) {
      cur = replaced.replace(/\u0001(\d+)\u0001/g, (_m, i) => lits[+i]);
      steps.push('=' + cur);
    }
  }
  for (let n = 0; n < maxSteps; n++) {
    const lits: string[] = [];
    const masked = cur.replace(/"(?:[^"]|"")*"/g, (m) => { lits.push(m); return `\u0001${lits.length - 1}\u0001`; });
    const unmask = (t: string) => t.replace(/\u0001(\d+)\u0001/g, (_m, i) => lits[+i]);
    const m = /(?:[A-Za-z_][\w.]*)?\([^()]*\)/.exec(masked);
    const part = m ? unmask(m[0]) : unmask(masked);
    const v = probe(part);
    if (isErr(v)) { steps.push('=' + (m ? unmask(masked.slice(0, m.index)) + String(v) + unmask(masked.slice(m.index + m[0].length)) : String(v))); break; }
    const lit = fmtVal(Array.isArray(v) ? (v as unknown[][])[0]?.[0] : v);
    const next = m ? unmask(masked.slice(0, m.index)) + lit + unmask(masked.slice(m.index + m[0].length)) : lit;
    if (next === cur) break;
    cur = next;
    steps.push('=' + cur);
    if (!m) break;
  }
  return steps;
}
