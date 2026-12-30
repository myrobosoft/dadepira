import { faLetters } from './persianLetters';
// Excel (.xlsx) export and import without any library: a minimal ZIP writer/reader plus the parts of SpreadsheetML we use.
import { colName, isErr, parseCellRef, colIndex } from './a1';
import { expandStructured, tableMap } from './tables';
import { attrs as xAttrs, groupsFromLevels, outlineLevels, pageXml, parsePage, parseTable, printAreaName, printTitlesName, tableXml, xmlUnesc } from './xlsxExtras';
import type { Rect } from './a1';
import { shiftFormula } from './formula';
import { parseStoredNumber, parseTyped } from './numfmt';
import type { NumFmt } from './numfmt';
import { DEFAULT_COL_W, DEFAULT_ROW_H, Workbook, borderSides, fmtKey, isFilteredOut, newSheet, repRowsOf, usedBounds } from './sheet';
import type { Sheet, SheetFmt } from './sheet';
import { sheetDrawing } from './xlsxDrawing';
import type { DrawingParts } from './xlsxDrawing';
import { condToExcel, defaultIconThresholds, iconSetOf } from './sheetRules';
import type { CfRule, DvRule } from './sheetRules';

// ------------------------------------------------------------------------------------ zip

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const enc = new TextEncoder();

/** A ZIP archive with the files stored uncompressed (valid for every reader; xlsx is mostly small text anyway). */
export function zipStore(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const u16 = (v: DataView, o: number, n: number) => v.setUint16(o, n, true);
  const u32 = (v: DataView, o: number, n: number) => v.setUint32(o, n >>> 0, true);
  for (const f of files) {
    const name = enc.encode(f.name);
    const crc = crc32(f.data);
    const lh = new Uint8Array(30 + name.length);
    const v = new DataView(lh.buffer);
    u32(v, 0, 0x04034b50); u16(v, 4, 20); u16(v, 6, 0x0800); u16(v, 8, 0); u16(v, 10, 0); u16(v, 12, 0x21);
    u32(v, 14, crc); u32(v, 18, f.data.length); u32(v, 22, f.data.length); u16(v, 26, name.length); u16(v, 28, 0);
    lh.set(name, 30);
    parts.push(lh, f.data);
    const ch = new Uint8Array(46 + name.length);
    const c = new DataView(ch.buffer);
    u32(c, 0, 0x02014b50); u16(c, 4, 20); u16(c, 6, 20); u16(c, 8, 0x0800); u16(c, 10, 0); u16(c, 12, 0); u16(c, 14, 0x21);
    u32(c, 16, crc); u32(c, 20, f.data.length); u32(c, 24, f.data.length); u16(c, 28, name.length);
    u32(c, 42, offset);
    ch.set(name, 46);
    central.push(ch);
    offset += lh.length + f.data.length;
  }
  const cdSize = central.reduce((n, p) => n + p.length, 0);
  const end = new Uint8Array(22);
  const e = new DataView(end.buffer);
  u32(e, 0, 0x06054b50); u16(e, 8, files.length); u16(e, 10, files.length); u32(e, 12, cdSize); u32(e, 16, offset);
  const all = [...parts, ...central, end];
  const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of all) { out.set(p, o); o += p.length; }
  return out;
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream('deflate-raw');
  const w = ds.writable.getWriter();
  void w.write(data as unknown as BufferSource).catch(() => undefined);
  void w.close().catch(() => undefined);
  return new Uint8Array(await new Response(ds.readable).arrayBuffer());
}

/** Reads a ZIP (stored or deflated entries) into a map of file name -> bytes. */
export async function unzip(buf: ArrayBuffer): Promise<Map<string, Uint8Array>> {
  const b = new Uint8Array(buf);
  const v = new DataView(buf);
  let e = b.length - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('Not a zip file');
  const n = v.getUint16(e + 10, true);
  let p = v.getUint32(e + 16, true);
  const out = new Map<string, Uint8Array>();
  const dec = new TextDecoder();
  for (let i = 0; i < n; i++) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error('Broken zip');
    const method = v.getUint16(p + 10, true);
    const csize = v.getUint32(p + 20, true);
    const nlen = v.getUint16(p + 28, true);
    const xlen = v.getUint16(p + 30, true);
    const clen = v.getUint16(p + 32, true);
    const off = v.getUint32(p + 42, true);
    const name = dec.decode(b.subarray(p + 46, p + 46 + nlen));
    const dstart = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true);
    const raw = b.subarray(dstart, dstart + csize);
    if (!name.endsWith('/')) out.set(name, method === 0 ? raw.slice() : method === 8 ? await inflateRaw(raw) : new Uint8Array());
    p += 46 + nlen + xlen + clen;
  }
  return out;
}

// ------------------------------------------------------------------------------------ xml helpers

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// characters that are not allowed in XML 1.0
const clean = (s: string) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '');
const unesc = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|lt|gt|amp|quot|apos);/gi, (_, m: string) => {
    if (m[0] === '#') return String.fromCodePoint(m[1] === 'x' || m[1] === 'X' ? parseInt(m.slice(2), 16) : parseInt(m.slice(1), 10));
    return { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }[m.toLowerCase() as 'lt'] ?? '';
  });
const argb = (hex: string) => 'FF' + hex.replace('#', '').toUpperCase().padStart(6, '0').slice(0, 6);
const rgbOf = (a: string | undefined): string | undefined => (a && /^[0-9a-f]{8}$/i.test(a) ? '#' + a.slice(2).toLowerCase() : a && /^[0-9a-f]{6}$/i.test(a) ? '#' + a.toLowerCase() : undefined);
const attrsOf = (tag: string): Record<string, string> => {
  const o: Record<string, string> = {};
  for (const m of tag.matchAll(/([\w:.-]+)\s*=\s*"([^"]*)"/g)) o[m[1]] = unesc(m[2]);
  return o;
};

// ------------------------------------------------------------------------------------ export

function numFmtCode(f: SheetFmt | undefined): string | null {
  if (!f?.nf) return null;
  const dec = (d: number) => (d > 0 ? '.' + '0'.repeat(d) : '');
  switch (f.nf as NumFmt) {
    case 'number': return `${f.sep === false ? '0' : '#,##0'}${dec(f.dec ?? 2)}`;
    case 'currency': return `"${(f.cur ?? '$').replace(/"/g, '')}"#,##0${dec(f.dec ?? 2)}`;
    case 'percent': return `0${dec(f.dec ?? 0)}%`;
    case 'date': return 'yyyy-mm-dd';
    case 'time': return 'hh:mm:ss';
    case 'sci': return '0.00E+00';
    case 'text': return '@';
    case 'custom': return f.code ?? null;
    default: return null;
  }
}

class Styles {
  fonts: string[] = ['<font><sz val="11"/><name val="Calibri"/></font>'];
  fills: string[] = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'];
  borders: string[] = ['<border><left/><right/><top/><bottom/><diagonal/></border>'];
  numFmts = new Map<string, number>();
  xfs: string[] = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'];
  dxfs: string[] = [];
  private xfIndex = new Map<string, number>();
  private pool(list: string[], x: string): number {
    const i = list.indexOf(x);
    if (i >= 0) return i;
    list.push(x);
    return list.length - 1;
  }
  /** Index of the cell format for a SheetFmt (0 = default). */
  xf(f: SheetFmt | undefined, textOverride = false): number {
    if (!f) return 0;
    const code = textOverride ? null : numFmtCode(f);
    const font = f.b || f.i || f.u || f.s || f.ff || f.fg || f.fs ? `<font>${f.b ? '<b/>' : ''}${f.i ? '<i/>' : ''}${f.s ? '<strike/>' : ''}${f.u ? '<u/>' : ''}<sz val="${f.fs ? Math.round(f.fs * 0.8) : 11}"/>${f.fg ? `<color rgb="${argb(f.fg)}"/>` : ''}<name val="${(f.ff ?? 'Calibri').replace(/[<>&"]/g, '')}"/></font>` : '';
    const fill = f.bg ? `<fill><patternFill patternType="solid"><fgColor rgb="${argb(f.bg)}"/><bgColor indexed="64"/></patternFill></fill>` : '';
    const sides = borderSides(f);
    const style = (f.bdw ?? 1) >= 3 ? 'thick' : (f.bdw ?? 1) === 2 ? 'medium' : 'thin';
    const edge = (n: string, ch: string) => (sides.includes(ch) ? `<${n} style="${style}"><color rgb="${f.bdc ? argb(f.bdc) : 'FF808080'}"/></${n}>` : `<${n}/>`);
    const border = sides ? `<border>${edge('left', 'l')}${edge('right', 'r')}${edge('top', 't')}${edge('bottom', 'b')}<diagonal/></border>` : '';
    const key = JSON.stringify([code, font, fill, border, f.al, f.va, f.ind, f.wrap, f.lock]);
    const hit = this.xfIndex.get(key);
    if (hit !== undefined) return hit;
    let numId = 0;
    if (code) {
      if (!this.numFmts.has(code)) this.numFmts.set(code, 164 + this.numFmts.size);
      numId = this.numFmts.get(code)!;
    }
    const fontId = font ? this.pool(this.fonts, font) : 0;
    const fillId = fill ? this.pool(this.fills, fill) : 0;
    const borderId = border ? this.pool(this.borders, border) : 0;
    const al = f.al || f.wrap || f.va || f.ind ? `<alignment${f.al ? ` horizontal="${f.al === 'l' ? 'left' : f.al === 'c' ? 'center' : 'right'}"` : f.ind ? ' horizontal="left"' : ''}${f.va ? ` vertical="${f.va === 't' ? 'top' : f.va === 'm' ? 'center' : 'bottom'}"` : ''}${f.ind ? ` indent="${f.ind}"` : ''}${f.wrap ? ' wrapText="1"' : ''}/>` : '';
    const xf = `<xf numFmtId="${numId}" fontId="${fontId}" fillId="${fillId}" borderId="${borderId}" xfId="0"${numId ? ' applyNumberFormat="1"' : ''}${fontId ? ' applyFont="1"' : ''}${fillId ? ' applyFill="1"' : ''}${borderId ? ' applyBorder="1"' : ''}${al ? ' applyAlignment="1"' : ''}${f.lock === false ? ' applyProtection="1"' : ''}${al || f.lock === false ? '>' + al + (f.lock === false ? '<protection locked="0"/>' : '') + '</xf>' : '/>'}`;
    this.xfs.push(xf);
    this.xfIndex.set(key, this.xfs.length - 1);
    return this.xfs.length - 1;
  }
  dxf(bg?: string, fg?: string, bold?: boolean): number {
    const x = `<dxf>${fg || bold ? `<font>${bold ? '<b/>' : ''}${fg ? `<color rgb="${argb(fg)}"/>` : ''}</font>` : ''}${bg ? `<fill><patternFill><bgColor rgb="${argb(bg)}"/></patternFill></fill>` : ''}</dxf>`;
    return this.pool(this.dxfs, x);
  }
  xml(): string {
    const nf = [...this.numFmts].map(([code, id]) => `<numFmt numFmtId="${id}" formatCode="${esc(code)}"/>`).join('');
    return (
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      (nf ? `<numFmts count="${this.numFmts.size}">${nf}</numFmts>` : '') +
      `<fonts count="${this.fonts.length}">${this.fonts.join('')}</fonts><fills count="${this.fills.length}">${this.fills.join('')}</fills><borders count="${this.borders.length}">${this.borders.join('')}</borders>` +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      `<cellXfs count="${this.xfs.length}">${this.xfs.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>` +
      `<dxfs count="${this.dxfs.length}">${this.dxfs.join('')}</dxfs></styleSheet>`
    );
  }
}

const rangeRef = (rc: Rect) => (rc.r1 === rc.r2 && rc.c1 === rc.c2 ? `${colName(rc.c1)}${rc.r1 + 1}` : `${colName(rc.c1)}${rc.r1 + 1}:${colName(rc.c2)}${rc.r2 + 1}`);
const formulaOut = (raw: string) => raw.slice(1).replace(/'?\b(JDATE|JYEAR|JMONTH|JDAY)\(/gi, '$1(');
const xmlStrNum = (s: string) => (parseStoredNumber(s) !== null ? s.trim() : `"${s.replace(/"/g, '""')}"`);

function cfXml(rules: CfRule[], st: Styles, prio: { n: number }): string {
  const out: string[] = [];
  for (const r of rules) {
    const tl = `${colName(r.rect.c1)}${r.rect.r1 + 1}`;
    const a = r.a ?? '';
    const p = prio.n++;
    let body = '';
    if (r.kind === 'scale') {
      const cols = r.colors && r.colors.length >= 2 ? r.colors : ['#f8696b', '#63be7b'];
      const cfvo = cols.length >= 3 ? '<cfvo type="min"/><cfvo type="percentile" val="50"/><cfvo type="max"/>' : '<cfvo type="min"/><cfvo type="max"/>';
      body = `<cfRule type="colorScale" priority="${p}"><colorScale>${cfvo}${cols.map((c) => `<color rgb="${argb(c)}"/>`).join('')}</colorScale></cfRule>`;
    } else if (r.kind === 'bar') {
      body = `<cfRule type="dataBar" priority="${p}"><dataBar><cfvo type="min"/><cfvo type="max"/><color rgb="${argb(r.colors?.[0] ?? '#638ec6')}"/></dataBar></cfRule>`;
    } else if (r.kind === 'icons') {
      const ic = iconSetOf(r.iset);
      const th = r.ith && r.ith.length === ic.n - 1 ? r.ith : defaultIconThresholds(ic.n);
      const t = r.imode === 'number' ? 'num' : r.imode === 'percentile' ? 'percentile' : 'percent';
      const cfvo = [`<cfvo type="percent" val="0"/>`, ...th.map((x) => `<cfvo type="${t}" val="${x}"/>`)].join('');
      body = `<cfRule type="iconSet" priority="${p}"><iconSet iconSet="${ic.excel}"${r.irev ? ' reverse="1"' : ''}${r.ionly ? ' showValue="0"' : ''}>${cfvo}</iconSet></cfRule>`;
    } else if (r.kind === 'cond' || r.kind === 'switch') {
      // a condition tree / switch has no Excel equivalent: written as formula ("expression") rules; a switch becomes ordered rules that stop at the first match
      const abs = `$${colName(r.rect.c1)}$${r.rect.r1 + 1}:$${colName(r.rect.c2)}$${r.rect.r2 + 1}`;
      const cell = r.kind === 'switch' && r.on?.trim() ? `(${r.on.trim().replace(/^=/, '')})` : tl;
      const one = (f: string, spec: { bg?: string; fg?: string; bold?: boolean }, stop: boolean, pr: number) => `<cfRule type="expression" dxfId="${st.dxf(spec.bg, spec.fg, spec.bold)}" priority="${pr}"${stop ? ' stopIfTrue="1"' : ''}><formula>${esc(f)}</formula></cfRule>`;
      if (r.kind === 'cond' && r.cond) body = one(condToExcel(r.cond, cell, abs), r, false, p);
      else if (r.kind === 'switch') {
        const parts = (r.cases ?? []).map((k, i) => one(condToExcel(k.when, cell, abs), k, true, i === 0 ? p : prio.n++));
        if (r.dflt && (r.dflt.bg || r.dflt.fg || r.dflt.bold)) parts.push(one('TRUE', r.dflt, true, prio.n++));
        body = parts.join('');
      }
    } else {
      const dx = st.dxf(r.bg, r.fg, r.bold);
      const head = (t: string, extra = '') => `<cfRule type="${t}" dxfId="${dx}" priority="${p}"${extra}`;
      const ops: Record<string, string> = { gt: 'greaterThan', lt: 'lessThan', ge: 'greaterThanOrEqual', le: 'lessThanOrEqual', eq: 'equal', ne: 'notEqual' };
      switch (r.op) {
        case 'gt': case 'lt': case 'ge': case 'le': case 'eq': case 'ne': body = `${head('cellIs', ` operator="${ops[r.op]}"`)}><formula>${esc(xmlStrNum(a))}</formula></cfRule>`; break;
        case 'between': body = `${head('cellIs', ' operator="between"')}><formula>${esc(xmlStrNum(a))}</formula><formula>${esc(xmlStrNum(r.b ?? ''))}</formula></cfRule>`; break;
        case 'text': body = `${head('containsText', ` operator="containsText" text="${esc(a)}"`)}><formula>NOT(ISERROR(SEARCH("${esc(a.replace(/"/g, '""'))}",${tl})))</formula></cfRule>`; break;
        case 'begins': body = `${head('beginsWith', ` operator="beginsWith" text="${esc(a)}"`)}><formula>LEFT(${tl},LEN("${esc(a.replace(/"/g, '""'))}"))="${esc(a.replace(/"/g, '""'))}"</formula></cfRule>`; break;
        case 'ends': body = `${head('endsWith', ` operator="endsWith" text="${esc(a)}"`)}><formula>RIGHT(${tl},LEN("${esc(a.replace(/"/g, '""'))}"))="${esc(a.replace(/"/g, '""'))}"</formula></cfRule>`; break;
        case 'empty': body = `${head('containsBlanks')}><formula>LEN(TRIM(${tl}))=0</formula></cfRule>`; break;
        case 'notempty': body = `${head('notContainsBlanks')}><formula>LEN(TRIM(${tl}))&gt;0</formula></cfRule>`; break;
        case 'dup': body = `${head('duplicateValues')}/>`; break;
        case 'uniq': body = `${head('uniqueValues')}/>`; break;
        case 'top': body = `${head('top10', ` rank="${r.n ?? 10}"`)}/>`; break;
        case 'bottom': body = `${head('top10', ` rank="${r.n ?? 10}" bottom="1"`)}/>`; break;
        case 'above': body = `${head('aboveAverage')}/>`; break;
        case 'below': body = `${head('aboveAverage', ' aboveAverage="0"')}/>`; break;
        case 'formula': body = `${head('expression')}><formula>${esc(a.replace(/^=/, ''))}</formula></cfRule>`; break;
        default: body = '';
      }
    }
    if (body) out.push(`<conditionalFormatting sqref="${rangeRef(r.rect)}">${body}</conditionalFormatting>`);
  }
  return out.join('');
}

function dvXml(rules: DvRule[]): string {
  const ops: Record<string, string> = { between: 'between', notBetween: 'notBetween', eq: 'equal', ne: 'notEqual', gt: 'greaterThan', lt: 'lessThan', ge: 'greaterThanOrEqual', le: 'lessThanOrEqual' };
  const items: string[] = [];
  for (const r of rules) {
    const common = `allowBlank="${r.blank ? 1 : 0}" showErrorMessage="1" errorStyle="${r.alert === 'warn' ? 'warning' : 'stop'}"${r.msg ? ` error="${esc(r.msg)}"` : ''} sqref="${rangeRef(r.rect)}"`;
    const val = (s: string) => (r.kind === 'date' ? String(Number(parseTyped(s.trim()).raw)) : s.trim());
    if (r.kind === 'list') {
      const src = r.list.trim();
      const f1 = src.startsWith('=') ? src.slice(1) : `"${esc(src.split(/[\n,;،]/).map((x) => x.trim()).filter(Boolean).join(',').replace(/"/g, ''))}"`;
      items.push(`<dataValidation type="list" ${common}><formula1>${src.startsWith('=') ? esc(f1) : f1}</formula1></dataValidation>`);
    } else if (r.kind === 'custom') {
      items.push(`<dataValidation type="custom" ${common}><formula1>${esc(r.a.replace(/^=/, ''))}</formula1></dataValidation>`);
    } else {
      const type = r.kind === 'length' ? 'textLength' : r.kind;
      const two = r.op === 'between' || r.op === 'notBetween';
      items.push(`<dataValidation type="${type}" operator="${ops[r.op]}" ${common}><formula1>${esc(val(r.a))}</formula1>${two ? `<formula2>${esc(val(r.b))}</formula2>` : ''}</dataValidation>`);
    }
  }
  return items.length ? `<dataValidations count="${items.length}">${items.join('')}</dataValidations>` : '';
}

const getRawCell = (sh: Sheet, r: number, c: number) => sh.data[r]?.[c] ?? '';

/** Cell notes → comments part + legacy VML drawing (what Excel needs to show them). */
function commentParts(sh: Sheet, idmap: number): { comments: string; vml: string } | null {
  const entries = Object.entries(sh.notes ?? {})
    .map(([k, v]) => { const [r, c] = k.split(',').map(Number); return { r, c, v }; })
    .filter((e) => Number.isFinite(e.r) && Number.isFinite(e.c) && e.v !== '')
    .sort((a, b) => a.r - b.r || a.c - b.c);
  if (!entries.length) return null;
  const comments = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><comments xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><authors><author>DadePira</author></authors><commentList>${entries
    .map((e) => `<comment ref="${colName(e.c)}${e.r + 1}" authorId="0"><text><r><t xml:space="preserve">${esc(e.v)}</t></r></text></comment>`)
    .join('')}</commentList></comments>`;
  const shapes = entries
    .map((e, i) => `<v:shape id="_x0000_s${idmap * 1024 + 1 + i}" type="#_x0000_t202" style="position:absolute;margin-left:80pt;margin-top:2pt;width:160pt;height:70pt;z-index:${i + 1};visibility:hidden" fillcolor="#ffffe1" o:insetmode="auto"><v:fill color2="#ffffe1"/><v:shadow on="t" color="black" obscured="t"/><v:path o:connecttype="none"/><v:textbox style="mso-direction-alt:auto"><div style="text-align:left"></div></v:textbox><x:ClientData ObjectType="Note"><x:MoveWithCells/><x:SizeWithCells/><x:Anchor>${e.c + 1}, 15, ${Math.max(0, e.r - 1)}, 2, ${e.c + 3}, 15, ${e.r + 3}, 16</x:Anchor><x:AutoFill>False</x:AutoFill><x:Row>${e.r}</x:Row><x:Column>${e.c}</x:Column></x:ClientData></v:shape>`)
    .join('');
  const vml = `<xml xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel"><o:shapelayout v:ext="edit"><o:idmap v:ext="edit" data="${idmap}"/></o:shapelayout><v:shapetype id="_x0000_t202" coordsize="21600,21600" o:spt="202" path="m,l,21600r21600,l21600,xe"><v:stroke joinstyle="miter"/><v:path gradientshapeok="t" o:connecttype="rect"/></v:shapetype>${shapes}</xml>`;
  return { comments, vml };
}

function sheetXml(_sh: Sheet, wb: Workbook, si: number, st: Styles, prio: { n: number }, extra: { tableRids: string[]; skipFilter: boolean; drawingRid?: string; legacyRid?: string } = { tableRids: [], skipFilter: false }): string {
  void _sh;
  const sh = wb.materialized(si);
  const b = usedBounds(sh);
  const hiddenRow = new Set(sh.hiddenRows);
  const rowLv = outlineLevels(sh, 'row');
  const colLv = outlineLevels(sh, 'col');
  const collapsedAt = new Set<number>();
  for (const g of sh.groups ?? []) {
    const [a, z] = g.axis === 'row' ? [g.rect.r1, g.rect.r2] : [g.rect.c1, g.rect.c2];
    const hid = g.axis === 'row' ? sh.hiddenRows : sh.hiddenCols;
    let all = true;
    for (let i = a; i <= z; i++) if (!hid.includes(i)) { all = false; break; }
    if (all) collapsedAt.add((g.axis === 'row' ? 1e6 : 2e6) + z + 1);
  }
  const rows: string[] = [];
  for (let r = 0; r < b.rows; r++) {
    const row = sh.data[r] ?? [];
    const cells: string[] = [];
    for (let c = 0; c < Math.max(row.length, 0); c++) {
      const raw = row[c] ?? '';
      const f = sh.fmt[fmtKey(r, c)];
      if (raw === '' && !f) continue;
      const ref = `${colName(c)}${r + 1}`;
      if (raw === '') { cells.push(`<c r="${ref}" s="${st.xf(f)}"/>`); continue; }
      const jd = f?.nf === 'jdate';
      const s = st.xf(f, jd);
      const v = wb.get(si, r, c);
      if (raw[0] === '=' && !jd) {
        const fx = `<f>${esc(clean(formulaOut(wb.sheets.some((q) => q.tables?.length) || raw.includes('[@') ? expandStructured(raw, sh, r, tableMap(wb.sheets)) : raw)))}</f>`;
        if (isErr(v)) cells.push(`<c r="${ref}" s="${s}" t="e">${fx}<v>${esc(v.code)}</v></c>`);
        else if (typeof v === 'number') cells.push(`<c r="${ref}" s="${s}">${fx}<v>${Number.isFinite(v) ? v : 0}</v></c>`);
        else if (typeof v === 'boolean') cells.push(`<c r="${ref}" s="${s}" t="b">${fx}<v>${v ? 1 : 0}</v></c>`);
        else cells.push(`<c r="${ref}" s="${s}" t="str">${fx}<v>${esc(clean(v === null ? '' : String(v)))}</v></c>`);
      } else if (jd) {
        cells.push(`<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${esc(clean(wb.text(si, r, c)))}</t></is></c>`);
      } else if (isErr(v)) {
        cells.push(`<c r="${ref}" s="${s}" t="e"><v>${esc(v.code)}</v></c>`);
      } else if (typeof v === 'number') {
        cells.push(`<c r="${ref}" s="${s}"><v>${Number.isFinite(v) ? v : 0}</v></c>`);
      } else if (typeof v === 'boolean') {
        cells.push(`<c r="${ref}" s="${s}" t="b"><v>${v ? 1 : 0}</v></c>`);
      } else {
        cells.push(`<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${esc(clean(v === null ? '' : String(v)))}</t></is></c>`);
      }
    }
    const h = sh.rowH[r];
    const hid = hiddenRow.has(r) || isFilteredOut(sh, wb, si, r);
    const lv = rowLv.get(r) ?? 0;
    if (cells.length || h || hid || lv) rows.push(`<row r="${r + 1}"${h ? ` ht="${(h * 0.75).toFixed(2)}" customHeight="1"` : ''}${hid ? ' hidden="1"' : ''}${lv ? ` outlineLevel="${lv}"` : ''}${collapsedAt.has(1e6 + r) ? ' collapsed="1"' : ''}>${cells.join('')}</row>`);
  }
  const cols: string[] = [];
  const widths = new Set([...Object.keys(sh.colW).map(Number), ...sh.hiddenCols, ...colLv.keys()]);
  for (const c of [...widths].sort((x, y) => x - y)) {
    const w = sh.colW[c] ?? DEFAULT_COL_W;
    cols.push(`<col min="${c + 1}" max="${c + 1}" width="${(w / 7).toFixed(2)}" customWidth="1"${sh.hiddenCols.includes(c) ? ' hidden="1"' : ''}${colLv.get(c) ? ` outlineLevel="${colLv.get(c)}"` : ''}${collapsedAt.has(2e6 + c) ? ' collapsed="1"' : ''}/>`);
  }
  const fr = sh.freeze.rows;
  const fc = sh.freeze.cols;
  const pane = fr || fc ? `<pane${fc ? ` xSplit="${fc}"` : ''}${fr ? ` ySplit="${fr}"` : ''} topLeftCell="${colName(fc)}${fr + 1}" activePane="${fr && fc ? 'bottomRight' : fr ? 'bottomLeft' : 'topRight'}" state="frozen"/>` : '';
  const view = `<sheetViews><sheetView workbookViewId="0"${sh.rtl ? ' rightToLeft="1"' : ''}${sh.showGrid ? '' : ' showGridLines="0"'}${sh.showFormulas ? ' showFormulas="1"' : ''}>${pane}</sheetView></sheetViews>`;
  const af = sh.filter && !extra.skipFilter ? `<autoFilter ref="${colName(sh.filter.c1)}${sh.filter.row + 1}:${colName(sh.filter.c2)}${Math.max(b.rows, sh.filter.row + 1)}"/>` : '';
  const last = `${colName(Math.max(0, b.cols - 1))}${Math.max(1, b.rows)}`;
  const pgx = pageXml(sh);
  const maxRowLv = Math.max(0, ...rowLv.values());
  const maxColLv = Math.max(0, ...colLv.values());
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    `${pgx.sheetPr === '<sheetPr></sheetPr>' ? '' : pgx.sheetPr}<dimension ref="A1:${last}"/>${view}<sheetFormatPr defaultRowHeight="${(DEFAULT_ROW_H * 0.75).toFixed(2)}"${maxRowLv ? ` outlineLevelRow="${maxRowLv}"` : ''}${maxColLv ? ` outlineLevelCol="${maxColLv}"` : ''}/>` +
    (cols.length ? `<cols>${cols.join('')}</cols>` : '') +
    `<sheetData>${rows.join('')}</sheetData>${sh.protect ? '<sheetProtection sheet="1" objects="1" scenarios="1"/>' : ''}${af}${mergeXml(sh)}${cfXml(sh.cf ?? [], st, prio)}${dvXml(sh.dv ?? [])}${pgx.beforeMargins}${pgx.margins}${pgx.after}${extra.drawingRid ? `<drawing r:id="${extra.drawingRid}"/>` : ''}${extra.legacyRid ? `<legacyDrawing r:id="${extra.legacyRid}"/>` : ''}${extra.tableRids.length ? `<tableParts count="${extra.tableRids.length}">${extra.tableRids.map((id) => `<tablePart r:id="${id}"/>`).join('')}</tableParts>` : ''}</worksheet>`
  );
}

/** Excel does not allow []:*?/\ in sheet names, a leading/trailing quote, more than 31 characters or duplicates. */
function xlSheetNames(sheets: Sheet[]): string[] {
  const used = new Set<string>();
  return sheets.map((s) => {
    let base = s.name.replace(/[[\]:*?/\\]/g, '_').replace(/^'+|'+$/g, '').slice(0, 31) || 'Sheet';
    let n = base;
    let i = 2;
    while (used.has(n.toLowerCase())) n = `${base.slice(0, 31 - String(i).length - 1)}_${i++}`;
    used.add(n.toLowerCase());
    base = n;
    return base;
  });
}

/** The whole workbook as an .xlsx file. */
export interface XlsxOptions {
  /** Excel's calculation mode: "auto" recalculates when a cell changes (and once on opening), "manual" only on F9. Omitted = leave Excel's default. */
  calc?: 'auto' | 'manual';
}

export function workbookToXlsx(sheets: Sheet[], wb: Workbook = new Workbook(sheets), opts: XlsxOptions = {}): Uint8Array {
  const st = new Styles();
  const prio = { n: 1 };
  const names = xlSheetNames(sheets);
  // tables become table parts (only when their headers are plain unique text, otherwise Excel would "repair" the file)
  const tableParts: { name: string; data: Uint8Array }[] = [];
  const sheetRels: { name: string; data: Uint8Array }[] = [];
  const tableCt: string[] = [];
  const drawings: { sheet: number; n: number; parts: DrawingParts }[] = [];
  const chartParts: { name: string; data: Uint8Array }[] = [];
  const noteParts: { sheet: number; n: number; comments: string; vml: string; commentsRid: string; legacyRid: string }[] = [];
  let tid = 0;
  const sheetFiles = sheets.map((sh0, i) => {
    const sh = wb.materialized(i);
    const rids: string[] = [];
    let skipFilter = false;
    for (const t of sh0.tables ?? []) {
      const heads: string[] = [];
      for (let c = t.rect.c1; c <= t.rect.c2; c++) heads.push(getRawCell(sh, t.rect.r1, c).replace(/^'/, ''));
      const withFilter = !!sh0.filter && sh0.filter.row === t.rect.r1 && sh0.filter.c1 >= t.rect.c1 && sh0.filter.c2 <= t.rect.c2 + 0;
      const xml = tableXml(sh, t, tid + 1, heads, withFilter);
      if (!xml) continue;
      tid++;
      tableParts.push({ name: `xl/tables/table${tid}.xml`, data: enc.encode(xml) });
      tableCt.push(`<Override PartName="/xl/tables/table${tid}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.table+xml"/>`);
      rids.push(`rId${rids.length + 1}`);
      if (withFilter) skipFilter = true;
      (sheetRels as unknown as { _: { sheet: number; rid: string; tid: number }[] })._ ??= [];
      (sheetRels as unknown as { _: { sheet: number; rid: string; tid: number }[] })._.push({ sheet: i, rid: rids[rids.length - 1], tid });
    }
    const dr = sheetDrawing(sh0, wb, i, names[i], chartParts.length);
    let drawingRid: string | undefined;
    if (dr) {
      drawings.push({ sheet: i, n: drawings.length + 1, parts: dr });
      chartParts.push(...dr.charts.map((c) => ({ name: `xl/charts/${c.part}`, data: enc.encode(c.xml) })));
      drawingRid = `rId${rids.length + 1}`;
    }
    let legacyRid: string | undefined;
    const cp = commentParts(sh0, i + 1);
    if (cp) {
      const base = rids.length + (drawingRid ? 1 : 0);
      legacyRid = `rId${base + 2}`;
      noteParts.push({ sheet: i, n: noteParts.length + 1, ...cp, commentsRid: `rId${base + 1}`, legacyRid });
    }
    return { name: `xl/worksheets/sheet${i + 1}.xml`, data: enc.encode(sheetXml(sh0, wb, i, st, prio, { tableRids: rids, skipFilter, drawingRid, legacyRid })) };
  });
  const relInfo = ((sheetRels as unknown as { _?: { sheet: number; rid: string; tid: number }[] })._) ?? [];
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const relSheets = [...new Set([...relInfo.map((x) => x.sheet), ...drawings.map((d) => d.sheet), ...noteParts.map((n) => n.sheet)])];
  const relFiles = relSheets.map((si) => {
    const tr = relInfo.filter((x) => x.sheet === si).map((x) => `<Relationship Id="${x.rid}" Type="${REL}/table" Target="../tables/table${x.tid}.xml"/>`);
    const dw = drawings.find((d) => d.sheet === si);
    if (dw) tr.push(`<Relationship Id="rId${relInfo.filter((x) => x.sheet === si).length + 1}" Type="${REL}/drawing" Target="../drawings/drawing${dw.n}.xml"/>`);
    const np = noteParts.find((n) => n.sheet === si);
    if (np) tr.push(`<Relationship Id="${np.commentsRid}" Type="${REL}/comments" Target="../comments${np.n}.xml"/>`, `<Relationship Id="${np.legacyRid}" Type="${REL}/vmlDrawing" Target="../drawings/vmlDrawing${np.n}.vml"/>`);
    return { name: `xl/worksheets/_rels/sheet${si + 1}.xml.rels`, data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${tr.join('')}</Relationships>`) };
  });
  const drawingFiles = drawings.flatMap((d) => [
    { name: `xl/drawings/drawing${d.n}.xml`, data: enc.encode(d.parts.drawing) },
    ...(d.parts.chartRels.length ? [{ name: `xl/drawings/_rels/drawing${d.n}.xml.rels`, data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${d.parts.chartRels.map((r) => `<Relationship Id="${r.rid}" Type="${REL}/chart" Target="${r.target}"/>`).join('')}</Relationships>`) }] : []),
  ]);
  for (const n of noteParts) tableCt.push(`<Override PartName="/xl/comments${n.n}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.comments+xml"/>`);
  if (noteParts.length) tableCt.push('<Default Extension="vml" ContentType="application/vnd.openxmlformats-officedocument.vmlDrawing"/>');
  const noteFiles = noteParts.flatMap((n) => [{ name: `xl/comments${n.n}.xml`, data: enc.encode(n.comments) }, { name: `xl/drawings/vmlDrawing${n.n}.vml`, data: enc.encode(n.vml) }]);
  for (const d of drawings) tableCt.push(`<Override PartName="/xl/drawings/drawing${d.n}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`);
  for (const c of chartParts) tableCt.push(`<Override PartName="/${c.name}" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`);
  // defined names (workbook-wide ones, print areas and print titles)
  const dn: string[] = [];
  const seenNames = new Set<string>();
  sheets.forEach((sh, i) => {
    for (const [k, v] of Object.entries(sh.names ?? {})) if (!seenNames.has(k.toLowerCase()) && /^[A-Za-z_][\w.]*$/.test(k)) { seenNames.add(k.toLowerCase()); dn.push(`<definedName name="${esc(k)}">${esc(v.replace(/^=/, ''))}</definedName>`); }
    if (sh.page?.area) dn.push(`<definedName name="_xlnm.Print_Area" localSheetId="${i}">${esc(printAreaName(names[i], sh.page.area))}</definedName>`);
    if (repRowsOf(sh.page) || sh.page?.repCols) dn.push(`<definedName name="_xlnm.Print_Titles" localSheetId="${i}">${esc(printTitlesName(names[i], repRowsOf(sh.page), sh.page?.repCols ?? null))}</definedName>`);
  });
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const files = [
    { name: '[Content_Types].xml', data: enc.encode(`${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${tableCt.join('')}</Types>`) },
    { name: '_rels/.rels', data: enc.encode(`${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`) },
    { name: 'xl/workbook.xml', data: enc.encode(`${head}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets>${names.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}"${sheets[i].hiddenSheet && sheets.some((q, j) => j !== i && !q.hiddenSheet) ? ' state="hidden"' : ''} r:id="rId${i + 1}"/>`).join('')}</sheets>${dn.length ? `<definedNames>${dn.join('')}</definedNames>` : ''}${opts.calc === 'manual' ? '<calcPr calcMode="manual" calcOnSave="0"/>' : opts.calc === 'auto' ? '<calcPr calcMode="auto" fullCalcOnLoad="1"/>' : ''}</workbook>`) },
    { name: 'xl/_rels/workbook.xml.rels', data: enc.encode(`${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`) },
    { name: 'xl/styles.xml', data: enc.encode(st.xml()) },
    ...sheetFiles,
    ...relFiles,
    ...tableParts,
    ...drawingFiles,
    ...noteFiles,
    ...chartParts,
  ];
  return zipStore(files);
}

// ------------------------------------------------------------------------------------ import

const BUILTIN_DATE = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);
const BUILTIN_NUM: Record<number, SheetFmt> = {
  1: { nf: 'number', dec: 0, sep: false }, 2: { nf: 'number', dec: 2, sep: false }, 3: { nf: 'number', dec: 0, sep: true }, 4: { nf: 'number', dec: 2, sep: true },
  9: { nf: 'percent', dec: 0 }, 10: { nf: 'percent', dec: 2 }, 11: { nf: 'sci' }, 49: { nf: 'text' },
};

/** Maps an Excel number format to ours (undefined = General). */
function fmtFromCode(id: number, code: string | undefined): SheetFmt | undefined {
  if (BUILTIN_NUM[id]) return { ...BUILTIN_NUM[id] };
  if (BUILTIN_DATE.has(id)) return { nf: id >= 18 && id <= 21 || id === 45 || id === 46 || id === 47 ? 'time' : 'date' };
  if (id >= 5 && id <= 8) return { nf: 'currency', cur: '$', dec: id >= 7 ? 2 : 0, sep: true };
  if (!code || id < 164) return undefined;
  const mapped = fmtFromSimpleCode(code);
  if (mapped && numFmtCode(mapped) === code) return mapped;
  if (/[;\[]|\\|_|\*|[#0?]\s*"|"\s*[#0?]|E[+-]|jy|j?m|\bd/i.test(code) || !mapped) return { nf: 'custom', code };
  return mapped;
}

function fmtFromSimpleCode(code: string): SheetFmt | undefined {
  const plain = code.replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, '').replace(/\\./g, '');
  if (/@/.test(plain)) return { nf: 'text' };
  const hasDate = /[dmyhs]/i.test(plain.replace(/e\+?0+/i, ''));
  if (hasDate) return { nf: /[dy]/i.test(plain) ? 'date' : 'time' };
  if (/%/.test(plain)) return { nf: 'percent', dec: (plain.split('.')[1] ?? '').replace(/[^0#]/g, '').length };
  if (/E[+-]0/i.test(plain)) return { nf: 'sci' };
  const cur = /"([^"]+)"|\[\$([^\]-]+)/.exec(code);
  const dec = (plain.split(';')[0].split('.')[1] ?? '').replace(/[^0#]/g, '').length;
  const sep = /#,##/.test(plain) || /0,0/.test(plain);
  if (cur && /[$€£¥﷼]|ریال|تومان/.test(cur[1] ?? cur[2] ?? '')) return { nf: 'currency', cur: cur[1] ?? cur[2], dec, sep: true };
  if (/[0#]/.test(plain)) return { nf: 'number', dec, sep };
  return undefined;
}

interface XfInfo {
  fmt?: SheetFmt;
}

function parseStyles(xml: string): XfInfo[] {
  const numFmts = new Map<number, string>();
  for (const m of xml.matchAll(/<numFmt\b[^>]*>/g)) {
    const a = attrsOf(m[0]);
    if (a.numFmtId) numFmts.set(+a.numFmtId, a.formatCode ?? '');
  }
  const section = (tag: string) => new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`).exec(xml)?.[1] ?? '';
  const items = (body: string, tag: string) => [...body.matchAll(new RegExp(`<${tag}\\b[^>]*?(?:/>|>[\\s\\S]*?</${tag}>)`, 'g'))].map((m) => m[0]);
  const fonts = items(section('fonts'), 'font').map((f) => {
    const o: SheetFmt = {};
    if (/<b\b(?![a-z])(?![^>]*val="0")/.test(f)) o.b = true;
    if (/<i\b(?![a-z])(?![^>]*val="0")/.test(f)) o.i = true;
    if (/<u\b(?![a-z])/.test(f)) o.u = true;
    if (/<strike\b(?![^>]*val="0")/.test(f)) o.s = true;
    const fn = /<name\b[^>]*val="([^"]+)"/.exec(f);
    if (fn && !/^(Calibri|Arial)$/i.test(fn[1])) o.ff = fn[1];
    const col = /<color\b[^>]*rgb="([0-9A-Fa-f]{8})"/.exec(f);
    if (col && col[1].toUpperCase() !== 'FF000000') o.fg = rgbOf(col[1]);
    const sz = /<sz\b[^>]*val="([\d.]+)"/.exec(f);
    if (sz && Math.round(+sz[1]) !== 11) o.fs = Math.round(+sz[1] / 0.8);
    return o;
  });
  const fills = items(section('fills'), 'fill').map((f) => {
    if (!/patternType="solid"/.test(f)) return undefined;
    const c = /<fgColor\b[^>]*rgb="([0-9A-Fa-f]{8})"/.exec(f);
    return c ? rgbOf(c[1]) : undefined;
  });
  const borders = items(section('borders'), 'border').map((b) => {
    const on = (n: string) => new RegExp(`<${n}\\b[^>]*style="(?!none)`).test(b);
    const sd = (on('top') ? 't' : '') + (on('bottom') ? 'b' : '') + (on('left') ? 'l' : '') + (on('right') ? 'r' : '');
    const w = /style="thick"/.test(b) ? 3 : /style="medium"/.test(b) ? 2 : 1;
    return { sd, w };
  });
  const xfBody = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(xml)?.[1] ?? '';
  return items(xfBody, 'xf').map((x) => {
    const a = attrsOf(/<xf\b[^>]*>/.exec(x)?.[0] ?? '');
    const f: SheetFmt = { ...(fmtFromCode(+(a.numFmtId ?? 0), numFmts.get(+(a.numFmtId ?? 0)))) };
    const font = fonts[+(a.fontId ?? 0)];
    if (font) Object.assign(f, font);
    const bg = fills[+(a.fillId ?? 0)];
    if (bg) f.bg = bg;
    const bdr = borders[+(a.borderId ?? 0)];
    if (bdr?.sd) { f.bds = bdr.sd; if (bdr.w > 1) f.bdw = bdr.w; }
    if (/<protection\b[^>]*locked="(0|false)"/.test(x)) f.lock = false;
    const al = /<alignment\b[^>]*>/.exec(x);
    if (al) {
      const aa = attrsOf(al[0]);
      if (aa.horizontal === 'left') f.al = 'l';
      else if (aa.horizontal === 'center') f.al = 'c';
      else if (aa.horizontal === 'right') f.al = 'r';
      if (aa.wrapText === '1' || aa.wrapText === 'true') f.wrap = true;
      if (aa.vertical === 'top') f.va = 't';
      else if (aa.vertical === 'center') f.va = 'm';
      else if (aa.vertical === 'bottom') f.va = 'b';
      if (aa.indent && +aa.indent > 0) f.ind = Math.min(15, Math.round(+aa.indent));
    }
    return { fmt: Object.keys(f).length ? f : undefined };
  });
}

function parseShared(xml: string): string[] {
  const out: string[] = [];
  for (const m of xml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)) {
    const body = m[1].replace(/<rPh\b[\s\S]*?<\/rPh>/g, '');
    out.push([...body.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((t) => unesc(t[1])).join(''));
  }
  return out;
}

const textRaw = (s: string) => (parseStoredNumber(s) !== null || /^(TRUE|FALSE)$/.test(s) || s[0] === '=' || s[0] === "'" ? "'" + s : s);

const DV_OPS: Record<string, DvRule['op']> = { between: 'between', notBetween: 'notBetween', equal: 'eq', notEqual: 'ne', greaterThan: 'gt', lessThan: 'lt', greaterThanOrEqual: 'ge', lessThanOrEqual: 'le' };

function mergeXml(sh: Sheet): string {
  const m = sh.merges ?? [];
  return m.length ? `<mergeCells count="${m.length}">${m.map((x) => `<mergeCell ref="${colName(x.c1)}${x.r1 + 1}:${colName(x.c2)}${x.r2 + 1}"/>`).join('')}</mergeCells>` : '';
}

function parseRef(ref: string): Rect | null {
  const [a, b] = ref.split(':');
  const p = parseCellRef(a.replace(/\$/g, ''));
  const q = b ? parseCellRef(b.replace(/\$/g, '')) : p;
  return p && q ? { r1: p.r, c1: p.c, r2: q.r, c2: q.c } : null;
}

function parseSheet(xml: string, name: string, id: string, shared: string[], xfs: XfInfo[]): Sheet {
  const sh = newSheet(id, name);
  const view = /<sheetView\b[^>]*>/.exec(xml)?.[0] ?? '';
  const va = attrsOf(view);
  sh.rtl = va.rightToLeft === '1' || va.rightToLeft === 'true';
  if (/<sheetProtection\b[^>]*\bsheet="(1|true)"/.test(xml)) sh.protect = true;
  sh.showGrid = !(va.showGridLines === '0' || va.showGridLines === 'false');
  const pane = /<pane\b[^>]*>/.exec(xml)?.[0];
  if (pane) {
    const pa = attrsOf(pane);
    if (pa.state === 'frozen' || pa.state === 'frozenSplit') sh.freeze = { rows: Math.round(+(pa.ySplit ?? 0)), cols: Math.round(+(pa.xSplit ?? 0)) };
  }
  const colLv = new Map<number, number>();
  const rowLv = new Map<number, number>();
  for (const m of xml.matchAll(/<col\b[^>]*>/g)) {
    const a = attrsOf(m[0]);
    const lo = +a.min - 1;
    const hi = Math.min(+a.max - 1, lo + 200);
    for (let c = lo; c <= hi; c++) {
      if (a.outlineLevel && +a.outlineLevel > 0) colLv.set(c, Math.min(7, +a.outlineLevel));
      if (a.width && +a.width > 0 && a.customWidth !== '0') sh.colW[c] = Math.round(+a.width * 7);
      if (a.hidden === '1' || a.hidden === 'true') sh.hiddenCols.push(c);
    }
  }
  for (const m of xml.matchAll(/<mergeCell\b[^>]*>/g)) {
    const rc = parseRef(attrsOf(m[0]).ref ?? '');
    if (rc && (rc.r1 !== rc.r2 || rc.c1 !== rc.c2) && rc.c2 < 702) (sh.merges ??= []).push(rc);
  }
  const data: string[][] = [];
  const fmt: Record<string, SheetFmt> = {};
  const sharedF = new Map<string, { raw: string; r: number; c: number }>();
  let maxC = 0;
  for (const rm of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const ra = attrsOf(rm[1]);
    const r = ra.r ? +ra.r - 1 : data.length;
    if (r >= 100000) continue;
    if (ra.ht && ra.customHeight !== '0') sh.rowH[r] = Math.round(+ra.ht / 0.75);
    if (ra.hidden === '1' || ra.hidden === 'true') sh.hiddenRows.push(r);
    if (ra.outlineLevel && +ra.outlineLevel > 0) rowLv.set(r, Math.min(7, +ra.outlineLevel));
    const body = rm[2] ?? '';
    for (const cm of body.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ca = attrsOf(cm[1]);
      const pos = parseCellRef((ca.r ?? '').replace(/\$/g, ''));
      if (!pos || pos.c >= 702) continue;
      const cb = cm[2] ?? '';
      const xf = xfs[+(ca.s ?? 0)]?.fmt;
      const v = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(cb)?.[1];
      const fm = /<f\b([^>]*?)(?:\/>|>([\s\S]*?)<\/f>)/.exec(cb);
      let raw = '';
      if (fm) {
        const fa = attrsOf(fm[1]);
        let ftext = unesc(fm[2] ?? '').replace(/_xlfn\.|_xlws\./g, '');
        if (fa.t === 'shared' && fa.si !== undefined) {
          if (ftext) sharedF.set(fa.si, { raw: '=' + ftext, r: pos.r, c: pos.c });
          else {
            const base = sharedF.get(fa.si);
            if (base) ftext = shiftFormula(base.raw, pos.r - base.r, pos.c - base.c).slice(1);
          }
        }
        if (ftext) raw = '=' + ftext;
        else if (v !== undefined) raw = unesc(v);
      } else if (ca.t === 's') raw = textRaw(shared[+(v ?? -1)] ?? '');
      else if (ca.t === 'inlineStr') raw = textRaw([...cb.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((t) => unesc(t[1])).join(''));
      else if (ca.t === 'str') raw = textRaw(unesc(v ?? ''));
      else if (ca.t === 'b') raw = v === '1' ? 'TRUE' : 'FALSE';
      else if (ca.t === 'e') raw = "'" + unesc(v ?? '');
      else if (v !== undefined) {
        const n = Number(unesc(v));
        raw = Number.isFinite(n) ? String(n) : textRaw(unesc(v));
      }
      if (raw[0] !== '=') raw = faLetters(raw);
      if (raw === '' && !xf) continue;
      (data[pos.r] ??= [])[pos.c] = raw;
      if (xf) fmt[fmtKey(pos.r, pos.c)] = { ...xf };
      if (pos.c > maxC) maxC = pos.c;
    }
  }
  for (let r = 0; r < data.length; r++) {
    const row = (data[r] ??= []);
    for (let c = 0; c < row.length; c++) if (row[c] === undefined) row[c] = '';
  }
  sh.data = data;
  sh.fmt = fmt;
  const grp = [...groupsFromLevels(rowLv, 'row'), ...groupsFromLevels(colLv, 'col')];
  if (grp.length) sh.groups = grp;
  const pg = parsePage(xml);
  if (pg) sh.page = pg;
  sh.rows = Math.max(100, data.length + 30);
  sh.cols = Math.max(26, maxC + 5);
  // data validation
  const dv: DvRule[] = [];
  for (const m of xml.matchAll(/<dataValidation\b([^>]*?)(?:\/>|>([\s\S]*?)<\/dataValidation>)/g)) {
    const a = attrsOf(m[1]);
    const f1 = /<formula1>([\s\S]*?)<\/formula1>/.exec(m[2] ?? '')?.[1];
    const f2 = /<formula2>([\s\S]*?)<\/formula2>/.exec(m[2] ?? '')?.[1];
    const kind = a.type === 'textLength' ? 'length' : a.type;
    if (!['list', 'whole', 'decimal', 'date', 'length', 'custom'].includes(kind)) continue;
    for (const ref of (a.sqref ?? '').split(/\s+/)) {
      const rect = parseRef(ref);
      if (!rect) continue;
      const one = unesc(f1 ?? '');
      const rule: DvRule = {
        id: `dv${dv.length + 1}`, rect, kind: kind as DvRule['kind'], op: DV_OPS[a.operator ?? 'between'] ?? 'between', a: '', b: '', list: '',
        blank: a.allowBlank === '1' || a.allowBlank === 'true', alert: a.errorStyle === 'warning' || a.errorStyle === 'information' ? 'warn' : 'stop', msg: a.error ?? '',
      };
      if (kind === 'list') rule.list = /^".*"$/.test(one) ? one.slice(1, -1) : '=' + one.replace(/\$/g, '');
      else if (kind === 'custom') rule.a = '=' + one;
      else {
        rule.a = one;
        rule.b = unesc(f2 ?? '');
      }
      dv.push(rule);
    }
  }
  if (dv.length) sh.dv = dv;
  return sh;
}

/** Reads the worksheets of an .xlsx file (values, formulas, basic formats, widths, freeze panes, validation). */
export async function xlsxToSheets(buf: ArrayBuffer, newId: () => string): Promise<Sheet[]> {
  const files = await unzip(buf);
  const text = (n: string) => (files.has(n) ? new TextDecoder().decode(files.get(n)!) : '');
  const wbXml = text('xl/workbook.xml');
  if (!wbXml) throw new Error('Not an Excel workbook');
  const rels = new Map<string, string>();
  for (const m of text('xl/_rels/workbook.xml.rels').matchAll(/<Relationship\b[^>]*>/g)) {
    const a = attrsOf(m[0]);
    if (a.Id && a.Target) rels.set(a.Id, a.Target.replace(/^\//, '').replace(/^(?!xl\/)/, 'xl/'));
  }
  const shared = parseShared(text('xl/sharedStrings.xml'));
  const xfs = parseStyles(text('xl/styles.xml'));
  const out: Sheet[] = [];
  const seen = new Set<string>();
  for (const m of wbXml.matchAll(/<sheet\b[^>]*>/g)) {
    const a = attrsOf(m[0]);
    const target = rels.get(a['r:id'] ?? '');
    if (!target || !files.has(target)) continue;
    let name = (a.name ?? 'Sheet').slice(0, 31);
    let n = name;
    for (let i = 2; seen.has(n.toLowerCase()); i++) n = `${name.slice(0, 28)}_${i}`;
    name = n;
    seen.add(name.toLowerCase());
    const sx = text(target);
    const sheet = parseSheet(sx, name, newId(), shared, xfs);
    if (/^(hidden|veryHidden)$/.test(a.state ?? '')) sheet.hiddenSheet = true;
    const tc = /<tabColor\b[^>]*\brgb="[0-9A-Fa-f]{2}([0-9A-Fa-f]{6})"/.exec(sx);
    if (tc) sheet.tabColor = '#' + tc[1].toLowerCase();
    // table parts
    const relPath = target.replace(/([^/]+)$/, '_rels/$1.rels');
    const srels = new Map<string, string>();
    for (const rm of text(relPath).matchAll(/<Relationship\b[^>]*>/g)) {
      const ra = xAttrs(rm[0]);
      if (ra.Id && ra.Target) srels.set(ra.Id, ra.Target.startsWith('/') ? ra.Target.slice(1) : target.replace(/[^/]+$/, '') + ra.Target);
    }
    for (const rm of text(relPath).matchAll(/<Relationship\b[^>]*>/g)) {
      const ra = xAttrs(rm[0]);
      if (!/\/comments$/.test(ra.Type ?? '') || !ra.Target) continue;
      const cpath = (ra.Target.startsWith('/') ? ra.Target.slice(1) : target.replace(/[^/]+$/, '') + ra.Target).replace(/[^/]+\/\.\.\//g, '');
      if (!files.has(cpath)) continue;
      for (const cm of text(cpath).matchAll(/<comment\b([^>]*)>([\s\S]*?)<\/comment>/g)) {
        const ref = /^\$?([A-Za-z]+)\$?(\d+)$/.exec(xAttrs(`<c ${cm[1]}>`).ref ?? '');
        if (!ref) continue;
        const note = [...cm[2].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((t) => unesc(t[1])).join('');
        if (note) (sheet.notes ??= {})[fmtKey(+ref[2] - 1, colIndex(ref[1].toUpperCase()))] = note;
      }
    }
    for (const tm of sx.matchAll(/<tablePart\b[^>]*>/g)) {
      const path = srels.get(xAttrs(tm[0])['r:id'] ?? '')?.replace(/[^/]+\/\.\.\//g, '');
      const t = path && files.has(path) ? parseTable(text(path)) : null;
      if (t) (sheet.tables ??= []).push(t);
    }
    if (sheet.tables?.length && !sheet.filter) {
      const t = sheet.tables[0];
      sheet.filter = { row: t.rect.r1, c1: t.rect.c1, c2: t.rect.c2, hidden: {} };
    }
    out.push(sheet);
  }
  if (!out.length) throw new Error('The workbook has no worksheets');
  if (out.every((x) => x.hiddenSheet)) delete out[0].hiddenSheet;
  // defined names, print areas and print titles
  for (const dm of wbXml.matchAll(/<definedName\b([^>]*)>([\s\S]*?)<\/definedName>/g)) {
    const da = xAttrs(dm[1]);
    const val = xmlUnesc(dm[2]).trim();
    const li = da.localSheetId !== undefined ? +da.localSheetId : -1;
    if (da.name === '_xlnm.Print_Area' && out[li]) {
      const rc = parseRef(val.replace(/^.*!/, '').split(',')[0]);
      if (rc) (out[li].page ??= {}).area = rc;
    } else if (da.name === '_xlnm.Print_Titles' && out[li]) {
      const pg = (out[li].page ??= {});
      const mr = /\$(\d+):\$(\d+)/.exec(val);
      if (mr) pg.repRows = { r1: Math.max(0, +mr[1] - 1), r2: Math.max(0, +mr[2] - 1) };
      const mc = /\$([A-Z]{1,3}):\$([A-Z]{1,3})/i.exec(val);
      if (mc) pg.repCols = { c1: colIndex(mc[1].toUpperCase()), c2: colIndex(mc[2].toUpperCase()) };
    } else if (!da.name?.startsWith('_xlnm.') && li < 0 && /^[A-Za-z_][\w.]*$/.test(da.name ?? '') && /^'?[^!]+'?![$A-Za-z0-9:]+$/.test(val)) {
      (out[0].names ??= {})[da.name] = '=' + val;
    }
  }
  return out;
}


/** Excel workbook file names we can read: normal, macro-enabled and template variants (the cell data is stored the same way). */
export const isExcelName = (name: string): boolean => /\.(xlsx|xlsm|xltx|xltm)$/i.test(name);
/** The file name without its Excel extension. */
export const excelBaseName = (name: string): string => name.replace(/\.(xlsx|xlsm|xltx|xltm)$/i, '');

export interface MacroInfo {
  /** a VBA project (vbaProject.bin) is inside — never read or run */
  vba: boolean;
  /** old Excel 4 macro sheets are inside — never run */
  xlm: boolean;
}
/** Does this workbook carry macros? Only looks at the file list; nothing is read or executed. */
export async function xlsxMacroInfo(buf: ArrayBuffer): Promise<MacroInfo> {
  const names = [...(await unzip(buf)).keys()].map((n) => n.toLowerCase());
  return { vba: names.some((n) => n === 'xl/vbaproject.bin'), xlm: names.some((n) => n.startsWith('xl/macrosheets/')) };
}
