// Builds app pages out of an existing dashboard or presentation, so an app can have dashboard and slide pages.
// The charts are re-drawn by the app's own runtime from the same saved queries (copied into the app as sources).
import { newBlock } from './appPage';
import type { AppSource, Block, BlockProps, Dashboard, Lang, Presentation, QueryDef, Slide, Widget } from './types';

export interface Built {
  blocks: Block[];
  sources: AppSource[];
}

function sourceOf(sources: AppSource[], q: QueryDef): string {
  const have = sources.find((s) => s.kind === 'query' && s.ref === q.id);
  if (have) return have.id;
  let n = sources.length + 1;
  while (sources.some((s) => s.id === `s${n}`)) n++;
  const id = `s${n}`;
  sources.push({ id, name: q.name, kind: 'query', ref: q.id });
  return id;
}

const KIND: Record<string, string> = { column: 'bar', bar: 'hbar', line: 'line', area: 'area', pie: 'pie', radar: 'radar', waterfall: 'waterfall', combo: 'bar', funnel: 'hbar', histogram: 'bar', treemap: 'hbar', scatter: 'bar', heatmap: 'bar', box: 'bar' };

export function widgetBlock(w: Widget, queries: QueryDef[], sources: AppSource[], lang: Lang): Block | null {
  const mk = (type: Parameters<typeof newBlock>[0], src: string, p: BlockProps): Block => {
    const b = newBlock(type, src, lang);
    b.p = { ...b.p, ...p };
    return b;
  };
  if (w.type === 'shape') return null;
  if (w.type === 'note' || w.type === 'diagram') return mk('callout', '', { title: w.title, text: w.text ?? '', tone: 'info' });
  const q = queries.find((x) => x.id === w.queryId);
  if (!q) return null;
  const src = sourceOf(sources, q);
  const op = w.agg === 'count' ? 'count' : w.agg;
  const y = w.y[0] ?? '';
  switch (w.type) {
    case 'kpi':
      return mk('stats', src, { label: w.title, op: y ? op : 'count', col: y });
    case 'gauge':
      return mk('progress', src, { label: w.title, op: y ? op : 'count', col: y, target: w.target ?? 100 });
    case 'table':
    case 'pivot':
    case 'gantt':
      return mk('records', src, { layout: 'table', pageSize: 10 });
    default:
      return mk('chart', src, { kind: KIND[w.type] ?? 'bar', title: w.title, xCol: w.x, yCol: y, op: y && op !== 'count' ? op : y ? 'sum' : 'count', top: w.limit > 0 ? w.limit : 10, height: 260, sort: w.sort === 'none' ? 'none' : 'value', ...(w.y.length > 1 ? { yCols: w.y.slice(1), stack: w.stacked ? 'stack' : 'none' } : {}) });
  }
}

/** Widgets in reading order, grouped into rows of up to 4 side by side (by their dashboard row). */
function arrange(items: { w: Widget; b: Block }[], lang: Lang): Block[] {
  const sorted = [...items].sort((a, c) => a.w.rect.y - c.w.rect.y || a.w.rect.x - c.w.rect.x);
  const out: Block[] = [];
  let i = 0;
  while (i < sorted.length) {
    const row = [sorted[i]];
    while (i + row.length < sorted.length && row.length < 4 && Math.abs(sorted[i + row.length].w.rect.y - row[0].w.rect.y) < 1 && sorted[i + row.length].w.type !== 'table') row.push(sorted[i + row.length]);
    i += row.length;
    if (row.length === 1) out.push(row[0].b);
    else {
      const c = newBlock('columns', '', lang);
      c.p = { ...c.p, n: row.length };
      c.cols = row.map((r) => [r.b]);
      out.push(c);
    }
  }
  return out;
}

export function dashboardBlocks(d: Dashboard, queries: QueryDef[], sources: AppSource[], lang: Lang): Built {
  const added = [...sources];
  const items: { w: Widget; b: Block }[] = [];
  for (const w of d.widgets) {
    const b = widgetBlock(w, queries, added, lang);
    if (b) items.push({ w, b });
  }
  const h = newBlock('heading', '', lang);
  h.p = { ...h.p, text: d.name, level: 'h2' };
  return { blocks: [h, ...arrange(items, lang)], sources: added };
}

function slideTitle(sl: Slide, n: number): string {
  const t = sl.elements.find((e) => e.kind === 'text' && e.role === 'title') ?? sl.elements.find((e) => e.kind === 'text');
  const txt = t && t.kind === 'text' ? t.text.replace(/\s+/g, ' ').trim() : '';
  return (txt || String(n)).slice(0, 28);
}

/** Every slide becomes a tab: titles and texts as headings/paragraphs, charts re-drawn, flowcharts kept. */
export function presentationBlocks(p: Presentation, dashboards: Dashboard[], queries: QueryDef[], sources: AppSource[], lang: Lang): Built {
  const added = [...sources];
  const tabs = newBlock('tabs', '', lang);
  const cols: Block[][] = [];
  const titles: string[] = [];
  p.slides.forEach((sl, i) => {
    titles.push(slideTitle(sl, i + 1));
    const blocks: Block[] = [];
    const els = [...sl.elements].sort((a, c) => a.rect.y - c.rect.y || a.rect.x - c.rect.x);
    for (const e of els) {
      if (e.kind === 'text') {
        if (!e.text.trim()) continue;
        if (e.role === 'title') {
          const h = newBlock('heading', '', lang);
          h.p = { ...h.p, text: e.text, level: i === 0 ? 'h1' : 'h2', align: e.align };
          blocks.push(h);
        } else {
          const t = newBlock('text', '', lang);
          t.p = { ...t.p, text: e.text, align: e.align, size: e.role === 'subtitle' ? 'l' : e.color === 'muted' ? 's' : 'm' };
          blocks.push(t);
        }
      } else if (e.kind === 'chart') {
        const w = dashboards.find((d) => d.id === e.dashboardId)?.widgets.find((x) => x.id === e.widgetId);
        const b = w ? widgetBlock(w, queries, added, lang) : null;
        if (b) blocks.push(b);
      } else if (e.kind === 'diagram') {
        const g = newBlock('diagram', '', lang);
        g.p = { ...g.p, code: e.code };
        blocks.push(g);
      }
    }
    cols.push(blocks);
  });
  if (!cols.length) {
    cols.push([]);
    titles.push('1');
  }
  tabs.p = { ...tabs.p, titles: titles.join('\n') };
  tabs.cols = cols;
  const h = newBlock('heading', '', lang);
  h.p = { ...h.p, text: p.name, level: 'h2' };
  return { blocks: [h, tabs], sources: added };
}
