/**
 * Links between a report and the dashboard it was filled from. Every item put into a report from a dashboard (chart, table, big number, source line)
 * carries `data-dd="<dashboardId>/<widgetId>"`; the editor keeps that attribute (checked against the real editor). "Refresh data" finds these
 * items again, rebuilds them from the current data and puts them back in the same place. Text the author wrote around them is not touched.
 * Works on the browser's DOM (the report editor only exists in a browser).
 */
export const DD_ATTR = 'data-dd';
export const DD_SRC_CLASS = 'dd-src';

export type Replacement = { kind: 'chart'; spec: unknown } | { kind: 'html'; html: string };

function parse(html: string): Document {
  return new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
}

/** Mark every top-level element of an HTML fragment as belonging to `key`. */
export function tagNodes(html: string, key: string): string {
  const doc = parse(html);
  for (const el of Array.from(doc.body.children)) el.setAttribute(DD_ATTR, key);
  return doc.body.innerHTML;
}

/** The distinct links found in the report, in document order. */
export function listKeys(html: string): string[] {
  const out: string[] = [];
  for (const el of Array.from(parse(html).querySelectorAll(`[${DD_ATTR}]`))) {
    const k = el.getAttribute(DD_ATTR) ?? '';
    if (k && !out.includes(k)) out.push(k);
  }
  return out;
}

export interface RefreshOptions {
  /** draws a chart into an <img> (the editor's own function) */
  setChart(img: HTMLImageElement, spec: unknown): void;
  /** the source line for a key (called only when the old item had one) */
  source?(key: string): string | null;
}

export interface RefreshResult {
  html: string;
  /** items replaced */
  refreshed: number;
  /** items whose key had no replacement (the widget or dashboard no longer exists, or its data could not be read): left as they were */
  skipped: number;
}

/** Replace each linked item with its new version. `replacements` has no entry (or null) for keys that cannot be rebuilt. */
export function applyRefresh(html: string, replacements: Map<string, Replacement | null>, o: RefreshOptions): RefreshResult {
  const doc = parse(html);
  const tagged = Array.from(doc.querySelectorAll(`[${DD_ATTR}]`));
  const seen = new Set<Element>();
  let refreshed = 0, skipped = 0;
  for (const first of tagged) {
    if (seen.has(first)) continue;
    const key = first.getAttribute(DD_ATTR) ?? '';
    // a run = consecutive sibling elements with the same key (the item and its source line)
    const run: Element[] = [first];
    for (let n = first.nextElementSibling; n && n.getAttribute(DD_ATTR) === key; n = n.nextElementSibling) run.push(n);
    run.forEach((e) => seen.add(e));
    const rep = replacements.get(key);
    if (!rep) { skipped++; continue; }
    const hadSource = run.some((e) => e.classList.contains(DD_SRC_CLASS));
    const holder = doc.createElement('div');
    if (rep.kind === 'chart') {
      const img = document.createElement('img');
      img.className = 'wd-chart';
      o.setChart(img, rep.spec);
      img.style.maxWidth = '100%';
      holder.innerHTML = `<p>${img.outerHTML}</p>`;
    } else {
      holder.innerHTML = rep.html;
    }
    const src = hadSource ? o.source?.(key) : null;
    if (src) holder.insertAdjacentHTML('beforeend', src);
    for (const el of Array.from(holder.children)) el.setAttribute(DD_ATTR, key);
    for (const el of Array.from(holder.children)) first.before(el);
    run.forEach((e) => e.remove());
    refreshed++;
  }
  return { html: doc.body.innerHTML, refreshed, skipped };
}
