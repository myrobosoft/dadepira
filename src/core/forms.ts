// Forms = mail-merge. A template (rich text from the word editor) contains placeholders that are filled from one
// record (row) of a saved query:
//   {{column}}          the value
//   {{?column}}         a checkbox, checked when the value is "true" (true / 1 / yes / بله ...)
//   {{?column=value}}   a checkbox, checked when the value equals `value` (case-insensitive)
//   {{#}} {{total}} {{date}}   record number, number of records, today's date
// Extra queries (Form.sources) are used as {{alias.column}} (first matching row) and repeated with
//   {{#each alias}} ... {{/each}}   a block repeated for every matching row
//   a table row containing {{#each alias}} (no closing tag) is repeated for every matching row
import { isErr } from './a1';
import type { Res } from './formula';
import { hasUdf, udfCall } from './udf';
import { isImageData } from './typeDetect';
import type { Cell, FormSource, QueryResult } from './types';

const TRUE_WORDS = new Set(['true', 't', 'yes', 'y', '1', 'on', 'x', '✓', '✔', 'بله', 'آری', 'درست', 'صحیح', 'فعال']);

/** Whether a cell counts as "true" for a checkbox. */
export function isTruthy(v: Cell | undefined): boolean {
  if (v === null || v === undefined) return false;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  return TRUE_WORDS.has(v.trim().toLowerCase());
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function decodeEntities(s: string): string {
  return s.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
}

// A placeholder may have been split by formatting tags (bold half-way...), so tags inside the braces are ignored.
const PLACEHOLDER = /\{\{((?:[^{}<]|<[^>]*>)+?)\}\}/g;

export interface Placeholder {
  raw: string;
  kind: 'field' | 'check' | 'special';
  /** Column name or special keyword. */
  name: string;
  /** For `?col=value`. */
  equals?: string;
}

export function parsePlaceholder(inner: string): Placeholder {
  const text = decodeEntities(inner.replace(/<[^>]*>/g, '')).trim();
  if (text.startsWith('?')) {
    const body = text.slice(1).trim();
    const eq = body.indexOf('=');
    return eq < 0 ? { raw: text, kind: 'check', name: body } : { raw: text, kind: 'check', name: body.slice(0, eq).trim(), equals: body.slice(eq + 1).trim() };
  }
  if (text === '#' || text === 'total' || text === 'date' || /^#each\s/i.test(text) || text === '/each') return { raw: text, kind: 'special', name: text };
  return { raw: text, kind: 'field', name: text };
}

/** `TAX(price, 0.1)` where TAX is a custom function: its name and raw argument texts. */
export function parseCall(text: string): { name: string; args: string[] } | null {
  const m = /^([A-Za-z_][A-Za-z0-9_]*)\s*\(([\s\S]*)\)$/.exec(text.trim());
  if (!m || !hasUdf(m[1])) return null;
  const args: string[] = [];
  let cur = '';
  let q = '';
  for (const ch of m[2]) {
    if (q) { cur += ch; if (ch === q) q = ''; }
    else if (ch === '"' || ch === "'") { q = ch; cur += ch; }
    else if (ch === ',') { args.push(cur.trim()); cur = ''; }
    else cur += ch;
  }
  if (cur.trim() !== '' || args.length) args.push(cur.trim());
  return { name: m[1].toUpperCase(), args };
}

function literalArg(a: string): number | string | boolean | null | undefined {
  if (/^-?\d+(\.\d+)?$/.test(a)) return parseFloat(a);
  if (/^(["']).*\1$/.test(a)) return a.slice(1, -1);
  if (/^true$/i.test(a)) return true;
  if (/^false$/i.test(a)) return false;
  return undefined;
}

export function listPlaceholders(html: string): Placeholder[] {
  const out: Placeholder[] = [];
  for (const m of html.matchAll(PLACEHOLDER)) out.push(parsePlaceholder(m[1]));
  return out;
}

/** Placeholders whose column does not exist in the data source (for a warning in the editor). */
export function unknownFields(html: string, columns: string[], sources: Record<string, string[]> = {}): string[] {
  const known = new Set(columns.map((c) => c.toLowerCase()));
  const all = new Set<string>();
  for (const cols of Object.values(sources)) for (const c of cols) all.add(c.toLowerCase());
  const bad = new Set<string>();
  for (const p of listPlaceholders(html)) {
    if (p.kind === 'special') {
      const m = /^#each\s+(.+)$/i.exec(p.name);
      if (m && !(m[1].trim().toLowerCase() in sources)) bad.add(p.name);
      continue;
    }
    const call = p.kind === 'field' ? parseCall(p.name) : null;
    if (call) {
      for (const a of call.args) if (literalArg(a) === undefined && a !== '' && !known.has(a.toLowerCase()) && !all.has(a.toLowerCase()) && a.indexOf('.') < 0) bad.add(a);
      continue;
    }
    const dot = p.name.indexOf('.');
    if (dot > 0) {
      const alias = p.name.slice(0, dot).toLowerCase();
      const col = p.name.slice(dot + 1).trim().toLowerCase();
      if (known.has(p.name.toLowerCase())) continue;
      if (!(alias in sources) || !sources[alias].some((c) => c.toLowerCase() === col)) bad.add(p.name);
    } else if (!known.has(p.name.toLowerCase()) && !all.has(p.name.toLowerCase())) bad.add(p.name);
  }
  return [...bad];
}

export interface SourceData {
  columns: string[];
  rows: Cell[][];
}

const norm = (v: Cell | undefined) => (v === null || v === undefined ? '' : String(v).trim().toLowerCase());

/** The rows of every extra source that belong to one main record, keyed by lower-case alias. */
export function resolveSources(sources: FormSource[] | undefined, get: (queryId: string) => QueryResult | undefined, mainColumns: string[], mainRow: Cell[]): Record<string, SourceData> {
  const out: Record<string, SourceData> = {};
  for (const src of sources ?? []) {
    const alias = src.alias.trim().toLowerCase();
    const res = src.queryId ? get(src.queryId) : undefined;
    if (!alias || !res) continue;
    let rows = res.rows;
    if (src.mainCol && src.col) {
      const mi = mainColumns.findIndex((c) => c.toLowerCase() === src.mainCol!.toLowerCase());
      const ci = res.columns.findIndex((c) => c.toLowerCase() === src.col!.toLowerCase());
      if (mi >= 0 && ci >= 0) {
        const key = norm(mainRow[mi]);
        rows = res.rows.filter((r) => norm(r[ci]) === key);
      }
    }
    out[alias] = { columns: res.columns, rows };
  }
  return out;
}

export interface FillContext {
  index: number; // 0-based
  total: number;
  date: string;
  checked?: string;
  unchecked?: string;
  sources?: Record<string, SourceData>;
}

const box = (on: boolean, glyphs: { c: string; u: string }) =>
  `<span class="fm-check${on ? ' on' : ''}" style="font-family:'Segoe UI Symbol','Noto Sans Symbols 2','DejaVu Sans',sans-serif;font-size:1.15em;line-height:1">${on ? glyphs.c : glyphs.u}</span>`;

interface Local {
  alias: string;
  columns: string[];
  row: Cell[];
}

const missing = (name: string) => `<span class="fm-missing" style="background:#fde2e2;color:#b42318">⟦${escapeHtml(name)}⟧</span>`;

function expandEach(html: string, ctx: FillContext, render: (inner: string, local: Local) => string): string {
  const src = ctx.sources ?? {};
  const rowsOf = (alias: string) => src[alias.trim().toLowerCase()];
  // block form: {{#each a}} ... {{/each}}
  let out = html.replace(/\{\{#each\s+([^{}<]+?)\s*\}\}([\s\S]*?)\{\{\/each\}\}/gi, (_m, alias: string, inner: string) => {
    const d = rowsOf(alias);
    if (!d) return missing(`#each ${alias}`);
    return d.rows.map((r) => render(inner, { alias: alias.trim().toLowerCase(), columns: d.columns, row: r })).join('');
  });
  // row form: a <tr> that holds a lone {{#each a}} marker is repeated
  out = out.replace(/<tr\b[^>]*>(?:(?!<\/tr>)[\s\S])*?\{\{#each\s+([^{}<]+?)\s*\}\}[\s\S]*?<\/tr>/gi, (m, alias: string) => {
    const d = rowsOf(alias);
    const clean = m.replace(/\{\{#each\s+[^{}<]+?\s*\}\}/gi, '');
    if (!d) return clean;
    return d.rows.map((r) => render(clean, { alias: alias.trim().toLowerCase(), columns: d.columns, row: r })).join('');
  });
  return out;
}

/** Fills one record into the template. Unknown fields are marked so they are easy to spot. */
export function fillTemplate(html: string, columns: string[], row: Cell[], ctx: FillContext, local?: Local): string {
  const idx = new Map(columns.map((c, i) => [c.toLowerCase(), i]));
  const glyphs = { c: ctx.checked ?? '☑', u: ctx.unchecked ?? '☐' };
  const src = ctx.sources ?? {};
  const find = (name: string): { ok: boolean; v: Cell } => {
    const lname = name.toLowerCase();
    const dot = name.indexOf('.');
    if (dot > 0 && !idx.has(lname)) {
      const alias = lname.slice(0, dot);
      const col = lname.slice(dot + 1).trim();
      if (local && local.alias === alias) {
        const i = local.columns.findIndex((c) => c.toLowerCase() === col);
        return i < 0 ? { ok: false, v: null } : { ok: true, v: local.row[i] ?? null };
      }
      const d = src[alias];
      if (!d) return { ok: false, v: null };
      const i = d.columns.findIndex((c) => c.toLowerCase() === col);
      return i < 0 ? { ok: false, v: null } : { ok: true, v: d.rows[0]?.[i] ?? null };
    }
    if (local) {
      const li = local.columns.findIndex((c) => c.toLowerCase() === lname);
      if (li >= 0) return { ok: true, v: local.row[li] ?? null };
    }
    const i = idx.get(lname);
    return i === undefined ? { ok: false, v: null } : { ok: true, v: row[i] ?? null };
  };
  const body = local ? html : expandEach(html, ctx, (inner, loc) => fillTemplate(inner, columns, row, ctx, loc));
  return body.replace(PLACEHOLDER, (_m, inner: string) => {
    const p = parsePlaceholder(inner);
    if (p.kind === 'special') {
      if (p.name === '#') return String(ctx.index + 1);
      if (p.name === 'total') return String(ctx.total);
      if (p.name === 'date') return escapeHtml(ctx.date);
      return '';
    }
    const call = p.kind === 'field' ? parseCall(p.name) : null;
    if (call) {
      const args: Res[] = [];
      for (const a of call.args) {
        const lit = literalArg(a);
        if (lit !== undefined) args.push(lit);
        else {
          const fa = find(a);
          if (!fa.ok) return missing(a);
          args.push(fa.v === null ? null : typeof fa.v === 'boolean' ? fa.v : fa.v);
        }
      }
      const r = udfCall(call.name, args);
      if (isErr(r)) return r.code === '#BUSY!' ? '…' : escapeHtml(r.code);
      const v0 = Array.isArray(r) ? r[0]?.[0] : r;
      return v0 === null || v0 === undefined ? '' : escapeHtml(typeof v0 === 'boolean' ? (v0 ? '✓' : '') : String(v0));
    }
    const f = find(p.name);
    if (!f.ok) return missing(p.name);
    const v = f.v;
    if (p.kind === 'check') {
      const on = p.equals !== undefined ? String(v ?? '').trim().toLowerCase() === p.equals.toLowerCase() : isTruthy(v);
      return box(on, glyphs);
    }
    if (typeof v === 'string' && isImageData(v)) return `<img src="${v}" alt="" style="max-height:120px;max-width:100%;object-fit:contain">`;
    return v === null ? '' : escapeHtml(typeof v === 'boolean' ? (v ? '✓' : '') : String(v));
  });
}

export function fillAll(html: string, result: QueryResult, rows: Cell[][], date: string): string[] {
  return rows.map((r, i) => fillTemplate(html, result.columns, r, { index: i, total: rows.length, date }));
}

/** Rows whose text contains `q` (case-insensitive); empty query keeps all. Returns indices into `rows`. */
export function searchRows(rows: Cell[][], q: string): number[] {
  const needle = q.trim().toLowerCase();
  const out: number[] = [];
  rows.forEach((r, i) => {
    if (needle === '' || r.some((v) => v !== null && String(v).toLowerCase().includes(needle))) out.push(i);
  });
  return out;
}

/** A starter template for the columns of a data source: a title, one line per column, and a checkbox per boolean-ish column. */
export function starterTemplate(title: string, columns: string[], rows: Cell[][]): string {
  const boolish = (ci: number) => {
    const vals = rows.slice(0, 50).map((r) => r[ci]).filter((v) => v !== null && v !== undefined && v !== '');
    return vals.length > 0 && vals.every((v) => typeof v === 'boolean' || (typeof v === 'number' && (v === 0 || v === 1)) || (typeof v === 'string' && TRUE_WORDS.has(v.trim().toLowerCase()) ));
  };
  const lines = columns.map((c, i) => (boolish(i) ? `<p>${escapeHtml(c)}: {{?${c}}}</p>` : `<p><strong>${escapeHtml(c)}:</strong> {{${c}}}</p>`));
  return `<h2>${escapeHtml(title)}</h2>${lines.join('')}`;
}

export type TemplateKind = 'card' | 'invoice' | 'certificate' | 'letter';

/** Ready-made form layouts built from the current columns (and the first extra query for repeating rows). */
export function formTemplate(kind: TemplateKind, title: string, columns: string[], extra: { alias: string; columns: string[] } | null, rtl: boolean): string {
  const E = escapeHtml;
  const L = (en: string, fa: string) => (rtl ? fa : en);
  const first = columns[0] ?? '';
  const rest = columns.slice(1);
  const ph = (c: string) => `{{${c}}}`;
  if (kind === 'card') {
    const rowsHtml = rest.map((c) => `<tr><td style="width:35%;color:#555"><strong>${E(c)}</strong></td><td>${ph(c)}</td></tr>`).join('');
    return `<h1 style="text-align:center">${first ? ph(first) : E(title)}</h1><table style="width:100%;border-collapse:collapse"><tbody>${rowsHtml}</tbody></table><p style="text-align:center;color:#777">{{date}}</p>`;
  }
  if (kind === 'invoice') {
    const src = extra && extra.columns.length > 0 ? extra : null;
    const head = (src ? src.columns : rest.slice(0, 4)).map((c) => `<th style="border:1px solid #999;padding:4px;background:#eee">${E(c)}</th>`).join('');
    const cells = (src ? src.columns : rest.slice(0, 4)).map((c) => `<td style="border:1px solid #999;padding:4px">${src ? `{{${src.alias}.${c}}}` : ph(c)}</td>`).join('');
    const rowTag = src ? `{{#each ${src.alias}}}` : '';
    return `<h1>${E(L('Invoice', 'فاکتور'))} {{#}}</h1><p>${E(L('Date', 'تاریخ'))}: {{date}}</p><p><strong>${first ? ph(first) : ''}</strong></p><table style="width:100%;border-collapse:collapse"><thead><tr>${head}</tr></thead><tbody><tr>${rowTag}${cells}</tr></tbody></table><p><strong>${E(L('Total', 'جمع'))}:</strong> {{total}}</p>`;
  }
  if (kind === 'certificate') {
    return `<h1 style="text-align:center;font-size:32px">${E(L('Certificate of Achievement', 'گواهی‌نامه'))}</h1><p style="text-align:center">${E(L('This is to certify that', 'بدین وسیله گواهی می‌شود که'))}</p><h2 style="text-align:center">${first ? ph(first) : ''}</h2><p style="text-align:center">${rest.slice(0, 2).map(ph).join(' — ')}</p><p style="text-align:center;color:#777">{{date}}</p>`;
  }
  return `<p style="text-align:end">{{date}}</p><p>${E(L('Dear', 'جناب'))} <strong>${first ? ph(first) : ''}</strong>,</p><p>${rest.map((c) => `${E(c)}: ${ph(c)}`).join(' · ')}</p><p>${E(L('Sincerely,', 'با احترام،'))}</p>`;
}
