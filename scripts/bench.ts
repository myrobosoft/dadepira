// Speed / memory benchmark of the data core (no browser, no SQL engine): CSV import, filling a sheet, formulas.
// Run:  npx tsx scripts/bench.ts [rows ...]      e.g.  npx tsx scripts/bench.ts 10000 100000 1000000
// Numbers depend on the machine; compare them only with numbers from the same machine. SQL timing needs the real engine (browser).
import { buildCsvDraft } from '../src/core/importers';
import { Workbook, newSheet, setCells } from '../src/core/sheet';
import { MAX_ROWS } from '../src/core/a1';

const sizes = process.argv.slice(2).map(Number).filter((n) => n > 0);
if (!sizes.length) sizes.push(10_000, 100_000, 1_000_000);
const mb = (b: number) => (b / 1048576).toFixed(0) + ' MB';
const ms = (t: number) => (t < 1000 ? t.toFixed(0) + ' ms' : (t / 1000).toFixed(2) + ' s');
function time<T>(f: () => T): [T, number] { const t = performance.now(); const r = f(); return [r, performance.now() - t]; }
const heap = () => { (globalThis as any).gc?.(); return process.memoryUsage().heapUsed; };

function makeCsv(n: number): string {
  const cities = ['Tehran', 'Shiraz', 'Tabriz', 'Isfahan', 'Mashhad', 'Ahvaz', 'Rasht', 'Kerman'];
  const out: string[] = ['id,name,city,qty,price,date,score,note'];
  let s = 12345; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 1; i <= n; i++) out.push(`${i},item ${i},${cities[i % 8]},${1 + Math.floor(rnd() * 50)},${(rnd() * 1000).toFixed(2)},2026-${String(1 + (i % 12)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')},${(rnd() * 100).toFixed(1)},"note, with comma ${i}"`);
  return out.join('\n');
}

console.log(`node ${process.version}, ${process.arch}, sheet row limit in the app: ${MAX_ROWS.toLocaleString('en')}`);
console.log('rows'.padEnd(10) + 'csv size'.padEnd(10) + 'import'.padEnd(12) + 'heap after'.padEnd(12) + 'sheet fill'.padEnd(12) + 'SUM+AVG'.padEnd(12) + 'recalc 1 cell');
for (const n of sizes) {
  const base = heap();
  const text = makeCsv(n);
  const size = (text.length / 1048576).toFixed(1) + ' MB';
  let imp = 'failed', after = '-';
  try {
    const [draft, t] = time(() => buildCsvDraft('bench.csv', text));
    imp = ms(t); after = mb(heap() - base);
    if ((draft as any).rows?.length !== undefined && (draft as any).rows.length !== n) imp += ` (rows=${(draft as any).rows.length}?)`;
  } catch (e) { imp = 'error: ' + (e as Error).message.slice(0, 40); }
  // the sheet holds at most MAX_ROWS rows; fill as much as it takes
  const rows = Math.min(n, MAX_ROWS - 2);
  let fill = '-', agg = '-', one = '-';
  try {
    let sh = newSheet('s1', 'Sheet1');
    const edits = [] as { r: number; c: number; raw: string }[];
    for (let r = 0; r < rows; r++) { edits.push({ r, c: 0, raw: String(r + 1) }); edits.push({ r, c: 1, raw: String((r * 7919) % 1000) }); }
    edits.push({ r: rows, c: 1, raw: `=SUM(B1:B${rows})` }, { r: rows + 1, c: 1, raw: `=AVERAGE(B1:B${rows})` });
    const [s2, t1] = time(() => setCells(sh, edits)); sh = s2; fill = ms(t1) + (rows < n ? '*' : '');
    const [, t2] = time(() => { const wb = new Workbook([sh]); (wb as any).get(0, rows, 1); (wb as any).get(0, rows + 1, 1); });
    agg = ms(t2);
    const sh3 = setCells(sh, [{ r: 0, c: 1, raw: '5' }]);
    const [, t3] = time(() => { const wb = new Workbook([sh3]); (wb as any).get(0, rows, 1); });
    one = ms(t3);
  } catch (e) { fill = 'error: ' + (e as Error).message.slice(0, 40); }
  console.log(String(n).padEnd(10) + size.padEnd(10) + imp.padEnd(12) + after.padEnd(12) + fill.padEnd(12) + agg.padEnd(12) + one);
}
console.log('* = the sheet was limited to its row limit');
