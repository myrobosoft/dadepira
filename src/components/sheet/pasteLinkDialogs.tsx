import { ShapeArrange, ShapeProps } from '../ShapeView';
import type { AlignOp, ArrangeOp, MergeOp, ShapeStyle } from '../../core/shapes';
import { useMemo, useState } from 'react';
import { fitOf, repRowsOf } from '../../core/sheet';
import { colIndex, colName as colLetter } from '../../core/a1';
import type { CompareSetup, PageSetup, PasteSpecialOpts } from '../../core/sheet';
import { SUBTOTAL_FNS } from '../../core/subtotal';
import { CONS_FNS } from '../../core/consolidate';
import { explainError } from '../../core/audit';
import { Modal } from '../ui';
import { useSx } from './sxText';
import { RangeInput } from './rangePick';
import type { SolverSpec } from '../../core/solverSheet';

export function PasteSpecialDialog({ onApply, onClose }: { onApply: (o: PasteSpecialOpts) => void; onClose: () => void }) {
  const s = useSx();
  const [o, setO] = useState<PasteSpecialOpts>({ what: 'all', op: 'none', skipBlanks: false, transpose: false });
  const radio = <K extends 'what' | 'op'>(key: K, val: PasteSpecialOpts[K], en: string, fa: string) => (
    <label className="sx-chk"><input type="radio" name={`ps-${key}`} checked={o[key] === val} data-testid={`ps-${key}-${val}`} onChange={() => setO((x) => ({ ...x, [key]: val }))} /> {s(en, fa)}</label>
  );
  return (
    <Modal title={s('Paste special', 'چسباندن ویژه')} onClose={onClose} narrow footer={<><button className="btn" onClick={onClose}>{s('Cancel', 'انصراف')}</button><button className="btn primary" data-testid="ps-ok" onClick={() => onApply(o)}>{s('OK', 'تأیید')}</button></>}>
      <div className="sx-fc-body">
        <strong>{s('Paste', 'چسباندن')}</strong>
        <div style={{ display: 'grid', gap: 4 }}>
          {radio('what', 'all', 'All', 'همه')}{radio('what', 'formulas', 'Formulas (keep destination formats)', 'فرمول‌ها (بدون قالب مقصد)')}{radio('what', 'values', 'Values', 'مقادیر')}{radio('what', 'formats', 'Formats', 'قالب‌ها')}
        </div>
        <strong>{s('Operation', 'عملیات')}</strong>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
          {radio('op', 'none', 'None', 'هیچ')}{radio('op', 'add', 'Add', 'جمع')}{radio('op', 'sub', 'Subtract', 'تفریق')}{radio('op', 'mul', 'Multiply', 'ضرب')}{radio('op', 'div', 'Divide', 'تقسیم')}
        </div>
        <label className="sx-chk"><input type="checkbox" data-testid="ps-skip" checked={o.skipBlanks} onChange={(e) => setO((x) => ({ ...x, skipBlanks: e.target.checked }))} /> {s('Skip blanks', 'رد کردن خالی‌ها')}</label>
        <label className="sx-chk"><input type="checkbox" data-testid="ps-tr" checked={o.transpose} onChange={(e) => setO((x) => ({ ...x, transpose: e.target.checked }))} /> {s('Transpose', 'جابه‌جایی سطر و ستون')}</label>
      </div>
    </Modal>
  );
}

export function LinkDialog({ text, url, onApply, onClose }: { text: string; url: string; onApply: (text: string, url: string) => void; onClose: () => void }) {
  const s = useSx();
  const [t, setT] = useState(text);
  const [u, setU] = useState(url);
  const bad = u.trim() !== '' && !/^(https?:\/\/|mailto:|tel:)/i.test(u.trim()) && !/^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(u.trim());
  return (
    <Modal title={s('Insert link', 'درج پیوند')} onClose={onClose} narrow footer={<><button className="btn" onClick={onClose}>{s('Cancel', 'انصراف')}</button><button className="btn primary" data-testid="lk-ok" disabled={!u.trim() || bad} onClick={() => onApply(t, u.trim())}>{s('OK', 'تأیید')}</button></>}>
      <div className="sx-fc-body">
        <label className="field"><span className="label">{s('Text to display', 'متن نمایشی')}</span><input className="input" data-testid="lk-text" value={t} onChange={(e) => setT(e.target.value)} /></label>
        <label className="field"><span className="label">{s('Address', 'آدرس')}</span><input className="input" dir="ltr" autoFocus data-testid="lk-url" value={u} placeholder="https://…" onChange={(e) => setU(e.target.value)} /></label>
        {bad && <p className="hint">{s('Only web (http/https), mail (mailto:) and phone (tel:) addresses are allowed.', 'فقط آدرس وب (http/https)، ایمیل (mailto:) و تلفن (tel:) مجاز است.')}</p>}
        <p className="hint">{s('Stored as =HYPERLINK(…), so it also works in Excel. Ctrl+click the cell to open it.', 'به‌صورت =HYPERLINK(…) ذخیره می‌شود و در اکسل هم کار می‌کند. با Ctrl+کلیک روی سلول باز می‌شود.')}</p>
      </div>
    </Modal>
  );
}

export function GoalSeekDialog({ initialTarget, onRun, onClose }: { initialTarget: string; onRun: (target: string, goal: number, change: string) => string | null; onClose: () => void }) {
  const s = useSx();
  const [target, setTarget] = useState(initialTarget);
  const [goal, setGoal] = useState('');
  const [change, setChange] = useState('');
  const [msg, setMsg] = useState('');
  const ok = target.trim() !== '' && goal.trim() !== '' && isFinite(+goal) && change.trim() !== '';
  return (
    <Modal title={s('Goal seek', 'جست‌وجوی هدف')} onClose={onClose} narrow footer={<><button className="btn" onClick={onClose}>{s('Close', 'بستن')}</button><button className="btn primary" data-testid="gs-ok" disabled={!ok} onClick={() => setMsg(onRun(target.trim(), +goal, change.trim()) ?? '')}>{s('Solve', 'حل کن')}</button></>}>
      <div className="sx-fc-body">
        <label className="field"><span className="label">{s('Set cell (a formula)', 'سلول هدف (دارای فرمول)')}</span><RangeInput testId="gs-target" value={target} onChange={setTarget} /></label>
        <label className="field"><span className="label">{s('To value', 'به مقدار')}</span><input className="input" dir="ltr" data-testid="gs-goal" value={goal} onChange={(e) => setGoal(e.target.value)} /></label>
        <label className="field"><span className="label">{s('By changing cell', 'با تغییر سلول')}</span><RangeInput testId="gs-change" value={change} onChange={setChange} /></label>
        {msg && <p className="hint" data-testid="gs-msg">{msg}</p>}
      </div>
    </Modal>
  );
}

export function SolverDialog({ initial, onRun, onClose }: { initial: SolverSpec; onRun: (spec: SolverSpec) => string; onClose: () => void }) {
  const s = useSx();
  const [spec, setSpec] = useState<SolverSpec>(initial);
  const [msg, setMsg] = useState('');
  const up = (p: Partial<SolverSpec>) => setSpec((o) => ({ ...o, ...p }));
  const setCon = (i: number, p: Partial<SolverSpec['cons'][number]>) => up({ cons: spec.cons.map((k, j) => (j === i ? { ...k, ...p } : k)) });
  const ok = spec.objective.trim() !== '' && spec.vars.trim() !== '';
  return (
    <Modal title={s('Solver', 'سالور (حل مسئله)')} onClose={onClose} footer={<><button className="btn" onClick={onClose}>{s('Close', 'بستن')}</button><button className="btn primary" data-testid="sv-ok" disabled={!ok} onClick={() => setMsg(onRun(spec))}>{s('Solve', 'حل کن')}</button></>}>
      <div className="sx-fc-body">
        <label className="field"><span className="label">{s('Objective cell (a formula)', 'سلول هدف (دارای فرمول)')}</span><RangeInput testId="sv-obj" value={spec.objective} onChange={(v) => up({ objective: v })} /></label>
        <div className="sx-dlg-row">
          <span className="sx-dlg-lab">{s('Goal', 'هدف')}</span>
          <select className="input" data-testid="sv-goal" value={spec.goal} onChange={(e) => up({ goal: e.target.value as SolverSpec['goal'] })}>
            <option value="max">{s('Maximum', 'بیشترین')}</option>
            <option value="min">{s('Minimum', 'کمترین')}</option>
            <option value="value">{s('Reach a value', 'رسیدن به یک مقدار')}</option>
          </select>
          {spec.goal === 'value' && <input className="input" dir="ltr" data-testid="sv-target" value={spec.target} onChange={(e) => up({ target: e.target.value })} style={{ width: 110 }} />}
        </div>
        <label className="field"><span className="label">{s('Cells to change (ranges separated by commas)', 'سلول‌های قابل تغییر (محدوده‌ها با کاما جدا شوند)')}</span><RangeInput testId="sv-vars" value={spec.vars} onChange={(v) => up({ vars: v })} /></label>
        <div className="label">{s('Constraints', 'قیدها')}</div>
        {spec.cons.map((k, i) => (
          <div className="sx-dlg-row" key={i} style={{ gap: 6 }}>
            <input className="input" dir="ltr" data-testid={`sv-lhs-${i}`} value={k.lhs} placeholder="B4:B5" onChange={(e) => setCon(i, { lhs: e.target.value })} style={{ width: 100 }} />
            <select className="input" data-testid={`sv-op-${i}`} value={k.op} onChange={(e) => setCon(i, { op: e.target.value as SolverSpec['cons'][number]['op'] })} style={{ width: 62 }}>
              <option value="<=">≤</option><option value=">=">≥</option><option value="=">=</option>
            </select>
            <input className="input" dir="ltr" data-testid={`sv-rhs-${i}`} value={k.rhs} placeholder="C4:C5 / 100" onChange={(e) => setCon(i, { rhs: e.target.value })} style={{ width: 110 }} />
            <button className="btn sm" data-testid={`sv-del-${i}`} onClick={() => up({ cons: spec.cons.filter((_, j) => j !== i) })} aria-label={s('Remove', 'حذف')}>✕</button>
          </div>
        ))}
        <div><button className="btn sm" data-testid="sv-add" onClick={() => up({ cons: [...spec.cons, { lhs: '', op: '<=', rhs: '' }] })}>+ {s('Add constraint', 'افزودن قید')}</button></div>
        <label className="sx-check"><input type="checkbox" data-testid="sv-nonneg" checked={spec.nonneg} onChange={(e) => up({ nonneg: e.target.checked })} /> {s('Cells to change must be ≥ 0', 'سلول‌های قابل تغییر ≥ ۰ باشند')}</label>
        <label className="sx-check"><input type="checkbox" data-testid="sv-whole" checked={spec.whole} onChange={(e) => up({ whole: e.target.checked })} /> {s('Cells to change must be whole numbers', 'سلول‌های قابل تغییر عدد صحیح باشند')}</label>
        <p className="hint" style={{ fontSize: 12 }}>{s('Straight-line (linear) models are solved exactly. Other models are searched numerically and the answer is approximate. The answer is written into the cells; Undo restores them.', 'مدل‌های خطی دقیق حل می‌شوند. مدل‌های دیگر با جست‌وجوی عددی حل می‌شوند و جواب تقریبی است. جواب در سلول‌ها نوشته می‌شود و با «واگرد» برمی‌گردد.')}</p>
        {msg && <p className="hint" data-testid="sv-msg">{msg}</p>}
      </div>
    </Modal>
  );
}

export function PageSetupDialog({ initial, onApply, onClose }: { initial: PageSetup; onApply: (p: PageSetup, print: boolean) => void; onClose: () => void }) {
  const s = useSx();
  const [p, setP] = useState<PageSetup>(() => { const o: PageSetup = { ...initial }; const f = fitOf(initial); if (f) { o.fitW = f.w; o.fitH = f.h; delete o.fit; } return o; });
  const up = (x: Partial<PageSetup>) => setP((o) => ({ ...o, ...x }));
  const rr0 = repRowsOf(initial);
  const [repRowsTxt, setRepRowsTxt] = useState(rr0 ? `${rr0.r1 + 1}:${rr0.r2 + 1}` : '');
  const [repColsTxt, setRepColsTxt] = useState(initial.repCols ? `${colLetter(initial.repCols.c1)}:${colLetter(initial.repCols.c2)}` : '');
  const parseRows = (t: string) => { const m = /^\$?(\d+)(?::\$?(\d+))?$/.exec(t.trim()); if (!m) return undefined; const a = Math.max(0, +m[1] - 1); const b = Math.max(0, +(m[2] ?? m[1]) - 1); return { r1: Math.min(a, b), r2: Math.max(a, b) }; };
  const parseCols = (t: string) => { const m = /^\$?([A-Za-z]{1,3})(?::\$?([A-Za-z]{1,3}))?$/.exec(t.trim()); if (!m) return undefined; const a = colIndex(m[1].toUpperCase()); const b = colIndex((m[2] ?? m[1]).toUpperCase()); return { c1: Math.min(a, b), c2: Math.max(a, b) }; };
  const commitRep = () => up({ titleRows: undefined, repRows: parseRows(repRowsTxt), repCols: parseCols(repColsTxt) });
  const fit = fitOf(p);
  const [custom, setCustom] = useState(() => { const f = fitOf(initial); return !!f && !((f.w === 1 && f.h === 1) || (f.w === 1 && f.h === 0) || (f.w === 0 && f.h === 1)); });
  const fitKey = !fit ? '' : custom ? 'x' : `${fit.w}${fit.h}`;
  const setFit = (v: string) => {
    setCustom(v === 'x');
    if (v === '') up({ fit: undefined, fitW: undefined, fitH: undefined });
    else if (v === 'x') up({ fit: undefined, fitW: fit?.w || 1, fitH: fit?.h || 0 });
    else up({ fit: undefined, fitW: +v[0], fitH: +v[1] });
  };
  const clean = (): PageSetup => {
    const o: PageSetup = { ...p, repRows: parseRows(repRowsTxt), repCols: parseCols(repColsTxt) };
    (Object.keys(o) as (keyof PageSetup)[]).forEach((k) => { if (o[k] === undefined || o[k] === '' || o[k] === false || (k === 'scale' && (fitOf(o) || o.scale === 100)) || (k === 'fit') || ((k === 'fitW' || k === 'fitH') && !o.fitW && !o.fitH) || (k === 'titleRows')) delete o[k]; });
    return o;
  };
  const chk = (k: 'center' | 'headings' | 'grid' | 'fit', en: string, fa: string) => (
    <label className="sx-chk"><input type="checkbox" data-testid={`pg-${k}`} checked={!!p[k]} onChange={(e) => up({ [k]: e.target.checked || undefined })} /> {s(en, fa)}</label>
  );
  return (
    <Modal title={s('Page setup', 'تنظیم صفحه')} onClose={onClose} footer={<><button className="btn" onClick={onClose}>{s('Cancel', 'انصراف')}</button><button className="btn" data-testid="pg-ok" onClick={() => onApply(clean(), false)}>{s('OK', 'تأیید')}</button><button className="btn primary" data-testid="pg-print" onClick={() => onApply(clean(), true)}>{s('Print…', 'چاپ…')}</button></>}>
      <div className="sx-fc-body">
        <div className="sx-dlg-row">
          <label className="field" style={{ flex: 1 }}><span className="label">{s('Orientation', 'جهت')}</span>
            <select className="input" data-testid="pg-orient" value={p.orient ?? ''} onChange={(e) => up({ orient: (e.target.value || undefined) as PageSetup['orient'] })}><option value="">{s('Portrait', 'عمودی')}</option><option value="landscape">{s('Landscape', 'افقی')}</option></select></label>
          <label className="field" style={{ flex: 1 }}><span className="label">{s('Paper', 'کاغذ')}</span>
            <select className="input" data-testid="pg-paper" value={p.paper ?? ''} onChange={(e) => up({ paper: (e.target.value || undefined) as PageSetup['paper'] })}>{['', 'A3', 'A5', 'Letter', 'Legal'].map((x) => <option key={x} value={x}>{x || 'A4'}</option>)}</select></label>
          <label className="field" style={{ flex: 1 }}><span className="label">{s('Margins', 'حاشیه')}</span>
            <select className="input" data-testid="pg-margin" value={p.margin ?? ''} onChange={(e) => up({ margin: (e.target.value || undefined) as PageSetup['margin'] })}><option value="">{s('Normal', 'معمولی')}</option><option value="narrow">{s('Narrow', 'باریک')}</option><option value="wide">{s('Wide', 'پهن')}</option></select></label>
        </div>
        <div className="sx-dlg-row">
          <label className="field" style={{ flex: 1 }}><span className="label">{s('Scaling', 'مقیاس‌بندی')}</span>
            <select className="input" data-testid="pg-fitpreset" value={fitKey} onChange={(e) => setFit(e.target.value)}>
              <option value="">{s('No scaling (custom %)', 'بدون تغییر (درصد دلخواه)')}</option>
              <option value="11">{s('Fit sheet on one page', 'کل برگه در یک صفحه')}</option>
              <option value="10">{s('Fit all columns on one page', 'همهٔ ستون‌ها در یک صفحه')}</option>
              <option value="01">{s('Fit all rows on one page', 'همهٔ ردیف‌ها در یک صفحه')}</option>
              <option value="x">{s('Fit to … pages wide by … tall', 'جا دادن در … صفحه عرض و … صفحه طول')}</option>
            </select></label>
          {!fit && <label className="field"><span className="label">{s('Scale %', 'مقیاس ٪')}</span><input className="input" type="number" min={10} max={400} data-testid="pg-scale" value={p.scale ?? 100} onChange={(e) => up({ scale: Math.max(10, Math.min(400, +e.target.value || 100)) })} style={{ width: 90 }} /></label>}
          {fitKey === 'x' && <>
            <label className="field"><span className="label">{s('Pages wide', 'صفحه عرض')}</span><input className="input" type="number" min={0} max={99} data-testid="pg-fitw" placeholder={s('auto', 'خودکار')} value={fit?.w || ''} onChange={(e) => up({ fitW: Math.max(0, Math.min(99, +e.target.value || 0)), fit: undefined, ...(!fit?.h && !(+e.target.value) ? { fitH: 1 } : {}) })} style={{ width: 80 }} /></label>
            <label className="field"><span className="label">{s('Pages tall', 'صفحه طول')}</span><input className="input" type="number" min={0} max={99} data-testid="pg-fith" placeholder={s('auto', 'خودکار')} value={fit?.h || ''} onChange={(e) => up({ fitH: Math.max(0, Math.min(99, +e.target.value || 0)), fit: undefined })} style={{ width: 80 }} /></label>
          </>}
        </div>
        <label className="field"><span className="label">{s('Rows to repeat at top (e.g. 1:3)', 'ردیف‌های تکراری بالای صفحه (مثل 1:3)')}</span><input className="input" dir="ltr" data-testid="pg-reprows" value={repRowsTxt} placeholder="1:2" onChange={(e) => setRepRowsTxt(e.target.value)} onBlur={commitRep} style={{ width: 140 }} /></label>
        <label className="field"><span className="label">{s('Columns to repeat at left (e.g. A:B)', 'ستون‌های تکراری کنار صفحه (مثل A:B)')}</span><input className="input" dir="ltr" data-testid="pg-repcols" value={repColsTxt} placeholder="A:B" onChange={(e) => setRepColsTxt(e.target.value)} onBlur={commitRep} style={{ width: 140 }} /></label>
        <label className="field"><span className="label">{s('Header', 'سرصفحه')}</span><input className="input" data-testid="pg-header" value={p.header ?? ''} onChange={(e) => up({ header: e.target.value })} /></label>
        <label className="field"><span className="label">{s('Footer — use {page} and {pages}', 'پاصفحه — با {page} و {pages}')}</span><input className="input" data-testid="pg-footer" value={p.footer ?? ''} placeholder="{page} / {pages}" onChange={(e) => up({ footer: e.target.value })} /></label>
        <div className="sx-dlg-row" style={{ flexWrap: 'wrap' }}>{chk('center', 'Center horizontally', 'وسط‌چین افقی')}{chk('headings', 'Row and column headings', 'شمارهٔ ردیف و نام ستون')}{chk('grid', 'Gridlines', 'خطوط شبکه')}</div>
        <p className="hint">{s('Header and footer text appears in current Chrome / Edge; some browsers ignore it. Print area and page breaks are in File ▸ Print.', 'متن سرصفحه و پاصفحه در Chrome و Edge جدید نمایش داده می‌شود؛ بعضی مرورگرها آن را نادیده می‌گیرند. ناحیهٔ چاپ و شکست صفحه در پرونده ◂ چاپ است.')}</p>
      </div>
    </Modal>
  );
}

export function TableDialog({ table, styles, validName, onApply, onClose }: { table: { name: string; style: string; banded: boolean; total: boolean }; styles: { id: string; label: string }[]; validName: (n: string) => boolean; onApply: (n: { name: string; style: 'blue'; banded: boolean; total: boolean; convert: boolean }) => void; onClose: () => void }) {
  const s = useSx();
  const [name, setName] = useState(table.name);
  const [style, setStyle] = useState(table.style);
  const [banded, setBanded] = useState(table.banded);
  const [total, setTotal] = useState(table.total);
  const ok = validName(name);
  const run = (convert: boolean) => onApply({ name, style: style as 'blue', banded, total, convert });
  return (
    <Modal title={s('Table properties', 'ویژگی‌های جدول')} onClose={onClose} narrow footer={<><button className="btn" data-testid="tb-convert" onClick={() => run(true)}>{s('Convert to range', 'تبدیل به محدوده')}</button><button className="btn" onClick={onClose}>{s('Cancel', 'انصراف')}</button><button className="btn primary" data-testid="tb-ok" disabled={!ok} onClick={() => run(false)}>{s('OK', 'تأیید')}</button></>}>
      <div className="sx-fc-body">
        <label className="field"><span className="label">{s('Table name', 'نام جدول')}</span><input className="input" dir="ltr" data-testid="tb-name" value={name} onChange={(e) => setName(e.target.value)} />{!ok && <span className="hint">{s('Use letters, digits and _, unique in the workbook, not like a cell address.', 'حرف، رقم و _ ؛ در کل کتاب یکتا و شبیه آدرس سلول نباشد.')}</span>}</label>
        <label className="field"><span className="label">{s('Style', 'سبک')}</span><select className="input" data-testid="tb-style" value={style} onChange={(e) => setStyle(e.target.value)}>{styles.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
        <label className="sx-chk"><input type="checkbox" data-testid="tb-band" checked={banded} onChange={(e) => setBanded(e.target.checked)} /> {s('Banded rows', 'ردیف‌های راه‌راه')}</label>
        <label className="sx-chk"><input type="checkbox" data-testid="tb-total" checked={total} onChange={(e) => setTotal(e.target.checked)} /> {s('Total row', 'ردیف جمع')}</label>
        <p className="hint">{s('Use the table in formulas as Table1[Column], Table1[[#Headers],[Column]] or [@Column] (this row).', 'در فرمول‌ها به شکل Table1[Column]، Table1[[#Headers],[Column]] یا [@Column] (همین ردیف) استفاده کنید.')}</p>
      </div>
    </Modal>
  );
}

export interface SubtotalForm { by: number; fn: number; cols: number[]; replace: boolean; grand: boolean }

/** Data ▸ Subtotal: `labels[i]` names the i-th column of the data region. */
export function SubtotalDialog({ labels, initial, canRemove, onApply, onRemove, onClose }: { labels: string[]; initial: SubtotalForm; canRemove: boolean; onApply: (f: SubtotalForm) => void; onRemove: () => void; onClose: () => void }) {
  const s = useSx();
  const [f, setF] = useState<SubtotalForm>(initial);
  const toggle = (i: number) => setF((o) => ({ ...o, cols: o.cols.includes(i) ? o.cols.filter((x) => x !== i) : [...o.cols, i] }));
  return (
    <Modal title={s('Subtotal', 'جمع جزء')} onClose={onClose} narrow footer={<>
      <button className="btn" data-testid="st-remove" disabled={!canRemove} onClick={onRemove}>{s('Remove all', 'حذف همه')}</button>
      <button className="btn" onClick={onClose}>{s('Cancel', 'انصراف')}</button>
      <button className="btn primary" data-testid="st-ok" disabled={!f.cols.length} onClick={() => onApply(f)}>{s('OK', 'تأیید')}</button></>}>
      <div className="sx-fc-body">
        <label className="field"><span className="label">{s('At each change in', 'در هر تغییر ستون')}</span>
          <select className="input" data-testid="st-by" value={f.by} onChange={(e) => setF((o) => ({ ...o, by: +e.target.value, cols: o.cols.filter((x) => x !== +e.target.value) }))}>{labels.map((l, i) => <option key={i} value={i}>{l}</option>)}</select></label>
        <label className="field"><span className="label">{s('Use function', 'تابع')}</span>
          <select className="input" data-testid="st-fn" value={f.fn} onChange={(e) => setF((o) => ({ ...o, fn: +e.target.value }))}>{SUBTOTAL_FNS.map((x) => <option key={x.code} value={x.code}>{s(x.en, x.fa)}</option>)}</select></label>
        <strong>{s('Add subtotal to', 'جمع جزء برای')}</strong>
        <div style={{ display: 'grid', gap: 4, maxHeight: 180, overflow: 'auto' }}>
          {labels.map((l, i) => i === f.by ? null : <label key={i} className="sx-chk"><input type="checkbox" data-testid={`st-col-${i}`} checked={f.cols.includes(i)} onChange={() => toggle(i)} /> {l}</label>)}
        </div>
        <label className="sx-chk"><input type="checkbox" data-testid="st-replace" checked={f.replace} onChange={(e) => setF((o) => ({ ...o, replace: e.target.checked }))} /> {s('Replace current subtotals', 'جایگزینی جمع‌های جزء فعلی')}</label>
        <label className="sx-chk"><input type="checkbox" data-testid="st-grand" checked={f.grand} onChange={(e) => setF((o) => ({ ...o, grand: e.target.checked }))} /> {s('Summary below data (grand total)', 'جمع کل در پایین داده‌ها')}</label>
        <p className="hint">{s('Sort the data by the grouping column first, like in Excel.', 'مانند اکسل، ابتدا داده‌ها را بر اساس ستون گروه‌بندی مرتب کنید.')}</p>
      </div>
    </Modal>
  );
}

export function DataTableDialog({ onRun, onClose }: { onRun: (rowIn: string, colIn: string) => string | null; onClose: () => void }) {
  const s = useSx();
  const [row, setRow] = useState('');
  const [col, setCol] = useState('');
  const [msg, setMsg] = useState('');
  return (
    <Modal title={s('Data table', 'جدول داده')} onClose={onClose} narrow footer={<><button className="btn" onClick={onClose}>{s('Close', 'بستن')}</button><button className="btn primary" data-testid="dt-ok" disabled={!row.trim() && !col.trim()} onClick={() => setMsg(onRun(row.trim(), col.trim()) ?? '')}>{s('OK', 'تأیید')}</button></>}>
      <div className="sx-fc-body">
        <p className="hint">{s('Select the table first: the formula(s) in the top row / left column / corner, and the input values next to them.', 'ابتدا جدول را انتخاب کنید: فرمول‌ها در ردیف بالا / ستون چپ / گوشه و مقادیر ورودی کنار آن‌ها.')}</p>
        <label className="field"><span className="label">{s('Row input cell', 'سلول ورودی ردیف')}</span><RangeInput testId="dt-row" value={row} onChange={setRow} /></label>
        <label className="field"><span className="label">{s('Column input cell', 'سلول ورودی ستون')}</span><RangeInput testId="dt-col" value={col} onChange={setCol} /></label>
        {msg && <p className="hint" data-testid="dt-msg">{msg}</p>}
      </div>
    </Modal>
  );
}

export interface ScenarioItem { name: string; cells: { r: number; c: number; v: string }[] }

export function ScenarioDialog({ list, cellLabel, currentValues, onAdd, onShow, onDelete, onSummary, onClose }: {
  list: ScenarioItem[];
  cellLabel: (c: { r: number; c: number }) => string;
  /** the changing cells typed by the user -> their current values (null if invalid) */
  currentValues: (changing: string) => { r: number; c: number; v: string }[] | null;
  onAdd: (name: string, cells: { r: number; c: number; v: string }[]) => void;
  onShow: (i: number) => void;
  onDelete: (i: number) => void;
  onSummary: (results: string) => string | null;
  onClose: () => void;
}) {
  const s = useSx();
  const [name, setName] = useState('');
  const [changing, setChanging] = useState('');
  const [vals, setVals] = useState<{ r: number; c: number; v: string }[] | null>(null);
  const [results, setResults] = useState('');
  const [msg, setMsg] = useState('');
  const load = () => { const v = currentValues(changing); setVals(v); setMsg(v ? '' : s('Enter cells like B1:B3 or B1,B4.', 'سلول‌ها را مثل B1:B3 یا B1,B4 بنویسید.')); };
  return (
    <Modal title={s('Scenario manager', 'مدیریت سناریو')} onClose={onClose} footer={<button className="btn" onClick={onClose}>{s('Close', 'بستن')}</button>}>
      <div className="sx-fc-body">
        <strong>{s('Scenarios', 'سناریوها')}</strong>
        {list.length === 0 && <p className="hint">{s('No scenarios yet.', 'هنوز سناریویی نیست.')}</p>}
        {list.map((sc, i) => (
          <div key={i} className="sx-dlg-row" data-testid={`sc-row-${i}`}>
            <span style={{ flex: 1 }}>{sc.name} <span className="hint" dir="ltr">({sc.cells.map((x) => `${cellLabel(x)}=${x.v}`).join(', ')})</span></span>
            <button className="btn sm" data-testid={`sc-show-${i}`} onClick={() => onShow(i)}>{s('Show', 'نمایش')}</button>
            <button className="btn sm" data-testid={`sc-del-${i}`} onClick={() => onDelete(i)}>{s('Delete', 'حذف')}</button>
          </div>
        ))}
        <strong>{s('Add scenario', 'افزودن سناریو')}</strong>
        <label className="field"><span className="label">{s('Name', 'نام')}</span><input className="input" data-testid="sc-name" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="field"><span className="label">{s('Changing cells', 'سلول‌های متغیر')}</span>
          <span style={{ display: 'flex', gap: 6 }}><span style={{ flex: 1 }}><RangeInput testId="sc-changing" value={changing} onChange={setChanging} /></span><button className="btn sm" data-testid="sc-load" onClick={load}>{s('Values…', 'مقادیر…')}</button></span></label>
        {vals && (
          <div style={{ display: 'grid', gap: 4 }}>
            {vals.map((x, i) => (
              <label key={i} className="field"><span className="label" dir="ltr">{cellLabel(x)}</span><input className="input" dir="ltr" data-testid={`sc-val-${i}`} value={x.v} onChange={(e) => setVals(vals.map((y, j) => (j === i ? { ...y, v: e.target.value } : y)))} /></label>
            ))}
            <button className="btn primary" data-testid="sc-add" disabled={!name.trim()} onClick={() => { onAdd(name.trim(), vals); setName(''); setVals(null); setChanging(''); }}>{s('Add', 'افزودن')}</button>
          </div>
        )}
        <strong>{s('Summary report', 'گزارش خلاصه')}</strong>
        <label className="field"><span className="label">{s('Result cells', 'سلول‌های نتیجه')}</span><RangeInput testId="sc-results" value={results} onChange={setResults} /></label>
        <button className="btn" data-testid="sc-summary" disabled={!list.length || !results.trim()} onClick={() => setMsg(onSummary(results.trim()) ?? '')}>{s('Create summary sheet', 'ساخت برگهٔ خلاصه')}</button>
        {msg && <p className="hint" data-testid="sc-msg">{msg}</p>}
      </div>
    </Modal>
  );
}

export function ConsolidateDialog({ initial, onRun, onClose }: { initial: string; onRun: (fn: string, refs: string[], byLabels: boolean) => string | null; onClose: () => void }) {
  const s = useSx();
  const [fn, setFn] = useState('SUM');
  const [refs, setRefs] = useState(initial);
  const [labels, setLabels] = useState(false);
  const [msg, setMsg] = useState('');
  const list = refs.split(/\n/).map((x) => x.trim()).filter(Boolean);
  return (
    <Modal title={s('Consolidate', 'تجمیع')} onClose={onClose} narrow footer={<><button className="btn" onClick={onClose}>{s('Close', 'بستن')}</button><button className="btn primary" data-testid="cs-ok" disabled={!list.length} onClick={() => setMsg(onRun(fn, list, labels) ?? '')}>{s('OK', 'تأیید')}</button></>}>
      <div className="sx-fc-body">
        <label className="field"><span className="label">{s('Function', 'تابع')}</span>
          <select className="input" data-testid="cs-fn" value={fn} onChange={(e) => setFn(e.target.value)}>{CONS_FNS.map((f) => <option key={f}>{f}</option>)}</select></label>
        <label className="field"><span className="label">{s('Source ranges (one per line, e.g. Sheet2!A1:C5)', 'محدوده‌های منبع (هر خط یکی، مثل Sheet2!A1:C5)')}</span>
          <textarea className="input" dir="ltr" rows={5} data-testid="cs-refs" value={refs} onChange={(e) => setRefs(e.target.value)} /></label>
        <label className="sx-chk"><input type="checkbox" data-testid="cs-labels" checked={labels} onChange={(e) => setLabels(e.target.checked)} /> {s('Use labels in the top row and left column', 'استفاده از برچسب‌های ردیف بالا و ستون چپ')}</label>
        <p className="hint">{s('The result is written to a new sheet.', 'نتیجه در یک برگهٔ جدید نوشته می‌شود.')}</p>
        {msg && <p className="hint" data-testid="cs-msg">{msg}</p>}
      </div>
    </Modal>
  );
}

export function CompareDialog({ names, active, titles, setups, onSaveSetups, onRun, onClose }: { names: string[]; active: string; setups: CompareSetup[]; onSaveSetups: (list: CompareSetup[]) => void; titles: (a: string, b: string, header: boolean) => string[]; onRun: (o: { a: string; b: string; mode: 'cell' | 'key'; keyCols: string[]; compareCols: string[]; header: boolean; ignoreCase: boolean; summary: boolean; highlight: boolean }) => string | null; onClose: () => void }) {
  const s = useSx();
  const [a, setA] = useState(active);
  const [b, setB] = useState(names.find((n) => n !== active) ?? active);
  const [mode, setMode] = useState<'cell' | 'key'>('cell');
  const [header, setHeader] = useState(true);
  const [ic, setIc] = useState(false);
  const [sum, setSum] = useState(true);
  const [hl, setHl] = useState(true);
  const [keys, setKeys] = useState<string[]>([]);
  const [off, setOff] = useState<string[]>([]);
  const [msg, setMsg] = useState('');
  const [list, setList] = useState<CompareSetup[]>(setups);
  const [pick, setPick] = useState('');
  const [nm, setNm] = useState('');
  const all = useMemo(() => titles(a, b, header), [titles, a, b, header]);
  const k = keys.filter((x) => all.includes(x));
  const cmp = all.filter((t) => !k.includes(t) && !off.includes(t));
  const toggle = (l: string[], set: (v: string[]) => void, t: string) => set(l.includes(t) ? l.filter((x) => x !== t) : [...l, t]);
  const load = (name: string) => {
    setPick(name);
    const u = list.find((x) => x.name === name);
    if (!u) return;
    setMode(u.mode); setHeader(u.header); setIc(u.ignoreCase); setSum(u.summary); setHl(u.highlight); setKeys(u.keyCols); setOff(u.offCols); setNm(u.name);
  };
  const save = () => {
    const name = nm.trim();
    if (!name) return;
    const u: CompareSetup = { name, mode, keyCols: k, offCols: off.filter((x) => all.includes(x)), header, ignoreCase: ic, summary: sum, highlight: hl };
    const next = list.some((x) => x.name === name) ? list.map((x) => (x.name === name ? u : x)) : [...list, u];
    setList(next); setPick(name); onSaveSetups(next);
    setMsg(s(`Saved “${name}”.`, `«${name}» ذخیره شد.`));
  };
  const del = () => {
    if (!pick) return;
    const next = list.filter((x) => x.name !== pick);
    setList(next); setPick(''); onSaveSetups(next);
    setMsg(s(`Deleted “${pick}”.`, `«${pick}» حذف شد.`));
  };
  return (
    <Modal title={s('Compare two sheets', 'مقایسهٔ دو برگه')} onClose={onClose} narrow footer={<><button className="btn" onClick={onClose}>{s('Close', 'بستن')}</button><button className="btn primary" data-testid="cmp-ok" disabled={a === b || (mode === 'key' && (!k.length || !cmp.length))} onClick={() => setMsg(onRun({ a, b, mode, keyCols: k, compareCols: cmp, header, ignoreCase: ic, summary: sum, highlight: hl }) ?? '')}>{s('Compare', 'مقایسه')}</button></>}>
      <div className="sx-fc-body" style={{ maxHeight: '70vh', overflow: 'auto' }}>
        {list.length > 0 && (
          <div className="field"><span className="label">{s('Saved settings', 'تنظیمات ذخیره‌شده')}</span>
            <div style={{ display: 'flex', gap: 6 }}>
              <select className="input" data-testid="cmp-setups" value={pick} onChange={(e) => load(e.target.value)}>
                <option value="">{s('— choose —', '— انتخاب کنید —')}</option>
                {list.map((x) => <option key={x.name}>{x.name}</option>)}
              </select>
              <button className="btn" data-testid="cmp-setup-del" disabled={!pick} onClick={del}>{s('Delete', 'حذف')}</button>
            </div></div>
        )}
        <label className="field"><span className="label">{s('First sheet (e.g. last month)', 'برگهٔ اول (مثلاً ماه قبل)')}</span>
          <select className="input" data-testid="cmp-a" value={a} onChange={(e) => setA(e.target.value)}>{names.map((n) => <option key={n}>{n}</option>)}</select></label>
        <label className="field"><span className="label">{s('Second sheet (e.g. this month)', 'برگهٔ دوم (مثلاً این ماه)')}</span>
          <select className="input" data-testid="cmp-b" value={b} onChange={(e) => setB(e.target.value)}>{names.map((n) => <option key={n}>{n}</option>)}</select></label>
        <label className="sx-chk"><input type="checkbox" data-testid="cmp-header" checked={header} onChange={(e) => setHeader(e.target.checked)} /> {s('First row has the column titles', 'ردیف اول عنوان ستون‌هاست')}</label>
        <label className="field"><span className="label">{s('How to match', 'روش تطبیق')}</span>
          <select className="input" data-testid="cmp-mode" value={mode} onChange={(e) => setMode(e.target.value as 'cell' | 'key')}>
            <option value="cell">{s('Same cell address (A1 with A1, …)', 'همان آدرس سلول (A1 با A1، …)')}</option>
            <option value="key">{s('Match each person/item by an ID (order may differ, choose columns)', 'تطبیق هر نفر/مورد با شناسه (ترتیب فرق کند مشکلی نیست، ستون‌ها قابل انتخاب)')}</option>
          </select></label>
        {mode === 'key' && (
          <>
            <div className="field"><span className="label">{s('1) Which column(s) identify the same row? (e.g. national ID, or first + last name)', '۱) کدام ستون(ها) یک ردیف را مشخص می‌کنند؟ (مثلاً شمارهٔ ملی، یا نام + نام خانوادگی)')}</span>
              {all.map((t) => <label key={t} className="sx-chk"><input type="checkbox" data-testid="cmp-keycol" checked={k.includes(t)} onChange={() => toggle(k, setKeys, t)} /> {t}</label>)}</div>
            <div className="field"><span className="label">{s('2) Which columns should be checked for changes? (e.g. job, number of dependants)', '۲) کدام ستون‌ها از نظر تغییر بررسی شوند؟ (مثلاً شغل، تعداد عائله)')}</span>
              {all.filter((t) => !k.includes(t)).map((t) => <label key={t} className="sx-chk"><input type="checkbox" data-testid="cmp-valcol" checked={cmp.includes(t)} onChange={() => toggle(off, setOff, t)} /> {t}</label>)}</div>
          </>
        )}
        <label className="sx-chk"><input type="checkbox" data-testid="cmp-case" checked={ic} onChange={(e) => setIc(e.target.checked)} /> {s('Ignore upper/lower case', 'تفاوت حروف بزرگ و کوچک نادیده گرفته شود')}</label>
        {mode === 'key' && <label className="sx-chk"><input type="checkbox" data-testid="cmp-summary" checked={sum} onChange={(e) => setSum(e.target.checked)} /> {s('Also make a summary sheet (counts, totals, % change)', 'یک برگهٔ خلاصه هم بساز (شمار تغییرها، مجموع و درصد تغییر)')}</label>}
        <label className="sx-chk"><input type="checkbox" data-testid="cmp-highlight" checked={hl} onChange={(e) => setHl(e.target.checked)} /> {s('Colour the changes in the second sheet (yellow = changed, green = new)', 'تغییرها در برگهٔ دوم رنگی شوند (زرد = تغییر کرده، سبز = تازه)')}</label>
        <div className="field"><span className="label">{s('Save these settings for next time', 'ذخیرهٔ این تنظیمات برای دفعهٔ بعد')}</span>
          <div style={{ display: 'flex', gap: 6 }}>
            <input className="input" data-testid="cmp-setup-name" value={nm} placeholder={s('e.g. Monthly report', 'مثلاً گزارش ماهانه')} onChange={(e) => setNm(e.target.value)} />
            <button className="btn" data-testid="cmp-setup-save" disabled={!nm.trim()} onClick={save}>{s('Save', 'ذخیره')}</button>
          </div></div>
        <p className="hint">{s('The differences are written to a new third sheet. Your two sheets are not changed.', 'تفاوت‌ها در یک برگهٔ سوم نوشته می‌شود. دو برگهٔ شما تغییری نمی‌کند.')}</p>
        {msg && <p className="hint" data-testid="cmp-msg">{msg}</p>}
      </div>
    </Modal>
  );
}

export interface IssueItem { r: number; c: number; label: string; kind: 'error' | 'textnum' | 'formulaText' | 'inconsistent' | 'hardcoded' | 'brokenref'; text: string; fixable: boolean }

export function ErrorCheckDialog({ items, onGo, onFix, onFixAll, onClose }: { items: IssueItem[]; onGo: (i: IssueItem) => void; onFix: (i: IssueItem) => void; onFixAll: () => void; onClose: () => void }) {
  const s = useSx();
  const kindText = (k: IssueItem['kind']) => k === 'error' ? s('Formula error', 'خطای فرمول') : k === 'textnum' ? s('Number stored as text', 'عدد ذخیره‌شده به‌صورت متن') : k === 'inconsistent' ? s('Formula differs from its neighbours', 'فرمول با همسایه‌ها فرق دارد') : k === 'hardcoded' ? s('Typed value inside a column of formulas', 'مقدار تایپی وسط فرمول‌ها') : k === 'brokenref' ? s('Broken reference (deleted cell or sheet)', 'ارجاع شکسته (سلول یا برگهٔ حذف‌شده)') : s('Formula stored as text', 'فرمول ذخیره‌شده به‌صورت متن');
  const fixText = (k: IssueItem['kind']) => k === 'textnum' ? s('Convert to number', 'تبدیل به عدد') : k === 'inconsistent' || k === 'hardcoded' ? s('Use the neighbours’ formula', 'فرمول همسایه‌ها') : s('Make formula', 'تبدیل به فرمول');
  return (
    <Modal title={s('Error checking', 'بررسی خطاها')} onClose={onClose} footer={<><button className="btn" data-testid="ec-fixall" disabled={!items.some((i) => i.fixable)} onClick={onFixAll}>{s('Fix all', 'اصلاح همه')}</button><button className="btn primary" onClick={onClose}>{s('Close', 'بستن')}</button></>}>
      <div className="sx-fc-body" style={{ maxHeight: 360, overflow: 'auto' }}>
        {items.length === 0 && <p className="hint" data-testid="ec-none">{s('No problems found on this sheet.', 'مشکلی در این برگه پیدا نشد.')}</p>}
        {items.map((i) => (
          <div key={`${i.r},${i.c}`} className="sx-dlg-row" data-testid="ec-row">
            <span style={{ flex: 1 }}><b dir="ltr">{i.label}</b> — {kindText(i.kind)} <span className="hint" dir="ltr">{i.text}</span>
              {i.kind === 'error' && (() => { const x = explainError(i.text, s('en', 'fa') === 'fa'); return <span className="hint" dir="auto" style={{ display: 'block' }} data-testid="ec-explain">{x.what} {x.fixes.join(' ')}</span>; })()}
            </span>
            <button className="btn sm" onClick={() => onGo(i)}>{s('Go to', 'رفتن')}</button>
            {i.fixable && <button className="btn sm" data-testid="ec-fix" onClick={() => onFix(i)}>{fixText(i.kind)}</button>}
          </div>
        ))}
      </div>
    </Modal>
  );
}

export function EvaluateDialog({ cell, steps, onClose }: { cell: string; steps: string[]; onClose: () => void }) {
  const s = useSx();
  return (
    <Modal title={`${s('Evaluate formula', 'ارزیابی فرمول')} — ${cell}`} onClose={onClose} footer={<button className="btn primary" onClick={onClose}>{s('Close', 'بستن')}</button>}>
      <div className="sx-fc-body">
        {steps.length === 0 && <p className="hint">{s('The active cell has no formula.', 'سلول فعال فرمولی ندارد.')}</p>}
        {steps.map((t, i) => (
          <code key={i} dir="ltr" data-testid="ev-step" style={{ display: 'block', padding: '4px 8px', borderRadius: 6, background: i === steps.length - 1 ? 'var(--accent-soft, #2563eb22)' : 'transparent', wordBreak: 'break-all' }}>{i + 1}. {t}</code>
        ))}
      </div>
    </Modal>
  );
}

export function SpecialDialog({ onPick, onClose }: { onPick: (k: string) => void; onClose: () => void }) {
  const s = useSx();
  const [k, setK] = useState('blanks');
  const opts: [string, string, string][] = [
    ['notes', 'Notes', 'یادداشت‌ها'], ['constants', 'Constants', 'مقدارهای ثابت'], ['formulas', 'Formulas', 'فرمول‌ها'],
    ['numbers', 'Numbers', 'اعداد'], ['text', 'Text', 'متن‌ها'], ['errors', 'Formula errors', 'خطاهای فرمول'],
    ['blanks', 'Blanks', 'خالی‌ها'], ['lastCell', 'Last cell', 'آخرین سلول'],
  ];
  return (
    <Modal title={s('Go To Special', 'رفتن به ویژه')} onClose={onClose} footer={<><button className="btn" onClick={onClose}>{s('Cancel', 'انصراف')}</button><button className="btn primary" data-testid="sp-ok" onClick={() => onPick(k)}>{s('OK', 'تأیید')}</button></>}>
      <div className="sx-fc-body">
        <p className="hint">{s('Searches the selection, or the whole sheet when one cell is selected. Matches are outlined; Delete clears them.', 'در محدودهٔ انتخابی (یا کل برگه اگر یک سلول انتخاب است) می‌گردد. نتایج قاب می‌شوند و Delete آن‌ها را پاک می‌کند.')}</p>
        {opts.map(([v, en, fa]) => (
          <label key={v} className="check"><input type="radio" name="sp" data-testid={`sp-${v}`} checked={k === v} onChange={() => setK(v)} />{s(en, fa)}</label>
        ))}
      </div>
    </Modal>
  );
}

export function ShapeDialog({ st, onChange, onClose, onDelete, arrange: arr }: { st: ShapeStyle; onChange: (p: Partial<ShapeStyle>) => void; onClose: () => void; onDelete: () => void; arrange: { onArrange: (op: ArrangeOp) => void; canMerge: boolean; onMerge: (op: MergeOp) => void; onBreak: () => void } }) {
  const s = useSx();
  return (
    <Modal title={s('Format shape', 'قالب‌بندی شکل')} onClose={onClose} footer={<><button className="btn danger" data-testid="shape-del" onClick={onDelete}>{s('Delete', 'حذف')}</button><button className="btn primary" onClick={onClose}>{s('Close', 'بستن')}</button></>}>
      <div className="sx-fc-body"><ShapeArrange onArrange={arr.onArrange} canMergeNow={arr.canMerge && !st.parts} onMerge={arr.onMerge} onBreak={arr.onBreak} merged={!!st.parts} /><ShapeProps st={st} onChange={onChange} /></div>
    </Modal>
  );
}

/** Floating bar shown while several shapes are selected on the sheet. */
export function MultiShapeBar({ count, onAlign, onMerge, onDelete, canMerge }: { count: number; onAlign: (op: AlignOp) => void; onMerge: (op: MergeOp) => void; onDelete: () => void; canMerge: boolean }) {
  const s = useSx();
  const A = (op: AlignOp, en: string, fa: string) => <button key={op} className="btn sm" data-testid={`sal-${op}`} onClick={() => onAlign(op)}>{s(en, fa)}</button>;
  return (
    <div className="sx-multibar" role="toolbar" data-testid="sx-multibar" aria-label={s('Selected shapes', 'شکل‌های انتخاب‌شده')}>
      <b>{count}</b>
      {A('left', 'Left', 'چپ')}{A('center', 'Center', 'وسط')}{A('right', 'Right', 'راست')}{A('top', 'Top', 'بالا')}{A('middle', 'Middle', 'میانه')}{A('bottom', 'Bottom', 'پایین')}
      {A('hdist', 'Distribute H', 'توزیع افقی')}{A('vdist', 'Distribute V', 'توزیع عمودی')}
      {canMerge && (['union', 'combine', 'intersect', 'subtract'] as MergeOp[]).map((op) => (
        <button key={op} className="btn sm" data-testid={`smerge-${op}`} onClick={() => onMerge(op)}>{op === 'union' ? s('Union', 'اجتماع') : op === 'combine' ? s('Combine', 'ترکیب') : op === 'intersect' ? s('Intersect', 'اشتراک') : s('Subtract', 'تفریق')}</button>
      ))}
      <button className="btn sm danger" data-testid="sx-multi-del" onClick={onDelete}>{s('Delete', 'حذف')}</button>
    </div>
  );
}
