import type { Rect } from './a1';
import { colName, parseCellRef } from './a1';
import { fitOf } from './sheet';
import type { PageSetup, Sheet } from './sheet';
import type { SheetTable } from './tables';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const unesc = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
export const attrs = (s: string): Record<string, string> => {
  const o: Record<string, string> = {};
  for (const m of s.matchAll(/([\w:.-]+)\s*=\s*"([^"]*)"/g)) o[m[1]] = unesc(m[2]);
  return o;
};

// ---------------------------------------------------------------------------------------------- outline groups

/** Outline level (0 = none) of every row / column covered by a group. */
export function outlineLevels(sh: Sheet, axis: 'row' | 'col'): Map<number, number> {
  const m = new Map<number, number>();
  for (const g of sh.groups ?? []) {
    if (g.axis !== axis) continue;
    const a = axis === 'row' ? g.rect.r1 : g.rect.c1;
    const b = axis === 'row' ? g.rect.r2 : g.rect.c2;
    for (let i = a; i <= Math.min(b, a + 5000); i++) m.set(i, Math.min(7, (m.get(i) ?? 0) + 1));
  }
  return m;
}

/** Rebuilds groups from per-row / per-column outline levels. */
export function groupsFromLevels(levels: Map<number, number>, axis: 'row' | 'col'): NonNullable<Sheet['groups']> {
  const out: NonNullable<Sheet['groups']> = [];
  const max = Math.max(0, ...levels.values());
  const keys = [...levels.keys()].sort((a, b) => a - b);
  for (let L = 1; L <= max; L++) {
    let start = -1;
    let prev = -2;
    const flush = () => {
      if (start >= 0) out.push({ axis, rect: axis === 'row' ? { r1: start, r2: prev, c1: 0, c2: 0 } : { r1: 0, r2: 0, c1: start, c2: prev } });
    };
    for (const k of keys) {
      if ((levels.get(k) ?? 0) < L) continue;
      if (k !== prev + 1) { flush(); start = k; }
      prev = k;
    }
    flush();
  }
  return out;
}

// ---------------------------------------------------------------------------------------------- page setup

const PAPER_CODE: Record<string, number> = { A4: 9, A3: 8, A5: 11, Letter: 1, Legal: 5 };
const CODE_PAPER: Record<number, PageSetup['paper']> = { 8: 'A3', 11: 'A5', 1: 'Letter', 5: 'Legal' };

const hfOut = (t: string) =>
  t.replace(/&N/g, '\u0001A').replace(/&D/g, '\u0001D').replace(/&/g, '&&').replace(/\{pages\}/g, '&N').replace(/\{page\}/g, '&P').replace(/\u0001A/g, '&A').replace(/\u0001D/g, '&D');
const hfIn = (t: string) => {
  const c = /&C([\s\S]*?)(?=&[LR]|$)/.exec(t)?.[1] ?? (/^&[LR]/.test(t) ? '' : t);
  return c
    .replace(/&"[^"]*"/g, '')
    .replace(/&\d+/g, '')
    .replace(/&&/g, '\u0001')
    .replace(/&N/g, '{pages}')
    .replace(/&P/g, '{page}')
    .replace(/&A/g, '\u0002')
    .replace(/&D/g, '\u0003')
    .replace(/&[A-Za-z]/g, '')
    .replace(/\u0002/g, '&N')
    .replace(/\u0003/g, '&D')
    .replace(/\u0001/g, '&');
};

/** Pieces of a worksheet that describe printing, in schema order. */
export function pageXml(sh: Sheet): { sheetPr: string; beforeMargins: string; margins: string; after: string } {
  const p = sh.page ?? {};
  const fit = fitOf(p);
  const m = p.margin === 'narrow' ? { lr: 0.25, tb: 0.75 } : p.margin === 'wide' ? { lr: 1, tb: 1 } : { lr: 0.7, tb: 0.75 };
  const po = [p.center ? ' horizontalCentered="1"' : '', p.headings ? ' headings="1"' : '', p.grid ? ' gridLines="1"' : ''].join('');
  const ps = `<pageSetup${p.paper ? ` paperSize="${PAPER_CODE[p.paper]}"` : ' paperSize="9"'}${fit ? '' : p.scale ? ` scale="${Math.round(p.scale)}"` : ''}${fit ? ` fitToWidth="${fit.w}" fitToHeight="${fit.h}"` : ''} orientation="${p.orient ?? 'portrait'}"/>`;
  const hf = p.header || p.footer ? `<headerFooter>${p.header ? `<oddHeader>${esc('&C' + hfOut(p.header))}</oddHeader>` : ''}${p.footer ? `<oddFooter>${esc('&C' + hfOut(p.footer))}</oddFooter>` : ''}</headerFooter>` : '';
  const br = p.breaks?.length ? `<rowBreaks count="${p.breaks.length}" manualBreakCount="${p.breaks.length}">${p.breaks.map((r) => `<brk id="${r}" max="16383" man="1"/>`).join('')}</rowBreaks>` : '';
  return {
    sheetPr: `<sheetPr>${sh.tabColor && /^#[0-9a-f]{6}$/i.test(sh.tabColor) ? `<tabColor rgb="FF${sh.tabColor.slice(1).toUpperCase()}"/>` : ''}${sh.groups?.length ? '<outlinePr summaryBelow="1"/>' : ''}${fit ? '<pageSetUpPr fitToPage="1"/>' : ''}</sheetPr>`,
    beforeMargins: po ? `<printOptions${po}/>` : '',
    margins: `<pageMargins left="${m.lr}" right="${m.lr}" top="${m.tb}" bottom="${m.tb}" header="0.3" footer="0.3"/>`,
    after: ps + hf + br,
  };
}

export function parsePage(xml: string): PageSetup | undefined {
  const p: PageSetup = {};
  const ps = /<pageSetup\b[^>]*>/.exec(xml)?.[0];
  if (ps) {
    const a = attrs(ps);
    if (a.orientation === 'landscape') p.orient = 'landscape';
    const paper = CODE_PAPER[+(a.paperSize ?? 9)];
    if (paper) p.paper = paper;
    if (a.scale && +a.scale !== 100) p.scale = Math.max(10, Math.min(400, +a.scale));
  }
  if (/<pageSetUpPr\b[^>]*fitToPage="(1|true)"/.test(xml)) {
    const ps2 = /<pageSetup\b[^>]*>/.exec(xml)?.[0] ?? '';
    const a2 = attrs(ps2);
    const fw = a2.fitToWidth === undefined ? 1 : Math.max(0, Math.min(99, +a2.fitToWidth || 0));
    const fh = a2.fitToHeight === undefined ? 1 : Math.max(0, Math.min(99, +a2.fitToHeight || 0));
    if (fw || fh) { p.fitW = fw; p.fitH = fh; }
    delete p.scale;
  }
  const po = /<printOptions\b[^>]*>/.exec(xml)?.[0] ?? '';
  if (/horizontalCentered="(1|true)"/.test(po)) p.center = true;
  if (/headings="(1|true)"/.test(po)) p.headings = true;
  if (/gridLines="(1|true)"/.test(po)) p.grid = true;
  const pm = /<pageMargins\b[^>]*>/.exec(xml)?.[0];
  if (pm) {
    const l = +(attrs(pm).left ?? 0.7);
    if (l <= 0.35) p.margin = 'narrow';
    else if (l >= 0.9) p.margin = 'wide';
  }
  const h = /<oddHeader>([\s\S]*?)<\/oddHeader>/.exec(xml)?.[1];
  const f = /<oddFooter>([\s\S]*?)<\/oddFooter>/.exec(xml)?.[1];
  if (h) p.header = hfIn(unesc(h));
  if (f) p.footer = hfIn(unesc(f));
  const br = [...xml.matchAll(/<brk\b[^>]*>/g)].map((m) => attrs(m[0])).filter((a) => a.man === '1' || a.man === 'true').map((a) => +a.id);
  if (br.length) p.breaks = br;
  return Object.keys(p).length ? p : undefined;
}

// ---------------------------------------------------------------------------------------------- tables

const STYLE_OUT: Record<SheetTable['style'], string> = { blue: 'TableStyleMedium2', orange: 'TableStyleMedium3', gray: 'TableStyleMedium4', green: 'TableStyleMedium7', plain: 'TableStyleLight1' };
const STYLE_IN: Record<string, SheetTable['style']> = { TableStyleMedium2: 'blue', TableStyleMedium3: 'orange', TableStyleMedium4: 'gray', TableStyleMedium7: 'green', TableStyleLight1: 'plain', TableStyleMedium9: 'blue', TableStyleMedium1: 'gray', TableStyleLight9: 'blue', TableStyleMedium6: 'blue', TableStyleMedium5: 'orange' };
const refOf = (r: Rect) => `${colName(r.c1)}${r.r1 + 1}:${colName(r.c2)}${r.r2 + 1}`;

/** table part XML; null when the headers are not plain unique text (Excel would "repair" the file). */
export function tableXml(sh: Sheet, t: SheetTable, id: number, headers: string[], withFilter: boolean): string | null {
  const seen = new Set<string>();
  for (const h of headers) {
    if (!h || h[0] === '=' || !isNaN(Number(h)) || seen.has(h.toLowerCase())) return null;
    seen.add(h.toLowerCase());
  }
  void sh;
  const cols = headers.map((h, i) => `<tableColumn id="${i + 1}" name="${esc(h)}"${t.total ? (i === 0 ? ' totalsRowLabel="Total"' : ' totalsRowFunction="none"') : ''}/>`).join('');
  const body: Rect = { ...t.rect };
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><table xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" id="${id}" name="${esc(t.name)}" displayName="${esc(t.name)}" ref="${refOf(body)}"${t.total ? ' totalsRowCount="1"' : ' totalsRowShown="0"'}>${withFilter ? `<autoFilter ref="${refOf({ ...body, r2: t.total ? body.r2 - 1 : body.r2 })}"/>` : ''}<tableColumns count="${headers.length}">${cols}</tableColumns><tableStyleInfo name="${STYLE_OUT[t.style]}" showFirstColumn="0" showLastColumn="0" showRowStripes="${t.banded ? 1 : 0}" showColumnStripes="0"/></table>`;
}

export function parseTable(xml: string): SheetTable | null {
  const head = /<table\b[^>]*>/.exec(xml)?.[0];
  if (!head) return null;
  const a = attrs(head);
  const ref = (a.ref ?? '').split(':');
  const p = parseCellRef(ref[0].replace(/\$/g, ''));
  const q = parseCellRef((ref[1] ?? ref[0]).replace(/\$/g, ''));
  if (!p || !q || q.r <= p.r || !(a.displayName ?? a.name)) return null;
  if (a.headerRowCount === '0') return null;
  const si = /<tableStyleInfo\b[^>]*>/.exec(xml)?.[0] ?? '';
  const sa = attrs(si);
  return {
    name: (a.displayName ?? a.name).replace(/[^\w.؀-ۿ]/g, '_'),
    rect: { r1: p.r, c1: p.c, r2: q.r, c2: q.c },
    style: STYLE_IN[sa.name ?? ''] ?? 'blue',
    banded: sa.showRowStripes !== '0' && sa.showRowStripes !== 'false',
    total: +(a.totalsRowCount ?? 0) > 0,
  };
}

// ---------------------------------------------------------------------------------------------- defined names

const qSheet = (n: string) => (/^[A-Za-z_][A-Za-z0-9_]*$/.test(n) ? n : `'${n.replace(/'/g, "''")}'`);
export const printAreaName = (sheetName: string, r: Rect) => `${qSheet(sheetName)}!$${colName(r.c1)}$${r.r1 + 1}:$${colName(r.c2)}$${r.r2 + 1}`;
export const printTitlesName = (sheetName: string, rows: { r1: number; r2: number } | null, cols: { c1: number; c2: number } | null) =>
  [cols ? `${qSheet(sheetName)}!$${colName(cols.c1)}:$${colName(cols.c2)}` : '', rows ? `${qSheet(sheetName)}!$${rows.r1 + 1}:$${rows.r2 + 1}` : ''].filter(Boolean).join(',');
export { esc as xmlEsc, unesc as xmlUnesc };
