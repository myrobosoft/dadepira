// Master–detail print form from a relation: the parent record on top, the related child rows as a table below
// ({{#each child}} row) — built from the form template syntax in forms.ts.
import { ends } from './integrity';
import { escapeHtml } from './forms';
import type { Relation, Table } from './types';

export interface MasterDetailForm {
  parentTable: string;
  childTable: string;
  alias: string;
  parentSql: string;
  childSql: string;
  parentCol: string;
  childCol: string;
  html: string;
}

const okName = (c: string) => !/[{}]/.test(c);
const qs = (n: string) => `"${n.replace(/"/g, '""')}"`;

/** Child-table alias usable as {{alias.column}}: letters, digits and underscore only. */
export function aliasOf(name: string, taken: string[] = []): string {
  let a = name.toLowerCase().replace(/[^\p{L}\p{N}_]+/gu, '_').replace(/^_+|_+$/g, '') || 'detail';
  if (/^\d/.test(a)) a = 'd' + a;
  const base = a;
  let n = 2;
  while (taken.includes(a)) a = `${base}${n++}`;
  return a;
}

export function buildMasterDetailForm(rel: Relation, tables: Table[], fa: boolean, takenAliases: string[] = []): MasterDetailForm | null {
  const e = ends(rel);
  if (!e) return null;
  const parent = tables.find((t) => t.name === e.parent.table);
  const child = tables.find((t) => t.name === e.child.table);
  if (!parent || !child) return null;
  const alias = aliasOf(child.name, takenAliases);
  const pcols = parent.columns.map((c) => c.name).filter(okName);
  const ccols = child.columns.map((c) => c.name).filter(okName);
  const dir = fa ? 'rtl' : 'ltr';
  const cell = 'border:1px solid #bbb;padding:4px 8px';
  const head = `<h2 style="margin:0 0 8px">${escapeHtml(parent.name)} — {{${escapeHtml(e.parent.column)}}}</h2>`;
  const info = `<table style="border-collapse:collapse;width:100%;margin-bottom:14px"><tbody>${pcols.map((c) => `<tr><th style="${cell};text-align:start;width:30%;background:#f3f3f3">${escapeHtml(c)}</th><td style="${cell}">{{${escapeHtml(c)}}}</td></tr>`).join('')}</tbody></table>`;
  const detail = `<h3 style="margin:0 0 6px">${escapeHtml(child.name)}</h3><table style="border-collapse:collapse;width:100%"><thead><tr>${ccols.map((c) => `<th style="${cell};background:#f3f3f3">${escapeHtml(c)}</th>`).join('')}</tr></thead><tbody><tr>{{#each ${alias}}}${ccols.map((c) => `<td style="${cell}">{{${alias}.${escapeHtml(c)}}}</td>`).join('')}</tr></tbody></table>`;
  return {
    parentTable: parent.name, childTable: child.name, alias,
    parentSql: `SELECT * FROM ${qs(parent.name)}`, childSql: `SELECT * FROM ${qs(child.name)}`,
    parentCol: e.parent.column, childCol: e.child.column,
    html: `<div dir="${dir}">${head}${info}${detail}</div>`,
  };
}
