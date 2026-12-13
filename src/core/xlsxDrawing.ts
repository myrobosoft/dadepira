// Charts and shapes of a sheet as DrawingML parts of an .xlsx (xl/drawings + xl/charts).
import { colName } from './a1';
import { chartContent } from './sheetCharts';
import type { SheetChart } from './sheetCharts';
import type { Sheet, Workbook } from './sheet';
import { isLine } from './shapes';
import { clampOrder, clampPeriod } from './trend';
import type { TrendSpec } from './trend';
import type { ShapeStyle, ShapeType } from './shapes';

const EMU = 9525;
const NS_X = 'xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const NS_C = 'xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));
const emu = (px: number) => Math.max(0, Math.round(px * EMU));
const qSheet = (n: string) => `'${n.replace(/'/g, "''")}'`;
const abs = (c: number, r: number) => `$${colName(c)}$${r + 1}`;

const NAMED: Record<string, string> = { black: '000000', white: 'FFFFFF', red: 'FF0000', green: '008000', blue: '0000FF', yellow: 'FFFF00', orange: 'FFA500', purple: '800080', gray: '808080', grey: '808080', pink: 'FFC0CB', brown: 'A52A2A', cyan: '00FFFF', magenta: 'FF00FF', transparent: 'FFFFFF' };
/** CSS colour → 6-digit hex (no #); unknown colours become mid-grey. */
export function hexOf(css: string | undefined, fallback = '808080'): string {
  const v = (css ?? '').trim().toLowerCase();
  let m = /^#([0-9a-f]{6})/.exec(v);
  if (m) return m[1].toUpperCase();
  m = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(v);
  if (m) return (m[1] + m[1] + m[2] + m[2] + m[3] + m[3]).toUpperCase();
  m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/.exec(v);
  if (m) return [m[1], m[2], m[3]].map((x) => Math.min(255, +x).toString(16).padStart(2, '0')).join('').toUpperCase();
  return NAMED[v] ?? fallback;
}

const PRST: Record<ShapeType, string> = {
  rect: 'rect', round: 'roundRect', ellipse: 'ellipse', triangle: 'triangle', rtriangle: 'rtTriangle', diamond: 'diamond', parallelogram: 'parallelogram',
  trapezoid: 'trapezoid', pentagon: 'pentagon', hexagon: 'hexagon', octagon: 'octagon', star: 'star5', star4: 'star4', heart: 'heart', plus: 'plus',
  cross: 'mathMultiply', cloud: 'cloud', cylinder: 'can', arrowR: 'rightArrow', arrowL: 'leftArrow', arrowU: 'upArrow', arrowD: 'downArrow', arrowLR: 'leftRightArrow',
  chevron: 'chevron', callout: 'wedgeRoundRectCallout', banner: 'ribbon2', line: 'line', arrowLine: 'line', dblArrowLine: 'line',
};

const fillXml = (st: ShapeStyle): string => {
  if (st.fill === 'none') return '<a:noFill/>';
  const a = Math.round(Math.max(0, Math.min(1, (st.fillAlpha ?? 1) * (st.opacity ?? 1))) * 100000);
  const clr = (c: string) => `<a:srgbClr val="${hexOf(c)}">${a < 100000 ? `<a:alpha val="${a}"/>` : ''}</a:srgbClr>`;
  if ((st.fx === 'linear' || st.fx === 'glossy' || st.fx === 'glass' || st.fx === 'metal') && st.fill2)
    return `<a:gradFill rotWithShape="1"><a:gsLst><a:gs pos="0">${clr(st.fill)}</a:gs><a:gs pos="100000">${clr(st.fill2)}</a:gs></a:gsLst><a:lin ang="${Math.round(((st.angle ?? 90) % 360) * 60000)}" scaled="0"/></a:gradFill>`;
  if (st.fx === 'radial' && st.fill2) return `<a:gradFill rotWithShape="1"><a:gsLst><a:gs pos="0">${clr(st.fill)}</a:gs><a:gs pos="100000">${clr(st.fill2)}</a:gs></a:gsLst><a:path path="circle"><a:fillToRect l="50000" t="50000" r="50000" b="50000"/></a:path></a:gradFill>`;
  return `<a:solidFill>${clr(st.fill)}</a:solidFill>`;
};

const lineXml = (st: ShapeStyle): string => {
  if (st.stroke === 'none' || st.strokeW <= 0) return '<a:ln><a:noFill/></a:ln>';
  const dash = st.dash === 'dashed' ? 'dash' : st.dash === 'dotted' ? 'sysDot' : 'solid';
  const heads = st.type === 'dblArrowLine' ? '<a:headEnd type="triangle"/><a:tailEnd type="triangle"/>' : st.type === 'arrowLine' ? '<a:tailEnd type="triangle"/>' : '';
  return `<a:ln w="${emu(st.strokeW)}"><a:solidFill><a:srgbClr val="${hexOf(st.stroke, '000000')}"/></a:solidFill><a:prstDash val="${dash}"/>${heads}</a:ln>`;
};

function shapeAnchor(ch: SheetChart, n: number): string {
  const st = ch.shape as ShapeStyle;
  const type: ShapeType = st.parts?.[0]?.type ?? st.type;
  const pos = `<xdr:pos x="${emu(ch.x)}" y="${emu(ch.y)}"/><xdr:ext cx="${emu(ch.w)}" cy="${emu(ch.h)}"/>`;
  const rot = st.rotate ? ` rot="${Math.round((((st.rotate % 360) + 360) % 360) * 60000)}"` : '';
  const xfrm = `<a:xfrm${rot}><a:off x="${emu(ch.x)}" y="${emu(ch.y)}"/><a:ext cx="${emu(ch.w)}" cy="${emu(ch.h)}"/></a:xfrm>`;
  const geom = `<a:prstGeom prst="${PRST[type] ?? 'rect'}"><a:avLst/></a:prstGeom>`;
  const eff = st.shadow ? '<a:effectLst><a:outerShdw blurRad="63500" dist="38100" dir="2700000" algn="tl" rotWithShape="0"><a:srgbClr val="000000"><a:alpha val="40000"/></a:srgbClr></a:outerShdw></a:effectLst>' : '';
  if (isLine(st.type)) {
    return `<xdr:absoluteAnchor>${pos}<xdr:cxnSp macro=""><xdr:nvCxnSpPr><xdr:cNvPr id="${n + 1}" name="Line ${n}"/><xdr:cNvCxnSpPr/></xdr:nvCxnSpPr><xdr:spPr>${xfrm}${geom}${lineXml(st)}${eff}</xdr:spPr></xdr:cxnSp><xdr:clientData/></xdr:absoluteAnchor>`;
  }
  const size = Math.round((st.textSize ?? 14) * 75);
  const text = st.text
    ? `<xdr:txBody><a:bodyPr vertOverflow="clip" horzOverflow="clip" wrap="square" anchor="ctr"/><a:lstStyle/>${st.text.split('\n').map((l) => `<a:p><a:pPr algn="ctr"/><a:r><a:rPr lang="en-US" sz="${size}" b="${st.bold ? 1 : 0}"><a:solidFill><a:srgbClr val="${hexOf(st.textColor, '000000')}"/></a:solidFill></a:rPr><a:t>${esc(l)}</a:t></a:r></a:p>`).join('')}</xdr:txBody>`
    : '<xdr:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="en-US"/></a:p></xdr:txBody>';
  return `<xdr:absoluteAnchor>${pos}<xdr:sp macro="" textlink=""><xdr:nvSpPr><xdr:cNvPr id="${n + 1}" name="Shape ${n}"/><xdr:cNvSpPr/></xdr:nvSpPr><xdr:spPr>${xfrm}${geom}${fillXml(st)}${lineXml(st)}${eff}</xdr:spPr>${text}</xdr:sp><xdr:clientData/></xdr:absoluteAnchor>`;
}

const txXml = (s: string, sz = 1400) => `<c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="${sz}" b="0"/></a:pPr><a:r><a:rPr lang="en-US" sz="${sz}" b="0"/><a:t>${esc(s)}</a:t></a:r></a:p></c:rich></c:tx>`;
const PALETTE = ['4472C4', 'ED7D31', 'A5A5A5', 'FFC000', '5B9BD5', '70AD47', '264478', '9E480E'];
const strCache = (vals: string[]) => `<c:strCache><c:ptCount val="${vals.length}"/>${vals.map((v, i) => `<c:pt idx="${i}"><c:v>${esc(v)}</c:v></c:pt>`).join('')}</c:strCache>`;
/** <c:trendline> for a series (Excel draws the line itself from the live cells). */
export function trendlineXml(t: TrendSpec | undefined, color: string): string {
  if (!t) return '';
  const type = { linear: 'linear', poly: 'poly', exp: 'exp', log: 'log', power: 'power', ma: 'movingAvg' }[t.kind];
  const ma = t.kind === 'ma';
  return `<c:trendline><c:spPr><a:ln w="19050" cap="rnd"><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:prstDash val="sysDash"/></a:ln></c:spPr><c:trendlineType val="${type}"/>${t.kind === 'poly' ? `<c:order val="${clampOrder(t.order)}"/>` : ''}${ma ? `<c:period val="${clampPeriod(t.period)}"/>` : ''}<c:dispRSqr val="${!ma && t.r2 ? 1 : 0}"/><c:dispEq val="${!ma && t.equation ? 1 : 0}"/></c:trendline>`;
}
const numCache = (vals: (number | null)[]) => `<c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${vals.length}"/>${vals.map((v, i) => (v === null ? '' : `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`)).join('')}</c:numCache>`;

/** The chart part for one sheet chart; series reference the sheet's cells so the chart stays live in Excel. */
export function chartXml(wb: Workbook, si: number, sheetName: string, ch: SheetChart): string {
  const q = esc(qSheet(sheetName));
  const rc = ch.rect;
  const r0 = rc.r1 + (ch.header ? 1 : 0);
  const c0 = rc.c1 + (ch.labels ? 1 : 0);
  const content = chartContent(wb, si, ch);
  const rng = (c: number) => `${q}!${abs(c, r0)}:${abs(c, rc.r2)}`;
  const serName = (c: number, fallback: string) => (ch.header ? `<c:tx><c:strRef><c:f>${q}!${abs(c, rc.r1)}</c:f>${strCache([fallback])}</c:strRef></c:tx>` : `<c:tx><c:v>${esc(fallback)}</c:v></c:tx>`);
  const sp = (i: number, line: boolean) => (line ? `<c:spPr><a:ln w="28575"><a:solidFill><a:srgbClr val="${PALETTE[i % 8]}"/></a:solidFill></a:ln></c:spPr>` : `<c:spPr><a:solidFill><a:srgbClr val="${PALETTE[i % 8]}"/></a:solidFill></c:spPr>`);
  let plot = '';
  if (content.kind === 'scatter') {
    const xc = ch.labels ? rc.c1 : c0;
    const yc = ch.labels ? c0 : c0 + 1;
    const xs = content.points.map((p) => p.x), ys = content.points.map((p) => p.y);
    plot = `<c:scatterChart><c:scatterStyle val="lineMarker"/><c:varyColors val="0"/><c:ser><c:idx val="0"/><c:order val="0"/>${serName(yc, content.yName)}<c:spPr><a:ln w="19050"><a:noFill/></a:ln></c:spPr><c:marker><c:symbol val="circle"/><c:size val="7"/><c:spPr><a:solidFill><a:srgbClr val="${PALETTE[0]}"/></a:solidFill></c:spPr></c:marker>${trendlineXml(ch.trend, PALETTE[1])}<c:xVal><c:numRef><c:f>${rng(xc)}</c:f>${numCache(xs)}</c:numRef></c:xVal><c:yVal><c:numRef><c:f>${rng(yc)}</c:f>${numCache(ys)}</c:numRef></c:yVal><c:smooth val="0"/></c:ser><c:axId val="111"/><c:axId val="222"/></c:scatterChart><c:valAx><c:axId val="111"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/><c:numFmt formatCode="General" sourceLinked="1"/><c:tickLblPos val="nextTo"/><c:crossAx val="222"/><c:crosses val="autoZero"/></c:valAx><c:valAx><c:axId val="222"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="l"/><c:majorGridlines/><c:numFmt formatCode="General" sourceLinked="1"/><c:tickLblPos val="nextTo"/><c:crossAx val="111"/><c:crosses val="autoZero"/></c:valAx>`;
  } else {
    const d = content.data;
    const cat = ch.labels ? `<c:cat><c:strRef><c:f>${q}!${abs(rc.c1, r0)}:${abs(rc.c1, rc.r2)}</c:f>${strCache(d.categories)}</c:strRef></c:cat>` : `<c:cat><c:strLit><c:ptCount val="${d.categories.length}"/>${d.categories.map((v, i) => `<c:pt idx="${i}"><c:v>${esc(v)}</c:v></c:pt>`).join('')}</c:strLit></c:cat>`;
    const trendOn = !!ch.trend && ch.type !== 'bar' && ch.type !== 'pie' && !(ch.stacked && (ch.type === 'column' || ch.type === 'area'));
    const sers = (line: boolean, extra = '') => d.series.map((s, i) => `<c:ser><c:idx val="${i}"/><c:order val="${i}"/>${serName(c0 + i, s.name)}${sp(i, line)}${extra}${trendOn ? trendlineXml(ch.trend, PALETTE[i % 8]) : ''}${cat}<c:val><c:numRef><c:f>${rng(c0 + i)}</c:f>${numCache(s.values)}</c:numRef></c:val></c:ser>`).join('');
    const axes = (horizontal: boolean) => `<c:catAx><c:axId val="111"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="${horizontal ? 'l' : 'b'}"/><c:numFmt formatCode="General" sourceLinked="0"/><c:tickLblPos val="nextTo"/><c:crossAx val="222"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/></c:catAx><c:valAx><c:axId val="222"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="${horizontal ? 'b' : 'l'}"/><c:majorGridlines/><c:numFmt formatCode="General" sourceLinked="1"/><c:tickLblPos val="nextTo"/><c:crossAx val="111"/><c:crosses val="autoZero"/></c:valAx>`;
    const grouping = ch.stacked ? 'stacked' : 'clustered';
    if (ch.type === 'column' || ch.type === 'bar') plot = `<c:barChart><c:barDir val="${ch.type === 'bar' ? 'bar' : 'col'}"/><c:grouping val="${grouping}"/><c:varyColors val="0"/>${sers(false, '<c:invertIfNegative val="0"/>')}<c:gapWidth val="80"/>${ch.stacked ? '<c:overlap val="100"/>' : ''}<c:axId val="111"/><c:axId val="222"/></c:barChart>${axes(ch.type === 'bar')}`;
    else if (ch.type === 'line') plot = `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${sers(true, '<c:marker><c:symbol val="none"/></c:marker>').replace(/<\/c:val><\/c:ser>/g, '</c:val><c:smooth val="0"/></c:ser>')}<c:marker val="1"/><c:axId val="111"/><c:axId val="222"/></c:lineChart>${axes(false)}`;
    else if (ch.type === 'area') plot = `<c:areaChart><c:grouping val="${ch.stacked ? 'stacked' : 'standard'}"/><c:varyColors val="0"/>${sers(false)}<c:axId val="111"/><c:axId val="222"/></c:areaChart>${axes(false)}`;
    else {
      const s0 = d.series[0];
      const dpts = d.categories.map((_, i) => `<c:dPt><c:idx val="${i}"/><c:bubble3D val="0"/><c:spPr><a:solidFill><a:srgbClr val="${PALETTE[i % 8]}"/></a:solidFill></c:spPr></c:dPt>`).join('');
      plot = `<c:pieChart><c:varyColors val="1"/><c:ser><c:idx val="0"/><c:order val="0"/>${serName(c0, s0?.name ?? '')}${dpts}${cat}<c:val><c:numRef><c:f>${rng(c0)}</c:f>${numCache(s0?.values ?? [])}</c:numRef></c:val></c:ser><c:firstSliceAng val="0"/></c:pieChart>`;
    }
  }
  const legend = content.kind === 'cat' && (ch.type === 'pie' || content.data.series.length > 1) ? '<c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend>' : '';
  const title = ch.title ? `<c:title>${txXml(ch.title)}<c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/>` : '<c:autoTitleDeleted val="1"/>';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><c:chartSpace ${NS_C}><c:roundedCorners val="0"/><c:chart>${title}<c:plotArea><c:layout/>${plot}</c:plotArea>${legend}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart></c:chartSpace>`;
}

export interface DrawingParts {
  /** xl/drawings/drawingN.xml */
  drawing: string;
  /** relationship ids → chart part names, in order (rId1…) */
  chartRels: { rid: string; target: string }[];
  charts: { part: string; xml: string }[];
}

/** Drawing + chart parts for one sheet (null when it has none). `chartStart` is the number of chart parts already used. */
export function sheetDrawing(sh: Sheet, wb: Workbook, si: number, sheetName: string, chartStart: number): DrawingParts | null {
  const items = sh.charts ?? [];
  if (!items.length) return null;
  const anchors: string[] = [];
  const chartRels: DrawingParts['chartRels'] = [];
  const charts: DrawingParts['charts'] = [];
  items.forEach((ch, i) => {
    if (ch.shape) { anchors.push(shapeAnchor(ch, i + 1)); return; }
    const part = `chart${chartStart + charts.length + 1}.xml`;
    const rid = `rId${chartRels.length + 1}`;
    charts.push({ part, xml: chartXml(wb, si, sheetName, ch) });
    chartRels.push({ rid, target: `../charts/${part}` });
    anchors.push(`<xdr:absoluteAnchor><xdr:pos x="${emu(ch.x)}" y="${emu(ch.y)}"/><xdr:ext cx="${emu(ch.w)}" cy="${emu(ch.h)}"/><xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${i + 2}" name="Chart ${i + 1}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="${rid}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:absoluteAnchor>`);
  });
  return { drawing: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><xdr:wsDr ${NS_X}>${anchors.join('')}</xdr:wsDr>`, chartRels, charts };
}
