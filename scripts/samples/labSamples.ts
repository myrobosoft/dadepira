// "Lab" samples: small projects that show one component each — analysis (groups, regression, clusters), macros (clean / summarise / trigger)
// and files to combine (CSV with equal and reordered headers, an Excel workbook with one sheet per branch).
//   npx tsx scripts/make-samples.ts
import { mkdirSync, writeFileSync } from 'node:fs';
import { uid } from '../../src/core/ids';
import { newSheet } from '../../src/core/sheet';
import { workbookToXlsx } from '../../src/core/xlsx';
import { toCsv } from '../../src/core/exporters';
import type { Cell, Table } from '../../src/core/types';
import { addSheet, addTables } from '../../src/store/actions';
import { getState, setState } from '../../src/store/store';

type Lang = 'en' | 'fa';

function rng(seed: number) { let s = seed; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const normal = (r: () => number) => () => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r());
const col = (name: string, type: 'text' | 'integer' | 'real') => ({ name, type });
const r1 = (x: number) => Math.round(x * 10) / 10;

/* ─────────────────────────── Analysis lab ─────────────────────────── */
export function loadAnalysisLab(): void {
  const lang = getState().lang as Lang;
  const fa = lang === 'fa';
  const N = normal(rng(42));
  const t: Table[] = [];

  // 1. customers: three hidden segments → Analysis → "Explore" finds them (clusters)
  const segs: [number, number, number, number, number, number, number][] = [[70, 10, 5, 24, 4, 80, 15], [70, 60, 15, 6, 2, 120, 25], [60, 200, 30, 1.5, 0.8, 40, 10]];
  const cust: Cell[][] = []; let id = 1;
  for (const [n, rm, rs, om, os, bm, bs] of segs) for (let i = 0; i < n; i++) cust.push([id++, Math.max(1, Math.round(rm + rs * N())), r1(Math.max(0.2, om + os * N())), r1(Math.max(5, bm + bs * N()))]);
  t.push({ name: fa ? 'مشتریان (خوشه‌بندی)' : 'Customers (clusters)', columns: [col(fa ? 'شناسه' : 'id', 'integer'), col(fa ? 'روز از آخرین خرید' : 'days since last order', 'integer'), col(fa ? 'سفارش در سال' : 'orders per year', 'real'), col(fa ? 'میانگین سبد' : 'average basket', 'real')], rows: cust });

  // 2. A/B test: two groups (t-test / Mann-Whitney) and a 0/1 outcome
  const ab: Cell[][] = [];
  for (const [g, mu, p] of [['A', 4.2, 0.12], ['B', 5.1, 0.19]] as [string, number, number][]) for (let i = 0; i < 60; i++) ab.push([g, r1(Math.max(0.5, mu + 1.5 * N())), (rng(i * 7 + (g === 'A' ? 1 : 2))() < p ? 1 : 0)]);
  t.push({ name: fa ? 'آزمون A/B' : 'A/B test', columns: [col(fa ? 'گروه' : 'group', 'text'), col(fa ? 'دقیقه در صفحه' : 'minutes on page', 'real'), col(fa ? 'خرید کرد (۰/۱)' : 'bought (0/1)', 'integer')], rows: ab });

  // 3. training methods: three groups (ANOVA + post-hoc)
  const tr: Cell[][] = [];
  const methods = fa ? ['سخنرانی', 'کارگاه', 'آنلاین'] : ['Lecture', 'Workshop', 'Online'];
  [62, 71, 66].forEach((mu, g) => { for (let i = 0; i < 30; i++) tr.push([methods[g], Math.round(Math.min(100, Math.max(0, mu + 9 * N())))]); });
  t.push({ name: fa ? 'روش آموزش' : 'Training method', columns: [col(fa ? 'روش' : 'method', 'text'), col(fa ? 'نمرهٔ آزمون' : 'exam score', 'integer')], rows: tr });

  // 4. advertising: regression (sales = 50 + 3·spend − 8·price)
  const ad: Cell[][] = [];
  for (let w = 1; w <= 60; w++) { const spend = r1(5 + 20 * rng(w * 13)()), price = r1(8 + 6 * rng(w * 29)()); ad.push([w, spend, price, Math.round(50 + 3 * spend - 8 * price + 6 * N())]); }
  t.push({ name: fa ? 'تبلیغات و فروش' : 'Advertising and sales', columns: [col(fa ? 'هفته' : 'week', 'integer'), col(fa ? 'هزینهٔ تبلیغ' : 'ad spend', 'real'), col(fa ? 'قیمت' : 'price', 'real'), col(fa ? 'فروش' : 'sales', 'integer')], rows: ad });
  addTables(t);
}

/* ─────────────────────────── Macros lab ─────────────────────────── */
export function loadMacrosLab(): void {
  const lang = getState().lang as Lang;
  const fa = lang === 'fa';
  const T = fa
    ? { raw: 'سفارش‌های خام', clean: 'سفارش‌های پاک', sum: 'خلاصهٔ ماهانه', leads: 'سرنخ‌ها', audit: 'گزارش رویداد', cust: 'مشتری', amt: 'مبلغ', date: 'ماه', sheet: 'خلاصه', who: 'چه کسی', qty: 'تعداد', note: 'یادداشت' }
    : { raw: 'Orders raw', clean: 'Orders clean', sum: 'Monthly summary', leads: 'Leads', audit: 'Audit log', cust: 'customer', amt: 'amount', date: 'month', sheet: 'Summary', who: 'who', qty: 'qty', note: 'note' };
  const names = fa ? ['  علی رضایی', 'سارا احمدی ', 'علی رضایی', 'مینا کریمی', 'سارا  احمدی', 'رضا نوری', 'مینا کریمی '] : ['  ali rezaei', 'SARA AHMADI ', 'Ali Rezaei', 'mina karimi', 'Sara  Ahmadi', 'reza nouri', 'Mina Karimi '];
  const amounts = fa ? ['۱٬۲۰۰', '850', '۲۰۰۰', '١٥٠٠', '350', '۱ ۹۰۰', '۱٬۵۰۰'] : ['1,200', '850', '2000', '1500', '350', '1 900', '1,500'];
  const months = ['2026-01', '2026-01', '2026-02', '2026-02', '2026-02', '2026-03', '2026-02'];
  const raw: Table = { name: T.raw, columns: [col(T.cust, 'text'), col(T.amt, 'text'), col(T.date, 'text')], rows: names.map((n, i) => [n, amounts[i], months[i]] as Cell[]) };
  const leads: Table = { name: T.leads, columns: [col(T.who, 'text'), col(T.qty, 'integer')], rows: [] };
  const audit: Table = { name: T.audit, columns: [col(T.who, 'text'), col(T.qty, 'integer'), col(T.note, 'text')], rows: [] };
  addTables([raw, leads, audit]);

  const sh = newSheet(uid('sh'), T.sheet, fa);
  sh.data = [[T.date, T.amt], ['', ''], ['', ''], ['', ''], [fa ? 'جمع' : 'Total', '=SUM(B2:B4)']];
  addSheet(sh, false);

  const q = (s: string) => JSON.stringify(s);
  const lib = [
    '// Shared library: everything here is visible to every function and macro.',
    'function tidyName(s) {',
    '  return String(s || "").trim().replace(/\\s+/g, " ").toLowerCase().replace(/(^|\\s)(\\S)/g, (m, a, b) => a + b.toUpperCase());',
    '}',
    'function toNumber(s) {',
    '  // "1,200", "۱٬۲۰۰", "1 100" → 1200 (DD.num understands Persian digits)',
    '  return DD.num(String(s).replace(/[,٬\\s]/g, ""));',
    '}',
  ].join('\n');
  const cleanCode = [
    `// Clean ${T.raw} → ${T.clean}: tidy names, numbers as numbers, drop duplicates.`,
    `const rows = await DD.table(${q(T.raw)});`,
    'const seen = new Set(), out = [];',
    'for (const r of rows) {',
    `  const who = tidyName(r[${q(T.cust)}]), amount = toNumber(r[${q(T.amt)}]), m = r[${q(T.date)}];`,
    '  const key = who + "|" + amount + "|" + m;',
    '  if (seen.has(key)) continue;',
    '  seen.add(key);',
    `  out.push({ ${q(T.cust)}: who, ${q(T.amt)}: amount, ${q(T.date)}: m });`,
    '}',
    `DD.setTable(${q(T.clean)}, out);`,
    `DD.toast(out.length + " rows (" + (rows.length - out.length) + " duplicates removed)", "success");`,
    'return out.length;',
  ].join('\n');
  const sumCode = [
    `// Totals per month from ${T.clean} → table ${T.sum} + sheet ${T.sheet}.`,
    `const rows = await DD.table(${q(T.clean)});`,
    'const tot = {};',
    `for (const r of rows) tot[r[${q(T.date)}]] = (tot[r[${q(T.date)}]] || 0) + (r[${q(T.amt)}] || 0);`,
    'const months = Object.keys(tot).sort();',
    `DD.setTable(${q(T.sum)}, months.map(m => ({ ${q(T.date)}: m, ${q(T.amt)}: tot[m] })));`,
    `DD.setRange(${q(T.sheet + '!A2')}, months.slice(0, 3).map(m => [m, tot[m]]));`,
    'DD.log(tot);',
    'return tot;',
  ].join('\n');
  const trigCode = [
    `// Runs after a record is added to ${T.leads} (app form / survey entry). Run by hand it uses a sample record.`,
    `const rec = (ctx && ctx.record) || { ${q(T.who)}: "(sample)", ${q(T.qty)}: 0 };`,
    `DD.addRows(${q(T.audit)}, [{ ${q(T.who)}: tidyName(rec[${q(T.who)}]), ${q(T.qty)}: rec[${q(T.qty)}], ${q(T.note)}: "added" }]);`,
  ].join('\n');
  const fns = [
    { id: uid('lib'), name: 'LIBRARY', code: lib, kind: 'lib' as const },
    { id: uid('mac'), name: fa ? '۱) پاک‌سازی سفارش‌ها' : '1) Clean orders', code: cleanCode, kind: 'macro' as const },
    { id: uid('mac'), name: fa ? '۲) خلاصهٔ ماهانه' : '2) Monthly summary', code: sumCode, kind: 'macro' as const },
    { id: uid('mac'), name: fa ? '۳) ثبت سرنخ جدید' : '3) Log new lead', code: trigCode, kind: 'macro' as const, onAdd: T.leads },
    { id: uid('fn'), name: 'WITHVAT', code: '(x, rate = 0.09) => Math.round(x * (1 + rate))', desc: fa ? 'مبلغ با مالیات' : 'Amount with VAT', kind: 'fn' as const },
  ];
  setState({ functions: fns });
}

/* ─────────────────────────── Files to combine ─────────────────────────── */
export function writeCombineFiles(dir: string, lang: Lang): void {
  const fa = lang === 'fa';
  const folder = `${dir}combine/`;
  mkdirSync(folder, { recursive: true });
  const H = fa ? ['تاریخ', 'شعبه', 'محصول', 'تعداد', 'مبلغ'] : ['date', 'branch', 'product', 'qty', 'amount'];
  const branches = fa ? ['تهران', 'شیراز', 'تبریز'] : ['Tehran', 'Shiraz', 'Tabriz'];
  const products = fa ? ['چای', 'قهوه', 'شکلات', 'عسل'] : ['Tea', 'Coffee', 'Chocolate', 'Honey'];
  const price = [40, 90, 60, 120];
  const mk = (month: number, seed: number): (string | number)[][] => {
    const r = rng(seed); const rows: (string | number)[][] = [];
    for (let i = 0; i < 25; i++) { const p = Math.floor(r() * 4), q = 1 + Math.floor(r() * 9); rows.push([`2026-${String(month).padStart(2, '0')}-${String(1 + Math.floor(r() * 28)).padStart(2, '0')}`, branches[Math.floor(r() * 3)], products[p], q, q * price[p]]); }
    return rows.sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  };
  // three CSVs with the same header ...
  for (const m of [1, 2, 3]) writeFileSync(`${folder}sales-2026-0${m}.csv`, toCsv(H, mk(m, 100 + m) as Cell[][]));
  // ... and one with the columns in another order plus an extra column (shows how Combine matches by header and reports differences)
  const four = mk(4, 104);
  writeFileSync(`${folder}sales-2026-04.csv`, toCsv([H[2], H[0], H[1], H[4], H[3], fa ? 'توضیح' : 'note'], four.map((r) => [r[2], r[0], r[1], r[4], r[3], r[3] === 9 ? (fa ? 'فروش ویژه' : 'promo') : ''] as Cell[])));
  // an Excel workbook with one sheet per branch (same header on each)
  const sheets = branches.map((b, bi) => {
    const sh = newSheet(uid('sh'), b, fa); const rows = mk(5, 200 + bi).map((r) => [r[0], b, r[2], r[3], r[4]]);
    sh.data = [H, ...rows].map((row) => row.map(String)); return sh;
  });
  writeFileSync(`${folder}branches-2026-05.xlsx`, workbookToXlsx(sheets));
}
