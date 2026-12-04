export type TokKind = 'kw' | 'str' | 'num' | 'id' | 'com' | 'txt';
export interface Tok {
  kind: TokKind;
  text: string;
}

const KEYWORDS = new Set(
  `select distinct from where group by order having limit offset as join inner left right full outer cross on using
   and or not in is null like glob between exists case when then else end union all intersect except asc desc with
   count sum avg min max cast over partition values escape collate true false`
    .split(/\s+/)
    .filter(Boolean),
);

// Order matters: comments and strings must win over everything else.
const RULES: [TokKind, RegExp][] = [
  ['com', /--[^\n]*|\/\*[\s\S]*?(?:\*\/|$)/y],
  ['str', /'(?:[^']|'')*(?:'|$)/y],
  ['id', /"(?:[^"]|"")*(?:"|$)|`[^`]*`?|\[[^\]]*\]?/y],
  ['num', /\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|\.\d+/y],
  ['txt', /[\p{L}\p{N}_$]+/uy],
];

/** Splits SQL into tokens that, joined back together, reproduce the input exactly. */
export function tokenize(sql: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  let plain = '';
  const flush = () => {
    if (plain) out.push({ kind: 'txt', text: plain });
    plain = '';
  };
  while (i < sql.length) {
    let hit: Tok | null = null;
    for (const [kind, re] of RULES) {
      re.lastIndex = i;
      const m = re.exec(sql);
      if (m && m.index === i && m[0].length > 0) {
        if (kind === 'txt') {
          hit = { kind: KEYWORDS.has(m[0].toLowerCase()) ? 'kw' : 'txt', text: m[0] };
        } else hit = { kind, text: m[0] };
        break;
      }
    }
    if (hit) {
      if (hit.kind === 'txt') plain += hit.text;
      else {
        flush();
        out.push(hit);
      }
      i += hit.text.length;
    } else {
      plain += sql[i];
      i++;
    }
  }
  flush();
  return out;
}
