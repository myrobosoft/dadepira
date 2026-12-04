// Macros: scripts that can read AND write project tables and sheets, plus the shared library that every function and
// macro can use. Changes are applied together when a macro finishes; a failing macro changes nothing.
import { useEffect, useMemo, useRef, useState } from 'react';
import { CodeEditor } from './CodeEditor';
import { Modal } from './ui';
import { useSx } from './sheet/sxText';
import { uid } from '../core/ids';
import { udfTrusted, onUdfChange, setUdfTrusted, MACRO_TIMEOUT_MS } from '../core/udf';
import type { CustomFn } from '../core/udf';
import { getState, useStore } from '../store/store';
import { setFunctions, runMacro, toast, askConfirm } from '../store/actions';
import type { MacroRunInfo } from '../store/actions';

const isMacro = (f: CustomFn) => f.kind === 'macro';
const isLib = (f: CustomFn) => f.kind === 'lib';

const EXAMPLES: { name: string; code: string; desc: [string, string] }[] = [
  {
    name: 'Add 10% VAT column values',
    desc: ['Write a new table from an existing one', 'ساخت جدول جدید از جدول موجود'],
    code: `// Reads the selected table and writes a new table "with_vat".
const rows = await DD.table(ctx.table);
const out = rows.map((r) => ({ ...r, vat: Math.round((DD.num(r.amount) ?? 0) * 0.1) }));
DD.setTable("with_vat", out);
DD.log(out.length + " rows");
DD.toast("with_vat created", "success");`,
  },
  {
    name: 'Copy a table into a sheet',
    desc: ['Write a block of cells', 'نوشتن یک بلوک سلول'],
    code: `const t = ctx.table;
const cols = await DD.columns(t);
const rows = await DD.table(t);
DD.setRange("Sheet1!A1", [cols, ...rows.map((r) => cols.map((c) => r[c]))]);
DD.log("copied " + rows.length + " rows");`,
  },
  {
    name: 'Remove duplicate rows',
    desc: ['Keep the first row of each duplicate group', 'نگه‌داشتن نخستین ردیف هر گروه تکراری'],
    code: `const rows = await DD.table(ctx.table);
const seen = new Set();
const kept = rows.filter((r) => { const k = JSON.stringify(Object.values(r)); if (seen.has(k)) return false; seen.add(k); return true; });
DD.setTable(ctx.table, kept);
DD.log("removed " + (rows.length - kept.length) + " duplicates");`,
  },
];

export function MacroDialog({ onClose }: { onClose: () => void }) {
  const s = useSx();
  const all = useStore((st) => st.functions);
  const tables = useStore((st) => st.tables.map((t) => t.name).join('\u0001')).split('\u0001').filter(Boolean);
  const [list, setList] = useState<CustomFn[]>(all);
  const [tab, setTab] = useState<'macro' | 'lib'>('macro');
  const [sel, setSel] = useState<string | null>(all.find(isMacro)?.id ?? null);
  const [info, setInfo] = useState<MacroRunInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [trusted, setTrusted] = useState(udfTrusted());
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => onUdfChange(() => setTrusted(udfTrusted())), []);

  const macros = list.filter(isMacro);
  const cur = macros.find((m) => m.id === sel) ?? null;
  const lib = list.find(isLib);
  const patch = (id: string, p: Partial<CustomFn>) => setList(list.map((f) => (f.id === id ? { ...f, ...p } : f)));
  const dirty = useMemo(() => JSON.stringify(list) !== JSON.stringify(all), [list, all]);
  const nameBad = (f: CustomFn) => !f.name.trim() || macros.some((x) => x.id !== f.id && x.name.trim().toLowerCase() === f.name.trim().toLowerCase());

  const add = (ex?: (typeof EXAMPLES)[number]) => {
    const taken = new Set(macros.map((m) => m.name.toLowerCase()));
    let name = ex ? s(ex.name, ex.name) : s('My macro', 'ماکروی من');
    for (let k = 2; taken.has(name.toLowerCase()); k++) name = (ex?.name ?? s('My macro', 'ماکروی من')) + ' ' + k;
    const m: CustomFn = { id: uid('mc'), name, code: ex?.code ?? '// DD.* reads and writes the project; ctx.table is the open table\nconst rows = await DD.table(ctx.table);\nDD.log(rows.length + " rows");\n', desc: ex ? s(ex.desc[0], ex.desc[1]) : '', kind: 'macro' };
    setList([...list, m]);
    setSel(m.id);
    setInfo(null);
  };
  const remove = (m: CustomFn) =>
    askConfirm({
      title: s('Delete macro?', 'حذف ماکرو؟'),
      message: s(`Delete “${m.name}”?`, `ماکروی «${m.name}» حذف شود؟`),
      confirmLabel: s('Delete', 'حذف'),
      danger: true,
      onConfirm: () => { setList((l) => l.filter((f) => f.id !== m.id)); setSel(null); setInfo(null); },
    });
  const save = (close = true) => {
    setFunctions(list.map((f) => (f.kind === 'fn' || !f.kind ? { ...f, name: f.name.toUpperCase() } : f)));
    if (close) onClose();
  };
  const run = async (preview: boolean) => {
    if (!cur) return;
    // the code in the editor is used; the library is the saved one, so save first when it changed
    if (dirty) save(false);
    setBusy(true);
    setInfo(null);
    const r = await runMacro(cur, {}, preview);
    setInfo({ ...r, applied: r.applied });
    setBusy(false);
  };
  const exportAll = () => {
    const data = JSON.stringify({ dadepiraMacros: 1, items: list.filter((f) => isMacro(f) || isLib(f)) }, null, 2);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
    a.download = 'dadepira-macros.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const importFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      const j = JSON.parse(await f.text()) as { dadepiraMacros?: number; datadeckMacros?: number; items?: CustomFn[] };
      const items = (j.items ?? []).filter((x) => x && typeof x.name === 'string' && typeof x.code === 'string' && (x.kind === 'macro' || x.kind === 'lib'));
      if (!(j.dadepiraMacros || j.datadeckMacros) || !items.length) throw new Error('format');
      let next = [...list];
      for (const it of items) {
        if (it.kind === 'lib') {
          const ex = next.find(isLib);
          next = ex ? next.map((x) => (x.id === ex.id ? { ...x, code: ex.code.trim() ? ex.code + '\n\n' + it.code : it.code } : x)) : [...next, { ...it, id: uid('lib'), name: 'LIBRARY' }];
        } else {
          let name = it.name;
          for (let k = 2; next.some((x) => isMacro(x) && x.name.toLowerCase() === name.toLowerCase()); k++) name = it.name + ' ' + k;
          next.push({ id: uid('mc'), name, code: it.code, desc: it.desc, kind: 'macro' });
        }
      }
      setList(next);
      toast('success', s(`Imported ${items.length} item(s).`, `${items.length} مورد وارد شد.`));
    } catch {
      toast('error', s('This is not a DadePira macros file.', 'این فایل ماکروی داده‌پیرا نیست.'));
    }
    if (fileRef.current) fileRef.current.value = '';
  };
  const setLib = (code: string) => {
    if (lib) patch(lib.id, { code });
    else setList([...list, { id: uid('lib'), name: 'LIBRARY', code, kind: 'lib' }]);
  };

  return (
    <Modal
      wide
      title={s('Macros and shared library', 'ماکروها و کتابخانهٔ مشترک')}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>{s('Close', 'بستن')}</button>
          <button className="btn primary" data-testid="mc-save" disabled={!dirty || macros.some(nameBad)} title={macros.some(nameBad) ? s('Every macro needs a unique name.', 'هر ماکرو به نامی یکتا نیاز دارد.') : undefined} onClick={() => save()}>{s('Save', 'ذخیره')}</button>
        </>
      }
    >
      {list.some((f) => isMacro(f) || isLib(f)) && !trusted && (
        <div className="udf-warn" data-testid="mc-untrusted">
          <span>{s('Macros and functions of this project are switched off until you allow them — only allow code you trust.', 'ماکروها و توابع این پروژه تا اجازه ندهید خاموش‌اند — فقط به کدی که به آن اعتماد دارید اجازه دهید.')}</span>
          <button className="btn" data-testid="mc-allow" onClick={() => setUdfTrusted(true)}>{s('Allow', 'اجازه می‌دهم')}</button>
        </div>
      )}
      <div className="row" style={{ gap: 6, marginBottom: 8 }}>
        <button className={`btn sm${tab === 'macro' ? ' primary' : ''}`} data-testid="mc-tab-macro" onClick={() => setTab('macro')}>{s('Macros', 'ماکروها')} ({macros.length})</button>
        <button className={`btn sm${tab === 'lib' ? ' primary' : ''}`} data-testid="mc-tab-lib" onClick={() => setTab('lib')}>{s('Shared library', 'کتابخانهٔ مشترک')}</button>
        <span style={{ flex: 1 }} />
        <button className="btn sm ghost" data-testid="mc-export" onClick={exportAll}>{s('Export…', 'خروجی…')}</button>
        <button className="btn sm ghost" data-testid="mc-import" onClick={() => fileRef.current?.click()}>{s('Import…', 'ورود…')}</button>
        <input ref={fileRef} type="file" accept=".json,application/json" hidden data-testid="mc-import-file" onChange={(e) => void importFile(e.target.files?.[0])} />
      </div>

      {tab === 'lib' ? (
        <div className="col" style={{ gap: 8 }} data-testid="mc-lib">
          <p className="hint">{s('Helper code placed before EVERY custom function and macro of this project: constants, small functions, formatting rules. Write it once, use it everywhere. Example: const VAT = 0.1; function money(x) { return Math.round(x * 100) / 100; }', 'کد کمکی که پیش از هر تابع سفارشی و هر ماکروی این پروژه قرار می‌گیرد: ثابت‌ها، تابع‌های کوچک، قاعده‌های قالب‌بندی. یک بار بنویس و همه‌جا به‌کار ببر. مثال: const VAT = 0.1; function money(x) { return Math.round(x * 100) / 100; }')}</p>
          <CodeEditor value={lib?.code ?? ''} onChange={setLib} rows={14} testId="mc-lib-code" label={s('Shared library code', 'کد کتابخانهٔ مشترک')} />
          <p className="hint">{s('Saving applies it at once; a syntax error here makes every function and macro fail, so test after changing.', 'با ذخیره بلافاصله اعمال می‌شود؛ خطای نحوی در اینجا همهٔ توابع و ماکروها را از کار می‌اندازد، پس بعد از تغییر آزمایش کنید.')}</p>
        </div>
      ) : (
        <div className="udf-body">
          <div className="udf-list" data-testid="mc-list">
            {macros.map((m) => (
              <button key={m.id} type="button" className={`udf-item${m.id === sel ? ' on' : ''}${nameBad(m) ? ' bad' : ''}`} onClick={() => { setSel(m.id); setInfo(null); }}>{m.name || '…'}</button>
            ))}
            <button type="button" className="btn" data-testid="mc-add" onClick={() => add()}>＋ {s('New', 'جدید')}</button>
            <select className="input" value="" onChange={(e) => e.target.value && add(EXAMPLES[+e.target.value])} aria-label={s('Examples', 'نمونه‌ها')}>
              <option value="">{s('Examples…', 'نمونه‌ها…')}</option>
              {EXAMPLES.map((e, i) => <option key={e.name} value={i}>{s(e.desc[0], e.desc[1])}</option>)}
            </select>
          </div>
          <div className="udf-edit">
            {cur ? (
              <>
                <div className="sx-dlg-row">
                  <span className="sx-dlg-lab">{s('Name', 'نام')}</span>
                  <input className="input" dir="auto" value={cur.name} aria-invalid={nameBad(cur)} data-testid="mc-name" onChange={(e) => patch(cur.id, { name: e.target.value })} style={{ width: 220 }} />
                  <input className="input" dir="auto" value={cur.desc ?? ''} placeholder={s('What does it do?', 'چه می‌کند؟')} onChange={(e) => patch(cur.id, { desc: e.target.value })} style={{ flex: 1 }} />
                  <button type="button" className="btn danger" data-testid="mc-delete" onClick={() => remove(cur)}>🗑 {s('Delete', 'حذف')}</button>
                </div>
                <div className="sx-dlg-row">
                  <span className="sx-dlg-lab">{s('Run automatically', 'اجرای خودکار')}</span>
                  <select className="input" data-testid="mc-onadd" value={cur.onAdd ?? ''} onChange={(e) => patch(cur.id, { onAdd: e.target.value || undefined })}>
                    <option value="">{s('— only when I run it —', '— فقط وقتی خودم اجرا کنم —')}</option>
                    {tables.map((t) => <option key={t} value={t}>{s('After a new record is added to: ', 'بعد از افزودن رکورد جدید به: ') + t}</option>)}
                  </select>
                  <span className="hint">{s('(app form, survey entry, app.insert)', '(فرم اپ، ورود پرسشنامه، app.insert)')}</span>
                </div>
                <div className="sx-dlg-row">
                  <span className="sx-dlg-lab">{s('When cells change', 'وقتی سلول‌ها تغییر کنند')}</span>
                  <input className="input" dir="ltr" data-testid="mc-oncell" placeholder="Sheet1!B2:D50" value={cur.onCellChange ?? ''} onChange={(e) => patch(cur.id, { onCellChange: e.target.value.trim() ? e.target.value : undefined })} style={{ width: 220 }} />
                  <span className="hint">{s('Runs after you edit those cells in Sheets; the macro gets ctx.cell, ctx.value, ctx.old, ctx.cells.', 'بعد از ویرایش دستی آن سلول‌ها در Sheets اجرا می‌شود؛ ماکرو ctx.cell و ctx.value و ctx.old و ctx.cells را می‌گیرد.')}</span>
                </div>
                <CodeEditor value={cur.code} onChange={(v) => patch(cur.id, { code: v })} onRun={() => void run(false)} errorLine={info && !info.ok ? info.line : null} rows={14} testId="mc-code" label={s('Macro code', 'کد ماکرو')} />
                <div className="sx-dlg-row">
                  <button type="button" className="btn" data-testid="mc-preview" disabled={busy || nameBad(cur)} onClick={() => void run(true)}>{s('Preview (no changes)', 'پیش‌نمایش (بدون تغییر)')}</button>
                  <button type="button" className="btn primary" data-testid="mc-run" disabled={busy || nameBad(cur)} onClick={() => void run(false)}>{busy ? '…' : s('Run  (Ctrl+Enter)', 'اجرا  (Ctrl+Enter)')}</button>
                  <span className="hint">{s(`Changes are applied together when it finishes; on an error nothing changes. Stops after ${MACRO_TIMEOUT_MS / 1000} s.`, `تغییرها هنگام پایان یکجا اعمال می‌شود؛ در صورت خطا هیچ چیز عوض نمی‌شود. بعد از ${MACRO_TIMEOUT_MS / 1000} ثانیه متوقف می‌شود.`)}</span>
                </div>
                {info && (
                  <div className={`udf-out${info.ok ? '' : ' err'}`} dir="ltr" data-testid="mc-out" style={{ whiteSpace: 'pre-wrap' }}>
                    {info.ok
                      ? (info.applied ? '✓ ' : '👁 ') + (info.applied ? s('Done', 'انجام شد') : s('Preview — nothing was changed', 'پیش‌نمایش — چیزی تغییر نکرد')) + (info.changes.length ? ': ' + info.changes.join(', ') : ': ' + s('no changes to the data', 'بدون تغییر در داده')) + (info.value !== undefined && info.value !== null ? '\n→ ' + JSON.stringify(info.value) : '')
                      : '✗ ' + (info.e === 'blocked' ? s('Macros are switched off: press Allow above.', 'ماکروها خاموش‌اند: «اجازه می‌دهم» را بزنید.') : info.e) + (info.line ? `  (${s('line', 'خط')} ${info.line})` : '')}
                    {info.logs.length > 0 && '\n' + info.logs.map((l) => '› ' + l).join('\n')}
                  </div>
                )}
                <details className="ab-hint">
                  <summary>{s('Macro API', 'راهنمای ماکرو')}</summary>
                  <pre dir="ltr" style={{ whiteSpace: 'pre-wrap', fontSize: 11, margin: '6px 0 0' }}>{`READ   await DD.table("T") → rows as objects   · DD.columns("T") · DD.tables()
       await DD.query("SELECT …") · DD.sheet("S") · DD.range("S!A1:C9") · DD.num(x)
WRITE  DD.addRows("T", [{col: v}, …])      append (columns matched by name)
       DD.setTable("T", rows)              replace rows, or create the table (rows = objects)
       DD.setCell("S!B2", v) · DD.setRange("S!A1", [[…],[…]]) · DD.setFormat("S!A1:C1", {b: true, bg: "#fe0"})   formulas start with "="
OTHER  DD.log(x) · console.log(x) · DD.toast("text", "success")
       ctx.table = open table · ctx.sheet = open sheet · ctx.record = the new record (macros that run after a record is added)
Reads see the data as it was BEFORE the macro started; writes are applied at the end.
Table changes can be undone (Data page Undo, one step); changes to sheet cells cannot be undone with Ctrl+Z — use Preview first.
Everything in the Shared library is available here too. await is allowed at top level.`}</pre>
                </details>
              </>
            ) : (
              <div className="muted">{s('No macro selected. Add one, or pick an example.', 'ماکرویی انتخاب نشده. یکی اضافه کنید یا از نمونه‌ها بردارید.')}</div>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}

export const macroCount = () => getState().functions.filter(isMacro).length;
