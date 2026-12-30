/**
 * SQLite compares text by code point, which puts پ چ ژ ک گ after و. The outermost ORDER BY is wrapped in DD_SORT(…) at run
 * time, so results come out in the Persian alphabet while the SQL the user sees (and exports) stays plain.
 */
const ALPHABET = 'ءآابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی';
const SAME: Record<string, string> = { 'أ': 'ا', 'إ': 'ا', 'ؤ': 'و', 'ئ': 'ی', 'ة': 'ه', 'ي': 'ی', 'ى': 'ی', 'ك': 'ک' };

/** Sort key of one value: numbers, NULL and text without Arabic-script letters are returned unchanged. */
export function persianSortKey(v: unknown): unknown {
  if (typeof v !== 'string' || !/[\u0600-\u06FF]/.test(v)) return v;
  let out = '';
  for (const ch of v.replace(/\u200C/g, '')) {
    const i = ALPHABET.indexOf(SAME[ch] ?? ch);
    out += i < 0 ? ch : `\u0621${String.fromCharCode(0x100 + i)}`;
  }
  return out;
}

/** Returns the statement with every term of its outermost ORDER BY wrapped in DD_SORT, or null when there is none. */
export function persianOrderBy(sql: string): string | null {
  const re = /'(?:[^']|'')*'|"(?:[^"]|"")*"|`[^`]*`|\[[^\]]*\]|--[^\n]*|\/\*[\s\S]*?\*\/|[\p{L}\p{N}_]+|\S/gu;
  const toks = [...sql.matchAll(re)].filter((m) => !m[0].startsWith('--') && !m[0].startsWith('/*')).map((m) => ({ t: m[0], up: m[0].toUpperCase(), s: m.index, e: m.index + m[0].length }));
  let depth = 0;
  let from = -1;
  for (let i = 0; i < toks.length; i++) {
    if (toks[i].t === '(') depth++;
    else if (toks[i].t === ')') depth--;
    else if (depth === 0 && toks[i].up === 'ORDER' && toks[i + 1]?.up === 'BY') from = i + 2;
  }
  if (from < 0) return null;
  const terms: (typeof toks)[] = [[]];
  depth = 0;
  for (const k of toks.slice(from)) {
    if (depth === 0 && (k.up === 'LIMIT' || k.t === ';')) break;
    if (k.t === '(') depth++;
    else if (k.t === ')') depth--;
    if (depth === 0 && k.t === ',') terms.push([]);
    else terms[terms.length - 1].push(k);
  }
  let out = sql;
  for (const term of terms.reverse()) {
    let n = term.length;
    if (n > 2 && term[n - 2].up === 'NULLS') n -= 2;
    if (n > 1 && (term[n - 1].up === 'ASC' || term[n - 1].up === 'DESC')) n -= 1;
    const body = term.slice(0, n);
    // "ORDER BY 2" names a column; an explicit COLLATE is the user's own choice
    if (!body.length || (body.length === 1 && /^\d+$/.test(body[0].t)) || body.some((k) => k.up === 'COLLATE')) continue;
    out = `${out.slice(0, body[0].s)}DD_SORT(${out.slice(body[0].s, body[n - 1].e)})${out.slice(body[n - 1].e)}`;
  }
  return out === sql ? null : out;
}
