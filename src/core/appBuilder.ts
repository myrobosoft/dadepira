// Turns an app (page of blocks + data sources) into the HTML that runs it: the same file is exported for
// 'static' apps and shown in the designer iframe (edit mode) and for running 'live' apps.
import { APP_CSS, APP_JS } from './appRuntime';
import { maskExample } from './inputMask';
import { BLOCK_GROUPS, BLOCK_INFO, eachBlock, hasMacro, pageEntries, usedSources } from './appPage';
import { fillTemplate } from './forms';
import { libraryCode } from './udf';
import { sanitizeHtml } from './sanitizeHtml';
import { diagramSvg } from './diagram';
import { shapeSvgMarkup } from './shapes';
import type { ShapeStyle } from './shapes';
import { detectType } from './typeDetect';
import type { AppDef, Block, Cell, Form, QueryResult, Relation, Table } from './types';

export { APP_DEFAULT_ACCENT, emptyApp, migrateApp } from './appPage';

/** One data source as the app sees it. */
export interface AppData {
  name: string;
  cols: string[];
  types: string[];
  rows: Cell[][];
  /** For foreign-key columns: [key, label] pairs of the related table, so the app shows names instead of ids. */
  look?: Record<string, [string, string][]>;
  /** Column descriptions from the table design; the entry form shows them as a hint under the field. */
  notes?: Record<string, string>;
  /** Input masks from the table design: the entry form formats the text while typing and shows the example as a hint. */
  masks?: Record<string, { m: string; e: string }>;
}

const NAMEISH = /(name|title|label|نام|عنوان)/i;

/** Lookups for the columns of `t` that point to another table through a project relation. */
export function lookupsFor(t: Table, tables: Table[], relations: Relation[]): Record<string, [string, string][]> {
  const out: Record<string, [string, string][]> = {};
  for (const rel of relations) {
    if (rel.fromTable !== t.name || !t.columns.some((c) => c.name === rel.fromColumn)) continue;
    const target = tables.find((x) => x.name === rel.toTable);
    if (!target) continue;
    const ki = target.columns.findIndex((c) => c.name === rel.toColumn);
    if (ki < 0) continue;
    const texts = target.columns.map((c, i) => ({ c, i })).filter((x) => x.i !== ki && x.c.type === 'text');
    const li = (texts.find((x) => NAMEISH.test(x.c.name)) ?? texts[0])?.i;
    if (li === undefined) continue;
    const pairs: [string, string][] = [];
    for (const r of target.rows.slice(0, 5000)) {
      if (r[ki] === null || r[ki] === undefined) continue;
      pairs.push([String(r[ki]), r[li] === null || r[li] === undefined ? String(r[ki]) : String(r[li])]);
    }
    out[rel.fromColumn] = pairs;
  }
  return out;
}

export function tableToData(name: string, t: Table, ctx?: { tables: Table[]; relations: Relation[] }): AppData {
  const d: AppData = { name, cols: t.columns.map((c) => c.name), types: t.columns.map((c) => c.type), rows: t.rows };
  if (ctx) {
    const look = lookupsFor(t, ctx.tables, ctx.relations);
    if (Object.keys(look).length) d.look = look;
  }
  const notes: Record<string, string> = {};
  for (const c of t.columns) if (c.spec?.note?.trim()) notes[c.name] = c.spec.note.trim();
  if (Object.keys(notes).length) d.notes = notes;
  const masks: Record<string, { m: string; e: string }> = {};
  for (const c of t.columns) if (c.spec?.mask?.trim() && c.type === 'text') masks[c.name] = { m: c.spec.mask, e: maskExample(c.spec.mask) };
  if (Object.keys(masks).length) d.masks = masks;
  return d;
}

export function resultToData(name: string, r: QueryResult): AppData {
  const types = r.columns.map((_, i) => {
    const vals = r.rows.slice(0, 200).map((x) => x[i]).filter((v) => v !== null && v !== undefined && v !== '');
    if (vals.length > 0 && vals.every((v) => typeof v === 'number')) return vals.every((v) => Number.isInteger(v)) ? 'integer' : 'real';
    if (vals.length > 0 && vals.every((v) => typeof v === 'string')) {
      const d = detectType(vals as string[]);
      if (d === 'image' || d === 'jdate') return d;
    }
    return 'text';
  });
  return { name, cols: r.columns, types, rows: r.rows };
}

/** Escapes JSON so it can sit inside a <script> element. */
export function safeJson(v: unknown): string {
  return JSON.stringify(v).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export interface BuildInput {
  app: AppDef;
  data: Record<string, AppData>;
  forms?: Form[];
  /** designer mode: blocks are selectable, links are inert */
  edit?: boolean;
  /** runs inside DadePira and may write to the tables */
  live?: boolean;
  date?: string;
  /** designer: id of the page being edited (highlighted in the page tabs) */
  curPage?: string;
  /** shown on a (scaled) slide: native pop-ups would be misplaced, so drop-downs are drawn inside the page */
  slide?: boolean;
}

/** The configuration object the runtime renders. Only sources that blocks use are included. */
export function buildConfig(input: BuildInput) {
  const { app, data } = input;
  const used = usedSources(app.page, (app.sources ?? []).map((x) => x.id));
  const sources: Record<string, AppData> = {};
  for (const id of used) {
    const def = (app.sources ?? []).find((x) => x.id === id);
    if (data[id]) sources[id] = { ...data[id], ref: def?.ref, kind: def?.kind } as AppData;
  }
  const det: Record<string, string[]> = {};
  const date = input.date ?? new Date().toLocaleDateString(app.lang === 'fa' ? 'fa-IR' : 'en-GB');
  eachBlock(app.page, (b: Block) => {
    if (b.type !== 'records' || b.p.detail !== 'form' || !b.p.formId) return;
    const f = input.forms?.find((x) => x.id === b.p.formId);
    const s = sources[String(b.p.source)];
    if (!f || !s) return;
    det[b.id] = s.rows.map((r, i) => sanitizeHtml(fillTemplate(f.html, s.cols, r, { index: i, total: s.rows.length, date })));
  });
  const labels: Record<string, string> = { header: app.lang === 'fa' ? 'هدر' : 'Header', body: app.lang === 'fa' ? 'بدنه' : 'Body', footer: app.lang === 'fa' ? 'فوتر' : 'Footer' };
  for (const [k, v] of Object.entries(BLOCK_INFO)) labels[k] = app.lang === 'fa' ? v[1] : v[0];
  // Flowcharts are drawn here (not in the page script) in the app's own colour variables.
  const svgs: Record<string, string> = {};
  eachBlock(app.page, (b: Block) => {
    if (b.type === 'shape') {
      const w = Math.max(20, Math.min(1400, +b.p.width || 320));
      const h = Math.max(8, Math.min(1000, +b.p.height || 180));
      svgs[b.id] = shapeSvgMarkup({ type: b.p.type, fill: String(b.p.fill ?? 'var(--accent)'), stroke: String(b.p.stroke ?? 'none'), strokeW: +b.p.strokeW || 0, opacity: b.p.opacity === undefined ? 1 : +b.p.opacity, dash: b.p.dash, rotate: +b.p.rotate || 0, shadow: !!b.p.shadow, text: b.p.text ? String(b.p.text) : undefined, textColor: b.p.textColor ? String(b.p.textColor) : undefined, textSize: +b.p.textSize || 24, bold: !!b.p.bold, fx: b.p.fx, fill2: b.p.fill2 ? String(b.p.fill2) : undefined, angle: b.p.angle === undefined ? undefined : +b.p.angle, metal: b.p.metal, fillAlpha: b.p.fillAlpha === undefined ? undefined : +b.p.fillAlpha } as ShapeStyle, w, h);
      return;
    }
    if (b.type !== 'diagram') return;
    svgs[b.id] = diagramSvg(String(b.p.code ?? ''), { node: 'var(--surface2)', stroke: 'var(--text3)', text: 'var(--text)', line: 'var(--text3)', accent: 'var(--accent)', bg: 'var(--surface)' }, 'inherit').svg;
  });
  const pageList = pageEntries(app.page, app.lang);
  const palette = BLOCK_GROUPS.map((g) => [app.lang === 'fa' ? g[1] : g[0], g[2].map((t) => [t, app.lang === 'fa' ? BLOCK_INFO[t][1] : BLOCK_INFO[t][0], BLOCK_INFO[t][2]])]);
  // the project's shared library (helper functions) is available to button / code-block macros
  let anyMacro = false;
  eachBlock(app.page, (b: Block) => { if (hasMacro(b)) anyMacro = true; });
  const lib = anyMacro ? libraryCode() : '';
  return { lang: app.lang, mode: app.mode, lib, palette, pageList, curPage: input.curPage, edit: !!input.edit, live: !!input.live, slide: !!input.slide, page: app.page, sources, det, svgs, labels };
}

const APP_CSP = "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; form-action 'none'; base-uri 'none'";

/** The complete HTML file of the app. */
export function buildAppHtml(input: BuildInput): string {
  const { app } = input;
  const cfg = buildConfig(input);
  const title = app.name;
  return [
    '<!doctype html>',
    `<html lang="${app.lang}" dir="${app.lang === 'fa' ? 'rtl' : 'ltr'}" data-theme="${app.page.style.theme}">`,
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">',
    '<meta name="color-scheme" content="light dark">',
    '<meta name="generator" content="DadePira">',
    // Macros run inside this page: no network of any kind, only inline script and data/blob images.
    `<meta http-equiv="Content-Security-Policy" content="${APP_CSP}">`,
    `<title>${esc(title)}</title>`,
    `<style>${APP_CSS.replace(/<\/style/gi, '<\\/style')}</style>`,
    '<style id="dd-app-css"></style>',
    '</head>',
    '<body>',
    '<div id="app"></div>',
    `<script id="dd-app-data" type="application/json">${safeJson(cfg)}</script>`,
    `<script>${APP_JS.replace(/<\/script/gi, '<\\/script')}</script>`,
    '</body>',
    '</html>',
  ].join('\n');
}

/** Rough size of an exported file, to warn before exporting something huge. */
export function estimateAppBytes(app: AppDef, data: Record<string, AppData>): number {
  let n = APP_CSS.length + APP_JS.length + JSON.stringify(app.page).length;
  for (const id of usedSources(app.page, (app.sources ?? []).map((x) => x.id))) {
    const d = data[id];
    if (!d) continue;
    for (const r of d.rows) for (const v of r) n += v === null ? 4 : String(v).length + 3;
  }
  return n;
}
