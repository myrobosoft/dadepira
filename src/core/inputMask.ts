// Input masks like Access: while typing, dashes, brackets and spaces are put in by themselves.
// Mask characters:  0 digit (required)   9 digit (optional)   L letter (required)   ? letter (optional)
//                   A letter or digit (required)   a letter or digit (optional)   & any character (required)
//                   \x the character x as it is     anything else is written as it is (a "literal")
// Examples: (000) 000-0000   000-00-0000   LL-0000   (no upper/lower-case conversion).

type Tok = { kind: 'slot'; c: string; req: boolean } | { kind: 'lit'; c: string };

const PERSIAN = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC = '٠١٢٣٤٥٦٧٨٩';
const latin = (ch: string): string => { const i = PERSIAN.indexOf(ch); const j = ARABIC.indexOf(ch); return i >= 0 ? String(i) : j >= 0 ? String(j) : ch; };

export function maskTokens(mask: string): Tok[] {
  const out: Tok[] = [];
  for (let i = 0; i < mask.length; i++) {
    const ch = mask[i];
    if (ch === '\\' && i + 1 < mask.length) { out.push({ kind: 'lit', c: mask[++i] }); continue; }
    if ('09L?Aa&'.includes(ch)) out.push({ kind: 'slot', c: ch, req: '0LA&'.includes(ch) });
    else out.push({ kind: 'lit', c: ch });
  }
  return out;
}

const fits = (slot: string, ch: string): boolean => {
  if (slot === '0' || slot === '9') return /^[0-9]$/.test(ch);
  if (slot === 'L' || slot === '?') return /^\p{L}$/u.test(ch);
  if (slot === 'A' || slot === 'a') return /^[\p{L}0-9]$/u.test(ch);
  return ch.length === 1 && !/\s/.test(ch);
};

/** The text as it should look after typing `text`: Persian digits become Latin, wrong characters are dropped, literals are inserted. Safe to call on its own output. */
export function formatMask(mask: string, text: string): string {
  const toks = maskTokens(mask);
  let out = '', t = 0, pending = '';
  for (const raw of Array.from(text)) {
    const ch = latin(raw);
    // a literal the user typed themselves (or that was already there) is simply consumed
    while (t < toks.length && toks[t].kind === 'lit') { const lit = toks[t].c; if (ch === lit) { pending += lit; t++; break; } pending += lit; t++; }
    if (t >= toks.length) break;
    const tk = toks[t];
    if (tk.kind === 'lit') continue; // consumed a typed literal above
    if (fits(tk.c, ch)) { out += pending + ch; pending = ''; t++; }
  }
  return out;
}

/** True when the text is exactly what the mask allows: every required position filled, optional ones may be missing at the end. */
export function maskComplete(mask: string, text: string): boolean {
  if (formatMask(mask, text) !== text) return false;
  let i = 0;
  for (const tk of maskTokens(mask)) {
    if (tk.kind === 'lit') { if (i < text.length && text[i] === tk.c) i++; continue; }
    if (i < text.length && fits(tk.c, text[i])) i++;
    else if (tk.req) return false;
  }
  return i === text.length;
}

/** A short example of what the mask accepts, e.g. "(000) 000-0000" → "(123) 456-7890". */
export function maskExample(mask: string): string {
  let d = 0;
  return maskTokens(mask).map((k) => {
    if (k.kind === 'lit') return k.c;
    if (k.c === '0' || k.c === '9') return String(++d % 10);
    if (k.c === 'L' || k.c === '?') return 'A';
    if (k.c === 'A' || k.c === 'a') return 'B';
    return 'x';
  }).join('');
}
