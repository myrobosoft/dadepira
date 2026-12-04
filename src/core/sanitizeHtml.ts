/**
 * Allow-list HTML sanitiser for user-authored templates (forms, report inserts, app form-detail).
 * Project files can come from anywhere, so nothing from them is injected into the app's origin raw.
 * Removes script/iframe/object/embed/form controls, event handlers, javascript: URLs, CSS url()/expression.
 */
const TAGS = new Set(('a abbr b bdi bdo blockquote br caption cite code col colgroup dd del div dl dt em figcaption figure font h1 h2 h3 h4 h5 h6 hr i img ins kbd li mark ol p pre q s samp small span strike strong sub sup table tbody td tfoot th thead tr u ul wbr').split(' '));
const ATTRS = new Set(['href', 'src', 'alt', 'title', 'width', 'height', 'colspan', 'rowspan', 'align', 'valign', 'dir', 'lang', 'class', 'style', 'color', 'size', 'face', 'border', 'cellpadding', 'cellspacing', 'bgcolor', 'start', 'type', 'target', 'rel']);
const DROP_WITH_CONTENT = /^(script|style|iframe|object|embed|noscript|template|svg|math|link|meta|base|form|textarea|select|option|button|input|frame|frameset|applet|title)$/;

const safeUrl = (v: string, img: boolean): boolean => {
  const s = v.replace(/[\x00-\x20\s]/g, '').toLowerCase();
  if (s.startsWith('#') || s.startsWith('/') && !s.startsWith('//')) return true;
  if (img) return /^(data:image\/(png|jpeg|jpg|gif|webp|bmp|svg\+xml);|https?:|blob:)/.test(s);
  return /^(https?:|mailto:|tel:)/.test(s);
};

export function safeStyle(css: string): string {
  const out: string[] = [];
  for (const d of css.split(';')) {
    const i = d.indexOf(':');
    if (i < 1) continue;
    const prop = d.slice(0, i).trim().toLowerCase();
    const val = d.slice(i + 1).trim();
    if (!/^-?[a-z][a-z-]*$/.test(prop)) continue;
    if (/url\s*\(|expression|@import|javascript:|behavior|binding|\\|<|>/i.test(val)) continue;
    if (/^(position|z-index)$/.test(prop)) continue;
    out.push(`${prop}:${val}`);
  }
  return out.join(';');
}

function clean(root: Node, doc: Document): void {
  for (const n of Array.from(root.childNodes)) {
    if (n.nodeType === 3) continue;
    if (n.nodeType !== 1) { root.removeChild(n); continue; }
    const el = n as Element;
    const tag = el.tagName.toLowerCase();
    if (DROP_WITH_CONTENT.test(tag)) { root.removeChild(n); continue; }
    clean(el, doc);
    if (!TAGS.has(tag)) {
      while (el.firstChild) root.insertBefore(el.firstChild, el);
      root.removeChild(el);
      continue;
    }
    for (const a of Array.from(el.attributes)) {
      const name = a.name.toLowerCase();
      let ok = ATTRS.has(name) || /^data-[a-z0-9_-]+$/.test(name);
      if (name.startsWith('on')) ok = false;
      if (ok && (name === 'href' || name === 'src') && !safeUrl(a.value, name === 'src')) ok = false;
      if (ok && name === 'src' && tag !== 'img') ok = false;
      if (ok && name === 'style') { const s = safeStyle(a.value); if (s) a.value = s; else ok = false; }
      if (!ok) el.removeAttribute(a.name);
    }
    if (tag === 'a' && el.getAttribute('target') === '_blank') el.setAttribute('rel', 'noopener noreferrer');
  }
}

/** Fallback when no DOM is available (tests, workers): neutralise all markup. */
function escapeAll(html: string): string {
  return html.replace(/&(?!(amp|lt|gt|quot|nbsp|#\d+);)/g, '&amp;').replace(/<(?!\/?(p|br|b|i|u|strong|em|h[1-6]|ul|ol|li|div|span|table|tr|td|th|thead|tbody|hr)\b)/gi, '&lt;')
    .replace(/<([a-z0-9]+)\b[^>]*>/gi, (_m, t: string) => `<${t.toLowerCase()}>`);
}

export function sanitizeHtml(html: string): string {
  if (!html) return '';
  if (typeof DOMParser === 'undefined') return escapeAll(html);
  const doc = new DOMParser().parseFromString(`<body>${html}`, 'text/html');
  clean(doc.body, doc);
  return doc.body.innerHTML;
}
