import type { Out, Report, StepOut } from './advisor';
import { chartImgHtml, chartSvg } from './anChart';
import type { ChartData } from './anChart';

const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function tableHtml(t: Out): string {
  const th = t.head.map((h) => `<th>${esc(h)}</th>`).join('');
  const tr = t.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('');
  return (t.title ? `<p><b>${esc(t.title)}</b></p>` : '') + `<table border="1" style="border-collapse:collapse"><thead><tr>${th}</tr></thead><tbody>${tr}</tbody></table>`;
}
export function chartHtml(c: ChartData): string {
  const svg = chartSvg(c);
  return svg ? chartImgHtml(svg, c.title) : '';
}
export function stepHtml(title: string, out: StepOut | undefined): string {
  if (!out) return '';
  return `<h3>${esc(title)}</h3><p>${esc(out.summary)}</p>` + (out.tables ?? []).map(tableHtml).join('') + (out.charts ?? []).map(chartHtml).join('');
}
/** The whole run as report HTML: verdict, bullets, then every step with its tables and charts. */
export function runHtml(report: Report | null, done: { title: string; out?: StepOut }[]): string {
  const head = report ? `<h2>${esc(report.headline)}</h2><p><i>${esc(report.designLabel)}</i></p><ul>${report.bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>` : '';
  return head + done.map((d) => stepHtml(d.title, d.out)).join('');
}
