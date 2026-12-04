/** A table handed from another page (e.g. Analysis) to the report editor's data assistant. */
let pending: string | null = null;

export function tableToTsv(columns: string[], rows: unknown[][]): string {
  const cell = (v: unknown) => (v === null || v === undefined ? '' : String(v).replace(/[\t\r\n]+/g, ' '));
  return [columns.join('\t'), ...rows.map((r) => r.map(cell).join('\t'))].join('\n');
}
export function queueHandoff(tsv: string): void { pending = tsv; }
export function takeHandoff(): string | null { const p = pending; pending = null; return p; }
