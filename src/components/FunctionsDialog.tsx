// Manager for the project's custom JavaScript functions (core/udf.ts): list, editor, safe test run, trust switch.
import { useEffect, useMemo, useState } from 'react';
import { CodeEditor } from './CodeEditor';
import { FUNCS } from '../core/formula';
import { UDF_NAME_RE, UDF_TIMEOUT_MS, UDF_DATA_TIMEOUT_MS, udfRunRaw, udfTrusted, onUdfChange, setUdfTrusted, parseParams, docOfCustom } from '../core/udf';
import { resultToTable, safeTableName } from '../core/udfTable';
import type { CustomFn } from '../core/udf';
import { uid } from '../core/ids';
import { getState, useStore } from '../store/store';
import { setFunctions, askConfirm, replaceTable, toast } from '../store/actions';
import { Modal } from './ui';
import { useSx } from './sheet/sxText';

const EXAMPLES: { name: string; code: string; desc: [string, string]; test: string }[] = [
  { name: 'TAX', code: '(price, rate = 0.09) => price * (1 + rate)', desc: ['Add a tax rate', 'افزودن مالیات'], test: '[100, 0.1]' },
  { name: 'FULLNAME', code: '(first, last) => `${first ?? ""} ${last ?? ""}`.trim()', desc: ['Join first and last name', 'ترکیب نام و نام خانوادگی'], test: '["Sara", "Rad"]' },
  { name: 'GRADE', code: 'function (score) {\n  if (score >= 90) return "A";\n  if (score >= 75) return "B";\n  if (score >= 50) return "C";\n  return "F";\n}', desc: ['Score to letter grade', 'نمره به درجه'], test: '[82]' },
  { name: 'MEDIAN2', code: '(range) => {\n  const v = range.flat().filter((x) => typeof x === "number").sort((a, b) => a - b);\n  if (!v.length) return null;\n  const m = v.length >> 1;\n  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;\n}', desc: ['Median of a range', 'میانه یک محدوده'], test: '[[[1],[9],[4]]]' },
  { name: 'COLTOTAL', code: 'async (table, column) => {\n  const rows = await DD.table(table);\n  return rows.reduce((s, r) => s + (Number(r[column]) || 0), 0);\n}', desc: ['Total of a table column (reads data)', 'جمع یک ستون جدول (از داده می‌خواند)'], test: '["orders", "total"]' },
  { name: 'TOPCUSTOMERS', code: 'async (n = 5) => {\n  const [t] = await DD.tables();\n  const cols = await DD.columns(t);\n  return await DD.query(`SELECT * FROM "${t}" LIMIT ${Number(n) || 5}`);\n}', desc: ['Returns a table from a query (use Run → table)', 'برگرداندن جدول از یک کوئری (با «اجرا ← جدول»)'], test: '[5]' },
  { name: 'SHEETSUM', code: 'async (sheet, range) => {\n  const v = await DD.range(`${sheet}!${range}`);\n  return v.flat().reduce((s, x) => s + (typeof x === "number" ? x : 0), 0);\n}', desc: ['Sum a range of another sheet', 'جمع یک محدوده از برگهٔ دیگر'], test: '["Sheet1", "A1:A10"]' },
];

export function FunctionsDialog({ onClose }: { onClose: () => void }) {
  const s = useSx();
  const all = useStore((st) => st.functions);
  const stored = useMemo(() => all.filter((f) => !f.kind || f.kind === 'fn'), [all]);
  const others = all.filter((f) => f.kind === 'macro' || f.kind === 'lib');
  const [list, setList] = useState<CustomFn[]>(stored);
  const [sel, setSel] = useState(0);
  const [args, setArgs] = useState('[100]');
  const [out, setOut] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [trusted, setTrusted] = useState(udfTrusted());
  const [tname, setTname] = useState('');
  const [showHelp, setShowHelp] = useState(false);
  useEffect(() => onUdfChange(() => setTrusted(udfTrusted())), []);
  const cur = list[sel] as CustomFn | undefined;
  const patch = (p: Partial<CustomFn>) => setList(list.map((f, i) => (i === sel ? { ...f, ...p } : f)));
  const nameBad = (f: CustomFn, i: number) => {
    const n = f.name.toUpperCase();
    return !UDF_NAME_RE.test(n) || n in FUNCS || list.some((x, j) => j !== i && x.name.toUpperCase() === n);
  };
  const anyBad = list.some((f, i) => nameBad(f, i) || !f.code.trim());
  const add = (ex?: (typeof EXAMPLES)[number]) => {
    const taken = new Set(list.map((f) => f.name.toUpperCase()));
    let name = ex?.name ?? 'MYFUNC';
    for (let k = 2; taken.has(name); k++) name = (ex?.name ?? 'MYFUNC') + k;
    setList([...list, { id: uid('fn'), name, code: ex?.code ?? '(x) => x', desc: ex ? s(ex.desc[0], ex.desc[1]) : '' }]);
    setSel(list.length);
    setArgs(ex?.test ?? '[1]');
    setOut(null);
  };
  const run = async () => {
    if (!cur) return;
    let a: unknown;
    try {
      a = JSON.parse(args);
      if (!Array.isArray(a)) throw new Error('array');
    } catch {
      setOut({ ok: false, text: s('Arguments must be a JSON array, e.g. [100, 0.2]', 'آرگومان‌ها باید آرایهٔ JSON باشد، مثل [100, 0.2]') });
      return;
    }
    setBusy(true);
    const r = await udfRunRaw(cur.code, a as unknown[]);
    setOut(r.ok ? { ok: true, text: JSON.stringify(r.v) ?? 'undefined' } : { ok: false, text: r.text });
    setBusy(false);
  };
  const toTable = async () => {
    if (!cur) return;
    let a: unknown[] = [];
    try {
      const j = JSON.parse(args);
      if (!Array.isArray(j)) throw new Error('array');
      a = j;
    } catch {
      setOut({ ok: false, text: s('Arguments must be a JSON array, e.g. [100, 0.2]', 'آرگومان‌ها باید آرایهٔ JSON باشد، مثل [100, 0.2]') });
      return;
    }
    setBusy(true);
    const r = await udfRunRaw(cur.code, a);
    setBusy(false);
    if (!r.ok) return setOut({ ok: false, text: r.text });
    const t = resultToTable(tname.trim() || cur.name.toLowerCase() + '_result', r.v);
    if (!t) return setOut({ ok: false, text: s('The function returned nothing to put in a table.', 'تابع چیزی برای جدول برنگرداند.') });
    const exists = getState().tables.some((x) => x.name === t.name);
    const apply = () => {
      replaceTable(t);
      toast('success', s(`Table "${t.name}" saved (${t.rows.length} rows). Use it in queries, dashboards, slides, reports and apps.`, `جدول «${t.name}» ذخیره شد (${t.rows.length} ردیف). در کوئری، داشبورد، ارائه، گزارش و اپ قابل استفاده است.`));
      setOut({ ok: true, text: s(`Table "${t.name}": ${t.rows.length} rows × ${t.columns.length} columns`, `جدول «${t.name}»: ${t.rows.length} ردیف × ${t.columns.length} ستون`) });
    };
    if (exists) askConfirm({ title: s('Replace table?', 'جایگزینی جدول؟'), message: s(`A table named "${t.name}" exists. Replace its rows with this result?`, `جدولی به نام «${t.name}» هست. ردیف‌های آن با این نتیجه جایگزین شود؟`), confirmLabel: s('Replace', 'جایگزین کن'), danger: true, onConfirm: apply });
    else apply();
  };
  const remove = () => {
    if (!cur) return;
    const victim = cur;
    askConfirm({
      title: s('Delete function?', 'حذف تابع؟'),
      message: s(`Delete ${victim.name}? Cells and queries that use it will show #NAME?.`, `تابع ${victim.name} حذف شود؟ سلول‌ها و کوئری‌هایی که از آن استفاده می‌کنند خطای #NAME? می‌دهند.`),
      confirmLabel: s('Delete', 'حذف'),
      danger: true,
      onConfirm: () => {
        const next = list.filter((f) => f.id !== victim.id);
        setList(next);
        setSel(0);
        setOut(null);
        // deleting is applied at once (other edits in this dialog are kept as they are)
        setFunctions([...others, ...stored.filter((f) => f.id !== victim.id)]);
      },
    });
  };
  const save = () => {
    setFunctions([...others, ...list.map((f) => ({ ...f, name: f.name.toUpperCase() }))]);
    onClose();
  };
  const dirty = JSON.stringify(list) !== JSON.stringify(stored);
  return (
    <Modal
      wide
      title={s('Custom functions (JavaScript)', 'توابع سفارشی (جاوااسکریپت)')}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>{s('Cancel', 'انصراف')}</button>
          <button className="btn primary" data-testid="fn-save" disabled={anyBad || !dirty && trusted} onClick={save}>{s('Save', 'ذخیره')}</button>
        </>
      }
    >
      {(stored.length > 0 || others.length > 0) && !trusted && (
        <div className="udf-warn" data-testid="fn-untrusted">
          <span>{s('This project has custom functions. They are switched off until you allow them — only allow code you trust.', 'این پروژه تابع سفارشی دارد. تا اجازه ندهید خاموش‌اند — فقط به کدی که به آن اعتماد دارید اجازه بدهید.')}</span>
          <button className="btn" data-testid="fn-allow" onClick={() => setUdfTrusted(true)}>{s('Allow', 'اجازه می‌دهم')}</button>
        </div>
      )}
      <div className="udf-body">
        <div className="udf-list" data-testid="fn-list">
          {list.map((f, i) => (
            <button key={f.id} type="button" className={`udf-item${i === sel ? ' on' : ''}${nameBad(f, i) ? ' bad' : ''}`} onClick={() => { setSel(i); setOut(null); }}>{f.name || '…'}</button>
          ))}
          <button type="button" className="btn" data-testid="fn-add" onClick={() => add()}>＋ {s('New', 'جدید')}</button>
          <select className="input" value="" onChange={(e) => e.target.value && add(EXAMPLES[+e.target.value])} aria-label={s('Examples', 'نمونه‌ها')}>
            <option value="">{s('Examples…', 'نمونه‌ها…')}</option>
            {EXAMPLES.map((e, i) => <option key={e.name} value={i}>{e.name} — {s(e.desc[0], e.desc[1])}</option>)}
          </select>
        </div>
        <div className="udf-edit">
          {cur ? (
            <>
              <div className="sx-dlg-row">
                <span className="sx-dlg-lab">{s('Name', 'نام')}</span>
                <input className="input" dir="ltr" value={cur.name} onChange={(e) => patch({ name: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '') })} data-testid="fn-name" aria-invalid={nameBad(cur, sel)} style={{ width: 180 }} />
                <input className="input" value={cur.desc ?? ''} onChange={(e) => patch({ desc: e.target.value })} placeholder={s('What does it do? (shown as help)', 'این تابع چه می‌کند؟ (به‌عنوان راهنما نمایش داده می‌شود)')} data-testid="fn-desc" style={{ flex: 1 }} />
                <button type="button" className="btn danger" data-testid="fn-delete" onClick={remove}>🗑 {s('Delete', 'حذف')}</button>
              </div>
              {nameBad(cur, sel) && <div className="muted" style={{ fontSize: 12 }}>{s('Use A–Z, digits and _ (start with a letter); it must not be a built-in function or a duplicate.', 'فقط A–Z، رقم و _ (با حرف شروع شود)؛ نباید با تابع داخلی یا نام دیگری یکی باشد.')}</div>}
              <CodeEditor value={cur.code} onChange={(v) => patch({ code: v })} onRun={() => void run()} rows={9} testId="fn-code" label={s('Function code', 'کد تابع')} />
              <div className="udf-params" data-testid="fn-params">
                <div className="muted" style={{ fontSize: 12 }}>
                  {s('Help shown in the function box (fx) and while typing: ', 'راهنمایی که در پنجره‌ی fx و هنگام تایپ فرمول نشان داده می‌شود: ')}
                  <code dir="ltr">{docOfCustom(cur).sig}</code>
                </div>
                {parseParams(cur.code).length === 0 && <div className="muted" style={{ fontSize: 12 }}>{s('This function takes no arguments.', 'این تابع آرگومانی ندارد.')}</div>}
                {parseParams(cur.code).map((p) => (
                  <div className="sx-dlg-row" key={p.name}>
                    <span className="sx-dlg-lab" dir="ltr" style={{ fontFamily: 'monospace' }}>{p.optional ? `[${p.name}]` : p.name}</span>
                    <input className="input" dir="auto" value={cur.paramDocs?.[p.name] ?? ''} data-testid={`fn-pdoc-${p.name}`} placeholder={s('What does this argument mean?', 'این آرگومان چیست؟')} onChange={(e) => patch({ paramDocs: { ...(cur.paramDocs ?? {}), [p.name]: e.target.value } })} style={{ flex: 1 }} />
                  </div>
                ))}
              </div>
              <div className="sx-dlg-row">
                <span className="sx-dlg-lab">{s('Test args', 'آرگومان‌های آزمون')}</span>
                <input className="input" dir="ltr" value={args} onChange={(e) => setArgs(e.target.value)} data-testid="fn-args" style={{ flex: 1 }} onKeyDown={(e) => e.key === 'Enter' && void run()} />
                <button type="button" className="btn" data-testid="fn-run" disabled={busy} onClick={() => void run()}>{busy ? '…' : s('Run', 'اجرا')}</button>
              </div>
              <div className="sx-dlg-row">
                <span className="sx-dlg-lab">{s('Result as table', 'نتیجه به‌صورت جدول')}</span>
                <input className="input" dir="auto" value={tname} placeholder={safeTableName(cur.name.toLowerCase() + '_result')} onChange={(e) => setTname(e.target.value)} data-testid="fn-tname" style={{ flex: 1 }} />
                <button type="button" className="btn primary" data-testid="fn-totable" disabled={busy} onClick={() => void toTable()}>{s('Run → table', 'اجرا ← جدول')}</button>
              </div>
              {out && <div className={`udf-out${out.ok ? '' : ' err'}`} dir="ltr" data-testid="fn-out">{out.ok ? '→ ' : '✗ '}{out.text}</div>}
            </>
          ) : (
            <div className="muted">{s('No functions yet. Add one, or pick an example.', 'هنوز تابعی نیست. یکی اضافه کنید یا از نمونه‌ها بردارید.')}</div>
          )}
        </div>
      </div>
      <div className="row" style={{ gap: 8 }}>
        <button type="button" className="btn ghost sm" data-testid="fn-help" onClick={() => setShowHelp(!showHelp)}>{showHelp ? '▾' : '▸'} {s('How to read data and use functions in other modules', 'خواندن داده و استفاده از توابع در بخش‌های دیگر')}</button>
      </div>
      {showHelp && (
        <div className="udf-out" dir={s('ltr', 'rtl')} data-testid="fn-helptext" style={{ whiteSpace: 'pre-wrap', fontSize: 12 }}>
          {s(
            `DATA ACCESS — inside a function use the DD object (read-only, async: write "async" and "await"):
  await DD.tables()              → table names
  await DD.columns("orders")     → column names
  await DD.table("orders")       → rows as objects [{id:1, total:20}, …]
  await DD.query("SELECT …")     → run a SQL query, rows as objects
  await DD.sheets()              → sheet names
  await DD.sheet("Sheet1")       → computed values of the used area (2-D array)
  await DD.range("Sheet1!A1:C9") → a range (2-D array)
Functions that read data are re-run automatically when the data changes (limit ${UDF_DATA_TIMEOUT_MS / 1000} s).

WHERE TO USE
  • Sheets: =NAME(A1)      • SQL: NAME(column)      • Form templates: NAME(field)
  • Anywhere else (dashboards, presentations, reports, apps): press "Run → table" to save the result as a project table, then use that table like any other (queries, charts, slides, reports, apps). Run it again to refresh.
  A function may return: an array of objects, {columns, rows}, a 2-D array (first row = headers), a list, or one value.`,
            `دسترسی به داده — داخل تابع از شیء DD استفاده کنید (فقط‌خواندنی و ناهمگام؛ «async» و «await» بنویسید):
  await DD.tables()              ← نام جدول‌ها
  await DD.columns("orders")     ← نام ستون‌ها
  await DD.table("orders")       ← ردیف‌ها به‌صورت شیء [{id:1, total:20}, …]
  await DD.query("SELECT …")     ← اجرای کوئری SQL، ردیف‌ها به‌صورت شیء
  await DD.sheets()              ← نام برگه‌ها
  await DD.sheet("Sheet1")       ← مقدارهای محاسبه‌شدهٔ محدودهٔ پرشده (آرایهٔ دوبعدی)
  await DD.range("Sheet1!A1:C9") ← یک محدوده (آرایهٔ دوبعدی)
تابع‌هایی که داده می‌خوانند با تغییر داده خودکار دوباره اجرا می‌شوند (حداکثر ${UDF_DATA_TIMEOUT_MS / 1000} ثانیه).

کجا استفاده کنیم
  • اکسل: =NAME(A1)      • SQL: NAME(ستون)      • قالب فرم‌ها: NAME(فیلد)
  • جاهای دیگر (داشبورد، ارائه، گزارش، اپ): دکمهٔ «اجرا ← جدول» نتیجه را به‌صورت یک جدول پروژه ذخیره می‌کند؛ سپس مثل هر جدول دیگری (کوئری، نمودار، اسلاید، گزارش، اپ) از آن استفاده کنید. برای تازه‌سازی دوباره اجرا کنید.
  تابع می‌تواند برگرداند: آرایه‌ای از شیءها، {columns, rows}، آرایهٔ دوبعدی (ردیف اول = سرستون)، یک فهرست یا یک مقدار.`,
          )}
        </div>
      )}
      <div className="muted" style={{ fontSize: 12 }}>
        {s(`Use it as =${cur?.name ?? 'TAX'}(A1) in Sheets or ${cur?.name ?? 'TAX'}(col) in SQL. Code runs in an isolated sandbox: no network, no page access, stopped after ${UDF_TIMEOUT_MS} ms. Keep functions pure (same input → same output).`, `در اکسل به‌صورت =${cur?.name ?? 'TAX'}(A1) و در SQL به‌صورت ${cur?.name ?? 'TAX'}(ستون) صدا بزنید. کد در یک محیط ایزوله اجرا می‌شود: بدون شبکه، بدون دسترسی به صفحه، و پس از ${UDF_TIMEOUT_MS} میلی‌ثانیه متوقف می‌شود. تابع‌ها را «خالص» بنویسید (ورودی یکسان ← خروجی یکسان).`)}
      </div>
    </Modal>
  );
}

export const openFunctionsCount = () => getState().functions.length;
