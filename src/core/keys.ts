/**
 * Layout-independent key name for shortcuts. With a Persian (or any non-Latin) keyboard `e.key` for the Z key is "ز",
 * so Ctrl+Z would silently stop working; `e.code` names the physical key whatever the layout. Returns a lowercase
 * letter / digit for letter and digit keys, the punctuation character for ; - = and `e.key` for everything else.
 */
export function keyOf(e: { key: string; code?: string }): string {
  const c = e.code ?? '';
  let m = /^Key([A-Z])$/.exec(c);
  if (m) return m[1].toLowerCase();
  m = /^Digit([0-9])$/.exec(c);
  if (m) return m[1];
  if (c === 'Semicolon') return ';';
  if (c === 'Minus') return '-';
  if (c === 'Equal') return '=';
  return e.key.length === 1 ? e.key.toLowerCase() : e.key;
}

const LINK_RE = /^=\s*HYPERLINK\s*\(\s*"((?:[^"]|"")*)"/i;
/** The address of a =HYPERLINK("url", …) cell, or null. Only web / mail / tel addresses are ever opened. */
export function linkOf(raw: string): string | null {
  const m = LINK_RE.exec(raw);
  if (!m) return null;
  const u = m[1].replace(/""/g, '"').trim();
  return /^(https?:\/\/|mailto:|tel:)/i.test(u) ? u : /^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(u) ? 'https://' + u : null;
}
